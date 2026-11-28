// 设置 -> 叠加层：启用、大小、不透明度、视野范围、形状、朝向、对局外隐藏。
// 风险提示只留底部一行（AGENTS.md）。

import {
  HOTKEY_ACTIONS,
  OVERLAY_OPACITY,
  OVERLAY_RANGE,
  OVERLAY_SIZE,
  prefsStore,
  usePrefs,
} from "../../prefs";
import { hotkeyConflicts, useHotkeyResults, useScreens } from "../../overlay/host";
import { screenLabel } from "../../overlay/bridge";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Slider } from "../ui/Slider";
import { Switch } from "../ui/Switch";

const SHAPE_OPTIONS = [
  { id: "square" as const, label: "方" },
  { id: "circle" as const, label: "圆" },
];

const HEADING_OPTIONS = [
  { id: "follow" as const, label: "跟随" },
  { id: "north" as const, label: "朝北" },
];

export function OverlayPanel() {
  const prefs = usePrefs();
  const results = useHotkeyResults();
  const ov = prefs.overlay;
  const patch = (p: Partial<typeof ov>) =>
    prefsStore.update((old) => ({ ...old, overlay: { ...old.overlay, ...p } }));

  const screens = useScreens();
  const conflicts = hotkeyConflicts(ov.hotkeys);
  const badHotkeys = HOTKEY_ACTIONS.filter((a) => results[a.id]?.ok === false);
  const clash = HOTKEY_ACTIONS.filter((a) => conflicts.has(a.id));
  const screenOptions = [
    { id: "game", label: "跟随游戏" },
    ...screens.map((s) => ({ id: s.name, label: screenLabel(s) })),
  ];

  return (
    <div className="space-y-4 pr-4">
      <div className="divide-y divide-white/[0.05] rounded-lg border border-white/[0.065] bg-white/[0.03]">
        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>启用</span>
          <span className="r">
            <Switch checked={ov.enabled} onCheckedChange={(v) => patch({ enabled: v })} ariaLabel="启用" />
          </span>
        </div>

        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>大小</span>
          <span className="r flex items-center gap-3">
            <Slider
              value={ov.size}
              min={OVERLAY_SIZE.min}
              max={OVERLAY_SIZE.max}
              step={20}
              ariaLabel="大小"
              onValueChange={(v) => patch({ size: v })}
            />
            <span className="val w-11 text-right text-xs font-medium tabular-nums text-ink-muted">{ov.size}</span>
          </span>
        </div>

        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>不透明度</span>
          <span className="r flex items-center gap-3">
            <Slider
              value={ov.opacity}
              min={OVERLAY_OPACITY.min}
              max={OVERLAY_OPACITY.max}
              step={0.02}
              ariaLabel="不透明度"
              onValueChange={(v) => patch({ opacity: v })}
            />
            <span className="val w-11 text-right text-xs font-medium tabular-nums text-ink-muted">
              {Math.round(ov.opacity * 100)}%
            </span>
          </span>
        </div>

        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>视野范围</span>
          <span className="r flex items-center gap-3">
            <Slider
              value={ov.rangeMeters}
              min={OVERLAY_RANGE.min}
              max={OVERLAY_RANGE.max}
              step={10}
              ariaLabel="视野范围"
              onValueChange={(v) => patch({ rangeMeters: v })}
            />
            <span className="val w-11 text-right text-xs font-medium tabular-nums text-ink-muted">
              {ov.rangeMeters}m
            </span>
          </span>
        </div>

        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>形状</span>
          <span className="r">
            <SegmentedControl value={ov.shape} options={SHAPE_OPTIONS} onChange={(v) => patch({ shape: v })} />
          </span>
        </div>

        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>朝向</span>
          <span className="r">
            <SegmentedControl value={ov.heading} options={HEADING_OPTIONS} onChange={(v) => patch({ heading: v })} />
          </span>
        </div>

        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>屏幕</span>
          <span className="r">
            <SegmentedControl value={ov.screen} options={screenOptions} onChange={(v) => patch({ screen: v })} />
          </span>
        </div>

        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>对局外隐藏</span>
          <span className="r">
            <Switch checked={ov.hideOutside} onCheckedChange={(v) => patch({ hideOutside: v })} ariaLabel="对局外隐藏" />
          </span>
        </div>
      </div>

      {clash.length > 0 ? (
        <div className="note bad px-1 text-xs text-danger">{clash.map((a) => a.label).join("、")} 用了同一个键。</div>
      ) : null}

      {badHotkeys.length > 0 ? (
        <div className="note bad px-1 text-xs text-danger">
          {badHotkeys.map((a) => a.label).join("、")} 这个键认不出。
        </div>
      ) : null}

      <div className="note px-1 text-xs text-ink-dim">置顶窗口，不读取游戏。官方未表态，可能有风险。</div>
    </div>
  );
}
