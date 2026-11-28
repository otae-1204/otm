//! 叠加层：第二个窗口 `mini`、全局热键、展开与调整模式。
//!
//! 界面是同一个前端（`app/`），用 `?view=mini` 认出自己在叠加层里（见 `app/src/mini/`）。
//! 窗口本身的事放在外壳这边：置顶、透明、无边框、不在任务栏、不抢焦点、默认鼠标穿透，
//! 以及需要在游戏外面按的全局热键；界面只通过这里的命令改窗口。
//!
//! 位置和大小记在配置目录的 `overlay.json`，下次打开还在原地。多屏时默认跟着游戏所在的那块屏
//! （见 `screen.rs`）：小地图在那块屏上、展开也在这块屏中间，不然游戏在主屏、小地图在副屏，
//! 按了热键什么也看不见。
//!
//! 热键是 Raw Input 被动监听（见 `hotkey.rs`）：只旁听、不占键，按下和松开分得清。
//!
//! 红线：全局热键只收按键，不往游戏里发键；窗口只是画在地图上，不碰游戏进程。

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::{hotkey, log, screen, win};
use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

/// 叠加层窗口的 label，`app/src/overlay/bridge.ts` 里也认这个名字。
pub const MINI: &str = "mini";
/// 叠加层页面报过挂载没有：建窗之后几秒内该报，不报就是页面没加载出来。
static PAGE_MOUNTED: AtomicBool = AtomicBool::new(false);
/// 所有 WebView 共用的启动参数。
///
/// 实机上：小地图盖在游戏上面看得见，但游戏在前台时按热键画面一点没变。WebView2 会把
/// 被判成「被遮挡 / 在后台」的窗口暂停重绘和计时器，游戏全屏盖着它，它就冻在最后一帧。
/// 这几个开关把遮挡计算、后台计时器节流、渲染器后台化都关掉。
///
/// 两层注意：设了这项会盖掉 wry 默认的 `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection`，
/// 所以要一起带上；同一个进程里所有 WebView 共用一个 WebView2 环境，参数不一致第二个窗口建不出来，
/// 所以主窗口在 `tauri.conf.json` 的 `additionalBrowserArgs` 里写的必须是同一串（有单元测试盯着）。
pub const BROWSER_ARGS: &str = "--disable-features=CalculateNativeWinOcclusion,msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";

/// 等页面报挂载等多久。
const MOUNT_WAIT: std::time::Duration = std::time::Duration::from_secs(6);

/// 窗口状态变了就发这个事件，两个窗口都听。
pub const OVERLAY_EVENT: &str = "otm-overlay";
/// 界面自己处理的热键（预设轮换、详情卡片）走这个事件。
pub const HOTKEY_EVENT: &str = "otm-hotkey";

/// 详情卡片的高度由界面量了报上来（有照片和没照片差很多）；这是界面报过来之前用的那一档。
const CARD_H_FALLBACK: f64 = 304.0;
/// 小地图和详情卡片之间的空隙。
const CARD_GAP: f64 = 12.0;
/// 第一次打开时的边长。
const DEFAULT_SIZE: f64 = 320.0;
/// 设置里「大小」的范围。
const MIN_SIZE: f64 = 160.0;
const MAX_SIZE: f64 = 900.0;
/// 默认离屏幕边缘多远。
const EDGE: f64 = 28.0;
/// 展开时占显示器可用区域的比例。
const EXPAND_RATIO: f64 = 0.8;
/// 展开时的最大尺寸（和 design/mockups/v2-expand.png 一致）。
const EXPAND_MAX: (f64, f64) = (1320.0, 825.0);
/// 拖动时写配置文件的最小间隔，别每帧都写。
const SAVE_EVERY: Duration = Duration::from_millis(500);

