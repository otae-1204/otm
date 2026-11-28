// 设置 -> 显示：合并标注图标策略、实景底图亮度。

import {
  clampBrightness,
  CLUSTER_ICON_MODES,
  MAX_TILE_BRIGHTNESS,
  MIN_TILE_BRIGHTNESS,
  prefsStore,
  usePrefs,
} from "../../prefs";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Slider } from "../ui/Slider";

export function DisplayPanel() {
  const prefs = usePrefs();

  return (
    <div className="space-y-5 pr-4">
      <section>
        <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">地图标注</div>
        <div className="divide-y divide-white/[0.05] rounded-lg border border-white/[0.065] bg-white/[0.03]">
          <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
            <span>合并标注</span>
            <span className="r">
              <SegmentedControl
                value={prefs.clusterIcon}
                options={CLUSTER_ICON_MODES}
                onChange={(mode) => prefsStore.update((p) => ({ ...p, clusterIcon: mode }))}
              />
            </span>
          </div>
          <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
            <span>实景亮度</span>
            <span className="r flex items-center gap-3">
              <Slider
                value={prefs.tileBrightness}
                min={MIN_TILE_BRIGHTNESS}
                max={MAX_TILE_BRIGHTNESS}
                step={0.05}
                ariaLabel="实景亮度"
                onValueChange={(v) => prefsStore.update((p) => ({ ...p, tileBrightness: clampBrightness(v) }))}
              />
              <span className="val w-11 text-right text-xs font-medium tabular-nums text-ink-muted">
                {Math.round(prefs.tileBrightness * 100)}%
              </span>
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
