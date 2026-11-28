//! 全局热键：Raw Input 被动监听，只收按键、不拦截。
//!
//! 为什么不用 `RegisterHotKey`（`tauri-plugin-global-shortcut` 走的就是它）：它会把键独占，
//! 用户把某个功能设成 M 以后，别的程序里就打不出 M 了。而且按住和松开分不清——2026-11-27
//! 的实机日志里，按住 CapsLock 时每次「按下」后面都紧跟一次「松开」，同一秒里出现了 5 对，
//! 展开刚打开就收回了。
//!
//! 这里的做法：一条自己的线程上建个隐藏的消息窗口，`RegisterRawInputDevices` 注册键盘、
//! `RIDEV_INPUTSINK`，收 `WM_INPUT`——不是前台也能收到，按键照常交给游戏和其它程序。
//! 按下和松开都是真实事件；按住不放时系统重复发的「按下」按按住的集合去掉；修饰键状态由
//! 我们自己维护，不查 `GetAsyncKeyState`。
//!
//! 解析和匹配（[`parse`]、[`State::feed`]）是纯逻辑，不在 Windows 上也能测。
//!
//! 红线：只读按键事件，不发按键、不碰游戏进程。

use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};

use crate::log;

/// 界面交来的一条热键。
#[derive(Clone, Debug, Deserialize)]
pub struct Binding {
    pub action: String,
    pub accelerator: String,
    /// 按住才算（松开要收回），还是按一下开、再按一下关。缺省按切换。
    #[serde(default)]
    pub hold: bool,
}

/// 一条热键的结果。`ok` 是「认得出这个键」：Raw Input 不占键，不存在被别人占有这回事。
#[derive(Clone, Debug, Serialize)]
pub struct Status {
    pub action: String,
    pub accelerator: String,
    pub ok: bool,
    pub error: Option<String>,
}

/// 四个修饰键。
#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
pub struct Mods {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub win: bool,
}

impl Mods {
    // 这几个只在 Windows 的监听线程那条路上用到；别的系统上斑本用不着
    #[cfg_attr(not(windows), allow(dead_code))]
    fn add(self, other: Mods) -> Mods {
        Mods {
            ctrl: self.ctrl || other.ctrl,
            alt: self.alt || other.alt,
            shift: self.shift || other.shift,
            win: self.win || other.win,
        }
    }

    fn remove(self, other: Mods) -> Mods {
        Mods {
            ctrl: self.ctrl && !other.ctrl,
            alt: self.alt && !other.alt,
            shift: self.shift && !other.shift,
            win: self.win && !other.win,
        }
    }
}

/// 一个解析好的键：虚拟键码 + 要一起按住的修饰键。
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Key {
    pub vk: u16,
    pub mods: Mods,
}

/// 一个键属于哪个修饰键（不是修饰键就返回全 false）。
fn modifier_of(vk: u16) -> Mods {
    let one = |m: Mods| m;
    let none = Mods::default();
    match vk {
        // Shift / Ctrl / Alt 的左右键和通用键
        0x10 | 0xA0 | 0xA1 => one(Mods {
            shift: true,
            ..none
        }),
        0x11 | 0xA2 | 0xA3 => one(Mods { ctrl: true, ..none }),
        0x12 | 0xA4 | 0xA5 => one(Mods { alt: true, ..none }),
        0x5B | 0x5C => one(Mods { win: true, ..none }),
        _ => none,
    }
}

