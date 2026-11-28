//! 显示器：有哪些屏、哪块是主屏、游戏在哪块屏上。
//!
//! 为什么需要它：2026-11-27 的实机日志里，用户有两块屏（主屏 DISPLAY2 逻辑 0..1707，
//! 副屏 DISPLAY1 逻辑 1707..3414、缩放 1.5），小地图窗口停在副屏右上角，展开也在副屏中间，
//! 而游戏开在主屏上——按了热键什么都看不见。
//!
//! 找游戏只看系统公开的窗口位置：`EnumWindows` 列出顶层窗口，按进程名
//! `EscapeFromTarkov.exe` 认，再 `MonitorFromWindow` 取它所在的显示器。不打开游戏进程、
//! 不读它的内存、不发消息进去。
//!
//! 坐标一律是**物理像素**：多屏缩放不一样时，逻辑坐标在屏幕之间对不上，物理像素没有歧义。
//! 每块屏带着自己的 `scale`（dpi / 96），由调用方把界面里的逻辑尺寸乘回去。

use serde::Serialize;

/// 一块显示器。
#[derive(Clone, Debug, PartialEq)]
pub struct Screen {
    /// 设备名，比如 `\\.\DISPLAY1`；记进 overlay.json，下次还认得是哪块。
    pub name: String,
    pub primary: bool,
    /// 可用区域（物理像素，不含任务栏）。
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    /// 这块屏的缩放（dpi / 96）。
    pub scale: f64,
}

impl Screen {
    /// 逻辑尺寸：界面里的 CSS 像素。
    pub fn logical(&self) -> (f64, f64) {
        (self.w as f64 / self.scale, self.h as f64 / self.scale)
    }

    /// 日志里的一行。
    pub fn describe(&self) -> String {
        format!(
            "{}（{}×{} @{},{} 缩放{:.2}{}）",
            self.name,
            self.w,
            self.h,
            self.x,
            self.y,
            self.scale,
            if self.primary { " 主屏" } else { "" }
        )
    }
}

/// 发给界面的屏幕清单（设置里选「哪块屏」用）。
#[derive(Serialize, Clone, Debug)]
pub struct ScreenInfo {
    pub name: String,
    pub primary: bool,
    /// 物理像素；设置里显示时除以 `scale` 换成逻辑尺寸。
    pub w: i32,
    pub h: i32,
    pub scale: f64,
}

impl From<&Screen> for ScreenInfo {
    fn from(s: &Screen) -> Self {
        ScreenInfo {
            name: s.name.clone(),
            primary: s.primary,
            w: s.w,
            h: s.h,
            scale: s.scale,
        }
    }
}

/// 拿不到任何显示器时的兜底，不至于算出 NaN 坐标。
pub fn fallback() -> Screen {
    Screen {
        name: "屏幕".into(),
        primary: true,
        x: 0,
        y: 0,
        w: 1920,
        h: 1080,
        scale: 1.0,
    }
}

#[cfg(windows)]
pub use imp::{by_name, of_game, of_point, of_window, primary, screens};

#[cfg(not(windows))]
pub use stub::{by_name, of_game, of_point, of_window, primary, screens};

/// 游戏窗口的类名（Unity 打包的游戏都用这个，单独认不算数）。
#[cfg_attr(not(windows), allow(dead_code))]
const GAME_CLASS: &str = "UnityWndClass";
/// 游戏窗口的标题，整串等于它才算（比较不分大小写）。
#[cfg_attr(not(windows), allow(dead_code))]
const GAME_TITLE: &str = "EscapeFromTarkov";

/// 标题是否就是游戏：整串相同，忽略大小写和首尾空白。
/// 别的带 tarkov 的窗口（浏览器看 tarkov.dev、Wiki）不算。
#[cfg_attr(not(windows), allow(dead_code))]
fn title_is_game(title: &str) -> bool {
    title.trim().eq_ignore_ascii_case(GAME_TITLE)
}

#[cfg(windows)]
mod imp {
    use std::ptr;

