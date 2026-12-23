#![windows_subsystem = "windows"]
mod activitywatch;
mod background;
mod pipe;
mod setup;
mod tray;

use pipe::Pipe;
use std::{
    env, io,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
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
    initial: &'static str,
    executable: PathBuf,
    ui: Option<Ui>,
    background: background::Background,
    power: background::Power,
    serial: u64,
    reopen: Option<(String, u64)>,
    quitting: bool,
    pending_sync: bool,
    watch: Option<activitywatch::Linked>,
}

fn starts_window(action: &str) -> bool {
    matches!(
        action.split_whitespace().next(),
        Some("quick" | "main" | "settings" | "request-exit")
    )
}

// 静默启动不递增 serial，第一次从托盘打开主窗也可能是第 1 条消息。
// 以常驻实例的初始动作区分冷启动，回收并重建 Electron 不会重置序号。
fn launch_intro(initial: &str, serial: u64, action: &str) -> bool {
    initial == "main" && serial == 1 && action == "main"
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
        if action == "tray"
            && env::args().nth(1).as_deref() == Some("--tray")
            && self.background.can_follow()
            && self.watch.is_none()
            && activitywatch::run(false) == 0
            && probe_service() == 1
        {
            self.watch = activitywatch::Linked::start();
            tray::following(self.watch.is_some());
            if self.watch.is_some() {
                // Do not run a due sync while the newly launched server is still binding.
                // The installer opens the UI as soon as both watchers are ready.
                // A login without a window still needs a first background policy check.
                tray::schedule(Some(30000));
                return Ok(true);
            }
        }
        if action == "quit" {
            self.quitting = true;
        }
        let event = self.power.event(action);
        let action = if event.is_some() { "check" } else { action };
        if event == Some("suspend") {
            tray::schedule(None);
        }
        if self.watch.as_ref().is_some_and(|w| !w.running()) {
            self.watch = None;
            tray::following(false);
            if let Some(ui) = &mut self.ui {
                let _ = ui.pipe.send("watch-gone");
            }
        }
        // 联动模式关闭托盘无需再冷启动 Electron。沿用退出路径等待在途数据库任务。
        if action == "request-exit"
            && self.ui.is_none()
            && self.watch.is_some()
            && self.background.can_follow()
        {
            self.quitting = true;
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
                    if line == "watch-end" {
                        self.watch = None;
                        tray::following(false);
                        ui.pipe.send("watch-gone")?;
                        continue;
                    }
                    if line == "watch-start" {
                        if !ui.retiring
                            && !self.quitting
                            && self.watch.is_none()
                            && !self.power.sleeping
                            && self.background.can_follow()
                        {
                            self.watch = activitywatch::Linked::start();
                            tray::following(self.watch.is_some());
                        }
                        ui.pipe.send(if self.watch.is_some() {
                            "watch-ready"
                        } else {
                            "watch-failed"
                        })?;
                        continue;
                    }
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
                .env(
                    "TIMETRACE_LAUNCH_INTRO",
                    if launch_intro(self.initial, self.serial, action) {
                        "1"
                    } else {
                        "0"
                    },
                )
                .env(
                    "TIMETRACE_LINKED",
                    if self.watch.is_some() { "1" } else { "0" },
                )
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

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// 首次使用安装版时，用打包在应用里的 Node 运行时完成旧数据迁移和旧登录入口切换。
// 失败时不写入新数据目录，让用户仍可回退到旧版。
fn prepare_profile(ui: &Path, profile: &Path, legacy: &Path) -> Result<(), String> {
    if profile.join("config").join("setup.json").is_file() {
        return Ok(());
    }
    let install = ui
        .parent()
        .and_then(|folder| folder.parent())
        .map(|root| root.join("HourInk.exe"))
        .unwrap_or_default();
    let script = ui
        .with_file_name("resources")
        .join("app.asar/workers/setup.cjs");
    let out = Command::new(ui)
        .env("ELECTRON_RUN_AS_NODE", "1")
        .arg(&script)
        .arg("--profile")
        .arg(profile)
        .arg("--legacy")
        .arg(legacy)
        .arg("--install-exe")
        .arg(&install)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("无法启动首次准备：{e}"))?;
    if !out.status.success() {
        let detail = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if detail.is_empty() {
            "首次启动的数据准备未完成，旧数据保持不变。".into()
        } else {
            format!("首次启动的数据准备未完成，旧数据保持不变。\n{detail}")
        });
    }
    Ok(())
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
        Some("--tray" | "--updated") => "tray",
        Some("--quick") => "quick",
        Some("--settings") => "settings",
        _ => "main",
    };
    let local = PathBuf::from(env::var_os("LOCALAPPDATA").ok_or("找不到本地应用目录")?);
    // v0.7 安装版：数据在 %LOCALAPPDATA%\FocusTrace，偏好文件在 config\；QA 隔离库保持扁平。
    let (profile, config) = match &qa {
        Some(id) => {
            let dir = local.join(format!("TimeTrace-QA-{id}"));
            (dir.clone(), dir)
        }
        None => {
            let dir = local.join("FocusTrace");
            let config = dir.join("config");
            (dir, config)
        }
    };
    let mut host = Resident {
        initial,
        background: background::Background::new(profile.clone(), config),
        power: background::Power::default(),
        executable: folder.join("HourInk.exe"),
        ui: None,
        serial: 0,
        reopen: None,
        quitting: false,
        pending_sync: false,
        watch: None,
    };
    if !host.executable.is_file() {
        return Err("找不到界面程序，请重新安装 HourInk。".into());
    }
    let testing = qa.is_some();
    tray::run(
        &class,
        &folder.join("resources/HourInk.ico"),
        initial,
        testing,
        || {
            if testing {
                return Ok(());
            }
            prepare_profile(
                &folder.join("HourInk.exe"),
                &profile,
                &local.join("TimeTrace-Prototype041"),
            )
        },
        move |action| match host.action(action) {
            Ok(keep) => keep,
            Err(err) => {
                eprintln!("{err}");
                if action != "tick" && !testing {
                    report("暂时无法打开 HourInk 界面。");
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
            windows_sys::w!("HourInk"),
            MB_ICONERROR,
        );
    }
}

// 安装前只探测服务信息。0 可复用，1 本机无监听，2 状态不明。
fn probe_service() -> i32 {
    use std::io::{Read, Write};
    use std::net::{Ipv4Addr, SocketAddr, TcpStream};
    use std::time::Duration;
    // Windows 回环端口拒绝连接常需约两秒。超时本身仍不能作为未安装的证据。
    let timeout = Duration::from_millis(1500);
    let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, 5600));
    for api in [0, 1] {
        let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(3500)) {
            Ok(s) => s,
            Err(e) if api == 0 && e.kind() == io::ErrorKind::ConnectionRefused => return 1,
            _ => return 2,
        };
        let request = format!(
            "GET /api/{api}/info HTTP/1.0\r\nHost: 127.0.0.1:5600\r\nConnection: close\r\n\r\n"
        );
        let mut text = String::new();
        if stream.set_read_timeout(Some(timeout)).is_err()
            || stream.write_all(request.as_bytes()).is_err()
            || stream.take(16384).read_to_string(&mut text).is_err()
        {
            return 2;
        }
        if let Some((head, body)) = text.split_once("\r\n\r\n") {
            if head.split_whitespace().nth(1) == Some("404") {
                continue;
            }
            if head.split_whitespace().nth(1) == Some("200")
                && let Ok(data) = serde_json::from_str::<serde_json::Value>(body)
                && data["version"].is_string()
                && data["hostname"].is_string()
                && (data["testing"].is_boolean() || data["device_id"].is_string())
            {
                return 0;
            }
        }
        return 2;
    }
    2
}