/// 窗口的位置和大小（逻辑像素，跟界面里的 CSS 像素一致），**相对于它所在那块屏的左上角**。
///
/// 多屏缩放不一样时，绝对坐标和逻辑坐标对不上（副屏 1.5 倍时逻辑 1707 就是物理 2560），
/// 按屏算就永远对得上；也就记住了"在屏幕里的哪个位置"。
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// `overlay.json` 里存的东西：哪块屏上的哪个位置。
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Saved {
    /// 那块屏的名字；旧文件里没有这一项，按主屏算。
    #[serde(default)]
    screen: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

/// 展开前的样子：从哪来、在哪块屏上、原来是不是藏着的。
#[derive(Clone)]
struct ExpandedFrom {
    bounds: Bounds,
    screen: String,
    visible: bool,
}

/// 发给界面的窗口状态。
#[derive(Serialize, Clone)]
pub struct OverlayState {
    pub visible: bool,
    /// Windows 那边真实的可见性（`IsWindowVisible`）；别的系统跟 `visible` 一样。
    pub screen_visible: bool,
    /// 窗口样式的一行摘要，排错用。
    pub dump: String,
    /// 正展开着（按住展开的大地图）。
    pub expanded: bool,
    /// 调整模式：关了鼠标穿透，可以拖动改大小。
    pub adjust: bool,
    /// 没展开、没开详情卡片时的边长。
    pub w: f64,
    pub h: f64,
}

/// 设置里「屏幕」的默认值：跟着游戏所在的那块屏走。
pub const SCREEN_FOLLOW: &str = "game";

/// 叠加层自己记着的东西。
pub struct Overlay {
    /// 配置文件的路径。
    path: PathBuf,
    /// 没展开、没开详情卡片时的位置和大小，以及它在哪块屏上。
    bounds: Mutex<Option<Bounds>>,
    /// 位置是哪块屏上的（`screen::Screen::name`）。
    screen_name: Mutex<String>,
    /// 设置里选的屏：`SCREEN_FOLLOW` 跟着游戏，否则是某块屏的名字。
    screen_pref: Mutex<String>,
    /// 展开前的那一份；`Some` 表示正展开着。
    expanded_from: Mutex<Option<ExpandedFrom>>,
    adjust: AtomicBool,
    /// 卡片开没开（「想不想要」，展开的时候窗口不长卡片，但这里照样记着）。
    detail: AtomicBool,
    /// 卡片实际有多高，界面量的。
    card_h: Mutex<f64>,
    /// 上次写盘的时间。
    saved_at: Mutex<Option<Instant>>,
}

impl Overlay {
    pub fn new(path: PathBuf) -> Self {
        let saved = fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str::<Saved>(&text).ok())
            .filter(|b| b.w >= MIN_SIZE * 0.5 && b.h >= MIN_SIZE * 0.5);
        let (bounds, name) = match saved {
            Some(s) => (
                Some(Bounds {
                    x: s.x,
                    y: s.y,
                    w: s.w,
                    h: s.h,
                }),
                s.screen,
            ),
            None => (None, String::new()),
        };
        Self {
            path,
            bounds: Mutex::new(bounds),
            screen_name: Mutex::new(name),
            screen_pref: Mutex::new(SCREEN_FOLLOW.into()),
            expanded_from: Mutex::new(None),
            adjust: AtomicBool::new(false),
            detail: AtomicBool::new(false),
            card_h: Mutex::new(CARD_H_FALLBACK),
            saved_at: Mutex::new(None),
        }
    }

    fn lock_bounds(&self) -> std::sync::MutexGuard<'_, Option<Bounds>> {
        self.bounds.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn lock_screen_name(&self) -> std::sync::MutexGuard<'_, String> {
        self.screen_name.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn lock_screen_pref(&self) -> std::sync::MutexGuard<'_, String> {
        self.screen_pref.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// 位置记在哪块屏上（旧文件是空串）。
    fn screen_name(&self) -> String {
        self.lock_screen_name().clone()
    }

    /// 设置里选的屏。
    fn screen_pref(&self) -> String {
        self.lock_screen_pref().clone()
    }

    fn set_screen_pref(&self, name: &str) {
        *self.lock_screen_pref() = name.to_string();
    }

    /// 跟着游戏走吗。
    fn follow_game(&self) -> bool {
        self.screen_pref() == SCREEN_FOLLOW
    }

    fn lock_expanded(&self) -> std::sync::MutexGuard<'_, Option<ExpandedFrom>> {
        self.expanded_from.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn current(&self, fallback: Bounds) -> Bounds {
        self.lock_bounds().unwrap_or(fallback)
    }

    fn remember(&self, b: Bounds, screen: &str) {
        *self.lock_bounds() = Some(b);
        *self.lock_screen_name() = screen.to_string();
    }

    fn expanded(&self) -> bool {
        self.lock_expanded().is_some()
    }

    fn detail(&self) -> bool {
        self.detail.load(Ordering::Relaxed)
    }

    /// 卡片要多高（界面量过就用它量的）。
    fn card_h(&self) -> f64 {
        *self.card_h.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn set_card_h(&self, h: f64) {
        if h.is_finite() && h > 0.0 {
            *self.card_h.lock().unwrap_or_else(|e| e.into_inner()) = h;
        }
    }

    /// 窗口现在该不该多出一块放卡片：没展开、而且卡片开着。
    fn wants_card(&self) -> bool {
        self.detail() && !self.expanded()
    }

    /// 窗口总高度 = 小地图 + （要卡片时的空隙和卡片）。
    fn card_area(&self) -> f64 {
        if self.wants_card() {
            CARD_GAP + self.card_h()
        } else {
            0.0
        }
    }

    /// 写配置文件。`force` 之外的最多每 500ms 写一次：拖动时窗口事件很密。
    fn persist(&self, force: bool) {
        let mut at = self.saved_at.lock().unwrap_or_else(|e| e.into_inner());
        if !force && at.is_some_and(|t| t.elapsed() < SAVE_EVERY) {
            return;
        }
        *at = Some(Instant::now());
        let Some(b) = *self.lock_bounds() else { return };
        let saved = Saved {
            screen: self.screen_name(),
            x: b.x,
            y: b.y,
            w: b.w,
            h: b.h,
        };
        if let Some(dir) = self.path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string(&saved) {
            let _ = fs::write(&self.path, text);
        }
    }
}

// —— 命令（界面调的） ——

/// 打开或关掉叠加层。关掉时连窗口一起关，位置大小先记下来。
#[tauri::command]
/// 会建窗口，所以必须是 `async`：Tauri 的文档说 Windows 上同步命令里建窗口会卡住
/// WebView2（窗口建出来、页面一直不画，之后的 show/set_* 也不落）。其余动窗口的命令同理。
pub async fn overlay_set_enabled(
    enabled: bool,
    app: AppHandle,
) -> Result<Option<OverlayState>, String> {
    log::info(format!(
        "叠加层：界面要求{}",
        if enabled { "打开" } else { "关掉" }
    ));
    set_enabled(&app, enabled).map_err(|e| {
        log::error(format!("叠加层开不起来：{e}"));
        e.to_string()
    })?;
    // 打开以后把窗口此刻的样子交给界面，界面写一行日志——两边各记一次，对得出来
    Ok(enabled.then(|| snapshot(&app)))
}

/// 界面写日志（出错、挂载这种）。实机上只能靠它看界面那边出了什么事。
#[tauri::command]
pub fn overlay_log(message: String) {
    if message.trim().is_empty() {
        return;
    }
    if message.starts_with("叠加层窗口挂载") {
        PAGE_MOUNTED.store(true, Ordering::Relaxed);
    }
    log::info(format!("[界面] {message}"));
}

/// 调整模式：关掉鼠标穿透、允许拖动改大小，再按一次回到穿透。
#[tauri::command]
pub async fn overlay_set_adjust(on: bool, app: AppHandle) {
    set_adjust(&app, on);
}

fn set_adjust(app: &AppHandle, on: bool) {
    let overlay = app.state::<Overlay>();
    if overlay.adjust.load(Ordering::Relaxed) == on {
        return;
    }
    log::info(format!("调整模式：{}", if on { "进" } else { "出" }));
    if on && overlay.expanded() {
        collapse(app);
    }
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    overlay.adjust.store(on, Ordering::Relaxed);
    let _ = win.set_resizable(on);
    // 上面两个都会让 tao 重算窗口样式，穿透要重新按上
    restyle(app, !on);
    if on {
        ensure_shown(app, "调整模式显示");
    } else if let Some((b, s)) = bounds_of(&win, overlay.wants_card().then(|| overlay.card_h())) {
        // 拖动改过的位置大小从这里起算。拖出来的窗口不一定是正方形，
        // 边长按宽度算、高度跟着边长（小地图是方的，多出来的空会让它缩在一边）
        let size = clamp_size(b.w);
        overlay.remember(
            Bounds {
                w: size,
                h: size,
                ..b
            },
            &s.name,
        );
        if !overlay.expanded() {
            let h = size + overlay.card_area();
            ensure_size_on(app, &s, size, h, "调整模式退出");
        }
        overlay.persist(true);
    }
    log_rect(
        app,
        if on {
            "调整模式里"
        } else {
            "调整模式退出后"
        },
    );
    emit_state(app);
}

/// 详情卡片：窗口往下长出一块给它，收起时缩回去。
///
/// 卡片多高由界面量（有没有照片差一大截），`height` 就是界面上报的实际高度；
/// 展开的大地图铺满窗口，那时只记下开没开，不动窗口。
#[tauri::command]
pub async fn overlay_set_detail(open: bool, height: Option<f64>, app: AppHandle) {
    let overlay = app.state::<Overlay>();
    log::info(format!(
        "详情卡片：{}，高度 {}",
        if open { "开" } else { "关" },
        height
            .map(|h| format!("{h:.0}"))
            .unwrap_or_else(|| "没给".into())
    ));
    let old_card = overlay.card_h();
    let was = overlay.detail.swap(open, Ordering::Relaxed);
    if let Some(h) = height {
        overlay.set_card_h(h);
    }
    if overlay.expanded() {
        emit_state(&app);
        return;
    }
    let Some(win) = app.get_webview_window(MINI) else {
        emit_state(&app);
        return;
    };
    // 现在的高度（把卡片那段去掉）→ 想要的高度；位置还在同一块屏上
    let Some((b, s)) = bounds_of(&win, was.then_some(old_card)) else {
        return;
    };
    let now = b.h + if was { CARD_GAP + old_card } else { 0.0 };
    let want = b.h
        + if open {
            CARD_GAP + overlay.card_h()
        } else {
            0.0
        };
    if (want - now).abs() > 0.5 {
        ensure_size_on(&app, &s, b.w, want, "详情卡片");
    }
    log_rect(
        &app,
        if open {
            "卡片开了之后"
        } else {
            "卡片收了之后"
        },
    );
    emit_state(&app);
}

/// 设置里的「大小」：正方形边长。
#[tauri::command]
pub async fn overlay_set_size(size: f64, app: AppHandle) {
    let overlay = app.state::<Overlay>();
    let s = clamp_size(size);
    log::info(format!("小地图边长：{s:.0}"));
    let mut g = overlay.lock_bounds();
    if let Some(b) = *g {
        *g = Some(Bounds { w: s, h: s, ..b });
    }
    drop(g);
    overlay.persist(true);
    if overlay.expanded() {
        return;
    }
    if app.get_webview_window(MINI).is_some() {
        let target = current_screen(&overlay);
        let b = overlay.current(default_bounds(&target));
        let h = s + overlay.card_area();
        ensure_place_on(&app, &target, Bounds { w: s, h, ..b }, "设置里的边长");
        emit_state(&app);
    }
}

#[tauri::command]
pub fn overlay_state(app: AppHandle) -> OverlayState {
    snapshot(&app)
}

/// 重新绑定全部全局热键。返回每一条的结果：认不出的那个键在设置里标红。
///
/// 只更新绑定表，不占键：监听线程从启动起就在收按键（`hotkey.rs`）。
#[tauri::command]
pub async fn overlay_set_hotkeys(bindings: Vec<hotkey::Binding>) -> Vec<hotkey::Status> {
    log::info(format!("热键：界面交了 {} 条", bindings.len()));
    hotkey::apply(bindings)
}

/// 设置里选的屏：`game` 跟着游戏，否则是某块屏的名字。换了目标就把窗口挪过去。
#[tauri::command]
pub async fn overlay_set_screen(screen: String, app: AppHandle) {
    let overlay = app.state::<Overlay>();
    if overlay.screen_pref() == screen {
        return;
    }
    log::info(format!(
        "屏幕：设置改成 {}",
        if screen == SCREEN_FOLLOW {
            "跟随游戏".into()
        } else {
            screen.clone()
        }
    ));
    overlay.set_screen_pref(&screen);
    let target = target_screen(&app);
    move_to_screen(&app, &target, "按设置换屏");
}

/// 设置里「屏幕」的选项：列出显示器。
#[tauri::command]
pub fn overlay_screens() -> Vec<screen::ScreenInfo> {
    screen::screens()
        .iter()
        .map(screen::ScreenInfo::from)
        .collect()
}

/// 页面画完时调一次（见 `main.rs` 的 `on_page_load`）：mini 要确保真的在屏幕上。
/// 调 tao 的 `show()`，结果（成功/报错）写进日志。
/// 实机上这两个调用一直没落到窗口上，所以每次都要留下"它自己说成不成"的记录。
fn try_show(win: &tauri::WebviewWindow, why: &str) {
    match win.show() {
        Ok(()) => log::info(format!("{why}：show() 说自己成功了")),
        Err(e) => log::warn(format!("{why}：show() 报错 {e}")),
    }
}

/// 调 tao 的 `set_ignore_cursor_events()`，结果写进日志。
fn try_click_through(win: &tauri::WebviewWindow, on: bool, why: &str) {
    match win.set_ignore_cursor_events(on) {
        Ok(()) => log::info(format!(
            "{why}：set_ignore_cursor_events({on}) 说自己成功了"
        )),
        Err(e) => log::warn(format!("{why}：set_ignore_cursor_events({on}) 报错 {e}")),
    }
}

pub fn on_page_loaded(webview: &tauri::Webview) {
    if webview.label() != MINI {
        return;
    }
    let window = webview.window();
    log::info(format!("mini 页面画完：{}", win::describe(&window)));
    let app = window.app_handle().clone();
    // 页面加载事件本身跑在主线程上，动窗口的活挪进异步运行时再做（跟 async 命令同一条路）。
    // 这时把 Tauri 那两个调用再叫一遍，各自返回值都留下记录；读回不对才直设。
    tauri::async_runtime::spawn(async move {
        let adjust = app.state::<Overlay>().adjust.load(Ordering::Relaxed);
        if let Some(win) = app.get_webview_window(MINI) {
            try_click_through(&win, !adjust, "页面画完");
        }
        ensure_shown(&app, "页面画完");
        restyle(&app, !adjust);
    });
}

/// 窗口事件：主窗口关掉就跟着关叠加层（没有托盘，留着也没法再叫回来），
/// 小窗口移动、改大小时记下新的位置大小（展开时的那些不算）。
pub fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if window.label() != MINI {
        if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
            if let Some(mini) = window.app_handle().get_webview_window(MINI) {
                let _ = mini.close();
            }
        }
        return;
    }
    if !matches!(
        event,
        tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_)
    ) {
        return;
    }
    let app = window.app_handle();
    let overlay = app.state::<Overlay>();
    if overlay.expanded() {
        return;
    }
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    if let Some((b, s)) = bounds_of(&win, overlay.wants_card().then(|| overlay.card_h())) {
        overlay.remember(b, &s.name);
        overlay.persist(false);
    }
}