    use tauri::Window;
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, HDC, HMONITOR,
        MONITORINFO, MONITORINFOF_PRIMARY, MONITOR_DEFAULTTONEAREST,
    };
    use windows_sys::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetWindowTextW, IsWindowVisible,
    };

    use super::{fallback, title_is_game, Screen, GAME_CLASS, GAME_TITLE};

    unsafe extern "system" fn each_monitor(
        hmon: HMONITOR,
        _hdc: HDC,
        _clip: *mut RECT,
        data: LPARAM,
    ) -> BOOL {
        let out = &mut *(data as *mut Vec<HMONITOR>);
        out.push(hmon);
        1
    }

    fn info(hmon: HMONITOR) -> Option<Screen> {
        let mut mi: MONITORINFO = unsafe { std::mem::zeroed() };
        mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if unsafe { GetMonitorInfoW(hmon, &mut mi) } == 0 {
            return None;
        }
        let (mut dx, mut dy) = (96u32, 96u32);
        let hr = unsafe { GetDpiForMonitor(hmon, MDT_EFFECTIVE_DPI, &mut dx, &mut dy) };
        let scale = if hr < 0 || dx == 0 {
            1.0
        } else {
            dx as f64 / 96.0
        };
        let work = mi.rcWork;
        Some(Screen {
            // GetMonitorInfoW 不带设备名：用工作区左上角认这块屏，位置变了名字会变，
            // 但名字只用来"下次还认得"，认不出就按目标屏重新放
            name: format!("屏{}x{}", work.left, work.top),
            primary: mi.dwFlags & MONITORINFOF_PRIMARY != 0,
            x: work.left,
            y: work.top,
            w: work.right - work.left,
            h: work.bottom - work.top,
            scale,
        })
    }

    /// 全部显示器，按系统给的顺序。
    pub fn screens() -> Vec<Screen> {
        let mut list: Vec<HMONITOR> = Vec::new();
        unsafe {
            EnumDisplayMonitors(
                ptr::null_mut(),
                ptr::null(),
                Some(each_monitor),
                &mut list as *mut _ as LPARAM,
            );
        }
        list.into_iter().filter_map(info).collect()
    }

    pub fn primary() -> Option<Screen> {
        screens().into_iter().find(|s| s.primary)
    }

    pub fn by_name(name: &str) -> Option<Screen> {
        screens().into_iter().find(|s| s.name == name)
    }

    /// 这个点落在哪块屏上。
    pub fn of_point(x: i32, y: i32) -> Option<Screen> {
        let pt = windows_sys::Win32::Foundation::POINT { x, y };
        let hmon = unsafe { MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST) };
        if hmon.is_null() {
            return None;
        }
        info(hmon)
    }

    /// 这个窗口在哪块屏上。
    pub fn of_window(win: &Window) -> Option<Screen> {
        let hwnd: HWND = win.hwnd().ok()?.0 as HWND;
        let hmon = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
        if hmon.is_null() {
            return None;
        }
        info(hmon)
    }

    fn window_text(hwnd: HWND) -> String {
        let mut buf = [0u16; 512];
        let len = unsafe { GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
        if len <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize])
    }

    fn class_name(hwnd: HWND) -> String {
        let mut buf = [0u16; 256];
        let len = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
        if len <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize])
    }

    /// 认游戏只看窗口本身，不对游戏进程开句柄（红线：只读窗口信息）。
    /// 先要「类名 `UnityWndClass` 且标题正好是 `EscapeFromTarkov`」；
    /// 找不到再看标题：整串等于 `EscapeFromTarkov`（不分大小写），别的 Unity 游戏不算。
    struct Search {
        class_and_title: Option<HWND>,
        title_only: Option<HWND>,
    }

    unsafe extern "system" fn each_window(hwnd: HWND, data: LPARAM) -> BOOL {
        let found = &mut *(data as *mut Search);
        if found.class_and_title.is_some() {
            return 0;
        }
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        if !title_is_game(&window_text(hwnd)) {
            return 1;
        }
        if class_name(hwnd).eq_ignore_ascii_case(GAME_CLASS) {
            found.class_and_title = Some(hwnd);
            return 0;
        }
        if found.title_only.is_none() {
            found.title_only = Some(hwnd);
        }
        1
    }

    /// 游戏在哪块屏上，和这条结论是怎么来的（写进日志）。
    pub fn of_game() -> Option<(Screen, String)> {
        let mut found = Search {
            class_and_title: None,
            title_only: None,
        };
        unsafe {
            EnumWindows(Some(each_window), &mut found as *mut _ as LPARAM);
        }
        let (hwnd, how) = match (found.class_and_title, found.title_only) {
            (Some(h), _) => (
                h,
                format!("按窗口类名 {GAME_CLASS} 加标题 {GAME_TITLE} 找到游戏"),
            ),
            (None, Some(h)) => (h, format!("类名对不上，按窗口标题 {GAME_TITLE} 找到游戏")),
            (None, None) => return None,
        };
        let hmon = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
        if hmon.is_null() {
            return Some((fallback(), how));
        }
        Some((info(hmon)?, how))
    }
}

#[cfg(not(windows))]
mod stub {
    use tauri::Window;

    use super::{fallback, Screen};

    pub fn screens() -> Vec<Screen> {
        vec![fallback()]
    }

    pub fn primary() -> Option<Screen> {
        Some(fallback())
    }

    pub fn by_name(name: &str) -> Option<Screen> {
        screens().into_iter().find(|s| s.name == name)
    }

    pub fn of_point(_x: i32, _y: i32) -> Option<Screen> {
        None
    }

    pub fn of_window(_win: &Window) -> Option<Screen> {
        None
    }

    pub fn of_game() -> Option<(Screen, String)> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_game_title_counts() {
        assert!(title_is_game("EscapeFromTarkov"));
        assert!(title_is_game("escapefromtarkov"));
        assert!(title_is_game("  EscapeFromTarkov "));
        assert!(!title_is_game("Escape from Tarkov"));
        assert!(!title_is_game("tarkov.dev — 逃离塔科夫地图"));
        assert!(!title_is_game("Escape From Tarkov Wiki"));
        assert!(!title_is_game("UnityWndClass"));
        assert!(!title_is_game(""));
    }

    #[test]
    fn logical_size_follows_the_scale() {
        let s = Screen {
            name: "屏0x0".into(),
            primary: true,
            x: 0,
            y: 0,
            w: 2560,
            h: 1440,
            scale: 1.25,
        };
        assert_eq!(s.logical(), (2048.0, 1152.0));
        assert!(s.describe().contains("主屏"));
    }
}