/// 界面报上来的 `KeyboardEvent.code` 换成虚拟键码。
///
/// 用 code 而不是字符：它在各种键盘布局下都指同一颗物理键，跟 Raw Input 给的
/// 扫描码对得上。大小写不敏感，手改过的偏好也认。
pub fn vk_of_code(code: &str) -> Option<u16> {
    let code = code.trim();
    let lower = code.to_ascii_lowercase();

    // 字母 KeyA…KeyZ
    if let Some(rest) = lower.strip_prefix("key") {
        if rest.len() == 1 {
            let c = rest.chars().next()?;
            if c.is_ascii_alphabetic() {
                return Some(c.to_ascii_uppercase() as u16);
            }
        }
    }
    // 主键盘数字 Digit0…Digit9
    if let Some(rest) = lower.strip_prefix("digit") {
        if rest.len() == 1 {
            let c = rest.chars().next()?;
            if c.is_ascii_digit() {
                return Some(c as u16);
            }
        }
    }
    // 小键盘 Numpad0…Numpad9 与几个运算符
    if let Some(rest) = lower.strip_prefix("numpad") {
        if rest.len() == 1 {
            let c = rest.chars().next()?;
            if c.is_ascii_digit() {
                return Some(0x60 + (c as u16 - '0' as u16));
            }
        }
        return match rest {
            "multiply" => Some(0x6A),
            "add" => Some(0x6B),
            "subtract" => Some(0x6D),
            "decimal" => Some(0x6E),
            "divide" => Some(0x6F),
            "enter" => Some(0x0D),
            "equal" => Some(0x92), // VK_NUMPADEQUALS（不常用，按下时系统给的是别的码也不报错）
            _ => None,
        };
    }
    // F1…F24
    if let Some(rest) = lower.strip_prefix('f') {
        if let Ok(n) = rest.parse::<u16>() {
            if (1..=24).contains(&n) {
                return Some(0x70 + n - 1);
            }
        }
    }

    Some(match lower.as_str() {
        "escape" | "esc" => 0x1B,
        "tab" => 0x09,
        "capslock" => 0x14,
        "space" => 0x20,
        "enter" => 0x0D,
        "backspace" => 0x08,
        "delete" => 0x2E,
        "insert" => 0x2D,
        "home" => 0x24,
        "end" => 0x23,
        "pageup" => 0x21,
        "pagedown" => 0x22,
        "arrowup" => 0x26,
        "arrowdown" => 0x28,
        "arrowleft" => 0x25,
        "arrowright" => 0x27,
        "numlock" => 0x90,
        "scrolllock" => 0x91,
        "pause" => 0x13,
        "printscreen" => 0x2C,
        "contextmenu" => 0x5D,
        "semicolon" => 0xBA,
        "equal" => 0xBB,
        "comma" => 0xBC,
        "minus" => 0xBD,
        "period" => 0xBE,
        "slash" => 0xBF,
        "backquote" => 0xC0,
        "bracketleft" => 0xDB,
        "backslash" => 0xDC,
        "bracketright" => 0xDD,
        "quote" => 0xDE,
        "intlbackslash" => 0xE2,
        "shiftleft" => 0xA0,
        "shiftright" => 0xA1,
        "controlleft" => 0xA2,
        "controlright" => 0xA3,
        "altleft" => 0xA4,
        "altright" => 0xA5,
        "metaleft" => 0x5B,
        "metaright" => 0x5C,
        _ => return None,
    })
}

/// 解析界面那种写法：`F6`、`CapsLock`、`Ctrl+KeyM`、`Shift+F7`。
pub fn parse(accelerator: &str) -> Result<Key, String> {
    let text = accelerator.trim();
    if text.is_empty() {
        return Err("没绑键".into());
    }
    let mut parts: Vec<&str> = text
        .split('+')
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .collect();
    let Some(code) = parts.pop() else {
        return Err("没绑键".into());
    };
    let mut mods = Mods::default();
    for p in parts {
        match p.to_ascii_lowercase().as_str() {
            "ctrl" | "control" => mods.ctrl = true,
            "alt" => mods.alt = true,
            "shift" => mods.shift = true,
            "super" | "meta" | "win" => mods.win = true,
            other => return Err(format!("认不出修饰键 {other}")),
        }
    }
    let vk = vk_of_code(code).ok_or_else(|| format!("认不出这个键 {code}"))?;
    // 把修饰键本身当热键（比如就用 ShiftLeft）：比的时候会把它自己从按住的修饰键里去掉
    let own = modifier_of(vk);
    Ok(Key {
        vk,
        mods: mods.remove(own),
    })
}

/// 监听器的状态：绑定、按住的键、修饰键状态。
#[derive(Default)]
pub struct State {
    bindings: Vec<(String, Key)>,
    held: HashSet<u16>,
    /// 按下时真的触发了的动作：松开只收这些，按下时修饰键不对就不算按下过。
    active: HashMap<u16, Vec<String>>,
    /// 要"按住"的动作名字：只有它们收松开，切换的按一下就够。
    holding: HashSet<String>,
    mods: Mods,
}