/// 退出前把位置大小写下来。
pub fn persist_on_exit(app: &AppHandle) {
    let overlay = app.state::<Overlay>();
    if let Some(win) = app.get_webview_window(MINI) {
        if let Some((b, s)) = bounds_of(&win, overlay.wants_card().then(|| overlay.card_h())) {
            overlay.remember(b, &s.name);
        }
    }
    overlay.persist(true);
}

// —— 内部 ——

fn set_enabled(app: &AppHandle, enabled: bool) -> tauri::Result<()> {
    let overlay = app.state::<Overlay>();
    if !enabled {
        if let Some(win) = app.get_webview_window(MINI) {
            if let Some((b, s)) = bounds_of(&win, overlay.wants_card().then(|| overlay.card_h())) {
                overlay.remember(b, &s.name);
            }
            overlay.persist(true);
            let _ = win.close();
        }
        hotkey::clear();
        *overlay.lock_expanded() = None;
        overlay.adjust.store(false, Ordering::Relaxed);
        overlay.detail.store(false, Ordering::Relaxed);
        emit_state(app);
        return Ok(());
    }
    if shell_window(app).is_some() {
        restyle(app, false);
        ensure_shown(app, "打开叠加层（窗口已在）");
        emit_state(app);
        return Ok(());
    }
    create(app)
}

