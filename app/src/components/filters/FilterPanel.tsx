// 左侧停靠栏内的标注图层筛选：保持与地图一致的图标、赛季文件子类物品图，底部固定轨迹开关。

import { Fragment, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { AnnotationSet, CategoryId } from "../../data/annotations";
import { CATEGORY_ICON, CATEGORY_NAMES, CATEGORY_ORDER } from "../../data/annotations";
import { itemIcon } from "../../data/season/icons";
import { effectiveFilters, prefsStore, subKey, subVisible, usePrefs } from "../../prefs";
import { iconUrl } from "../../map/icons";
import { cn } from "../../lib/cn";
import { EASE_TACTICAL } from "../../lib/motion";
import { Switch } from "../ui/Switch";

export function FilterPanel({ set }: { set: AnnotationSet }) {
  const prefs = usePrefs();
  const f = effectiveFilters(prefs);

  const toggleCategory = (c: CategoryId) => {
    const next = !f.categories[c];
    prefsStore.update((old) => ({ ...old, overrides: { ...old.overrides, [c]: next } }));
  };

  const toggleSub = (c: CategoryId, id: string) => {
    const next = !subVisible(f, c, id);
    prefsStore.update((old) => ({ ...old, subOverrides: { ...old.subOverrides, [subKey(c, id)]: next } }));
  };

  const toggleTrail = () => {
    prefsStore.update((old) => ({
      ...old,
      presets: old.presets.map((p) =>
        p.id === old.activePresetId ? { ...p, filters: { ...p.filters, trail: !p.filters.trail } } : p,
      ),
    }));
  };

  const countOf = (c: CategoryId) => set.items.filter((a) => a.category === c).length;
  const seasonSubs = set.subs.season ?? [];

  return (
    <div className="filters flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-2 py-2">
        <div className="flex flex-col gap-0.5">
          {CATEGORY_ORDER.map((c) => {
            const on = f.categories[c];
            if (c === "season" && seasonSubs.length === 0) return null;
            return (
              <Fragment key={c}>
                <button
                  type="button"
                  className={cn(
                    "frow group flex h-[34px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-all duration-150 outline-none focus-visible:ring-1 focus-visible:ring-accent/55 active:scale-[0.985]",
                    on
                      ? "text-ink font-medium hover:bg-white/[0.055]"
                      : "off text-ink-muted opacity-45 hover:opacity-75 hover:bg-white/[0.04]",
                  )}
                  onClick={() => toggleCategory(c)}
                  title={CATEGORY_NAMES[c]}
                >
                  <img
                    src={iconUrl(CATEGORY_ICON[c])}
                    alt=""
                    className="h-[18px] w-[18px] shrink-0 object-contain transition-transform duration-150 group-hover:scale-105"
                  />
                  <span className="truncate">{CATEGORY_NAMES[c]}</span>
                  <span className="n ml-auto text-[12px] font-normal tabular-nums text-ink-dim">
                    {countOf(c)}
                  </span>
                </button>

                {c === "season" ? (
                  <AnimatePresence initial={false}>
                    {on ? (
                      <motion.div
                        key="season-subs"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18, ease: EASE_TACTICAL }}
                        className="overflow-hidden"
                      >
                        <div className="subs2 flex flex-wrap gap-1.5 pt-1 pr-2 pb-2 pl-8">
                          {seasonSubs.map((s) => {
                            const son = subVisible(f, "season", s.id);
                            const pic = itemIcon(s.item);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                className={cn(
                                  "sc season inline-flex h-[24px] items-center gap-1.5 rounded-[5px] border px-2 text-[11.5px] font-medium transition-all duration-150 active:scale-95",
                                  son
                                    ? "on text-ink"
                                    : "border-white/[0.1] bg-transparent opacity-55 hover:opacity-85",
                                )}
                                style={
                                  {
                                    "--c": s.color,
                                    borderColor: son ? s.color : undefined,
                                    backgroundColor: son
                                      ? `color-mix(in srgb, ${s.color} 20%, #17181b)`
                                      : undefined,
                                    color: son ? "#f2f1ed" : s.color,
                                  } as CSSProperties
                                }
                                onClick={() => toggleSub("season", s.id)}
                              >
                                {pic ? (
                                  <span className="si">
                                    <img src={pic} alt="" />
                                  </span>
                                ) : null}
                                {s.name}
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                ) : null}
              </Fragment>
            );
          })}
        </div>
      </div>

      {/* 底部固定轨迹开关 */}
      <div className="border-t border-white/[0.075] bg-black/15 px-2 py-2">
        <button
          type="button"
          className="frow flex h-[32px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-ink-muted transition-colors duration-150 hover:bg-white/[0.05] hover:text-ink"
          onClick={toggleTrail}
        >
          <span>轨迹</span>
          <Switch checked={f.trail} decorative className="ml-auto" />
        </button>
      </div>
    </div>
  );
}
