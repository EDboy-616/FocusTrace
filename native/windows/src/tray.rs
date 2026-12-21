//! 每个测试目录使用一个隐藏的顶层窗口。窗口过程只入队，避免弹出菜单等嵌套消息循环重入应用。
use std::{
    cell::{Cell, RefCell},
    collections::VecDeque,
    ffi::OsStr,
    io,
    os::windows::ffi::OsStrExt,
    path::Path,
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::*,
    System::{LibraryLoader::GetModuleHandleW, Threading::*},
    UI::{HiDpi::*, Shell::*, WindowsAndMessaging::*},
};

const ICON: u32 = WM_APP + 39;
const LAUNCH: u32 = WM_APP + 40;
const QA: u32 = WM_APP + 41;
const TICK: usize = 1;
const RESTORE: usize = 2;
const DUE: usize = 3;

fn wide(text: impl AsRef<OsStr>) -> Vec<u16> {
    text.as_ref().encode_wide().chain([0]).collect()
}

struct Instance(HANDLE);

impl Drop for Instance {
    fn drop(&mut self) {
        // 取得互斥锁的线程负责释放。
        unsafe {
            ReleaseMutex(self.0);
            CloseHandle(self.0);
        }
    }
}

fn acquire(class: &str, initial: &str) -> Result<Option<Instance>, String> {
    let name = wide(format!(r"Local\{class}"));
    let class = wide(class);
    unsafe {
        let lock = CreateMutexW(null(), 0, name.as_ptr());
        if lock.is_null() {
            return Err(io::Error::last_os_error().to_string());
        }
        // 多次同时启动时，首个进程可能还未创建窗口。
        for _ in 0..100 {
            match WaitForSingleObject(lock, 0) {
                WAIT_OBJECT_0 | WAIT_ABANDONED => return Ok(Some(Instance(lock))),
                WAIT_TIMEOUT => {}
                _ => break,
            }
            if initial == "tray" {
                CloseHandle(lock);
                return Ok(None);
            }
            let hwnd = FindWindowW(class.as_ptr(), null());
            if !hwnd.is_null() {
                let mut pid = 0;
                GetWindowThreadProcessId(hwnd, &mut pid);
                AllowSetForegroundWindow(pid);
                let action = match initial {
                    "quick" => 1,
                    "settings" => 6,
                    _ => 7,
                };
                if PostMessageW(hwnd, LAUNCH, action, 0) != 0 {
                    CloseHandle(lock);
                    return Ok(None);
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        CloseHandle(lock);
    }
    Err("暂时无法唤醒已运行的 FocusTrace".into())
}

thread_local! {
    static WINDOW: Cell<HWND> = const { Cell::new(null_mut()) };
    static TASKBAR: Cell<u32> = const { Cell::new(0) };
    static EVENTS: RefCell<VecDeque<(u32, WPARAM, LPARAM)>> = const { RefCell::new(VecDeque::new()) };
    static TICKING: Cell<bool> = const { Cell::new(false) };
    static MENU: Cell<MenuState> = Cell::new(MenuState::default());
}

// No polling while idle. Recheck the policy on wake and on any power-source change.
pub fn schedule(delay: Option<u32>) {
    let hwnd = WINDOW.get();
    if hwnd.is_null() {
        return;
    }
    unsafe {
        KillTimer(hwnd, DUE);
        if let Some(ms) = delay {
            SetTimer(hwnd, DUE, ms.max(10), None);
        }
    }
}

pub fn ticking(on: bool) {
    let hwnd = WINDOW.get();
    if hwnd.is_null() || on == TICKING.get() {
        return;
    }
    unsafe {
        if on {
            TICKING.set(SetTimer(hwnd, TICK, 100, None) != 0);
        } else {
            KillTimer(hwnd, TICK);
            TICKING.set(false);
        }
    }
}

unsafe extern "system" fn procedure(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if matches!(
        msg,
        ICON | LAUNCH | QA | WM_CLOSE | WM_TIMER | WM_TIMECHANGE | WM_POWERBROADCAST
    ) || (msg != 0 && msg == TASKBAR.get())
    {
        if msg == ICON && l as u32 == WM_MOUSEMOVE {
            return 0;
        }
        // GetMessage 期间也可能收到同步消息。投递空消息，确保外层循环被唤醒。
        EVENTS.with_borrow_mut(|q| q.push_back((msg, w, l)));
        unsafe { PostMessageW(hwnd, WM_NULL, 0, 0) };
        return if msg == WM_POWERBROADCAST { 1 } else { 0 };
    }
    unsafe { DefWindowProcW(hwnd, msg, w, l) }
}

fn quick(hwnd: HWND) -> String {
    let id = NOTIFYICONIDENTIFIER {
        cbSize: size_of::<NOTIFYICONIDENTIFIER>() as u32,
        hWnd: hwnd,
        uID: 1,
        ..Default::default()
    };
    let mut rect = RECT::default();
    if unsafe { Shell_NotifyIconGetRect(&id, &mut rect) } >= 0 {
        let RECT {
            left,
            top,
            right,
            bottom,
        } = rect;
        if right > left && bottom > top {
            return format!("quick {left} {top} {} {}", right - left, bottom - top);
        }
    }
    "quick".into()
}

#[derive(Clone, Copy, Default)]
pub struct MenuState {
    pub local: bool,
    pub paused: bool,
    pub busy: bool,
}

pub fn menu_state(state: MenuState) {
    MENU.set(state);
}

fn sync_command(id: usize) -> Option<&'static str> {
    match id {
        16 => Some("tray-sync"),
        17 => Some("pause"),
        18 => Some("resume"),
        _ => None,
    }
}

thread_local! { static FOLLOWING: Cell<bool> = const { Cell::new(false) }; }

pub fn following(active: bool) {
    FOLLOWING.set(active);
    let hwnd = WINDOW.get();
    if hwnd.is_null() {
        return;
    }
    let mut info = NOTIFYICONDATAW {
        cbSize: size_of::<NOTIFYICONDATAW>() as u32,
        hWnd: hwnd,
        uID: 1,
        uFlags: NIF_TIP,
        ..Default::default()
    };
    let tip = wide(if active {
        "FocusTrace · ActivityWatch 随应用运行"
    } else {
        "FocusTrace · 单击看速览，双击打开"
    });
    info.szTip[..tip.len()].copy_from_slice(&tip);
    unsafe {
        Shell_NotifyIconW(NIM_MODIFY, &info);
    }
}

fn make_menu(state: MenuState) -> HMENU {
    unsafe {
        let menu = CreatePopupMenu();
        if menu.is_null() {
            return menu;
        }
        let enabled = |ok| if ok { MF_STRING } else { MF_STRING | MF_GRAYED };
        AppendMenuW(menu, MF_STRING, 7, wide("打开 FocusTrace").as_ptr());
        AppendMenuW(menu, MF_SEPARATOR, 0, null());
        let sync = if state.busy {
            "正在同步…"
        } else {
            "立即同步"
        };
        AppendMenuW(
            menu,
            enabled(state.local && !state.paused && !state.busy),
            16,
            wide(sync).as_ptr(),
        );
        let (id, text) = if state.paused {
            (18, "恢复同步")
        } else {
            (17, "暂停同步")
        };
        AppendMenuW(menu, enabled(state.local), id, wide(text).as_ptr());
        AppendMenuW(menu, MF_SEPARATOR, 0, null());
        AppendMenuW(menu, MF_STRING, 6, wide("设置").as_ptr());
        let label = if FOLLOWING.get() {
            "退出并停止记录"
        } else {
            "退出"
        };
        AppendMenuW(menu, MF_STRING, 5, wide(label).as_ptr());
        menu
    }
}

fn popup(hwnd: HWND) -> Option<&'static str> {
    unsafe {
        let menu = make_menu(MENU.get());
        if menu.is_null() {
            return None;
        }
        let mut point = POINT::default();
        GetCursorPos(&mut point);
        SetForegroundWindow(hwnd);
        let selected = TrackPopupMenu(
            menu,
            TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_NONOTIFY,
            point.x,
            point.y,
            0,
            hwnd,
            null(),
        );
        PostMessageW(hwnd, WM_NULL, 0, 0);
        DestroyMenu(menu);
        match selected {
            5 => Some("request-exit"),
            6 => Some("settings"),
            7 => Some("main"),
            id => sync_command(id as usize),
        }
    }
}

fn command(id: usize, qa: bool) -> Option<&'static str> {
    match id {
        1 => Some("quick"),
        6 => Some("settings"),
        7 => Some("main"),
        _ if !qa => None,
        2 => Some("main"),
        3 => Some("close-card"),
        4 => Some("close-main"),
        5 => Some("quit"),
        8 => Some("escape"),
        9 => Some("outside"),
        10 => Some("total"),
        11 => Some("app"),
        12 => Some("crash"),
        13 => Some("minimize"),
        14 => Some("sync-now"),
        15 => Some("background-on"),
        16..=18 => sync_command(id),
        19 => Some("qa-battery"),
        20 => Some("qa-ac"),
        21 => Some("qa-system"),
        _ => None,
    }
}