fn create(app: &AppHandle) -> tauri::Result<()> {
    let overlay = app.state::<Overlay>();
    let target = target_screen_logged(app, "建 mini 窗口");
    // 记着的位置在别的屏上：按相对位置搬过来（两块屏尺寸可能不一样）
    let b = match screen::by_name(&overlay.screen_name()) {
        Some(old) if old.name != target.name => {
            let moved = fit_to_screen(overlay.current(default_bounds(&target)), &old, &target);
            log::info(format!(
                "上次的位置在 {} 上，按相对位置搬到 {}：{:.0}×{:.0} @({:.0},{:.0})",
                old.name, target.name, moved.w, moved.h, moved.x, moved.y
            ));
            moved
        }
        _ => overlay.current(default_bounds(&target)),
    };
    log::info(format!(
        "建 mini 窗口：{:.0}×{:.0} @ ({:.0},{:.0})（屏内逻辑像素）",
        b.w, b.h, b.x, b.y
    ));
    // 不靠 URL 区分窗口：mini 也加载 index.html，前端按窗口 label 认自己。
    // （浏览器里回归脚本还用 `?view=mini`，那是留给没有外壳的地方。）
    WebviewWindowBuilder::new(app, MINI, WebviewUrl::App("index.html".into()))
        .title("otm")
        .inner_size(b.w, b.h)
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        // 页面自己认窗口用这个，不靠 URL（实机上带查询串那个地址可疑地空白）
        .initialization_script("window.__OTM_VIEW = 'mini';")
        .additional_browser_args(BROWSER_ARGS)
        // 不抢焦点：点它、热键把它叫出来都不打断游戏
        .focused(false)
        .focusable(false)
        // 直接建成可见的：实机上"先藏着、命令里再 show()"这一步没有生效
        .visible(true)
        .shadow(false)
        .build()
        .map_err(|e| {
            log::error(format!("mini 窗口建不出来：{e}"));
            e
        })?;
    log::info("mini 窗口建好了");
    // 页面到底加载出来没有：几秒内没有来自页面的挂载报告，就记一条警告
    PAGE_MOUNTED.store(false, Ordering::Relaxed);
    let watchdog = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(MOUNT_WAIT);
        if PAGE_MOUNTED.load(Ordering::Relaxed) {
            return;
        }
        log::warn("mini 页面 6 秒没有报挂载：页面大概没加载出来（看上面有没有『页面画完了』）");
        if let Some(window) = shell_window(&watchdog) {
            log::info(format!("窗口现状：{}", win::describe(&window)));
        }
    });
    // 建好就落一份 overlay.json：这个文件在不在，也成了"窗口建出来没有"的证据
    overlay.remember(b, &target.name);
    overlay.persist(true);
    // 位置按目标屏的物理像素摆：建窗时给的是逻辑坐标，跨屏缩放不一样时对不上
    ensure_place_on(app, &target, b, "建窗");
    // 先让 Tauri 自己设一遍并读回，没生效才直设（见 restyle / ensure_shown）
    restyle(app, true);
    ensure_shown(app, "建窗");
    if let Some(window) = shell_window(app) {
        log::info(format!("窗口现状：{}", win::describe(&window)));
    }
    emit_state(app);
    Ok(())
}

/// 把窗口该有的样子再按一遍（任务栏、穿透）：**先走 Tauri 自己的 API**，
/// 再用 `win.rs` 读回 Windows 上的真实样式；只有读回来发现没生效，才直接对 HWND 设，
/// 并在日志里写明"Tauri 没生效、已改用直设"——这样日志本身就能回答 async 是不是真正的原因。
///
/// 凡是动过窗口样式（显示、改可缩放、页面画完）之后都要调用这里。
/// 拿到那个窗口本身（`Window`，不是 `WebviewWindow`）：Win32 那些样式在它身上。
fn shell_window(app: &AppHandle) -> Option<tauri::Window> {
    let wv = app.get_webview_window(MINI)?;
    let webview: &tauri::Webview = wv.as_ref();
    Some(webview.window())
}

