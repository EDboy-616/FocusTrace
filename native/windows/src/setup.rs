//! Single user offline installer. NSIS owns file replacement and uninstall registration.
//! Only the resident owns collection. No detached copy of aw-qt is started here.
use super::{CREATE_NO_WINDOW, activitywatch, prepare_profile, probe_service};
use std::{
    env, fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
    sync::mpsc::{self, Sender},
    thread,
};
use windows_sys::Win32::{Foundation::*, System::Threading::*};

mod window;
type Outcome = Result<(), String>;
enum Event {
    Stage(usize),
    Done(Outcome),
}

#[derive(Clone)]
struct Plan {
    local: PathBuf,
    upgrade: bool,
    existing: bool,
    silent: bool,
}

fn check_dir(path: &Path) -> Outcome {
    // Reject redirections before NSIS removes an older install.
    let mut parent = path;
    while !parent.try_exists().map_err(|_| "无法确认安装位置")? {
        parent = parent.parent().ok_or("安装位置不可用")?;
    }
    let target = fs::canonicalize(parent).map_err(|_| "无法确认安装位置")?;
    if !target.starts_with(r"\\?\C:\") || !target.is_dir() {
        return Err("仅支持在 C 盘安装，请检查用户目录或文件夹重定向。".into());
    }
    Ok(())
}

impl Plan {
    fn inspect(silent: bool, update: bool) -> Result<Self, String> {
        let local = PathBuf::from(env::var_os("LOCALAPPDATA").ok_or("未找到当前用户目录")?);
        if !local.starts_with(r"C:\") {
            return Err("HourInk 只能安装在 C 盘。".into());
        }
        for dir in [r"Programs\FocusTrace", "FocusTrace"] {
            check_dir(&local.join(dir))?;
        }
        if update {
            return Ok(Self {
                local,
                upgrade: true,
                existing: false,
                silent,
            });
        }
        check_dir(&local.join(r"Programs\ActivityWatch"))?;
        let upgrade = [
            r"FocusTrace\config\access.json",
            r"FocusTrace\config\tray.json",
            r"FocusTrace\data\events.db",
            r"TimeTrace\config\access.json",
            r"TimeTrace\config\tray.json",
            r"TimeTrace\data\events.db",
            r"TimeTrace-Prototype041\data\events.db",
        ]
        .iter()
        .any(|file| local.join(file).exists());
        let existing = activitywatch::run(false) != 3 || probe_service() == 0;
        Ok(Self {
            local,
            upgrade,
            existing,
            silent,
        })
    }
    fn dir(&self) -> PathBuf {
        self.local.join(r"Programs\FocusTrace")
    }
    fn worker(&self, action: &str) -> Result<String, String> {
        let ui = self.dir().join("win-unpacked");
        let output = Command::new(ui.join("HourInk.exe"))
            .creation_flags(CREATE_NO_WINDOW)
            .env("ELECTRON_RUN_AS_NODE", "1")
            .env_remove("AW_BASE")
            .arg(ui.join(r"resources\app.asar\workers\component.cjs"))
            .arg(action)
            .output()
            .map_err(|_| "无法启动本机组件检查。")?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            return Err(err
                .lines()
                .next()
                .unwrap_or("组件检查失败，请重试。")
                .chars()
                .take(100)
                .collect());
        }
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    }
    fn replace_files(&self) -> Outcome {
        let engine = env::current_exe()
            .map_err(|_| "没有找到安装程序")?
            .with_file_name("engine.exe");
        let status = Command::new(engine)
            .arg("/S")
            .arg("/currentuser")
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|_| "无法运行安装程序，请检查安装包。")?;
        if status.code() == Some(31) {
            return Err("无法创建快捷方式。请检查桌面和开始菜单的写入权限，然后重试。".into());
        }
        if !status.success() || !self.dir().join("HourInk.exe").is_file() {
            return Err("程序文件安装失败，请检查磁盘空间或文件占用。".into());
        }
        Ok(())
    }
    // An in-app update never onboards, repairs components or changes recording policy.
    fn update(&self) -> Outcome {
        if !(self.dir().join("HourInk.exe").is_file()
            || self.dir().join("FocusTrace.exe").is_file())
            || !self.local.join(r"FocusTrace\config\setup.json").is_file()
        {
            return Err("未找到已安装的 HourInk，请从发布页下载并手动安装。".into());
        }
        self.replace_files()?;
        self.open()
    }
    fn install(&self, from: usize, tx: &Sender<Event>) -> Outcome {
        let dir = self.dir();
        let exe = dir.join("HourInk.exe");
        let stage = |i| {
            let _ = tx.send(Event::Stage(i));
        };
        if from <= 1 {
            stage(1);
            self.replace_files()?;
        }
        if from <= 2 {
            stage(2);
            // The legacy importer needs an empty destination before preferences are written.
            prepare_profile(
                &dir.join(r"win-unpacked\HourInk.exe"),
                &self.local.join("FocusTrace"),
                &self.local.join("TimeTrace-Prototype041"),
            )?;
        }
        if from <= 3 {
            stage(3);
            let mode = if self.silent {
                "silent"
            } else if self.upgrade {
                "upgrade"
            } else {
                "install"
            };
            let result = self.worker(mode)?;
            if result == "inactive" {
                if self.silent {
                    return Ok(());
                }
                return self.open();
            }
            if result != "linked" && result != "existing" {
                return Err("无法确认本机记录状态。".into());
            }
        }
        stage(4);
        // The tray singleton prevents retry from creating a second manager.
        Command::new(&exe)
            .arg("--tray")
            .current_dir(&dir)
            .spawn()
            .map_err(|_| "启动托盘失败。")?;
        if self.worker("ready")? != "ready" {
            return Err("未能确认本机服务。".into());
        }
        self.open()
    }
    fn open(&self) -> Outcome {
        Command::new(self.dir().join("HourInk.exe"))
            .current_dir(self.dir())
            .spawn()
            .map(|_| ())
            .map_err(|_| "无法打开 HourInk。".into())
    }
    fn start(&self, from: usize, tx: Sender<Event>) {
        let plan = self.clone();
        thread::spawn(move || {
            let result = plan.install(from, &tx);
            let _ = tx.send(Event::Done(result));
        });
    }
}

pub fn run() -> i32 {
    let mode = env::args().nth(2);
    let silent = mode.as_deref() == Some("silent");
    let update = mode.as_deref() == Some("update");
    let lock = unsafe {
        CreateMutexW(
            std::ptr::null(),
            0,
            windows_sys::w!("Local\\FocusTrace.Installer"),
        )
    };
    if lock.is_null() || unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
        if !silent {
            super::report("另一个 HourInk 安装窗口已经打开。")
        }
        return 1618;
    }
    let result = Plan::inspect(silent, update).and_then(|plan| {
        if update {
            plan.update().map(|_| 0)
        } else if silent {
            plan.install(1, &mpsc::channel().0).map(|_| 0)
        } else {
            window::show(plan)
        }
    });
    unsafe {
        CloseHandle(lock);
    }
    match result {
        Ok(code) => code,
        Err(error) => {
            if !silent {
                super::report(&error)
            }
            1
        }
    }
}
