#![windows_subsystem = "windows"]
mod background;
mod pipe;
mod tray;

use pipe::Pipe;
use std::{
    env, io,
    path::PathBuf,
    process::{Child, Command},
    time::{SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, MB_ICONERROR, MessageBoxW,
};

struct Ui {
    process: Child,
    pipe: Pipe,
    retiring: bool,
    plan: background::WindowPlan,
}

struct Resident {
    executable: PathBuf,
    ui: Option<Ui>,
    background: background::Background,
    power: background::Power,
    serial: u64,
    reopen: Option<(String, u64)>,
    quitting: bool,
    pending_sync: bool,
}

fn starts_window(action: &str) -> bool {
    matches!(
        action.split_whitespace().next(),
        Some("quick" | "main" | "settings")
    )
}

fn idle_for(line: &str, serial: u64) -> bool {
    line.strip_prefix("idle ").and_then(|v| v.parse().ok()) == Some(serial)
}

impl Resident {
    fn action(&mut self, action: &str) -> io::Result<bool> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        if action == "quit" {
            self.quitting = true;
        }
        let event = self.power.event(action);
        let action = if event.is_some() { "check" } else { action };
        if event == Some("suspend") {
            tray::schedule(None);
        }
        let job = self.background.poll()?;
        let mut reschedule = job == Some(false);
        if let Some(ui) = &mut self.ui {
            if let Some(kind) = event
                && !ui.retiring
                && !self.quitting
            {
                let source = if self.power.battery() {
                    "battery"
                } else {
                    "ac"
                };
                ui.pipe.send(&format!("system {kind} {source}"))?;
            }
            if let Ok(lines) = ui.pipe.poll(ui.process.id()) {
                for line in lines {
                    if line == "exit" {
                        self.quitting = true;
                    }
                    if !ui.retiring && !self.quitting {
                        ui.plan.handle(&line, now, &self.power, &mut ui.pipe)?;
                    }
                    // Ignore a stale idle report if a newer command is already in flight.
                    if (self.quitting || (!ui.plan.running && idle_for(&line, self.serial)))
                        && !ui.retiring
                    {
                        ui.pipe.send("quit")?;
                        ui.retiring = true;
                    }
                }
            }
            if action == "check" && !ui.retiring && !self.quitting {
                ui.plan.handle("check", now, &self.power, &mut ui.pipe)?;
            }
            if ui.process.try_wait()?.is_some() {
                self.ui = None;
                reschedule = true;
                tray::ticking(false);
            }
        }
        if self.quitting {
            self.reopen = None;
            if job == Some(true) {
                return Ok(true);
            }
            if let Some(ui) = &mut self.ui {
                if !ui.retiring {
                    ui.pipe.send("quit")?;
                    ui.retiring = true;
                }
                return Ok(true);
            }
            return Ok(false);
        }
        let retiring = self.ui.as_ref().is_some_and(|ui| ui.retiring);
        if matches!(action, "dismiss" | "tray-sync" | "pause" | "resume") || self.pending_sync {
            let menu = self
                .background
                .menu(job == Some(true) || self.ui.as_ref().is_some_and(|ui| ui.plan.running));
            tray::menu_state(menu);
            if matches!(action, "pause" | "resume") {
                if !menu.local {
                    return Ok(true);
                }
                let paused = action == "pause";
                self.background.pause(paused)?;
                if paused {
                    self.pending_sync = false;
                    tray::schedule(None);
                }
                if self.ui.is_none() {
                    if job != Some(true) {
                        self.background
                            .schedule(&self.executable, now, &self.power)?;
                    }
                    return Ok(true);
                }
                if retiring {
                    return Ok(true);
                }
            }
            if action == "tray-sync" || (self.pending_sync && !retiring) {
                self.pending_sync = false;
                if self.power.sleeping || !menu.local || menu.paused || menu.busy {
                    if reschedule && self.ui.is_none() {
                        self.background
                            .schedule(&self.executable, now, &self.power)?;
                    }
                    return Ok(true);
                }
                if retiring {
                    self.pending_sync = true;
                    return Ok(true);
                }
                if self.ui.is_none() {
                    self.background.launch(&self.executable, true)?;
                    if starts_window(action) {
                        self.reopen = Some((action.to_owned(), now));
                    }
                    return Ok(true);
                }
            }
        }
        if job == Some(true) || self.ui.as_ref().is_some_and(|ui| ui.retiring) {
            if starts_window(action) {
                self.reopen = Some((action.to_owned(), now));
            }
            if action == "dismiss" {
                self.reopen = None;
            }
            return Ok(true);
        }
        let saved = self.reopen.take();
        let (action, now) = if matches!(action, "tick" | "tray" | "check") {
            if let Some((a, time)) = saved.as_ref() {
                (a.as_str(), *time)
            } else {
                if self.ui.is_none() && (reschedule || action != "tick") {
                    self.background
                        .schedule(&self.executable, now, &self.power)?;
                }
                return Ok(true);
            }
        } else {
            (action, now)
        };
        if self.ui.is_none() && !starts_window(action) {
            if reschedule {
                self.background
                    .schedule(&self.executable, now, &self.power)?;
            }
            return Ok(true);
        }
        self.serial += 1;
        let message = format!("{} {now} {action}", self.serial);
        if let Some(ui) = &mut self.ui {
            if starts_window(action) {
                unsafe {
                    AllowSetForegroundWindow(ui.process.id());
                }
            }
            ui.pipe.send(&message)?;
        } else {
            let pipe = Pipe::create(self.serial)?;
            // The first click travels with the child, without waiting for a polling cycle.
            let process = Command::new(&self.executable)
                .env("TIMETRACE_RESIDENT_PIPE", &pipe.name)
                .env("TIMETRACE_INITIAL", message)
                .spawn()?;
            unsafe {
                AllowSetForegroundWindow(process.id());
            }
            tray::schedule(None);
            self.ui = Some(Ui {
                process,
                pipe,
                retiring: false,
                plan: background::WindowPlan::default(),
            });
            tray::ticking(true);
        }
        Ok(true)
    }
}