fn restyle(app: &AppHandle, click_through: bool) {
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    let Some(window) = shell_window(app) else {
        return;
    };
    // 不进任务栏
    if let Err(e) = win.set_skip_taskbar(true) {
        log::warn(format!("set_skip_taskbar(true) 报错 {e}"));
    }
    if win::in_taskbar(&window) == Some(true) {
        log::warn("Tauri 的 set_skip_taskbar 没生效，已改用直设");
        log::info(win::hide_from_taskbar(&window));
    }
    // 鼠标穿透
    try_click_through(&win, click_through, "按样式");
    if let Some(real) = win::is_click_through(&window) {
        if real != click_through {
            log::warn("Tauri 的 set_ignore_cursor_events 没生效，已改用直设");
            log::info(win::click_through(&window, click_through));
        }
    }
    log::info(format!("窗口现状：{}", win::describe(&window)));
}

/// 让窗口真的在屏幕上：先 Tauri 的 `show()`，读回 `IsWindowVisible` 不算数才直设。
fn ensure_shown(app: &AppHandle, why: &str) {
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    try_show(&win, why);
    let Some(window) = shell_window(app) else {
        return;
    };
    if win::is_visible(&window) == Some(true) {
        return;
    }
    log::warn(format!("{why}：Tauri 的 show() 没生效，已改用直设"));
    log::info(win::force_show(&window));
}

/// 挪位置、改大小（**物理像素**）：先 Tauri 的 `set_position`/`set_size`，读回矩形对不上才直设。
///
/// 一律用物理像素：两条屏的缩放不一样时，逻辑坐标在屏幕之间对不上，
/// 而 `PhysicalPosition` 就是 `SetWindowPos` 要的那两个数，没有换算歧义。
fn ensure_place(app: &AppHandle, x: i32, y: i32, w: i32, h: i32, why: &str) {
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    if let Err(e) = win.set_position(PhysicalPosition::new(x, y)) {
        log::warn(format!("{why}：set_position 报错 {e}"));
    }
    if let Err(e) = win.set_size(PhysicalSize::new(w, h)) {
        log::warn(format!("{why}：set_size 报错 {e}"));
    }
    let Some(window) = shell_window(app) else {
        return;
    };
    if win::fits(&window, x, y, w, h) == Some(true) {
        return;
    }
    log::warn(format!(
        "{why}：Tauri 的 set_position/set_size 没生效，已改用直设"
    ));
    log::info(win::place(&window, x, y, w, h));
}

/// 只改大小（**物理像素**），同样先 Tauri 再读回。
fn ensure_size(app: &AppHandle, w: i32, h: i32, why: &str) {
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    if let Err(e) = win.set_size(PhysicalSize::new(w, h)) {
        log::warn(format!("{why}：set_size 报错 {e}"));
    }
    let Some(window) = shell_window(app) else {
        return;
    };
    // 只比大小，位置不归这里管
    if win::fits_size(&window, w, h) == Some(true) {
        return;
    }
    log::warn(format!("{why}：Tauri 的 set_size 没生效，已改用直设"));
    log::info(win::size(&window, w, h));
}

/// 屏内逻辑矩形 → 物理像素矩形。
fn to_physical(s: &screen::Screen, b: Bounds) -> (i32, i32, i32, i32) {
    (
        s.x + (b.x * s.scale).round() as i32,
        s.y + (b.y * s.scale).round() as i32,
        (b.w * s.scale).round() as i32,
        (b.h * s.scale).round() as i32,
    )
}

/// 把窗口摆到某块屏上的某个位置（逻辑坐标按那块屏的缩放换）。
fn ensure_place_on(app: &AppHandle, s: &screen::Screen, b: Bounds, why: &str) {
    let (x, y, w, h) = to_physical(s, b);
    log::info(format!(
        "{why}：{} 上 {:.0},{:.0} {:.0}×{:.0}（物理 {x},{y} {w}×{h}）",
        s.name, b.x, b.y, b.w, b.h
    ));
    ensure_place(app, x, y, w, h, why);
}

/// 只改大小（逻辑尺寸，按那块屏的缩放换）。
fn ensure_size_on(app: &AppHandle, s: &screen::Screen, w: f64, h: f64, why: &str) {
    ensure_size(
        app,
        (w * s.scale).round() as i32,
        (h * s.scale).round() as i32,
        why,
    );
}

/// 让窗口真的藏起来，同样先 Tauri 再读回。
fn ensure_hidden(app: &AppHandle, why: &str) {
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    if let Err(e) = win.hide() {
        log::warn(format!("{why}：hide() 报错 {e}"));
    }
    let Some(window) = shell_window(app) else {
        return;
    };
    if win::is_visible(&window) == Some(false) {
        return;
    }
    log::warn(format!("{why}：Tauri 的 hide() 没生效，已改用直设"));
    log::info(win::hide(&window));
}

/// 每次动完窗口留一行真实样子：`IsWindowVisible`、exstyle、矩形，都从 HWND 读回。
/// 实机上「窗口说自己显示成功了，可游戏画面上看不见」，只有这一行能分出来。
fn log_rect(app: &AppHandle, why: &str) {
    match shell_window(app) {
        Some(window) => log::info(format!("{why}：{}", win::describe(&window))),
        None => log::warn(format!("{why}：mini 窗口不在，读不到窗口状态")),
    }
}

fn toggle_visible(app: &AppHandle) {
    let Some(win) = app.get_webview_window(MINI) else {
        log::warn("按了显示/隐藏，但 mini 窗口不在");
        return;
    };
    let visible = win.is_visible().unwrap_or(false);
    log::info(format!("显示/隐藏：{}", if visible { "藏" } else { "露" }));
    if visible {
        ensure_hidden(app, "显示/隐藏");
    } else {
        ensure_shown(app, "显示/隐藏");
    }
    let adjust = app.state::<Overlay>().adjust.load(Ordering::Relaxed);
    restyle(app, !adjust);
    emit_state(app);
}

/// 直接露出来 / 藏起来（"按住显示"用：按下露、松开藏）。
fn set_visible(app: &AppHandle, show: bool, why: &str) {
    let Some(win) = app.get_webview_window(MINI) else {
        log::warn(format!("{why}：mini 窗口不在"));
        return;
    };
    if win.is_visible().unwrap_or(false) == show {
        return;
    }
    log::info(format!("{why}：{}", if show { "露" } else { "藏" }));
    if show {
        ensure_shown(app, why);
    } else {
        ensure_hidden(app, why);
    }
    let adjust = app.state::<Overlay>().adjust.load(Ordering::Relaxed);
    restyle(app, !adjust);
    emit_state(app);
}

