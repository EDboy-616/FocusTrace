//! One deadline policy, with either an attached UI worker or a short-lived job.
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
    Threading::{BELOW_NORMAL_PRIORITY_CLASS, CREATE_NO_WINDOW},
};

// The resident is present even when the Electron power monitor is gone.
// Only the random QA window can override the input from GetSystemPowerStatus.
#[derive(Default)]
pub struct Power {
    pub sleeping: bool,
    test_battery: Option<bool>,
}
impl Power {
    pub fn battery(&self) -> bool {
        self.test_battery.unwrap_or_else(system_battery)
    }

    pub fn event(&mut self, action: &str) -> Option<&'static str> {
        match action {
            "suspend" => {
                self.sleeping = true;
                Some("suspend")
            }
            "wake" => {
                self.sleeping = false;
                Some("wake")
            }
            "source" => Some("source"),
            "clock" => Some("clock"),
            "qa-battery" | "qa-ac" | "qa-system" => {
                self.test_battery = match action {
                    "qa-system" => None,
                    _ => Some(action == "qa-battery"),
                };
                None
            }
            _ => None,
        }
    }
}

fn system_battery() -> bool {
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut status) != 0 && status.ACLineStatus == 0 }
}

#[derive(Default)]
struct Policy {
    minutes: u64,
    automatic: bool,
    background: bool,
    battery: bool,
    blocked: bool,
    visible: bool,
    last: u64,
}

impl Policy {
    fn read(p: &Value, blocked: bool, visible: bool) -> Option<Self> {
        let minutes = p["minutes"].as_u64()?;
        if !matches!(minutes, 1 | 5 | 15 | 30) {
            return None;
        }
        Some(Self {
            minutes,
            automatic: p["automatic"] == true,
            background: p["background"] == true,
            battery: p["battery"] == true,
            blocked,
            visible,
            last: p["lastStart"].as_u64().unwrap_or_default(),
        })
    }

    fn can_run_hidden(&self, on_battery: bool) -> bool {
        self.background && (!on_battery || self.battery)
    }

    // A task that spans sleep or a clock change counts as the wake-up run.
    fn finish(&mut self, now: u64) -> bool {
        if self.last > now || now - self.last >= self.minutes * 60000 {
            self.last = now;
            return true;
        }
        false
    }

    fn delay(&self, now: u64, on_battery: bool, opened: bool) -> Option<u32> {
        let background = self.can_run_hidden(on_battery);
        if self.blocked || !self.automatic || (!self.visible && !background) {
            return None;
        }
        if self.last == 0 || self.last > now {
            return Some(0);
        }
        let elapsed = now - self.last;
        if opened && self.minutes == 1 && background && elapsed >= 15000 {
            return Some(0);
        }
        Some((self.minutes * 60000).saturating_sub(elapsed) as u32)
    }
}

// While Electron is attached the resident still owns DUE. Only the executor
// changes. The pipe is ordered, so a manual request can join a dispatched job
// even if its completion is already on the way back to the resident.
#[derive(Default)]
pub struct WindowPlan {
    policy: Option<Policy>,
    pub running: bool,
}

impl WindowPlan {
    pub fn handle(
        &mut self,
        line: &str,
        now: u64,
        power: &Power,
        pipe: &mut crate::Pipe,
    ) -> io::Result<()> {
        let manual = line == "manual";
        if let Some(body) = line.strip_prefix("policy ") {
            let p: Value = serde_json::from_str(body).unwrap_or(Value::Null);
            self.policy = Policy::read(&p, p["blocked"] != false, p["visible"] == true);
        } else if matches!(line, "finished" | "skipped") {
            if !self.running {
                return Ok(());
            }
            self.running = false;
            if line == "finished" && self.policy.as_mut().is_some_and(|p| p.finish(now)) {
                pipe.send(&format!("anchor {now}"))?;
            }
        } else if !matches!(line, "check" | "opened" | "manual") {
            return Ok(());
        }
        let on_battery = power.battery();
        let decision = if power.sleeping {
            Decision::Wait(None)
        } else {
            self.decide(now, on_battery, line)
        };
        match decision {
            Decision::Start => {
                let kind = if manual {
                    "manual"
                } else if self
                    .policy
                    .as_ref()
                    .is_some_and(|p| p.can_run_hidden(on_battery))
                {
                    "auto"
                } else {
                    "visible"
                };
                pipe.send(&format!("sync {now} {kind}"))?;
                self.running = true;
                tray::schedule(None);
            }
            Decision::Wait(ms) => tray::schedule(ms),
        }
        if manual {
            pipe.send(if self.running { "join" } else { "denied" })?;
        }
        Ok(())
    }

