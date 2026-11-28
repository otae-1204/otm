// 设置 -> 预设编辑：左侧预设列表 + 右侧名称与两级类别开关。

import { useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import type { AnnotationSet, CategoryId } from "../../data/annotations";
import { CATEGORY_ICON, CATEGORY_NAMES, CATEGORY_ORDER } from "../../data/annotations";
import { itemIcon } from "../../data/season/icons";
import { activePreset, newPresetId, prefsStore, subKey, usePrefs, type FilterState } from "../../prefs";
import { iconUrl } from "../../map/icons";
import { cn } from "../../lib/cn";
import { EASE_TACTICAL } from "../../lib/motion";
import { Button } from "../ui/Button";
import { Switch } from "../ui/Switch";

export function PresetEditor({ set }: { set: AnnotationSet }) {
  const prefs = usePrefs();
  const p = activePreset(prefs);
  const [open, setOpen] = useState<CategoryId | null>("loot");
  if (!p) return null;

  const patch = (fn: (f: FilterState) => FilterState) =>
    prefsStore.update((old) => ({
      ...old,
      presets: old.presets.map((x) => (x.id === p.id ? { ...x, filters: fn(x.filters) } : x)),
    }));

  const toggleCat = (c: CategoryId) =>
    patch((f) => ({ ...f, categories: { ...f.categories, [c]: !f.categories[c] } }));

  const toggleSub = (c: CategoryId, id: string) =>
    patch((f) => {
      const k = subKey(c, id);
      return { ...f, subs: { ...f.subs, [k]: f.subs[k] === false } };
    });

  const add = () => {
    const id = newPresetId();
    prefsStore.update((old) => ({
      ...old,
      presets: [
        ...old.presets,
        {
          id,
          name: `预设 ${old.presets.length + 1}`,
          filters: { ...p.filters, categories: { ...p.filters.categories }, subs: { ...p.filters.subs } },
        },
      ],
      activePresetId: id,
    }));
  };

  const remove = () => {
    prefsStore.update((old) => {
      const presets = old.presets.filter((x) => x.id !== p.id);
      return {
        ...old,
        presets,
        activePresetId: presets[0]?.id ?? "",
        overrides: {},
        subOverrides: {},
      };
    });
  };

  return (
    <div className="flex gap-4">
      {/* 左侧预设列 */}
      <div className="plist flex w-[138px] shrink-0 flex-col gap-1 border-r border-white/[0.075] pr-3.5">
        {prefs.presets.map((x) => {
          const active = x.id === p.id;
          return (
            <button
              key={x.id}
              type="button"
              className={cn(
                "pi flex h-8 items-center rounded-md px-2.5 text-left text-[13px] transition-colors duration-150",
                active
                  ? "on bg-white/[0.085] font-semibold text-ink"
                  : "text-ink-muted hover:bg-white/[0.04] hover:text-ink",
              )}
              onClick={() =>
                prefsStore.update((old) => ({ ...old, activePresetId: x.id, overrides: {}, subOverrides: {} }))
              }
            >
              <span className="truncate">{x.name}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={add}
          aria-label="新建预设"
          className="pi mt-1 flex h-8 items-center justify-center rounded-md border border-dashed border-white/[0.12] text-ink-muted transition-colors hover:border-white/[0.24] hover:bg-white/[0.04] hover:text-ink"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 右侧详情 */}
      <div className="min-w-0 flex-1">
        <div className="mb-3.5 flex items-center gap-2">
          <div className="name flex h-8 flex-1 items-center rounded-md border border-white/[0.1] bg-white/[0.045] px-2.5 transition-colors focus-within:border-accent/60 focus-within:bg-white/[0.065]">
            <input
              value={p.name}
              onChange={(e) => {
                const name = e.target.value;
                prefsStore.update((old) => ({
                  ...old,
                  presets: old.presets.map((x) => (x.id === p.id ? { ...x, name } : x)),
                }));
              }}
              className="w-full bg-transparent text-[13.5px] font-medium text-ink outline-none"
            />
          </div>
          <Button
            variant="danger"
            size="md"
            onClick={remove}
            disabled={prefs.presets.length <= 1}
            title="删除预设"
            className="del h-8 px-2.5 text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>删除</span>
          </Button>
        </div>

        <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">类别</div>
        <div className="tree mb-4 flex flex-col gap-1">
          {CATEGORY_ORDER.map((c) => {
            const subs = set.subs[c] ?? [];
            const on = p.filters.categories[c];
            const expanded = open === c;
            const enabledSubs = subs.filter((s) => p.filters.subs[subKey(c, s.id)] !== false).length;

            return (
              <div
                key={c}
                className={cn(
                  "g overflow-hidden rounded-lg border border-white/[0.065] bg-white/[0.03] transition-opacity duration-150",
                  !on && "off",
                )}
              >
                <div className="gh flex h-9 w-full items-center gap-2.5 px-3 text-[13px]">
                  <button
                    type="button"
                    onClick={() => toggleCat(c)}
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-2.5 text-left transition-opacity",
                      !on && "opacity-45",
                    )}
                  >
                    <img src={iconUrl(CATEGORY_ICON[c])} alt="" className="h-[18px] w-[18px] shrink-0 object-contain" />
                    <span className="truncate font-medium text-ink">{CATEGORY_NAMES[c]}</span>
                    {subs.length > 0 ? (
                      <span className="cnt text-xs tabular-nums text-ink-dim">
                        {enabledSubs}/{subs.length}
                      </span>
                    ) : null}
                  </button>

                  {subs.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setOpen(expanded ? null : c)}
                      aria-label="展开子类"
                      className="car flex h-6 w-6 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-white/[0.08] hover:text-ink"
                    >
                      <ChevronDown
                        className={cn("h-3.5 w-3.5 transition-transform duration-150", expanded && "rotate-180")}
                      />
                    </button>
                  ) : null}

                  <Switch checked={on} onCheckedChange={() => toggleCat(c)} ariaLabel={CATEGORY_NAMES[c]} />
                </div>

                <AnimatePresence initial={false}>
                  {expanded && subs.length > 0 ? (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.16, ease: EASE_TACTICAL }}
                      className="overflow-hidden"
                    >
                      <div className="subs2 flex flex-wrap gap-1.5 px-3 pt-0.5 pb-3 pl-9">
                        {subs.map((s) => {
                          const son = p.filters.subs[subKey(c, s.id)] !== false;
                          const seasonPic = c === "season" ? itemIcon(s.item) : null;
                          const tint =
                            c === "season" && s.color
                              ? s.color
                              : c === "extract"
                                ? "#49b87a"
                                : c === "hazard"
                                  ? "#d49c48"
                                  : "#c6ad7f";
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => toggleSub(c, s.id)}
                              className={cn(
                                `sc ${c} inline-flex h-[25px] items-center gap-1.5 rounded-[5px] border px-2 text-xs font-medium transition-all duration-150 active:scale-95`,
                                son
                                  ? "on text-ink"
                                  : "border-white/[0.09] bg-transparent text-ink-muted opacity-55 hover:opacity-85",
                              )}
                              style={
                                ({
                                  ...(s.color ? { "--c": s.color } : {}),
                                  ...(son
                                    ? {
                                        borderColor: `color-mix(in srgb, ${tint} 48%, transparent)`,
                                        backgroundColor: `color-mix(in srgb, ${tint} 16%, #17181b)`,
                                        color: "#ece9e2",
                                      }
                                    : c === "season" && s.color
                                      ? { color: s.color }
                                      : {}),
                                }) as CSSProperties
                              }
                            >
                              {seasonPic ? (
                                <span className="si">
                                  <img src={seasonPic} alt="" />
                                </span>
                              ) : s.icon ? (
                                <img src={iconUrl(s.icon)} alt="" className="h-3.5 w-3.5 shrink-0" />
                              ) : null}
                              {s.name}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            );
          })}
        </div>

        <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">显示</div>
        <div className="row flex h-10 items-center justify-between rounded-lg border border-white/[0.065] bg-white/[0.03] px-3.5 text-[13px]">
          <span>轨迹</span>
          <span className="r">
            <Switch
              checked={p.filters.trail}
              onCheckedChange={() => patch((f) => ({ ...f, trail: !f.trail }))}
              ariaLabel="轨迹"
            />
          </span>
        </div>
      </div>
    </div>
  );
}