fn add_icon(icon: &NOTIFYICONDATAW) {
    // 登录时资源管理器可能稍晚就绪，托盘恢复后立即停止重试。
    unsafe {
        if Shell_NotifyIconW(NIM_ADD, icon) != 0 || Shell_NotifyIconW(NIM_MODIFY, icon) != 0 {
            KillTimer(icon.hWnd, RESTORE);
        } else {
            SetTimer(icon.hWnd, RESTORE, 2000, None);
        }
    }
}

// 双击时系统会再发送一次抬起消息，不能因此又弹出速览。
fn click(event: u32, suppress_up: &mut bool) -> Option<&'static str> {
    match event {
        WM_LBUTTONDOWN => {
            *suppress_up = false;
            None
        }
        WM_LBUTTONDBLCLK => {
            *suppress_up = true;
            Some("main")
        }
        WM_LBUTTONUP if !std::mem::take(suppress_up) => Some("quick"),
        WM_RBUTTONUP => Some("menu"),
        _ => None,
    }
}

fn pump(
    icon: &NOTIFYICONDATAW,
    qa: bool,
    mut handler: impl FnMut(&str) -> bool,
) -> Result<(), String> {
    let hwnd = icon.hWnd;
    let mut suppress_up = false;
    let mut message = MSG::default();
    loop {
        unsafe {
            match GetMessageW(&mut message, null_mut(), 0, 0) {
                -1 => return Err(io::Error::last_os_error().to_string()),
                0 => return Ok(()),
                _ => DispatchMessageW(&message),
            };
        }
        while let Some((msg, w, l)) = EVENTS.with_borrow_mut(|q| q.pop_front()) {
            let action = match msg {
                WM_CLOSE => Some("quit"),
                WM_TIMER if w == TICK && TICKING.get() => Some("tick"),
                WM_TIMER if w == DUE => {
                    schedule(None);
                    Some("check")
                }
                WM_TIMECHANGE => Some("clock"),
                WM_POWERBROADCAST => match w as u32 {
                    PBT_APMSUSPEND => Some("suspend"),
                    PBT_APMRESUMEAUTOMATIC | PBT_APMRESUMESUSPEND => Some("wake"),
                    PBT_APMPOWERSTATUSCHANGE => Some("source"),
                    _ => None,
                },
                WM_TIMER if w == RESTORE => {
                    add_icon(icon);
                    if FOLLOWING.get() {
                        following(true);
                    }
                    None
                }
                LAUNCH => command(w, false),
                QA if qa => command(w, true),
                ICON if w == 1 => click(l as u32, &mut suppress_up),
                m if m == TASKBAR.get() => {
                    add_icon(icon);
                    None
                }
                _ => None,
            };
            let keep_running = match action {
                Some("quick") if msg == ICON => handler(&quick(hwnd)),
                Some("menu") => handler("dismiss") && popup(hwnd).is_none_or(&mut handler),
                _ => action.is_none_or(&mut handler),
            };
            if !keep_running {
                return Ok(());
            }
        }
    }
}