    fn decide(&self, now: u64, on_battery: bool, reason: &str) -> Decision {
        if self.running {
            return Decision::Wait(None);
        }
        let Some(p) = &self.policy else {
            return Decision::Wait(None);
        };
        if reason == "manual" && !p.blocked {
            return Decision::Start;
        }
        match p.delay(now, on_battery, reason == "opened") {
            Some(0) => Decision::Start,
            delay => Decision::Wait(delay),
        }
    }
}

#[derive(Debug, PartialEq)]
enum Decision {
    Start,
    Wait(Option<u32>),
}

fn delay(p: &Value, tray: &Value, now: u64, battery: bool) -> Option<u32> {
    Policy::read(p, tray["paused"] == true || tray["sample"] == true, false)?
        .delay(now, battery, false)
}

pub struct Background {
    profile: PathBuf,
    config: PathBuf,
    child: Option<Child>,
    retry_after: Option<Instant>,
}
impl Background {
    pub fn new(profile: PathBuf, config: PathBuf) -> Self {
        Self {
            profile,
            config,
            child: None,
            retry_after: None,
        }
    }
    fn read(&self, name: &str) -> io::Result<Option<Value>> {
        match fs::read(self.config.join(name)) {
            Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes)?)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }

    // 每次决策只读一次各项偏好。缺少文件时保留旧版约定，读取失败不授予联动权限。
    fn state(&self) -> Option<(Value, bool)> {
        let mut state = self.read("tray.json").ok()?.unwrap_or_default();
        if !state.is_null() && !state.is_object() {
            return None;
        }
        if let Some(paused) = self.read("paused.json").ok()? {
            state["paused"] = Value::Bool(paused.as_bool()?);
        }
        let linked = match self.read("recording.json") {
            Ok(Some(p)) => {
                if p["stopped"] == true {
                    state["sample"] = Value::Bool(true);
                }
                (p["mode"] == "linked" || p["mode"] == "login") && p["stopped"] == false
            }
            Ok(None) => state["exitMode"] == "linked" && state["paused"] != true,
            Err(_) => false,
        };
        let access = self.read("access.json").ok()?;
        let token = access.as_ref().and_then(|a| a["token"].as_str());
        if access.is_some() && token.is_none() {
            state["sample"] = Value::Bool(true);
        }
        let follow = linked && state["sample"] == false && token.is_some_and(|t| t.len() == 36);
        Some((state, follow))
    }
    pub fn can_follow(&self) -> bool {
        self.state().is_some_and(|(_, follow)| follow)
    }
    pub fn menu(&self, busy: bool) -> tray::MenuState {
        let Some((state, _)) = self.state() else {
            return tray::MenuState::default();
        };
        tray::MenuState {
            local: self.profile.join("data/events.db").is_file() && state["sample"] != true,
            paused: state["paused"] == true,
            busy,
        }
    }
    pub fn pause(&self, paused: bool) -> io::Result<()> {
        // Shared with explicit settings actions. Appearance saves cannot undo a tray action.
        let temp = self.config.join("paused.json.tmp");
        fs::write(&temp, paused.to_string())?;
        fs::rename(temp, self.config.join("paused.json"))
    }
    fn wait_ms(&self, now: u64, power: &Power) -> Option<u32> {
        if power.sleeping || !self.profile.join("data/events.db").is_file() {
            return None;
        }
        let prefs = self.read("sync.json").ok()??;
        let (state, _) = self.state()?;
        let wait = delay(&prefs, &state, now, power.battery())?;
        // A wall-clock adjustment must never extend a failed launch's retry delay.
        let retry = self.retry_after.map_or(0, |t| {
            t.saturating_duration_since(Instant::now()).as_millis() as u32
        });
        Some(wait.max(retry))
    }
    pub fn schedule(&mut self, exe: &Path, now: u64, power: &Power) -> io::Result<()> {
        let wait = self.wait_ms(now, power);
        if wait != Some(0) {
            tray::schedule(wait);
            return Ok(());
        }
        self.launch(exe, false)
    }
    pub fn launch(&mut self, exe: &Path, manual: bool) -> io::Result<()> {
        if self.child.is_some() {
            return Ok(());
        }
        // The next tick rechecks preferences, even after a failed start.
        self.retry_after = Some(Instant::now() + Duration::from_secs(60));
        tray::schedule(Some(60000));
        let script = exe
            .with_file_name("resources")
            .join("app.asar/workers/pulse.cjs");
        // 仅定时任务让出前台 CPU，手动同步仍使用正常优先级。
        let priority = if manual {
            0
        } else {
            BELOW_NORMAL_PRIORITY_CLASS
        };
        let child = Command::new(exe)
            .env("ELECTRON_RUN_AS_NODE", "1")
            .arg(script)
            .arg(if manual { "--manual" } else { "--scheduled" })
            .creation_flags(CREATE_NO_WINDOW | priority)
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
        let Some(status) = child.try_wait()? else {
            return Ok(Some(true));
        };
        if status.success() {
            self.retry_after = None;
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
    fn linked_requires_opt_in_live_permission_and_active_local_mode() {
        let base = std::env::temp_dir().join(format!(
            "ft-link-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&base).unwrap();
        let bg = Background::new(base.clone(), base.clone());
        let write =
            |name: &str, value: Value| fs::write(base.join(name), value.to_string()).unwrap();
        assert!(!bg.can_follow());
        write("tray.json", json!({"exitMode":"linked","sample":false}));
        assert!(!bg.can_follow());
        write(
            "access.json",
            json!({"token":"00000000-0000-4000-8000-000000000000"}),
        );
        assert!(bg.can_follow());
        write("paused.json", json!(true));
        assert!(!bg.can_follow());
        write("paused.json", json!(false));
        write("tray.json", json!({"exitMode":"linked","sample":true}));
        assert!(!bg.can_follow());
        write("tray.json", json!({"exitMode":"ask","sample":false}));
        assert!(!bg.can_follow());
        write("tray.json", json!({"exitMode":"linked","sample":false}));
        for (mode, stopped, expected) in [
            ("background", false, false),
            ("linked", false, true),
            ("login", false, true),
            ("login", true, false),
        ] {
            write("recording.json", json!({"mode":mode,"stopped":stopped}));
            assert_eq!(bg.can_follow(), expected);
        }
        fs::remove_file(base.join("recording.json")).unwrap();
        write("access.json", json!({"token":null}));
        assert!(!bg.can_follow());
        for name in ["tray.json", "paused.json", "access.json"] {
            fs::remove_file(base.join(name)).unwrap();
        }
        fs::remove_dir(base).unwrap();
    }

    #[test]
    fn missing_settings_keep_legacy_defaults_but_invalid_values_block_sync() {
        let base = std::env::temp_dir().join(format!("hourink-state-{}", std::process::id()));
        fs::create_dir(&base).unwrap();
        let bg = Background::new(base.clone(), base.clone());
        let data = base.join("data");
        fs::create_dir(&data).unwrap();
        fs::write(data.join("events.db"), []).unwrap();
        fs::write(
            base.join("sync.json"),
            r#"{"automatic":true,"background":true,"minutes":5}"#,
        )
        .unwrap();
        let power = Power {
            test_battery: Some(false),
            ..Power::default()
        };
        assert!(bg.menu(false).local);
        assert!(!bg.can_follow());
        assert_eq!(bg.wait_ms(100, &power), Some(0));
        for file in ["paused.json", "access.json", "tray.json"] {
            let path = base.join(file);
            for value in ["{", "42"] {
                fs::write(&path, value).unwrap();
                assert!(!bg.menu(false).local);
                assert_eq!(bg.wait_ms(100, &power), None);
                assert!(!bg.can_follow());
            }
            fs::remove_file(path).unwrap();
        }
        bg.pause(true).unwrap();
        assert!(bg.menu(false).paused);
        assert_eq!(bg.wait_ms(100, &power), None);
        bg.pause(false).unwrap();
        assert_eq!(bg.wait_ms(100, &power), Some(0));
        fs::remove_file(base.join("paused.json")).unwrap();
        fs::remove_file(base.join("sync.json")).unwrap();
        fs::remove_file(data.join("events.db")).unwrap();
        fs::remove_dir(data).unwrap();
        fs::remove_dir(base).unwrap();
    }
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

    #[test]
    fn timer_is_identical_with_or_without_a_window() {
        for minutes in [1, 5, 15, 30] {
            let p = json!({"automatic":true,"background":true,"battery":true,
                "minutes":minutes,"lastStart":100000});
            let plan = WindowPlan {
                policy: Policy::read(&p, false, true),
                running: false,
            };
            let due = 100000 + minutes * 60000;
            for now in [100000, due - 1, due, due + 8000, 99000] {
                let expected = match delay(&p, &Value::Null, now, true) {
                    Some(0) => Decision::Start,
                    wait => Decision::Wait(wait),
                };
                assert_eq!(plan.decide(now, true, "check"), expected);
            }
            assert_eq!(
                plan.decide(114999, false, "opened"),
                Decision::Wait(Some((due - 114999) as u32))
            );
            assert_eq!(
                plan.decide(115000, false, "opened") == Decision::Start,
                minutes == 1
            );
        }
    }

    #[test]
    fn foreground_power_and_manual_gates() {
        let mut plan = WindowPlan::default();
        assert_eq!(plan.decide(100000, false, "manual"), Decision::Wait(None));
        let p = json!({"automatic":true,"background":true,"minutes":1});
        plan.policy = Policy::read(&p, false, false);
        assert_eq!(plan.decide(100000, true, "opened"), Decision::Wait(None));
        plan.policy.as_mut().unwrap().visible = true;
        assert_eq!(plan.decide(100000, true, "check"), Decision::Start);
        let fg = json!({"automatic":true,"background":false,"minutes":5});
        plan.policy = Policy::read(&fg, false, false);
        assert_eq!(plan.decide(100000, false, "check"), Decision::Wait(None));
        plan.policy = Policy::read(&fg, false, true);
        assert_eq!(plan.decide(100000, false, "check"), Decision::Start);
        plan.policy.as_mut().unwrap().automatic = false;
        assert_eq!(plan.decide(100000, false, "check"), Decision::Wait(None));
        assert_eq!(plan.decide(100000, false, "manual"), Decision::Start);
        plan.policy.as_mut().unwrap().blocked = true;
        assert_eq!(plan.decide(100000, false, "manual"), Decision::Wait(None));
        plan.policy = Policy::read(&p, false, true);
        plan.running = true;
        for reason in ["manual", "check", "opened"] {
            assert_eq!(plan.decide(900000, false, reason), Decision::Wait(None));
        }
    }

    #[test]
    fn suspend_gates_window_commands_and_wake_obeys_the_power_source() {
        let mut pipe = crate::Pipe::create(4242).unwrap();
        let mut power = Power::default();
        let mut plan = WindowPlan::default();
        let p = json!({"automatic":true,"minutes":1,"background":true,
            "blocked":false,"visible":false,"battery":false,"lastStart":1000});
        power.event("suspend");
        power.event("qa-ac");
        for line in [format!("policy {p}").as_str(), "check", "manual", "opened"] {
            plan.handle(line, 200000, &power, &mut pipe).unwrap();
            assert!(!plan.running);
        }
        power.event("qa-battery");
        power.event("wake");
        plan.handle("check", 200000, &power, &mut pipe).unwrap();
        assert!(!plan.running);
        power.event("qa-ac");
        plan.handle("check", 200000, &power, &mut pipe).unwrap();
        assert!(plan.running);
        power.event("suspend");
        plan.handle("finished", 500000, &power, &mut pipe).unwrap();
        power.event("wake");
        for _ in 0..2 {
            plan.handle("check", 500001, &power, &mut pipe).unwrap();
            assert!(!plan.running);
        }
        plan.handle("check", 560000, &power, &mut pipe).unwrap();
        assert!(plan.running);
    }

    #[test]
    fn late_completion_counts_as_the_wake_up_run() {
        let mut p = Policy {
            automatic: true,
            background: true,
            minutes: 1,
            last: 100000,
            ..Default::default()
        };
        assert!(!p.finish(100700));
        assert_eq!(p.delay(100700, false, false), Some(59300));
        for now in [800000, 90000] {
            assert!(p.finish(now));
            assert_eq!(p.delay(now, false, true), Some(60000));
        }
    }
}
