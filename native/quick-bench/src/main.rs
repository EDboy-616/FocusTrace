//! Single cold-start measurement. Never bundled with the desktop app.
use std::{
    env, fs,
    path::{Path, PathBuf},
    process,
    sync::mpsc,
    time::{Instant, SystemTime},
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    Win32::{
        Foundation::{HWND, RECT},
        System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize},
        UI::{HiDpi::*, WindowsAndMessaging::*},
    },
    core::{HSTRING, Interface, PCWSTR, PWSTR, w},
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

// No access to the rest of the repo, machine profiles or a real data source.
fn fixture() -> Result<PathBuf> {
    if env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_some() {
        return Err("WEBVIEW2_USER_DATA_FOLDER overrides QA profile isolation".into());
    }
    let id = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)?
        .as_nanos();
    let root = env::temp_dir().join(format!("TimeTrace-WV2-QA-{}-{id}", process::id()));
    fs::create_dir(&root)?;
    let site = root.join("site");
    fs::create_dir(&site)?;
    fs::create_dir(site.join("assets"))?;
    let html = include_str!("../../../design/quick.html").replace("<head>", r#"<head>
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'">
      <script src="bridge.js"></script>"#);
    fs::write(site.join("quick.html"), html)?;
    let demo = include_str!(concat!(env!("OUT_DIR"), "/summary.json"));
    fs::write(
        site.join("bridge.js"),
        format!("window.demoSummary={demo};\n{}", include_str!("bridge.js")),
    )?;
    fs::write(
        site.join("day.css"),
        include_bytes!("../../../design/day.css"),
    )?;
    fs::write(
        site.join("quick.css"),
        include_bytes!("../../../design/quick.css"),
    )?;
    fs::write(
        site.join("quick.js"),
        include_bytes!("../../../design/quick.js"),
    )?;
    fs::write(
        site.join("assets/sun.ico"),
        include_bytes!("../../../design/assets/sun.ico"),
    )?;
    Ok(root)
}

unsafe extern "system" fn timeout(_: HWND, _: u32, _: usize, _: u32) {
    unsafe { PostQuitMessage(1) }
}

fn controller(parent: HWND, root: &Path) -> Result<ICoreWebView2Controller> {
    let (tx, rx) = mpsc::channel();
    let options: ICoreWebView2EnvironmentOptions = CoreWebView2EnvironmentOptions::default().into();
    unsafe {
        options.SetAdditionalBrowserArguments(w!("--disable-background-networking"))?;
        CreateCoreWebView2EnvironmentWithOptions(
            PCWSTR::null(),
            &HSTRING::from(root.join("profile").as_os_str()),
            &options,
            &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |status, env| {
                let _ = tx.send(status.map(|_| env));
                Ok(())
            })),
        )?;
    }
    let env = wait_with_pump(rx)??.ok_or("No WebView2 environment")?;
    let (tx, rx) = mpsc::channel();
    unsafe {
        env.CreateCoreWebView2Controller(
            parent,
            &CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |status, view| {
                let _ = tx.send(status.map(|_| view));
                Ok(())
            })),
        )?;
    }
    Ok(wait_with_pump(rx)??.ok_or("No WebView2 controller")?)
}

fn measure(start: Instant, root: &Path) -> Result<()> {
    // Single STA with a 12s watchdog covering environment, controller and content.
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2)?;
        let dpi = GetDpiForSystem() as i32;
        let bounds = RECT {
            right: 336 * dpi / 96,
            bottom: 296 * dpi / 96,
            ..Default::default()
        };
        let parent = CreateWindowExW(
            WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
            w!("STATIC"),
            w!(""),
            WS_POPUP,
            30,
            30,
            bounds.right,
            bounds.bottom,
            None,
            None,
            None,
            None,
        )?;
        let timer = SetTimer(None, 0, 12000, Some(timeout));
        if timer == 0 {
            return Err("Could not set QA timeout".into());
        }
        let control = controller(parent, root)?;
        control.SetBounds(bounds)?;
        control.SetIsVisible(true)?;
        let view = control.CoreWebView2()?;
        view.cast::<ICoreWebView2_3>()?
            .SetVirtualHostNameToFolderMapping(
                w!("timetrace.invalid"),
                &HSTRING::from(root.join("site").as_os_str()),
                COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY,
            )?;
        let (tx, rx) = mpsc::channel();
        let mut token = 0;
        view.add_WebMessageReceived(
            &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                if let Some(args) = args {
                    let mut ptr = PWSTR::null();
                    args.TryGetWebMessageAsString(&mut ptr)?;
                    let msg = CoTaskMemPWSTR::from(ptr).to_string();
                    if msg == "show" {
                        let _ = ShowWindow(parent, SW_SHOWNOACTIVATE);
                    } else {
                        let _ = tx.send((msg, start.elapsed().as_millis()));
                    }
                }
                Ok(())
            })),
            &mut token,
        )?;
        view.Navigate(w!("https://timetrace.invalid/quick.html"))?;
        let result = wait_with_pump(rx);
        view.remove_WebMessageReceived(token)?;
        control.Close()?;
        KillTimer(None, timer)?;
        DestroyWindow(parent)?;
        let (msg, ms) = result?;
        if msg != "ready" {
            return Err(format!("Card not ready: {msg}").into());
        }
        println!("webview2_ready_ms={ms} dpi={dpi}");
    }
    Ok(())
}

fn main() -> Result<()> {
    let start = Instant::now();
    let root = fixture()?;
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
    }
    let result = measure(start, &root);
    unsafe { CoUninitialize() };
    result
}