fn main() {
    match env::args().nth(1).as_deref() {
        Some("--setup-window") => std::process::exit(setup::run()),
        Some("--activitywatch-state") => std::process::exit(activitywatch::run(false)),
        Some("--stop-activitywatch") => std::process::exit(activitywatch::run(true)),
        _ => {}
    }
    if env::args().nth(1).as_deref() == Some("--probe-service") {
        std::process::exit(probe_service());
    }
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
    fn only_the_initial_foreground_launch_plays_the_intro() {
        assert!(launch_intro("main", 1, "main"));
        assert!(!launch_intro("main", 2, "main"));
        for action in ["tray", "quick", "settings", "request-exit"] {
            assert!(!launch_intro(action, 1, "main"));
            assert!(!launch_intro("main", 1, action));
        }
    }
    #[test]
    fn late_idle_cannot_close_reopened_window() {
        assert!(!idle_for("idle 10", 11));
        assert!(idle_for("idle 11", 11));
        assert!(!idle_for("idle 11 junk", 11));
    }
    #[test]
    fn only_wake_commands_spawn_a_process() {
        for a in ["quick -150 500 40 40", "main", "settings", "request-exit"] {
            assert!(starts_window(a));
        }
        for a in ["quit", "tick", "dismiss", "close-card", ""] {
            assert!(!starts_window(a));
        }
    }
}