fn expand(app: &AppHandle) {
    let overlay = app.state::<Overlay>();
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    if overlay.expanded() {
        return;
    }
    log::info("按住展开");
    // 大图展开在**游戏所在那块屏**的中间：游戏在主屏、小地图在副屏时，
    // 按住了却看不见，是 2026-11-27 实机日志里那件事
    let target = target_screen_logged(app, "按住展开");
    let (from, from_screen) = match bounds_of(&win, overlay.wants_card().then(|| overlay.card_h()))
    {
        Some((b, s)) => (b, s.name),
        None => (
            overlay.current(default_bounds(&target)),
            target.name.clone(),
        ),
    };
    // 原来藏着的话，松开以后还得藏回去
    let visible = win.is_visible().unwrap_or(true);
    *overlay.lock_expanded() = Some(ExpandedFrom {
        bounds: from,
        screen: from_screen,
        visible,
    });

    let (sw, sh) = target.logical();
    let w = (sw * EXPAND_RATIO).min(EXPAND_MAX.0).max(MIN_SIZE);
    let h = (w * EXPAND_MAX.1 / EXPAND_MAX.0).min(sh * EXPAND_RATIO);
    let b = Bounds {
        x: (sw - w) / 2.0,
        y: (sh - h) / 2.0,
        w,
        h,
    };
    ensure_place_on(app, &target, b, "按住展开");
    ensure_shown(app, "按住展开");
    log_rect(app, "按住展开之后");
    emit_state(app);
}

fn collapse(app: &AppHandle) {
    let overlay = app.state::<Overlay>();
    let Some(from) = overlay.lock_expanded().take() else {
        return;
    };
    log::info(format!(
        "松开收回：{}×{}，原来{}",
        from.bounds.w,
        from.bounds.h,
        if from.visible {
            "在屏幕上"
        } else {
            "是藏着的"
        }
    ));
    if app.get_webview_window(MINI).is_some() {
        // 收回到原来那块屏上的原位置（两块屏尺寸不同也不跑偏）
        let back = screen::by_name(&from.screen).unwrap_or_else(|| target_screen(app));
        let h = from.bounds.h + overlay.card_area();
        ensure_place_on(app, &back, Bounds { h, ..from.bounds }, "松开收回");
        if !from.visible {
            ensure_hidden(app, "松开收回");
        }
        log_rect(app, "松开收回之后");
    }
    emit_state(app);
}

/// 热键按下、松开时该做什么。窗口的事直接做，界面的事交给界面（预设轮换、详情卡片）。
/// 热键收到一个动作（`hotkey::start` 接的就是这里）。
pub fn on_hotkey(app: &AppHandle, action: &str, pressed: bool) {
    // 每次按键都留一行：热键到底有没有触发、按的是按住还是切换，看这里
    log::info(format!(
        "热键 {action} {}（{}）",
        if pressed { "按下" } else { "松开" },
        if hotkey::is_hold(action) {
            "按住"
        } else {
            "切换"
        }
    ));
    // 动窗口的活放进异步运行时跑（跟 async 命令同一条路），不占热键那条线程。
    // 这里没有任何一条热键会建窗口：窗口只在设置里打开叠加层时建。
    let app = app.clone();
    let action = action.to_string();
    tauri::async_runtime::spawn(async move {
        match action.as_str() {
            "show" => {
                // 按住：按下露出来、松开藏回去；切换：按一下翻一次
                if hotkey::is_hold("show") {
                    set_visible(&app, pressed, "按住显示");
                } else if pressed {
                    toggle_visible(&app);
                }
            }
            "expand" => {
                // 按住：按下展开、松开收回；切换：按一下展开，再按一下收回
                if pressed {
                    if app.state::<Overlay>().expanded() {
                        collapse(&app);
                    } else {
                        expand(&app);
                    }
                } else {
                    collapse(&app);
                }
            }
            "adjust" => {
                // 按住：按下进调整模式、松开退出；切换：按一下进、再按一下出
                let on = if hotkey::is_hold("adjust") {
                    pressed
                } else if pressed {
                    !app.state::<Overlay>().adjust.load(Ordering::Relaxed)
                } else {
                    return;
                };
                set_adjust(&app, on);
            }
            other => {
                let payload = serde_json::json!({ "action": other, "pressed": pressed });
                let _ = app.emit_to(MINI, HOTKEY_EVENT, payload);
            }
        }
    });
}

/// 正方形边长夹在设置里的范围内，取整像素。
fn clamp_size(size: f64) -> f64 {
    if size.is_nan() {
        return DEFAULT_SIZE;
    }
    size.clamp(MIN_SIZE, MAX_SIZE).round()
}

fn snapshot(app: &AppHandle) -> OverlayState {
    let overlay = app.state::<Overlay>();
    let visible = app
        .get_webview_window(MINI)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    let window = shell_window(app);
    let screen_visible = window.as_ref().and_then(win::is_visible).unwrap_or(visible);
    let dump = window.map(|w| win::describe(&w)).unwrap_or_default();
    let b = overlay.current(Bounds::default());
    OverlayState {
        visible,
        screen_visible,
        dump,
        expanded: overlay.expanded(),
        adjust: overlay.adjust.load(Ordering::Relaxed),
        w: b.w,
        h: b.h,
    }
}

fn emit_state(app: &AppHandle) {
    let _ = app.emit(OVERLAY_EVENT, snapshot(app));
}

/// 窗口现在的位置和大小（**相对它所在那块屏**），以及它在哪块屏上。
/// 窗口长着详情卡片就把卡片那一段去掉（`card` 是卡片高度）。
fn bounds_of(win: &WebviewWindow, card: Option<f64>) -> Option<(Bounds, screen::Screen)> {
    let (l, t, r, b) = window_rect(win)?;
    // 按窗口中心认屏：窗口跨在两块屏之间时也算"主要在那一块"
    let s = screen::of_point((l + r) / 2, (t + b) / 2)
        .or_else(|| screen::of_window(&win.as_ref().window()))
        .or_else(screen::primary)
        .unwrap_or_else(screen::fallback);
    let scale = s.scale;
    let base = match card {
        Some(card) => ((b - t) as f64 / scale - CARD_GAP - card).max(1.0),
        None => (b - t) as f64 / scale,
    };
    Some((
        Bounds {
            x: (l - s.x) as f64 / scale,
            y: (t - s.y) as f64 / scale,
            w: (r - l) as f64 / scale,
            h: base,
        },
        s,
    ))
}

