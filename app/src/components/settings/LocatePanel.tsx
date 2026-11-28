// 设置 -> 定位：位置过时阈值、默认底图样式。

import { prefsStore, usePrefs } from "../../prefs";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Slider } from "../ui/Slider";

const STYLE_OPTIONS = [
  { id: "svg" as const, label: "矢量" },
  { id: "tile" as const, label: "实景" },
];

export function LocatePanel() {
  const prefs = usePrefs();

  return (
    <div className="space-y-5 pr-4">
      <section>
        <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">位置过时</div>
        <div className="rounded-lg border border-white/[0.065] bg-white/[0.03]">
          <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
            <span>超过多少秒算过时</span>
            <span className="r flex items-center gap-3">
              <Slider
                value={prefs.staleSeconds}
                min={10}
                max={300}
                step={5}
                ariaLabel="位置过时秒数"
                onValueChange={(v) => prefsStore.update((p) => ({ ...p, staleSeconds: v }))}
              />
              <span className="val w-11 text-right text-xs font-medium tabular-nums text-ink-muted">
                {prefs.staleSeconds}s
              </span>
            </span>
          </div>
        </div>
      </section>

      <section>
        <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">底图</div>
        <div className="rounded-lg border border-white/[0.065] bg-white/[0.03]">
          <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
            <span>样式</span>
            <span className="r">
              <SegmentedControl
                value={prefs.baseStyle}
                options={STYLE_OPTIONS}
                onChange={(v) => prefsStore.update((p) => ({ ...p, baseStyle: v }))}
              />
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