pub fn run(
    class: &str,
    icon: &Path,
    initial: &str,
    qa: bool,
    prepare: impl FnOnce() -> Result<(), String>,
    mut handler: impl FnMut(&str) -> bool + 'static,
) -> Result<(), String> {
    let Some(_instance) = acquire(class, initial)? else {
        return Ok(());
    };
    let name = wide(class);
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        TASKBAR.set(RegisterWindowMessageW(wide("TaskbarCreated").as_ptr()));
        let wc = WNDCLASSW {
            lpfnWndProc: Some(procedure),
            hInstance: GetModuleHandleW(null()),
            lpszClassName: name.as_ptr(),
            ..Default::default()
        };
        if RegisterClassW(&wc) == 0 {
            return Err(io::Error::last_os_error().to_string());
        }
        // HWND_MESSAGE 收不到资源管理器重启时发出的 TaskbarCreated 广播。
        let hwnd = CreateWindowExW(
            WS_EX_TOOLWINDOW,
            name.as_ptr(),
            name.as_ptr(),
            WS_POPUP,
            0,
            0,
            0,
            0,
            null_mut(),
            null_mut(),
            wc.hInstance,
            null(),
        );
        if hwnd.is_null() {
            let error = io::Error::last_os_error();
            UnregisterClassW(name.as_ptr(), wc.hInstance);
            return Err(error.to_string());
        }
        let mut data = NOTIFYICONDATAW {
            cbSize: size_of::<NOTIFYICONDATAW>() as u32,
            hWnd: hwnd,
            uID: 1,
            uFlags: NIF_MESSAGE | NIF_ICON | NIF_TIP,
            uCallbackMessage: ICON,
            hIcon: LoadImageW(
                null_mut(),
                wide(icon).as_ptr(),
                IMAGE_ICON,
                GetSystemMetrics(SM_CXSMICON),
                GetSystemMetrics(SM_CYSMICON),
                LR_LOADFROMFILE,
            ),
            ..Default::default()
        };
        let result = if data.hIcon.is_null() {
            Err(io::Error::last_os_error().to_string())
        } else if let Err(error) = prepare() {
            // 只有单实例锁持有者可以迁移。其他启动请求会排入隐藏窗口的消息队列。
            DestroyIcon(data.hIcon);
            Err(error)
        } else {
            WINDOW.set(hwnd);
            let tip = wide("FocusTrace · 单击看速览，双击打开");
            data.szTip[..tip.len()].copy_from_slice(&tip);
            add_icon(&data);
            let result = if handler(initial) {
                pump(&data, qa, handler)
            } else {
                Ok(())
            };
            schedule(None);
            ticking(false);
            WINDOW.set(null_mut());
            KillTimer(hwnd, RESTORE);
            Shell_NotifyIconW(NIM_DELETE, &data);
            DestroyIcon(data.hIcon);
            result
        };
        DestroyWindow(hwnd);
        UnregisterClassW(name.as_ptr(), wc.hInstance);
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tray_identifies_collection_on_exit() {
        for (active, text) in [(true, "退出并停止记录"), (false, "退出")] {
            following(active);
            unsafe {
                let menu = make_menu(MenuState::default());
                let mut buf = [0u16; 40];
                let len = GetMenuStringW(menu, 5, buf.as_mut_ptr(), 40, MF_BYCOMMAND);
                DestroyMenu(menu);
                assert_eq!(String::from_utf16_lossy(&buf[..len as usize]), text);
            }
        }
    }

    #[test]
    fn double_click_suppresses_the_last_release_only() {
        let mut suppress = false;
        let actions: Vec<_> = [
            WM_LBUTTONDOWN,
            WM_LBUTTONUP,
            WM_LBUTTONDBLCLK,
            WM_LBUTTONUP,
            WM_LBUTTONDOWN,
            WM_LBUTTONUP,
            WM_RBUTTONUP,
        ]
        .into_iter()
        .filter_map(|msg| click(msg, &mut suppress))
        .collect();
        assert_eq!(actions, ["quick", "main", "quick", "menu"]);
    }

    #[test]
    fn secondary_launch_has_no_test_or_exit_privileges() {
        for id in 0..=21 {
            assert_eq!(command(id, false).is_some(), matches!(id, 1 | 6 | 7));
        }
        assert_eq!(command(1, true), Some("quick"));
        assert_eq!(command(2, true), Some("main"));
        assert_eq!(command(5, true), Some("quit"));
        assert_eq!(command(12, true), Some("crash"));
    }

    #[test]
    fn native_sync_menu_exposes_only_available_actions() {
        for (local, paused, busy) in [
            (false, false, false),
            (true, false, false),
            (true, true, false),
            (true, false, true),
        ] {
            let menu = make_menu(MenuState {
                local,
                paused,
                busy,
            });
            unsafe {
                assert!(!menu.is_null());
                assert_eq!(GetMenuItemCount(menu), 7);
                assert_eq!(GetMenuItemID(menu, 2), 16);
                assert_eq!(GetMenuItemID(menu, 3), if paused { 18 } else { 17 });
                for (pos, enabled, label) in [
                    (
                        2,
                        local && !busy && !paused,
                        if busy {
                            "正在同步…"
                        } else {
                            "立即同步"
                        },
                    ),
                    (
                        3,
                        local,
                        if paused {
                            "恢复同步"
                        } else {
                            "暂停同步"
                        },
                    ),
                ] {
                    let mut buf = [0u16; 40];
                    let len = GetMenuStringW(menu, pos, buf.as_mut_ptr(), 40, MF_BYPOSITION);
                    assert_eq!(String::from_utf16_lossy(&buf[..len as usize]), label);
                    assert_eq!(
                        GetMenuState(menu, pos, MF_BYPOSITION) & MF_GRAYED == 0,
                        enabled
                    );
                }
                DestroyMenu(menu);
            }
        }
    }
}