impl State {
    /// 换一套绑定，顺带换掉哪些动作要按住。
    pub fn set(&mut self, bindings: Vec<(String, Key)>, holding: HashSet<String>) {
        self.bindings = bindings;
        self.holding = holding;
        self.held.clear();
        self.active.clear();
        self.mods = Mods::default();
    }

    pub fn clear(&mut self) {
        self.set(Vec::new(), HashSet::new());
    }

    /// 送进一个按键事件，返回该触发的（动作, 是不是按下）。
    #[cfg_attr(not(windows), allow(dead_code))]
    pub fn feed(&mut self, vk: u16, down: bool) -> Vec<(String, bool)> {
        let own = modifier_of(vk);
        let mut out = Vec::new();
        if down {
            self.mods = self.mods.add(own);
            // 按住不放时系统会一直重复发「按下」：按住的集合里已经有它就不算第二次
            if !self.held.insert(vk) {
                return out;
            }
            // 比的时候把按下的这颗键自己从修饰键里去掉（它自己也能当热键）
            let held = self.mods.remove(own);
            for (action, key) in &self.bindings {
                if key.vk == vk && key.mods == held {
                    out.push((action.clone(), true));
                }
            }
            if !out.is_empty() {
                self.active
                    .insert(vk, out.iter().map(|(a, _)| a.clone()).collect());
            }
            return out;
        }
        // 没见过它的「按下」（比如热键是在启动之前按下的、或者按下时修饰键不对）就不算松开
        self.held.remove(&vk);
        self.mods = self.mods.remove(own);
        // 松开只收按下时真的触发过的动作：按下时按住的是 Ctrl+F6，"F6" 那条不该跟着收
        let Some(actions) = self.active.remove(&vk) else {
            return out;
        };
        // 也只看键本身：按下时按住的修饰键，松开时可能已经先放开了，
        // 要是松开也要求修饰键对上，"按住展开"就会卡在展开。
        // 切换的那几个不收松开：按一下开，松开不该又把它关掉。
        for action in actions {
            if self.holding.contains(&action) {
                out.push((action, false));
            }
        }
        out
    }
}

/// 全部绑定和它们的按键状态。
static STATE: OnceLock<Mutex<State>> = OnceLock::new();
/// 收到按键之后交给谁（外壳里接的是 `overlay::on_hotkey`）。
type Sink = Box<dyn Fn(&str, bool) + Send + Sync>;
static SINK: OnceLock<Sink> = OnceLock::new();

fn state() -> &'static Mutex<State> {
    STATE.get_or_init(|| Mutex::new(State::default()))
}

/// 启动监听。只启一次，重复调用没有副作用。
pub fn start(sink: impl Fn(&str, bool) + Send + Sync + 'static) {
    if SINK.set(Box::new(sink)).is_err() {
        return;
    }
    listener::spawn();
}

/// 重新绑定全部热键，返回每一条的结果（认不出的那条在设置里标红）。
pub fn apply(bindings: Vec<Binding>) -> Vec<Status> {
    let mut parsed = Vec::new();
    let mut out = Vec::new();
    let mut holding = HashSet::new();
    for b in bindings {
        let accelerator = b.accelerator.trim().to_string();
        if accelerator.is_empty() {
            continue;
        }
        match parse(&accelerator) {
            Ok(key) => {
                if b.hold {
                    holding.insert(b.action.clone());
                }
                // 每一条都记：哪个键、按住还是切换（实机上对日志用）
                log::info(format!(
                    "热键 {}={accelerator}（{}）",
                    b.action,
                    if b.hold { "按住" } else { "切换" }
                ));
                parsed.push((b.action.clone(), key));
                out.push(Status {
                    action: b.action,
                    accelerator,
                    ok: true,
                    error: None,
                });
            }
            Err(e) => {
                log::warn(format!("热键 {}={accelerator} 认不出：{e}", b.action));
                out.push(Status {
                    action: b.action,
                    accelerator,
                    ok: false,
                    error: Some(e),
                });
            }
        }
    }
    let bad = out.iter().filter(|s| !s.ok).count();
    log::info(format!(
        "热键：{} 条绑定（{} 条按住），{bad} 条认不出",
        parsed.len(),
        holding.len()
    ));
    lock().set(parsed, holding);
    out
}