/// 窗口矩形（物理像素）。Windows 上直接读 HWND，别的系统退回 Tauri 的读数。
fn window_rect(win: &WebviewWindow) -> Option<(i32, i32, i32, i32)> {
    if let Some(r) = win::rect(&win.as_ref().window()) {
        return Some(r);
    }
    let pos = win.outer_position().ok()?;
    let size = win.outer_size().ok()?;
    Some((
        pos.x,
        pos.y,
        pos.x + size.width as i32,
        pos.y + size.height as i32,
    ))
}

/// 两块屏之间搬位置：按"在屏幕里的相对位置"搬，尺寸不同的屏上也不会跑出边界。
///
/// 比如主屏 1920×1080 上贴右上角（x = 1920-320-28）的小地图，搬到 1280×720 的屏上
/// 还是贴右上角，而不是停在 1572 那儿飘到屏幕外。
fn fit_to_screen(b: Bounds, from: &screen::Screen, to: &screen::Screen) -> Bounds {
    let (fw, fh) = from.logical();
    let (tw, th) = to.logical();
    let w = b.w.min(tw);
    let h = b.h.min(th);
    let u: f64 = if fw > w { b.x / (fw - w) } else { 0.0 };
    let v: f64 = if fh > h { b.y / (fh - h) } else { 0.0 };
    Bounds {
        x: (u.clamp(0.0, 1.0) * (tw - w).max(0.0)).round(),
        y: (v.clamp(0.0, 1.0) * (th - h).max(0.0)).round(),
        w,
        h,
    }
}

/// 设置里选的那块屏（不写日志：跟屏线程每两秒就会问一次）。
fn target_screen(app: &AppHandle) -> screen::Screen {
    let overlay = app.state::<Overlay>();
    let pref = overlay.screen_pref();
    let picked = if pref == SCREEN_FOLLOW {
        screen::of_game().map(|(s, _)| s)
    } else {
        screen::by_name(&pref)
    };
    picked
        .or_else(screen::primary)
        .unwrap_or_else(screen::fallback)
}

/// 同上，但把结论写进日志：游戏在哪块屏、用的是哪块。
fn target_screen_logged(app: &AppHandle, why: &str) -> screen::Screen {
    let overlay = app.state::<Overlay>();
    let pref = overlay.screen_pref();
    let picked = if pref == SCREEN_FOLLOW {
        match screen::of_game() {
            Some((s, how)) => {
                log::info(format!(
                    "{why}：屏幕跟随游戏，游戏在 {}（{how}）",
                    s.describe()
                ));
                Some(s)
            }
            None => {
                log::info(format!("{why}：没找到游戏窗口，用主屏"));
                None
            }
        }
    } else {
        let s = screen::by_name(&pref);
        if s.is_none() {
            log::warn(format!("{why}：设置里那块屏 {pref} 不在了，用主屏"));
        }
        s
    };
    let s = picked
        .or_else(screen::primary)
        .unwrap_or_else(screen::fallback);
    if pref != SCREEN_FOLLOW {
        log::info(format!("{why}：按设置用 {}", s.describe()));
    }
    s
}

/// 小地图现在在哪块屏上（记着的位置没了就用主屏）。
fn current_screen(overlay: &Overlay) -> screen::Screen {
    screen::by_name(&overlay.screen_name())
        .or_else(screen::primary)
        .unwrap_or_else(screen::fallback)
}

/// 把窗口搬到某块屏上（按相对位置），并记下来。游戏换屏时也走这里。
fn move_to_screen(app: &AppHandle, target: &screen::Screen, why: &str) {
    let overlay = app.state::<Overlay>();
    let Some(win) = app.get_webview_window(MINI) else {
        return;
    };
    if overlay.expanded() {
        return;
    }
    let Some((b, from)) = bounds_of(&win, overlay.wants_card().then(|| overlay.card_h())) else {
        return;
    };
    if from.name == target.name {
        return;
    }
    let moved = fit_to_screen(b, &from, target);
    log::info(format!(
        "{why}：{} → {}，{:.0}×{:.0} @({:.0},{:.0})",
        from.name, target.name, moved.w, moved.h, moved.x, moved.y
    ));
    overlay.remember(moved, &target.name);
    let h = moved.h + overlay.card_area();
    ensure_place_on(app, target, Bounds { h, ..moved }, why);
    log_rect(app, why);
    overlay.persist(true);
}

/// 跟屏线程：设置是「跟随游戏」时，游戏换到哪块屏，小地图跟到哪块屏。
///
/// 两秒看一眼：`EnumWindows` 加几个只读取窗口位置的调用，很轻。不读游戏进程。
pub fn watch_screens(app: AppHandle) {
    std::thread::Builder::new()
        .name("otm-screens".into())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_secs(2));
            let overlay = app.state::<Overlay>();
            if !overlay.follow_game() || overlay.expanded() || overlay.detail() {
                continue;
            }
            let Some((game, how)) = screen::of_game() else {
                continue;
            };
            let now = overlay.screen_name();
            if now == game.name {
                continue;
            }
            if now.is_empty() {
                // 还没记过屏名（旧配置）：只把名字补上，位置不动
                *overlay.lock_screen_name() = game.name.clone();
                continue;
            }
            log::info(format!("屏幕：检测到游戏在 {}（{how}）", game.describe()));
            move_to_screen(&app, &game, "跟游戏换屏");
        })
        .expect("起不了跟屏线程");
}

