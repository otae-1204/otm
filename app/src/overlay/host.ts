// 主窗口这一侧：把偏好里的叠加层开关、大小、热键交给外壳，并把注册结果收回来。
//
// 外壳不认识偏好，也不认识 localStorage：开不开、多大、哪个键，都由界面说了算。
// 热键注册不上（被别的程序占了）就记在这里，设置里的那一行标红——不弹窗（DESIGN 7.8）。

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  DEFAULT_HOTKEY_MODE,
  HOTKEY_ACTIONS,
  hotkeyMode,
  prefsStore,
  usePrefs,
  type HotkeyModes,
  type Hotkeys,
} from "../prefs";
import {
  inTauri,
  listenOverlay,
  logToShell,
  overlayInvoke,
  overlayScreens,
  type OverlayWindowState,
  type ScreenInfo,
} from "./bridge";

/** 一条热键的注册结果。 */
export interface HotkeyResult {
  action: string;
  accelerator: string;
  ok: boolean;
  error: string | null;
}

let results: Record<string, HotkeyResult> = {};
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useHotkeyResults(): Record<string, HotkeyResult> {
  return useSyncExternalStore(subscribe, () => results);
}

/** 同一个键绑了两个功能的行。热键不再占键（只旁听），冲突只在设置里标红。 */
export function hotkeyConflicts(hotkeys: Hotkeys): Set<string> {
  const byKey = new Map<string, string[]>();
  for (const a of HOTKEY_ACTIONS) {
    const acc = (hotkeys[a.id] ?? "").trim().toLowerCase();
    if (!acc) continue;
    byKey.set(acc, [...(byKey.get(acc) ?? []), a.id]);
  }
  const bad = new Set<string>();
  for (const ids of byKey.values()) if (ids.length > 1) ids.forEach((id) => bad.add(id));
  return bad;
}

/** 外壳那边的显示器清单。浏览器里是空的（设置里就只剩"跟随游戏"）。 */
export function useScreens(): ScreenInfo[] {
  const [list, setList] = useState<ScreenInfo[]>([]);
  useEffect(() => {
    if (!inTauri) return;
    void overlayScreens().then(setList);
  }, []);
  return list;
}

/** 把一组键位（连同按住的还是切换的）交给外壳；返回每一行的结果。 */
export async function applyHotkeys(
  hotkeys: Hotkeys | null,
  modes?: HotkeyModes,
): Promise<Record<string, HotkeyResult>> {
  const bindings = hotkeys
    ? HOTKEY_ACTIONS.map((a) => ({
        action: a.id,
        accelerator: (hotkeys[a.id] ?? "").trim(),
        // 外壳只认"按住"这一种：松开要收回。切换的只收按下
        hold: (modes?.[a.id] ?? DEFAULT_HOTKEY_MODE[a.id]) === "hold",
      })).filter((b) => b.accelerator)
    : [];
  const out = await overlayInvoke<HotkeyResult[]>("overlay_set_hotkeys", { bindings });
  if (!out) return results;
  results = Object.fromEntries(out.map((r) => [r.action, { ...r, error: r.error ?? null }]));
  listeners.forEach((l) => l());
  return results;
}

/** 主窗口挂一次：开关、大小、热键都跟着偏好走，改完立刻生效。 */
export function useOverlayHost() {
  const prefs = usePrefs();
  const ov = prefs.overlay;
  // 热键的值和按住/切换拼成一个字符串当依赖：改哪个键、换哪种都重新交一遍
  const hotkeyKey = HOTKEY_ACTIONS.map(
    (a) => `${a.id}=${ov.hotkeys[a.id]}:${hotkeyMode(ov, a.id)}`,
  ).join("|");

  // 开关：关掉时外壳把窗口、热键一起收掉。打开后把外壳看到的窗口状态记一行，
  // 实机上窗口明明建出来了却没露出来，日志里要能对得出来。
  useEffect(() => {
    if (!inTauri) return;
    void overlayInvoke<OverlayWindowState>("overlay_set_enabled", { enabled: ov.enabled }).then((s) => {
      if (s?.dump) logToShell(`[主窗口] 打开叠加层后：${s.dump}`);
    });
  }, [ov.enabled]);

  // 热键：开着才注册
  useEffect(() => {
    if (!inTauri) return;
    void applyHotkeys(ov.enabled ? ov.hotkeys : null, ov.hotkeyModes);
  }, [ov.enabled, hotkeyKey]);

  // 屏幕：跟随游戏 / 某块屏。外壳读了偏好才换屏，找不到那块屏就用主屏
  useEffect(() => {
    if (inTauri && ov.enabled) void overlayInvoke("overlay_set_screen", { screen: ov.screen });
  }, [ov.enabled, ov.screen]);

  // 大小：设置里改了就把窗口改成这个边长
  useEffect(() => {
    if (inTauri && ov.enabled) void overlayInvoke("overlay_set_size", { size: ov.size });
  }, [ov.enabled, ov.size]);

  // 调整模式里拖出来的大小写回偏好（两个窗口的偏好会同步过去）
  useEffect(() => {
    if (!inTauri) return;
    return listenOverlay<OverlayWindowState>("otm-overlay", (s) => {
      if (s.adjust || !s.w) return;
      const size = Math.round(s.w);
      if (Math.abs(size - prefsStore.get().overlay.size) < 1) return;
      prefsStore.update((p) => ({ ...p, overlay: { ...p.overlay, size } }));
    });
  }, []);
}
