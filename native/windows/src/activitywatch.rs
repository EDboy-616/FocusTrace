//! 管理当前用户的官方 ActivityWatch。独立实例只请求正常关闭，联动实例绑定托盘寿命。
use std::{env, path::Path, ptr::null, thread, time::Duration};
use windows_sys::Win32::{
    Foundation::{CloseHandle, FILETIME, INVALID_HANDLE_VALUE},
    System::{
        Diagnostics::ToolHelp::*, Registry::*, RemoteDesktop::ProcessIdToSessionId,
        RestartManager::*, Threading::*,
    },
};

const KEY: windows_sys::core::PCWSTR = windows_sys::w!(
    "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{F226B8F4-3244-46E6-901D-0CE8035423E4}_is1"
);

fn registered() -> Option<String> {
    let mut buf = [0u16; 1024];
    let mut len = size_of_val(&buf) as u32;
    let rc = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            KEY,
            windows_sys::w!("InstallLocation"),
            RRF_RT_REG_SZ | RRF_SUBKEY_WOW6432KEY,
            std::ptr::null_mut(),
            buf.as_mut_ptr().cast(),
            &mut len,
        )
    };
    (rc == 0).then(|| decoded(&buf))
}

fn decoded(buf: &[u16]) -> String {
    String::from_utf16_lossy(&buf[..buf.iter().position(|&x| x == 0).unwrap_or(buf.len())])
}

fn session(pid: u32) -> Result<u32, ()> {
    let mut id = 0;
    (unsafe { ProcessIdToSessionId(pid, &mut id) } != 0)
        .then_some(id)
        .ok_or(())
}

// PID 和创建时间一起交给 Restart Manager，防止进程退出后 PID 被复用。
fn identify(pid: u32, expected: &Path) -> Result<RM_UNIQUE_PROCESS, ()> {
    let mut time = FILETIME::default();
    let mut end = FILETIME::default();
    let mut kernel = FILETIME::default();
    let mut user = FILETIME::default();
    let mut path = [0u16; 1024];
    let mut len = path.len() as u32;
    let valid = unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return Err(());
        }
        let ok = QueryFullProcessImageNameW(handle, 0, path.as_mut_ptr(), &mut len) != 0
            && GetProcessTimes(handle, &mut time, &mut end, &mut kernel, &mut user) != 0;
        CloseHandle(handle);
        ok
    };
    if !valid || !decoded(&path).eq_ignore_ascii_case(&expected.to_string_lossy()) {
        return Err(());
    }
    Ok(RM_UNIQUE_PROCESS {
        dwProcessId: pid,
        ProcessStartTime: time,
    })
}

fn running(dir: &Path) -> Result<Option<RM_UNIQUE_PROCESS>, ()> {
    let me = session(std::process::id())?;
    let mut target = None;
    let mut other = false;
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return Err(());
        }
        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut ok = Process32FirstW(snap, &mut entry);
        let mut pids = Vec::new();
        while ok != 0 {
            let name = decoded(&entry.szExeFile).to_ascii_lowercase();
            if matches!(
                name.as_str(),
                "aw-qt.exe"
                    | "aw-server.exe"
                    | "aw-server-rust.exe"
                    | "aw-watcher-window.exe"
                    | "aw-watcher-afk.exe"
                    | "activitywatch.exe"
                    | "activitywatch-tauri.exe"
            ) {
                pids.push((entry.th32ProcessID, name));
            }
            ok = Process32NextW(snap, &mut entry);
        }
        let complete = windows_sys::Win32::Foundation::GetLastError()
            == windows_sys::Win32::Foundation::ERROR_NO_MORE_FILES;
        CloseHandle(snap);
        if !complete {
            return Err(());
        }
        for (pid, name) in pids {
            if session(pid)? != me {
                continue;
            }
            if name == "aw-qt.exe" {
                if target.is_some() {
                    return Err(());
                }
                target = Some(identify(pid, &dir.join(name))?);
            } else {
                other = true;
            }
        }
    }
    if target.is_none() && other {
        return Err(());
    }
    Ok(target)
}