/// 第一次打开时：屏的右上角，留一点边。
fn default_bounds(s: &screen::Screen) -> Bounds {
    let (sw, sh) = s.logical();
    let size = DEFAULT_SIZE.min(sw / 3.0).max(MIN_SIZE);
    Bounds {
        x: (sw - size - EDGE).max(0.0),
        y: EDGE.min((sh - size).max(0.0)),
        w: size,
        h: size,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn both_windows_start_with_the_same_browser_args() {
        // 同一个进程里所有 WebView 共用一个 WebView2 环境：两边参数不一致，mini 窗口建不出来。
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let main_args = conf["app"]["windows"][0]["additionalBrowserArgs"]
            .as_str()
            .expect("主窗口没写 additionalBrowserArgs");
        assert_eq!(main_args, BROWSER_ARGS);
        // 设了这项就会盖掉 wry 默认的那几个 --disable-features，必须自己带上
        for need in [
            "msWebOOUI",
            "msPdfOOUI",
            "msSmartScreenProtection",
            "CalculateNativeWinOcclusion",
        ] {
            assert!(BROWSER_ARGS.contains(need), "少了 {need}");
        }
        // 只许有一个 --disable-features：Chromium 只认最后一个，写两次会互相盖掉
        assert_eq!(BROWSER_ARGS.matches("--disable-features=").count(), 1);
    }

    #[test]
    fn size_is_clamped_and_rounded() {
        assert_eq!(clamp_size(320.4), 320.0);
        assert_eq!(clamp_size(12.0), MIN_SIZE);
        assert_eq!(clamp_size(5000.0), MAX_SIZE);
        assert_eq!(clamp_size(f64::NAN), DEFAULT_SIZE);
    }

    #[test]
    fn bounds_survive_a_round_trip() {
        // overlay.json 就是这个格式；改字段名会让上次记的位置丢掉
        let saved = Saved {
            screen: r"屏0x0".into(),
            x: 1440.0,
            y: 28.0,
            w: 320.0,
            h: 320.0,
        };
        let text = serde_json::to_string(&saved).unwrap();
        let back: Saved = serde_json::from_str(&text).unwrap();
        assert_eq!(
            (back.x, back.y, back.w, back.h),
            (1440.0, 28.0, 320.0, 320.0)
        );
        assert_eq!(back.screen, saved.screen);
        // 旧文件没有 screen 这一项，照样能读（按主屏算）
        let old: Saved =
            serde_json::from_str(r#"{"x":1440.0,"y":28.0,"w":320.0,"h":320.0}"#).unwrap();
        assert_eq!(old.screen, "");
        assert_eq!(old.x, 1440.0);
    }

    fn scr(name: &str, w: i32, h: i32, scale: f64, x: i32, y: i32) -> screen::Screen {
        screen::Screen {
            name: name.into(),
            primary: x == 0,
            x,
            y,
            w,
            h,
            scale,
        }
    }

    #[test]
    fn moving_between_screens_keeps_the_relative_corner() {
        let main = scr("主屏", 1920, 1080, 1.0, 0, 0);
        let side = scr("副屏", 1920, 1080, 1.5, 1920, 0);
        // 主屏右上角：留 28 的边
        let b = Bounds {
            x: 1920.0 - 320.0 - 28.0,
            y: 28.0,
            w: 320.0,
            h: 320.0,
        };
        let moved = fit_to_screen(b, &main, &side);
        // 副屏逻辑宽只有 1920/1.5 = 1280：按「在屏幕里的相对位置」搬，贴着右边
        // （主屏上 1572/(1920-320) ≈ 0.98，搬过去 0.98×(1280-320) ≈ 943，右边留 17）
        assert_eq!(moved.w, 320.0);
        assert_eq!(moved.x, 943.0);
        // 高度也跟着比例走：副屏逻辑高 720，28 在 1080 上约 2.6%，搬过去约 15
        assert_eq!(moved.y, 15.0);
        // 正中间的位置搬到哪块屏都在正中间
        let mid = Bounds {
            x: 800.0,
            y: 380.0,
            w: 320.0,
            h: 320.0,
        };
        assert_eq!(fit_to_screen(mid, &main, &side).x, 480.0);
    }

    #[test]
    fn a_bigger_window_than_the_screen_is_clamped() {
        let big = scr("大", 3840, 2160, 1.0, 0, 0);
        let small = scr("小", 1280, 720, 1.0, 3840, 0);
        let b = Bounds {
            x: 3000.0,
            y: 1000.0,
            w: 1320.0,
            h: 825.0,
        };
        let moved = fit_to_screen(b, &big, &small);
        assert_eq!((moved.w, moved.h), (1280.0, 720.0));
        assert_eq!((moved.x, moved.y), (0.0, 0.0));
        // 反向搬回去也不会跑到负坐标
        let back = fit_to_screen(moved, &small, &big);
        assert!(back.x >= 0.0 && back.y >= 0.0);
        assert!(back.w <= 3840.0 && back.h <= 2160.0);
    }

    #[test]
    fn screen_local_bounds_convert_to_physical_pixels() {
        let side = scr("副屏", 1920, 1080, 1.5, 1920, 0);
        let (x, y, w, h) = to_physical(
            &side,
            Bounds {
                x: 10.0,
                y: 20.0,
                w: 320.0,
                h: 420.0,
            },
        );
        assert_eq!((x, y, w, h), (1920 + 15, 30, 480, 630));
    }

    #[test]
    fn the_window_grows_only_when_the_card_is_open() {
        let dir = std::env::temp_dir().join("otm-overlay-test-card");
        let _ = fs::create_dir_all(&dir);
        let o = Overlay::new(dir.join("overlay.json"));
        assert_eq!(o.card_area(), 0.0);
        o.detail.store(true, Ordering::Relaxed);
        assert_eq!(o.card_area(), CARD_GAP + CARD_H_FALLBACK);
        // 界面量出来的高度说了算
        o.set_card_h(76.0);
        assert_eq!(o.card_area(), CARD_GAP + 76.0);
        // 展开时窗口是整张大地图，不长卡片；松展开以后卡片照旧开着
        *o.lock_expanded() = Some(ExpandedFrom {
            bounds: Bounds::default(),
            screen: "屏0x0".into(),
            visible: false,
        });
        assert_eq!(o.card_area(), 0.0);
        assert!(!o.lock_expanded().as_ref().unwrap().visible);
        *o.lock_expanded() = None;
        assert_eq!(o.card_area(), CARD_GAP + 76.0);
        // 界面报个疯值不用
        o.set_card_h(f64::NAN);
        o.set_card_h(0.0);
        o.set_card_h(-5.0);
        assert_eq!(o.card_h(), 76.0);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_broken_config_file_is_ignored() {
        let dir = std::env::temp_dir().join("otm-overlay-test-broken");
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("overlay.json");
        fs::write(&path, "{ 这不是 json").unwrap();
        assert!(Overlay::new(path.clone()).current(Bounds::default()).w == 0.0);
        // 太小的一份（比如窗口被压到 1px）也不用，按默认位置打开
        fs::write(&path, r#"{"x":0,"y":0,"w":20,"h":20}"#).unwrap();
        assert!(Overlay::new(path).current(Bounds::default()).w == 0.0);
        let _ = fs::remove_dir_all(&dir);
    }
}
