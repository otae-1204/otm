//! otm 的桌面外壳：起 otm-core 的监听，把核心的事件转给界面。
//!
//! 界面（`app/`）在 Tauri 里通过 `window.__TAURI__` 认出自己跑在外壳里，
//! 监听 `otm-event`、启动时 `invoke("get_state")` 取快照，见 `app/src/events/source.ts`。
//!
//! 叠加层的第二窗口（小地图、展开大地图）和全局热键在 `overlay.rs`。
//!
//! 红线：只读游戏截图的文件名和游戏日志，不碰游戏进程；全局热键只收按键，不往游戏里发键。

// 发布版不要带控制台窗口。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

mod hotkey;
mod log;
mod overlay;
mod screen;
mod win;

use otm_core::event::{Snapshot, SnapshotPaths};
use otm_core::watcher::{WatchOptions, Watcher};
use tauri::webview::PageLoadEvent;
use tauri::{Emitter, Manager};

/// 事件名，和 `app/src/events/source.ts` 里监听的一致。
const EVENT_NAME: &str = "otm-event";

/// 等核心事件时多久醒一次，顺带看一眼有没有换游戏目录的请求。
const RECV_TIMEOUT: Duration = Duration::from_millis(200);

/// 窗口藏到页面画完再露出来。页面迟迟没画完（加载卡住）也到这个点就露，
/// 免得用户对着一个看不见的程序。
const SHOW_FALLBACK: Duration = Duration::from_secs(5);

/// 外壳手里的东西，命令和转发线程共用。
struct Shell {
    /// 最近一次快照。转发线程每收到一个事件就更新，`get_state` 直接读。
    snapshot: Mutex<Snapshot>,
    /// 换游戏目录的请求（`None` 是退回自动找）。监听器在转发线程手里，只能把请求递过去。
    game_dir: Mutex<Sender<Option<PathBuf>>>,
}

fn main() {
    tauri::Builder::default()
        // 界面里"用系统浏览器打开链接"走 plugin:opener|open_url，权限见 capabilities/default.json
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // 日志先起来：后面每一步出错都往文件里写，实机上窗口没出来时只能看它
            let local = app
                .path()
                .app_local_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("otm"));
            log::init(local.join("otm.log"));
            log::bridge_crates();
            log::install_panic_hook();
            log::info(format!("本机数据目录 {}", local.display()));
            // 日志里记下跑的是哪个文件：C:\Code\otm 里同时放着 otm.exe 和几个旧版
            log::info(format!(
                "程序 {}",
                std::env::current_exe()
                    .map(|p| p.display().to_string())
                    .unwrap_or_else(|_| "?".into())
            ));

            let watcher = Watcher::start(WatchOptions::default());
            log::info("日志监听已开始");
            let (game_dir_tx, game_dir_rx) = mpsc::channel();
            app.manage(Shell {
                snapshot: Mutex::new(empty_snapshot()),
                game_dir: Mutex::new(game_dir_tx),
            });
            // 叠加层的位置大小记在配置目录；拿不到目录就退回临时目录，照样能用
            let dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("otm"));
            log::info(format!(
                "叠加层配置文件 {}",
                dir.join("overlay.json").display()
            ));
            app.manage(overlay::Overlay::new(dir.join("overlay.json")));
            // 全局热键：Raw Input 被动监听，只旁听不占键（RegisterHotKey 会把键独占，
            // 用户设成 M 以后别处就打不出 M）。监听线程一直跑，绑定表由界面交过来。
            hotkey::start({
                let app = app.handle().clone();
                move |action, pressed| overlay::on_hotkey(&app, action, pressed)
            });
            // 多屏：设置是「跟随游戏」时，游戏换屏小地图跟着换（只看窗口位置，不碰游戏进程）
            overlay::watch_screens(app.handle().clone());
            forward_events(app.handle().clone(), watcher, game_dir_rx);
            show_window_fallback(app.handle().clone());
            Ok(())
        })
        .on_page_load(|webview, payload| {
            // 窗口建出来时是藏着的（tauri.conf.json 里 visible: false），
            // 等页面画完再露出来，免得先闪一下白底。
            if matches!(payload.event(), PageLoadEvent::Finished) {
                log::info(format!(
                    "页面画完了：label={} url={}",
                    webview.label(),
                    webview.url().map(|u| u.to_string()).unwrap_or_default()
                ));
                let _ = webview.window().show();
                // mini 窗口在这一步也确保真的露出来（实机上建窗时那次显示没生效）
                overlay::on_page_loaded(webview);
            }
        })
        .on_window_event(overlay::on_window_event)
        .invoke_handler(tauri::generate_handler![
            get_state,
            set_game_dir,
            overlay::overlay_set_enabled,
            overlay::overlay_set_adjust,
            overlay::overlay_set_detail,
            overlay::overlay_set_size,
            overlay::overlay_set_hotkeys,
            overlay::overlay_set_screen,
            overlay::overlay_screens,
            overlay::overlay_state,
            overlay::overlay_log
        ])
        .build(tauri::generate_context!())
        .expect("otm 起不来")
        .run(|app, event| {
            // 退出前把叠加层的位置大小写下来，下次打开还在原地
            if let tauri::RunEvent::Exit = event {
                log::info("退出");
                overlay::persist_on_exit(app);
            }
        });
}

