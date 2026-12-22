//! Plain Win32 controls keep setup usable on an offline PC without a web runtime.
use super::{Event, Plan};
use std::{
    cell::RefCell,
    ptr::{null, null_mut},
    sync::mpsc,
};
use windows_sys::Win32::{
    Foundation::*,
    Graphics::{Dwm::DwmSetWindowAttribute, Gdi::*},
    System::{LibraryLoader::GetModuleHandleW, Registry::*},
    UI::{
        Controls::{DRAWITEMSTRUCT, ODS_FOCUS, ODS_SELECTED},
        HiDpi::*,
        Input::KeyboardAndMouse::*,
        WindowsAndMessaging::*,
    },
};
use windows_sys::w;

const ACTION: u32 = WM_APP + 7;
const WIDTH: i32 = 592;
const HEIGHT: i32 = 366;
const BUTTONS: [(usize, i32, i32, i32, i32); 3] = [
    (4, 20, 314, 108, 36),
    (2, 316, 314, 88, 36),
    (1, 414, 314, 146, 36),
];

#[derive(Default)]
struct View {
    dpi: i32,
    dark: bool,
    more: bool,
    upgrade: bool,
    existing: bool,
    step: usize,
    error: String,
    path: String,
}
thread_local! {static VIEW:RefCell<View>=RefCell::new(View::default());}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn color(rgb: u32) -> u32 {
    rgb.swap_bytes() >> 8
}
fn dark_mode() -> bool {
    let mut value = 1u32;
    let mut len = 4;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"),
            w!("AppsUseLightTheme"),
            RRF_RT_REG_DWORD,
            null_mut(),
            (&mut value as *mut u32).cast(),
            &mut len,
        );
    }
    value == 0
}

