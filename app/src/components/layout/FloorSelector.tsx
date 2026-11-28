// 右侧悬浮楼层选择器：顶部「全部」 + 分隔线 + 各楼层，自动楼层带绿点标记。

import { cn } from "../../lib/cn";
import { prefsStore } from "../../prefs";

export interface FloorEntry {
  index: number;
  label: string;
}

export interface FloorSelectorProps {
  floors: FloorEntry[];
  allFloors: boolean;
  layer: number;
  autoLayer: number;
  visibleCount: number;
  hidden?: boolean;
  onSelectFloor: (index: number) => void;
}

export function FloorSelector({
  floors,
  allFloors,
  layer,
  autoLayer,
  visibleCount,
  hidden = false,
  onSelectFloor,
}: FloorSelectorProps) {
  if (floors.length === 0) return null;

  return (
    <div
      className={cn(
        "floors otm-glass absolute right-3 top-1/2 z-20 -translate-y-1/2 flex max-h-[68vh] flex-col gap-0.5 overflow-auto rounded-lg p-1 transition-opacity duration-200",
        hidden && "pointer-events-none opacity-0",
      )}
      data-anno={visibleCount}
      data-all={allFloors ? "1" : "0"}
    >
      <button
        type="button"
        className={cn(
          "fl all relative flex h-7 w-11 shrink-0 items-center justify-center rounded-[5px] text-[12px] font-medium transition-all duration-150 outline-none focus-visible:ring-1 focus-visible:ring-accent/55 active:scale-95",
          allFloors
            ? "on bg-accent text-accent-ink font-bold"
            : "text-ink-muted hover:bg-white/[0.07] hover:text-ink",
        )}
        onClick={() => prefsStore.update((p) => ({ ...p, floorAll: true }))}
      >
        全部
      </button>
      <i className="flsep mx-1.5 my-1 block h-px shrink-0 bg-white/[0.14]" />
      {floors.map((f) => {
        const active = !allFloors && f.index === layer;
        const isAuto = f.index === autoLayer;
        return (
          <button
            key={f.index}
            type="button"
            className={cn(
              "fl relative flex h-7 w-11 shrink-0 items-center justify-center rounded-[5px] text-[12.5px] font-medium transition-all duration-150 outline-none focus-visible:ring-1 focus-visible:ring-accent/55 active:scale-95",
              active
                ? "on bg-accent text-accent-ink font-bold"
                : "text-ink-muted hover:bg-white/[0.07] hover:text-ink",
              isAuto && "auto",
            )}
            onClick={() => onSelectFloor(f.index)}
          >
            {isAuto ? (
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute left-1 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full",
                  active ? "bg-accent-ink/65" : "bg-ok shadow-[0_0_6px_rgba(73,184,122,0.85)]",
                )}
              />
            ) : null}
            {f.label}
          </button>
        );
      })}
    </div>
  );
}