/// 页面一直没画完时的兜底：到点把窗口露出来。
fn show_window_fallback(app: tauri::AppHandle) {
    std::thread::Builder::new()
        .name("otm-show".into())
        .spawn(move || {
            std::thread::sleep(SHOW_FALLBACK);
            let Some(window) = app.get_webview_window("main") else {
                return;
            };
            // 页面正常画完的话，`on_page_load` 已经露过了。
            if window.is_visible().is_ok_and(|visible| !visible) {
                let _ = window.show();
            }
        })
        .expect("起不了兜底线程");
}

/// 把核心的事件转给界面。
///
/// 监听器只能一条线程读（[`Watcher::recv`] 要独占），所以它跟着这条线程走；
/// 界面要的快照和"换游戏目录"都从这里过。
fn forward_events(app: tauri::AppHandle, watcher: Watcher, game_dir: Receiver<Option<PathBuf>>) {
    std::thread::Builder::new()
        .name("otm-forward".into())
        .spawn(move || loop {
            // 换目录的请求先办：下一轮轮询就按新目录找日志。
            while let Ok(dir) = game_dir.try_recv() {
                watcher.set_game_dir(dir);
            }
            let Some(event) = watcher.recv_timeout(RECV_TIMEOUT) else {
                // 超时是常态。监听线程没了的话 `recv_timeout` 会立刻返回，
                // 再照超时轮询就是空转，收工。
                if !watcher.is_running() {
                    return;
                }
                continue;
            };
            // 先更新快照再发事件：界面收到事件后马上 invoke("get_state")，
            // 拿到的也是含这条事件的状态。
            if let Some(shell) = app.try_state::<Shell>() {
                *lock(&shell.snapshot) = watcher.snapshot();
            }
            let _ = app.emit(EVENT_NAME, &event);
        })
        .expect("起不了转发线程");
}

/// 当前状态快照，字段见 `core/EVENTS.md`。
#[tauri::command]
fn get_state(shell: tauri::State<'_, Shell>) -> Snapshot {
    lock(&shell.snapshot).clone()
}

/// 用户手选的游戏目录（里面有 `Logs` 的那个）。下一轮轮询生效，
/// 之后会收到一个新的 `paths` 事件。不给目录（`null`、空串）就退回自动找。
#[tauri::command]
fn set_game_dir(dir: Option<String>, shell: tauri::State<'_, Shell>) -> Result<(), String> {
    let picked = dir
        .map(|d| PathBuf::from(d.trim()))
        .filter(|p| !p.as_os_str().is_empty());
    if let Some(path) = &picked {
        if !path.is_dir() {
            return Err(format!("不是目录：{}", path.display()));
        }
    }
    lock(&shell.game_dir)
        .send(picked)
        .map_err(|_| "监听线程已经停了".to_string())
}

/// 还没收到任何事件时的快照：什么都还不知道。
fn empty_snapshot() -> Snapshot {
    Snapshot {
        paths: SnapshotPaths::default(),
        mode: None,
        raid: None,
        position: None,
        trail: Vec::new(),
    }
}

/// 拿锁。别的线程 panic 过也照用：快照坏了总比整个外壳挂掉强。
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}