impl View {
    fn px(&self, v: i32) -> i32 {
        (v * self.dpi + 48) / 96
    }
    fn rect(&self, [x, y, w, h]: [i32; 4]) -> RECT {
        RECT {
            left: self.px(x),
            top: self.px(y),
            right: self.px(x + w),
            bottom: self.px(y + h),
        }
    }
    fn tint(&self, light: u32, dark: u32) -> u32 {
        if self.dark { dark } else { light }
    }
    fn ink(&self) -> u32 {
        self.tint(0x152429, 0xf1f4f8)
    }
    fn soft(&self) -> u32 {
        self.tint(0x465860, 0xc0cbd0)
    }
    fn surface(&self) -> u32 {
        self.tint(0xfdfefe, 0x22272a)
    }
    fn floor(&self) -> u32 {
        self.tint(0xf4f6f7, 0x1b2023)
    }
    fn brand(&self) -> u32 {
        self.tint(0x00776f, 0x61e2ce)
    }
    fn border(&self) -> u32 {
        self.tint(0xdce1e4, 0x42494e)
    }
    fn fill(&self, dc: HDC, area: [i32; 4], rgb: u32) {
        unsafe {
            let brush = CreateSolidBrush(color(rgb));
            FillRect(dc, &self.rect(area), brush);
            DeleteObject(brush);
        }
    }
    fn round(&self, dc: HDC, r: RECT, rgb: u32, line: u32) {
        unsafe {
            let brush = CreateSolidBrush(color(rgb));
            let pen = CreatePen(PS_SOLID, 1, color(line));
            let b = SelectObject(dc, brush);
            let p = SelectObject(dc, pen);
            RoundRect(
                dc,
                r.left,
                r.top,
                r.right,
                r.bottom,
                self.px(10),
                self.px(10),
            );
            SelectObject(dc, b);
            SelectObject(dc, p);
            DeleteObject(brush);
            DeleteObject(pen);
        }
    }
    fn text(&self, dc: HDC, area: [i32; 4], s: &str, size: i32, bold: bool, rgb: u32, align: u32) {
        let mut rect = self.rect(area);
        unsafe {
            let font = CreateFontW(
                -self.px(size),
                0,
                0,
                0,
                if bold { 600 } else { 400 },
                0,
                0,
                0,
                1,
                0,
                0,
                5,
                0,
                w!("Microsoft YaHei UI"),
            );
            let old = SelectObject(dc, font);
            SetTextColor(dc, color(rgb));
            SetBkMode(dc, TRANSPARENT as i32);
            DrawTextW(dc, wide(s).as_ptr(), -1, &mut rect, DT_NOPREFIX | align);
            SelectObject(dc, old);
            DeleteObject(font);
        }
    }
    fn busy(&self) -> bool {
        self.step != 0 && self.error.is_empty()
    }
    fn label(&self, id: usize) -> &str {
        match id {
            1 if !self.error.is_empty() => {
                if self.step == 4 {
                    "重试连接"
                } else {
                    "重试"
                }
            }
            1 if self.upgrade => "更新 FocusTrace",
            1 if self.existing => "同意并连接",
            1 => "同意并开始记录",
            2 if self.step != 0 => "关闭",
            2 => "取消",
            _ if self.more => "返回  ↑",
            _ => "安装详情  ↓",
        }
    }
    fn button(&self, d: &DRAWITEMSTRUCT) {
        let id = d.CtlID as usize;
        let dc = d.hDC;
        let (_, _, _, w, h) = BUTTONS.iter().find(|b| b.0 == id).unwrap();
        let (w, h) = (*w, *h);
        let pressed = d.itemState & ODS_SELECTED != 0;
        self.fill(dc, [0, 0, w, h], self.floor());
        if id <= 2 {
            let bg = if pressed {
                self.tint(0x356562, 0x4b746f)
            } else if id == 1 {
                self.brand()
            } else {
                self.surface()
            };
            self.round(dc, d.rcItem, bg, if id == 1 { bg } else { self.border() });
        }
        let fg = if pressed && id <= 2 {
            0xffffff
        } else if id == 1 {
            self.surface()
        } else if id == 4 {
            self.brand()
        } else {
            self.ink()
        };
        self.text(
            dc,
            [0, 0, w, h],
            self.label(id),
            14,
            id == 1,
            fg,
            DT_VCENTER | DT_SINGLELINE | DT_CENTER,
        );
        if d.itemState & ODS_FOCUS != 0 {
            unsafe {
                let mut r = d.rcItem;
                InflateRect(&mut r, -3, -3);
                DrawFocusRect(dc, &r);
            }
        }
    }
    fn draw(&self, dc: HDC) {
        self.fill(dc, [0, 0, WIDTH, HEIGHT], self.surface());
        self.fill(dc, [0, 0, WIDTH, 116], self.tint(0xeaf6f7, 0x193337));
        self.fill(dc, [0, 297, WIDTH, 1], self.border());
        self.fill(dc, [0, 298, WIDTH, 68], self.floor());
        // Layered waves and the product's own embedded mark.
        for i in 0..15 {
            let points: Vec<POINT> = (302..=WIDTH)
                .step_by(2)
                .map(|x| {
                    let t = (x - 302) as f64 / 280.;
                    let y = 60.
                        + (t * 11. + i as f64 * 0.10).sin() * (t * 32. + 4.)
                        + (i as f64 - 7.) * (t * 7.).sin();
                    POINT {
                        x: self.px(x),
                        y: self.px(y as i32),
                    }
                })
                .collect();
            unsafe {
                let pen = CreatePen(
                    PS_SOLID,
                    1,
                    color(if i % 3 == 0 {
                        self.tint(0x8ddace, 0x296366)
                    } else {
                        self.tint(0xbee4ec, 0x215055)
                    }),
                );
                let old = SelectObject(dc, pen);
                Polyline(dc, points.as_ptr(), points.len() as i32);
                SelectObject(dc, old);
                DeleteObject(pen);
            }
        }
        self.round(
            dc,
            self.rect([426, 22, 72, 72]),
            self.surface(),
            self.surface(),
        );
        unsafe {
            let icon = LoadImageW(
                GetModuleHandleW(null()),
                1usize as _,
                IMAGE_ICON,
                self.px(56),
                self.px(56),
                LR_SHARED,
            );
            DrawIconEx(
                dc,
                self.px(434),
                self.px(30),
                icon,
                self.px(56),
                self.px(56),
                0,
                null_mut(),
                DI_NORMAL,
            );
        }
        let title = if !self.error.is_empty() {
            "需要处理"
        } else if self.busy() {
            if self.upgrade {
                "正在更新 FocusTrace"
            } else {
                "正在安装 FocusTrace"
            }
        } else if self.upgrade {
            "更新 FocusTrace"
        } else {
            "安装 FocusTrace"
        };
        self.text(dc, [32, 26, 386, 42], title, 26, true, self.ink(), 0);
        self.text(
            dc,
            [33, 70, 375, 30],
            if self.upgrade {
                "保留本机记录和设置"
            } else {
                "安装到 C 盘  ·  仅限当前用户"
            },
            14,
            false,
            self.soft(),
            0,
        );
        if self.busy() {
            let stage = [
                "",
                "安装程序并创建快捷方式",
                "核对本机档案",
                "检查并准备活动记录组件",
                "连接并验证窗口和空闲记录",
            ][self.step];
            self.text(dc, [32, 154, 495, 33], stage, 16, true, self.ink(), 0);
            self.text(
                dc,
                [483, 154, 75, 30],
                &format!("{} / 4", self.step),
                14,
                false,
                self.soft(),
                DT_RIGHT,
            );
            self.fill(dc, [32, 197, 528, 5], self.border());
            self.fill(dc, [32, 197, self.step as i32 * 120, 5], self.brand());
            self.text(
                dc,
                [32, 222, 525, 30],
                "完成后自动打开总览。下次可从桌面启动，或在开始菜单搜索 Focus。",
                14,
                false,
                self.soft(),
                0,
            );
            return;
        }
        if self.more {
            self.text(
                dc,
                [32, 134, 526, 24],
                concat!(
                    "FocusTrace ",
                    env!("CARGO_PKG_VERSION"),
                    "   ·   Windows x64"
                ),
                15,
                true,
                self.ink(),
                0,
            );
            self.text(
                dc,
                [32, 166, 528, 41],
                &self.path,
                13,
                false,
                self.soft(),
                DT_WORDBREAK | DT_END_ELLIPSIS,
            );
            let desc = if self.existing {
                "复用兼容的 ActivityWatch，保留原有的登录设置。"
            } else {
                "必需组件    ActivityWatch 0.14.5   ·   官方经典版   ·   MPL 2.0"
            };
            self.text(dc, [32, 213, 528, 26], desc, 14, false, self.ink(), 0);
            self.text(
                dc,
                [32, 245, 528, 44],
                "开始菜单和桌面均会创建 FocusTrace 快捷方式。\n可在设置 → 启动中更改后台记录和关窗行为。",
                13,
                false,
                self.soft(),
                DT_WORDBREAK,
            );
            return;
        }
        if !self.error.is_empty() {
            self.text(
                dc,
                [32, 143, 530, 29],
                if self.step == 4 {
                    "暂时无法确认记录状态"
                } else {
                    "安装未完成"
                },
                16,
                true,
                self.ink(),
                0,
            );
            self.text(
                dc,
                [32, 182, 526, 103],
                &self.error,
                14,
                false,
                self.soft(),
                DT_WORDBREAK | DT_END_ELLIPSIS,
            );
            return;
        }
        let (lead, desc) = if self.upgrade {
            (
                "保留历史记录和读取权限",
                "自动补齐缺少的官方 ActivityWatch，保留暂停、授权和登录设置。未经授权不会启动记录。",
            )
        } else if self.existing {
            (
                "使用已有 ActivityWatch",
                "首次连接会读取最近 48 小时的前台应用、窗口标题和空闲记录并保存在本机。已独立运行的托盘图标会保留。",
            )
        } else {
            (
                "活动记录保存在本机",
                "将一并安装官方 ActivityWatch，用于记录前台应用、窗口标题和空闲状态。FocusTrace 会读取这些记录。",
            )
        };
        self.text(dc, [32, 139, 530, 26], lead, 16, true, self.ink(), 0);
        self.text(
            dc,
            [32, 171, 528, 45],
            desc,
            14,
            false,
            self.soft(),
            DT_WORDBREAK,
        );
        if self.upgrade {
            self.text(
                dc,
                [32, 229, 528, 44],
                "无需单独下载或安装组件。",
                14,
                false,
                self.brand(),
                0,
            );
        } else {
            self.text(
                dc,
                [32, 223, 528, 28],
                "同意后，登录 Windows 仅在后台记录，不启动 FocusTrace。",
                14,
                true,
                self.brand(),
                0,
            );
            self.text(
                dc,
                [32, 255, 528, 29],
                "关闭 FocusTrace 后仍会记录。可在设置 → 启动中停止。",
                13,
                false,
                self.soft(),
                0,
            );
        }
    }
}