/// 这个功能是不是"按住"（外壳据此决定松开时收不收）。
pub fn is_hold(action: &str) -> bool {
    lock().holding.contains(action)
}

/// 一条热键都不留（叠加层关掉时）。
pub fn clear() {
    lock().clear();
}

fn lock() -> std::sync::MutexGuard<'static, State> {
    state().lock().unwrap_or_else(|e| e.into_inner())
}

/// 收到一个按键：更新状态，把该触发的动作交给外面。
#[cfg_attr(not(windows), allow(dead_code))]
fn dispatch(vk: u16, down: bool) {
    let events = lock().feed(vk, down);
    if events.is_empty() {
        return;
    }
    if let Some(sink) = SINK.get() {
        for (action, pressed) in events {
            sink(&action, pressed);
        }
    }
}

#[cfg(windows)]
mod listener {
    use std::ptr;

    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Input::{
        GetRawInputData, RegisterRawInputDevices, RAWINPUT, RAWINPUTDEVICE, RAWINPUTHEADER,
        RIDEV_INPUTSINK, RID_INPUT, RIM_TYPEKEYBOARD,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, PeekMessageW,
        RegisterClassW, TranslateMessage, MSG, PM_NOREMOVE, RI_KEY_BREAK, WM_INPUT, WNDCLASSW,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
    };

    use crate::log;

    /// 收键盘的原始输入。
    const USAGE_PAGE_GENERIC: u16 = 0x01;
    const USAGE_KEYBOARD: u16 = 0x06;
    /// Raw Input 给的假键码（键盘缓冲区溢出时会出现），不当真。
    const VK_FAKE: u16 = 0xFF;

    pub fn spawn() {
        // 自己一条线程：消息循环归它，主线程只跑界面
        let spawned = std::thread::Builder::new()
            .name("otm-hotkey".into())
            .spawn(|| unsafe { run() });
        match spawned {
            Ok(_) => log::info("热键：Raw Input 监听线程起来了（只旁听，不占键）"),
            Err(e) => log::error(format!("热键：监听线程起不来 {e}")),
        }
    }

    unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
        if msg == WM_INPUT {
            read_raw(lp as *mut core::ffi::c_void);
            return 0;
        }
        DefWindowProcW(hwnd, msg, wp, lp)
    }

    /// 从一个 `WM_INPUT` 里取出按键，交给状态机。
    unsafe fn read_raw(hraw: *mut core::ffi::c_void) {
        let header = std::mem::size_of::<RAWINPUTHEADER>() as u32;
        let mut size = 0u32;
        GetRawInputData(hraw, RID_INPUT, ptr::null_mut(), &mut size, header);
        if size == 0 {
            return;
        }
        let mut buf = vec![0u8; size as usize];
        let got = GetRawInputData(
            hraw,
            RID_INPUT,
            buf.as_mut_ptr() as *mut core::ffi::c_void,
            &mut size,
            header,
        );
        if got == 0 || got == u32::MAX {
            return;
        }
        let input = &*(buf.as_ptr() as *const RAWINPUT);
        if input.header.dwType != RIM_TYPEKEYBOARD {
            return;
        }
        let kb = &input.data.keyboard;
        let vk = kb.VKey;
        if vk == 0 || vk == VK_FAKE {
            return;
        }
        let down = (kb.Flags as u32) & RI_KEY_BREAK == 0;
        super::dispatch(vk, down);
    }

    unsafe fn run() {
        let class: Vec<u16> = "otm-raw-keyboard\0".encode_utf16().collect();
        let instance = GetModuleHandleW(ptr::null());
        let wc = WNDCLASSW {
            style: 0,
            lpfnWndProc: Some(wndproc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: instance,
            hIcon: ptr::null_mut(),
            hCursor: ptr::null_mut(),
            hbrBackground: ptr::null_mut(),
            lpszMenuName: ptr::null(),
            lpszClassName: class.as_ptr(),
        };
        let atom = RegisterClassW(&wc);
        if atom == 0 {
            log::error("热键：窗口类注册不上，收不到按键");
            return;
        }
        // 先把这条线程的消息队列建出来：没建队列就注册，个别情况下 WM_INPUT 一条都不来
        let mut warm: MSG = std::mem::zeroed();
        PeekMessageW(&mut warm, ptr::null_mut(), 0, 0, PM_NOREMOVE);
        // 普通顶层窗口，不显示、不进任务栏、不抢焦点。
        // 不用消息专用窗口（HWND_MESSAGE）：它在部分系统上收不到 RIDEV_INPUTSINK 的 WM_INPUT。
        let hwnd = CreateWindowExW(
            WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            class.as_ptr(),
            class.as_ptr(),
            WS_POPUP,
            0,
            0,
            0,
            0,
            ptr::null_mut(),
            ptr::null_mut(),
            instance,
            ptr::null(),
        );
        if hwnd.is_null() {
            log::error("热键：隐藏窗口建不出来，收不到按键");
            return;
        }
        let device = RAWINPUTDEVICE {
            usUsagePage: USAGE_PAGE_GENERIC,
            usUsage: USAGE_KEYBOARD,
            dwFlags: RIDEV_INPUTSINK,
            hwndTarget: hwnd,
        };
        let ok = RegisterRawInputDevices(&device, 1, std::mem::size_of::<RAWINPUTDEVICE>() as u32);
        if ok == 0 {
            log::error("热键：RegisterRawInputDevices 失败，收不到按键");
            return;
        }
        log::info("热键：键盘原始输入已注册（RIDEV_INPUTSINK）");
        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}

#[cfg(not(windows))]
mod listener {
    use crate::log;

    /// 别的系统上不监听：外壳只在 Windows 上发。
    pub fn spawn() {
        log::info("热键：这个系统不监听全局热键（只有 Windows 上用 Raw Input）");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(text: &str) -> Key {
        parse(text).unwrap()
    }

    /// 一套绑定；`hold` 为真时这些动作都是"按住"（松开要收回）。
    fn bound(list: Vec<(&str, Key)>, hold: bool) -> State {
        let mut s = State::default();
        let pairs: Vec<(String, Key)> = list.into_iter().map(|(a, k)| (a.to_string(), k)).collect();
        let holding: HashSet<String> = if hold {
            pairs.iter().map(|(a, _)| a.clone()).collect()
        } else {
            HashSet::new()
        };
        s.set(pairs, holding);
        s
    }

    #[test]
    fn a_toggle_binding_ignores_the_release() {
        // "切换"的功能只收按下：按住不放再松开，不该又触发一次把它关掉
        let mut s = bound(vec![("show", key("F6"))], false);
        assert_eq!(s.feed(0x75, true), vec![("show".into(), true)]);
        assert!(s.feed(0x75, false).is_empty());
    }

    #[test]
    fn a_hold_binding_still_reports_the_release() {
        let mut s = bound(vec![("expand", key("CapsLock"))], true);
        assert_eq!(s.feed(0x14, true), vec![("expand".into(), true)]);
        assert_eq!(s.feed(0x14, false), vec![("expand".into(), false)]);
    }

    #[test]
    fn accelerators_from_the_settings_page_parse() {
        assert_eq!(
            key("F6"),
            Key {
                vk: 0x75,
                mods: Mods::default()
            }
        );
        assert_eq!(key("CapsLock").vk, 0x14);
        assert_eq!(key("KeyM").vk, 0x4D);
        assert_eq!(key("Digit1").vk, 0x31);
        assert_eq!(key("Numpad5").vk, 0x65);
        assert_eq!(key("F12").vk, 0x7B);
        // 界面把修饰键拼在前面；顺序和大小写都不挑
        assert_eq!(
            key("Ctrl+KeyM"),
            Key {
                vk: 0x4D,
                mods: Mods {
                    ctrl: true,
                    ..Mods::default()
                }
            }
        );
        assert_eq!(
            key("Shift+ctrl+KeyM").mods,
            Mods {
                ctrl: true,
                shift: true,
                ..Mods::default()
            }
        );
        assert_eq!(
            key("Super+Space").mods,
            Mods {
                win: true,
                ..Mods::default()
            }
        );
        // 认不出的键要说清楚，界面上那一行标红
        assert!(parse("FooBar").is_err());
        assert!(parse("").is_err());
        assert!(parse("Ctrl+").is_err());
    }

    #[test]
    fn modifiers_bound_on_their_own_ignore_themselves() {
        // 用 ShiftLeft 当热键：按下时按住的修饰键里得把它自己去掉，否则永远对不上
        let k = key("ShiftLeft");
        assert_eq!(k.vk, 0xA0);
        assert_eq!(k.mods, Mods::default());
    }

    #[test]
    fn press_and_release_are_distinct() {
        let mut s = bound(vec![("show", key("F6"))], true);
        assert_eq!(s.feed(0x75, true), vec![("show".into(), true)]);
        assert_eq!(s.feed(0x75, false), vec![("show".into(), false)]);
    }

    #[test]
    fn holding_a_key_counts_once() {
        // 按住 CapsLock：系统会一直重复发「按下」，只能算一次
        let mut s = bound(vec![("expand", key("CapsLock"))], true);
        assert_eq!(s.feed(0x14, true), vec![("expand".into(), true)]);
        for _ in 0..20 {
            assert!(s.feed(0x14, true).is_empty());
        }
        assert_eq!(s.feed(0x14, false), vec![("expand".into(), false)]);
        // 松开也要只算一次
        assert!(s.feed(0x14, false).is_empty());
    }

    #[test]
    fn a_release_without_a_press_is_ignored() {
        let mut s = bound(vec![("show", key("F6"))], true);
        assert!(s.feed(0x75, false).is_empty());
    }

    #[test]
    fn a_press_that_did_not_fire_does_not_fire_on_release() {
        let mut s = bound(vec![("expand", key("F6"))], true);
        s.feed(0xA2, true); // 按住 Ctrl
        assert!(s.feed(0x75, true).is_empty());
        // 松开 F6 也不该去收一次展开
        assert!(s.feed(0x75, false).is_empty());
    }

    #[test]
    fn modifiers_have_to_match_exactly() {
        let mut s = bound(vec![("show", key("F6"))], true);
        // 按住 Ctrl 再按 F6 不算按了 F6
        s.feed(0xA2, true);
        assert!(s.feed(0x75, true).is_empty());
        assert!(s.feed(0x75, false).is_empty());
        s.feed(0xA2, false);
        assert_eq!(s.feed(0x75, true), vec![("show".into(), true)]);
    }

    #[test]
    fn a_ctrl_binding_needs_ctrl_held() {
        let mut s = bound(vec![("detail", key("Ctrl+KeyM"))], true);
        assert!(s.feed(0x4D, true).is_empty());
        s.feed(0x4D, false);
        s.feed(0xA2, true);
        assert_eq!(s.feed(0x4D, true), vec![("detail".into(), true)]);
        // 修饰键先松开、再松开 M，"按住展开"这类也不会卡住
        s.feed(0xA2, false);
        assert_eq!(s.feed(0x4D, false), vec![("detail".into(), false)]);
        // 同一次按下只收一次松开
        assert!(s.feed(0x4D, false).is_empty());
    }

    #[test]
    fn release_still_fires_when_the_modifier_goes_first() {
        let mut s = bound(vec![("expand", key("Ctrl+CapsLock"))], true);
        s.feed(0xA2, true);
        assert_eq!(s.feed(0x14, true), vec![("expand".into(), true)]);
        // 先放开 Ctrl，再放开 CapsLock：展开必须能收回来
        s.feed(0xA2, false);
        assert_eq!(s.feed(0x14, false), vec![("expand".into(), false)]);
    }

    #[test]
    fn rebinding_forgets_what_was_held() {
        let mut s = bound(vec![("expand", key("CapsLock"))], true);
        s.feed(0x14, true);
        // 改键位之后旧的那次「松开」不该再触发什么
        let mut show = bound(vec![("show", key("F6"))], false);
        std::mem::swap(&mut s, &mut show);
        assert!(s.feed(0x14, false).is_empty());
        assert_eq!(s.feed(0x75, true), vec![("show".into(), true)]);
    }
}