fn run() -> Result<(), String> {
    let qa = env::var("TIMETRACE_QA").ok().filter(|v| {
        v.len() == 32
            && v.bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    });
    let class = format!(
        "TimeTrace.Resident.041.{}",
        qa.as_deref().unwrap_or("Prototype")
    );
    let folder = env::current_exe()
        .map_err(|e| e.to_string())?
        .with_file_name("win-unpacked");
    let initial = match env::args().nth(1).as_deref() {
        Some("--tray") => "tray",
        Some("--quick") => "quick",
        Some("--settings") => "settings",
        _ => "main",
    };
    let channel = qa
        .as_ref()
        .map(|id| format!("QA-{id}"))
        .unwrap_or_else(|| "Prototype041".into());
    let profile = PathBuf::from(env::var_os("LOCALAPPDATA").ok_or("找不到本地应用目录")?)
        .join(format!("TimeTrace-{channel}"));
    let mut host = Resident {
        background: background::Background::new(profile),
        power: background::Power::default(),
        executable: folder.join("TimeTrace.exe"),
        ui: None,
        serial: 0,
        reopen: None,
        quitting: false,
        pending_sync: false,
    };
    if !host.executable.is_file() {
        return Err("找不到界面程序，请保留完整的测试目录。".into());
    }
    tray::run(
        &class,
        &folder.join("resources/TimeTrace.ico"),
        initial,
        qa.is_some(),
        move |action| match host.action(action) {
            Ok(keep) => keep,
            Err(err) => {
                eprintln!("{err}");
                if action != "tick" && qa.is_none() {
                    report("暂时无法打开 FocusTrace 界面。");
                }
                true
            }
        },
    )
}

fn report(text: &str) {
    let message = text.encode_utf16().chain([0]).collect::<Vec<_>>();
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            message.as_ptr(),
            windows_sys::w!("FocusTrace"),
            MB_ICONERROR,
        );
    }
}

fn main() {
    if let Err(err) = run() {
        if env::var_os("TIMETRACE_QA").is_none() {
            report(&err);
        }
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn late_idle_cannot_close_reopened_window() {
        assert!(!idle_for("idle 10", 11));
        assert!(idle_for("idle 11", 11));
        assert!(!idle_for("idle 11 junk", 11));
    }
    #[test]
    fn only_wake_commands_spawn_a_process() {
        for a in ["quick -150 500 40 40", "main", "settings"] {
            assert!(starts_window(a));
        }
        for a in ["quit", "tick", "dismiss", "close-card", ""] {
            assert!(!starts_window(a));
        }
    }
}