fn update(hwnd: HWND) {
    VIEW.with_borrow(|v| unsafe {
        for (id, _, _, _, _) in BUTTONS {
            let button = GetDlgItem(hwnd, id as i32);
            let show = !v.busy();
            SetWindowTextW(button, wide(v.label(id)).as_ptr());
            ShowWindow(button, if show { SW_SHOWNA } else { SW_HIDE });
            InvalidateRect(button, null(), 0);
        }
        InvalidateRect(hwnd, null(), 0);
    });
}

unsafe extern "system" fn proc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    unsafe {
        match msg {
            WM_CLOSE => {
                PostMessageW(hwnd, ACTION, 2, 0);
                0
            }
            WM_COMMAND => {
                PostMessageW(hwnd, ACTION, wp & 65535, 0);
                0
            }
            WM_DRAWITEM => {
                VIEW.with_borrow(|v| v.button(&*(lp as *const DRAWITEMSTRUCT)));
                1
            }
            WM_PAINT => {
                let mut ps = PAINTSTRUCT::default();
                let dc = BeginPaint(hwnd, &mut ps);
                VIEW.with_borrow(|v| v.draw(dc));
                EndPaint(hwnd, &ps);
                0
            }
            _ => DefWindowProcW(hwnd, msg, wp, lp),
        }
    }
}

