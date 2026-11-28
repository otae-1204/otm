// 设置 -> 热键：点击键帽录入新快捷键，冲突自动标红。

import { useEffect, useState } from "react";
import { HOTKEY_ACTIONS, hotkeyMode, prefsStore, usePrefs, type HotkeyMode, type Hotkeys } from "../../prefs";
import { applyHotkeys, hotkeyConflicts, useHotkeyResults } from "../../overlay/host";
import { KbdButton } from "../ui/Kbd";
import { SegmentedControl } from "../ui/SegmentedControl";

/** 一行热键的按住/切换：按住=按下生效、松开恢复，切换=按一下开、再按一下关。 */
const MODE_OPTIONS: { id: HotkeyMode; label: string }[] = [
  { id: "hold", label: "按住" },
  { id: "toggle", label: "切换" },
];

const MODIFIERS = new Set([
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
]);

function acceleratorOf(e: KeyboardEvent): string | null {
  if (MODIFIERS.has(e.code)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Super");
  const key = e.code || e.key;
  if (!key) return null;
  parts.push(key);
  return parts.join("+");
}

export function HotkeyPanel() {
  const prefs = usePrefs();
  const results = useHotkeyResults();
  const hotkeys = prefs.overlay.hotkeys;
  const [editing, setEditing] = useState<keyof Hotkeys | null>(null);
  const conflicts = hotkeyConflicts(hotkeys);

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") {
        setEditing(null);
        return;
      }
      const accelerator = acceleratorOf(e);
      if (!accelerator) return;
      const id = editing;
      const before = prefsStore.get().overlay;
      const next = { ...before.hotkeys, [id]: accelerator };
      prefsStore.update((p) => ({ ...p, overlay: { ...p.overlay, hotkeys: next } }));
      setEditing(null);
      void applyHotkeys(next, before.hotkeyModes);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [editing]);

  return (
    <div className="space-y-4 pr-4">
      <section>
        <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">叠加层</div>
        <div className="divide-y divide-white/[0.05] rounded-lg border border-white/[0.065] bg-white/[0.03]">
          {HOTKEY_ACTIONS.map((a) => {
            const r = results[a.id];
            // 两条路标红：同一个键绑了另一个功能（不再占键，冲突只是自己撞自己）、
            // 或者这个键名认不出（`hotkey.rs` 解析不了）
            const clash = conflicts.has(a.id);
            const mode = hotkeyMode(prefs.overlay, a.id);
            const bad = clash || !!(r && !r.ok);
            const active = editing === a.id;
            return (
              <div className="row flex h-12 items-center gap-2 px-4 text-[13.5px]" key={a.id}>
                <span>{a.label}</span>
                {/* 两个字的切换：按住 / 切换。预设轮换只触发一次，没有这一项 */}
                {a.mode ? (
                  <SegmentedControl
                    className="hold"
                    value={mode}
                    options={MODE_OPTIONS}
                    onChange={(next) => {
                      if (next === mode) return;
                      const before = prefsStore.get().overlay;
                      const hotkeyModes = { ...before.hotkeyModes, [a.id]: next };
                      prefsStore.update((p) => ({ ...p, overlay: { ...p.overlay, hotkeyModes } }));
                      void applyHotkeys(before.hotkeys, hotkeyModes);
                    }}
                  />
                ) : null}
                <span className="r ml-auto">
                  <KbdButton
                    active={active}
                    invalid={bad}
                    title={clash ? "这个键还绑了另一个功能" : bad ? `认不出：${r?.error ?? ""}` : "点一下换键"}
                    onClick={() => setEditing(active ? null : a.id)}
                  >
                    {active ? "按键" : hotkeys[a.id] || "＋"}
                  </KbdButton>
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
