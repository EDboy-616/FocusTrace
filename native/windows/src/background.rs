//! Wake a single, short-lived data job when the UI process is absent.
//! The database and the AW API remain exclusively in the existing JS service.
use crate::tray;
use serde_json::Value;
use std::{
    fs, io,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command},
    time::{Duration, Instant},
};
use windows_sys::Win32::System::{
    Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS},
    Threading::CREATE_NO_WINDOW,
};

fn battery() -> bool {
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut status) != 0 && status.ACLineStatus == 0 }
}

// Missing or damaged preferences never enable synchronization.
fn delay(p: &Value, tray: &Value, now: u64, battery: bool) -> Option<u32> {
    if p["automatic"] != true
        || p["background"] != true
        || tray["paused"] == true
        || tray["sample"] == true
        || (battery && p["battery"] != true)
    {
        return None;
    }
    let minutes = p["minutes"].as_u64()?;
    if !matches!(minutes, 1 | 5 | 15 | 30) {
        return None;
    }
    let prev = p["lastStart"]
        .as_u64()
        .filter(|v| *v <= now)
        .unwrap_or_default();
    Some((prev + minutes * 60000).saturating_sub(now) as u32)
}

fn json(file: PathBuf) -> Option<Value> {
    if !file.exists() {
        return Some(Value::Null);
    }
    let bytes = fs::read(file).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub struct Background {
    profile: PathBuf,
    child: Option<Child>,
    retry_after: Option<Instant>,
}
impl Background {
    pub fn new(profile: PathBuf) -> Self {
        Self {
            profile,
            child: None,
            retry_after: None,
        }
    }
    fn wait_ms(&self, now: u64) -> Option<u32> {
        if !self.profile.join("data/events.db").is_file() {
            return None;
        }
        let prefs = json(self.profile.join("sync.json"))?;
        let state = json(self.profile.join("tray.json"))?;
        let wait = delay(&prefs, &state, now, battery())?;
        // A wall-clock adjustment must never extend a failed launch's retry delay.
        let retry = self.retry_after.map_or(0, |t| {
            t.saturating_duration_since(Instant::now()).as_millis() as u32
        });
        Some(wait.max(retry))
    }
    pub fn schedule(&mut self, exe: &Path, now: u64) -> io::Result<()> {
        let wait = self.wait_ms(now);
        if wait != Some(0) {
            tray::schedule(wait);
            return Ok(());
        }
        // The next tick rechecks preferences, even after a failed start.
        self.retry_after = Some(Instant::now() + Duration::from_secs(60));
        tray::schedule(Some(60000));
        let script = exe
            .with_file_name("resources")
            .join("app.asar/workers/pulse.cjs");
        let child = Command::new(exe)
            .env("ELECTRON_RUN_AS_NODE", "1")
            .arg(script)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()?;
        self.child = Some(child);
        tray::schedule(None);
        tray::ticking(true);
        Ok(())
    }
    // None = no job, Some(true) = still running, Some(false) = just finished.
    pub fn poll(&mut self) -> io::Result<Option<bool>> {
        let Some(child) = &mut self.child else {
            return Ok(None);
        };
        if child.try_wait()?.is_none() {
            return Ok(Some(true));
        }
        self.child = None;
        tray::ticking(false);
        Ok(Some(false))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn one_deadline_across_window_release_and_sleep() {
        let p = json!({"automatic":true,"background":true,"minutes":1,"lastStart":100000});
        assert_eq!(delay(&p, &Value::Null, 145000, false), Some(15000));
        assert_eq!(delay(&p, &Value::Null, 800000, false), Some(0));
        assert_eq!(delay(&p, &Value::Null, 90000, false), Some(0));
        assert_eq!(delay(&p, &Value::Null, 160000, true), None);
        for s in [json!({"paused":true}), json!({"sample":true})] {
            assert_eq!(delay(&p, &s, 160000, false), None);
        }
        assert_eq!(delay(&Value::Null, &Value::Null, 160000, false), None);
    }
}