pub(super) fn show(plan: Plan) -> Result<i32, String> {
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_SYSTEM_AWARE);
        let inst = GetModuleHandleW(null());
        let class = w!("FocusTrace.Setup");
        let style = WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_CLIPCHILDREN;
        let wc = WNDCLASSW {
            lpfnWndProc: Some(proc),
            hInstance: inst,
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            hIcon: LoadIconW(inst, 1usize as _),
            lpszClassName: class,
            ..Default::default()
        };
        if RegisterClassW(&wc) == 0 {
            return Err("无法创建安装窗口".into());
        }
        let view = View {
            dpi: GetDpiForSystem() as i32,
            dark: dark_mode(),
            upgrade: plan.upgrade,
            existing: plan.existing,
            path: plan.dir().display().to_string(),
            ..Default::default()
        };
        let mut r = view.rect([0, 0, WIDTH, HEIGHT]);
        AdjustWindowRectExForDpi(&mut r, style, 0, 0, view.dpi as u32);
        let (w, h) = (r.right - r.left, r.bottom - r.top);
        let dark = i32::from(view.dark);
        VIEW.set(view);
        let hwnd = CreateWindowExW(
            0,
            class,
            w!("FocusTrace 安装程序"),
            style,
            (GetSystemMetrics(SM_CXSCREEN) - w) / 2,
            (GetSystemMetrics(SM_CYSCREEN) - h) / 2,
            w,
            h,
            null_mut(),
            null_mut(),
            inst,
            null(),
        );
        if hwnd.is_null() {
            return Err("无法打开安装窗口".into());
        }
        DwmSetWindowAttribute(hwnd, 20, (&dark as *const i32).cast(), 4);
        for (id, x, y, w, h) in BUTTONS {
            let r = VIEW.with_borrow(|v| v.rect([x, y, w, h]));
            CreateWindowExW(
                0,
                w!("BUTTON"),
                w!(""),
                WS_TABSTOP | WS_CHILD | BS_OWNERDRAW as u32,
                r.left,
                r.top,
                r.right - r.left,
                r.bottom - r.top,
                hwnd,
                id as _,
                inst,
                null(),
            );
        }
        update(hwnd);
        ShowWindow(hwnd, SW_SHOW);
        SetForegroundWindow(hwnd);
        SetFocus(GetDlgItem(hwnd, 1));
        let (tx, rx) = mpsc::channel();
        SetTimer(hwnd, 1, 100, None);
        let mut msg = MSG::default();
        let mut code = 1602;
        'pump: while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            if msg.message == WM_TIMER {
                while let Ok(e) = rx.try_recv() {
                    match e {
                        Event::Done(Ok(())) => {
                            code = 0;
                            break 'pump;
                        }
                        Event::Done(Err(error)) => {
                            code = 1;
                            VIEW.with_borrow_mut(|v| v.error = error);
                        }
                        Event::Stage(i) => VIEW.with_borrow_mut(|v| v.step = i),
                    }
                    update(hwnd);
                }
            } else if msg.message == ACTION {
                if VIEW.with_borrow(View::busy) {
                    continue;
                }
                match msg.wParam {
                    1 => {
                        let from = VIEW.with_borrow_mut(|v| {
                            v.error.clear();
                            v.more = false;
                            v.step = v.step.max(1);
                            v.step
                        });
                        plan.start(from, tx.clone());
                    }
                    2 => break,
                    4 => VIEW.with_borrow_mut(|v| v.more = !v.more),
                    _ => continue,
                }
                update(hwnd);
            } else if msg.message == WM_KEYDOWN && msg.wParam == VK_RETURN as usize {
                let id = GetDlgCtrlID(GetFocus()).max(1);
                PostMessageW(hwnd, ACTION, id as usize, 0);
            } else if IsDialogMessageW(hwnd, &msg) == 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
        DestroyWindow(hwnd);
        Ok(code)
    }
}