fn shutdown(target: RM_UNIQUE_PROCESS) -> bool {
    let mut key = [0u16; CCH_RM_SESSION_KEY as usize + 1];
    let mut handle = 0;
    unsafe {
        if RmStartSession(&mut handle, 0, key.as_mut_ptr()) != 0 {
            return false;
        }
        let ok = RmRegisterResources(handle, 0, null(), 1, &target, 0, null()) == 0
            && RmShutdown(handle, 0, None) == 0;
        RmEndSession(handle);
        ok
    }
}

// 0 已停止，1 运行中，2 未能安全确认或停止，3 未安装。
pub fn run(stop: bool) -> i32 {
    if env::var_os("TIMETRACE_QA").is_some() {
        return 2;
    }
    let Some(local) = env::var_os("LOCALAPPDATA") else {
        return 2;
    };
    let dir = Path::new(&local).join("Programs").join("ActivityWatch");
    let Some(location) = registered() else {
        return if matches!(running(&dir), Ok(None)) {
            3
        } else {
            2
        };
    };
    if !location
        .trim_end_matches('\\')
        .eq_ignore_ascii_case(&dir.to_string_lossy())
        || !dir.join("aw-qt.exe").is_file()
    {
        return 2;
    }
    match running(&dir) {
        Ok(None) => 0,
        Ok(Some(_)) if !stop => 1,
        Ok(Some(target)) if shutdown(target) => {
            for _ in 0..40 {
                if matches!(running(&dir), Ok(None)) {
                    return 0;
                }
                thread::sleep(Duration::from_millis(100));
            }
            2
        }
        _ => 2,
    }
}

// 只管理本次由 FocusTrace 创建的官方 --no-gui 实例，已有实例不加入。
// 在进程创建时绑定 Windows 作业，避免退出、崩溃或更新留下没有托盘入口的采集进程。
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use windows_sys::Win32::System::JobObjects::*;

pub struct Linked {
    _job: OwnedHandle,
    manager: OwnedHandle,
}

impl Linked {
    pub fn running(&self) -> bool {
        unsafe {
            WaitForSingleObject(self.manager.as_raw_handle(), 0)
                == windows_sys::Win32::Foundation::WAIT_TIMEOUT
        }
    }

    pub fn start() -> Option<Self> {
        if run(false) != 0 {
            return None;
        }
        let path =
            Path::new(&env::var_os("LOCALAPPDATA")?).join(r"Programs\ActivityWatch\aw-qt.exe");
        let exe: Vec<u16> = path.to_str()?.encode_utf16().chain([0]).collect();
        let mut cmd: Vec<u16> = format!("\"{}\" --no-gui", path.display())
            .encode_utf16()
            .chain([0])
            .collect();
        unsafe {
            let raw = CreateJobObjectW(null(), null());
            if raw.is_null() {
                return None;
            }
            let job = OwnedHandle::from_raw_handle(raw);
            let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if SetInformationJobObject(
                raw,
                JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                size_of_val(&limits) as u32,
            ) == 0
            {
                return None;
            }
            let mut bytes = 0;
            InitializeProcThreadAttributeList(std::ptr::null_mut(), 1, 0, &mut bytes);
            if bytes == 0 {
                return None;
            }
            let mut storage = vec![0usize; bytes.div_ceil(size_of::<usize>())];
            let list = storage.as_mut_ptr().cast();
            if InitializeProcThreadAttributeList(list, 1, 0, &mut bytes) == 0 {
                return None;
            }
            let mut si = STARTUPINFOEXW::default();
            si.StartupInfo.cb = size_of_val(&si) as u32;
            si.lpAttributeList = list;
            let mut child = PROCESS_INFORMATION::default();
            let launched = UpdateProcThreadAttribute(
                list,
                0,
                PROC_THREAD_ATTRIBUTE_JOB_LIST as usize,
                std::ptr::addr_of!(raw).cast(),
                size_of_val(&raw),
                std::ptr::null_mut(),
                null(),
            ) != 0
                && CreateProcessW(
                    exe.as_ptr(),
                    cmd.as_mut_ptr(),
                    null(),
                    null(),
                    0,
                    EXTENDED_STARTUPINFO_PRESENT,
                    null(),
                    null(),
                    &si.StartupInfo,
                    &mut child,
                ) != 0;
            DeleteProcThreadAttributeList(list);
            if !launched {
                return None;
            }
            CloseHandle(child.hThread);
            Some(Self {
                _job: job,
                manager: OwnedHandle::from_raw_handle(child.hProcess),
            })
        }
    }
}
