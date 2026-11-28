// 侧栏预设栏：单击切换，双击原地改名，右侧 + 新建预设。

import { useState } from "react";
import { motion } from "motion/react";
import { Plus } from "lucide-react";
import { activePreset, defaultFilters, newPresetId, prefsStore, usePrefs, type FilterState } from "../../prefs";
import { cn } from "../../lib/cn";
import { SPRING_PILL } from "../../lib/motion";
import { Tooltip } from "../ui/Tooltip";

export function PresetTabs() {
  const prefs = usePrefs();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const add = () => {
    const p = activePreset(prefs);
    const id = newPresetId();
    const filters: FilterState = p
      ? { ...p.filters, categories: { ...p.filters.categories }, subs: { ...p.filters.subs } }
      : defaultFilters(["extract", "transit", "lock", "hazard"]);
    const nextName = `预设 ${prefs.presets.length + 1}`;
    prefsStore.update((old) => ({
      ...old,
      presets: [...old.presets, { id, name: nextName, filters }],
      activePresetId: id,
      overrides: {},
      subOverrides: {},
    }));
    setRenaming(id);
    setDraft(nextName);
  };

  const commit = () => {
    if (!renaming) return;
    const name = draft.trim();
    if (name) {
      prefsStore.update((old) => ({
        ...old,
        presets: old.presets.map((x) => (x.id === renaming ? { ...x, name } : x)),
      }));
    }
    setRenaming(null);
  };

  return (
    <div className="presets flex flex-wrap items-center gap-1.5 border-b border-white/[0.075] px-3 py-2.5">
      {prefs.presets.map((p) => {
        const active = p.id === prefs.activePresetId;
        return (
          <button
            key={p.id}
            type="button"
            className={cn(
              "chip relative z-0 flex h-7 min-w-[68px] flex-1 items-center justify-center rounded-md px-2.5 text-[12.5px] font-medium transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-accent/55",
              active
                ? "on text-accent font-semibold"
                : "bg-white/[0.035] border border-white/[0.06] text-ink-muted hover:text-ink hover:bg-white/[0.065]",
            )}
            onClick={() =>
              prefsStore.update((old) => ({ ...old, activePresetId: p.id, overrides: {}, subOverrides: {} }))
            }
            onDoubleClick={() => {
              setRenaming(p.id);
              setDraft(p.name);
            }}
            title="双击改名"
          >
            {active ? (
              <motion.span
                layoutId="otm-active-preset"
                transition={SPRING_PILL}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 rounded-md bg-accent/[0.14] border border-accent/35"
              />
            ) : null}
            {renaming === p.id ? (
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commit();
                  if (e.key === "Escape") setRenaming(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-transparent text-center text-inherit font-inherit outline-none selection:bg-accent/30"
              />
            ) : (
              <span className="truncate">{p.name}</span>
            )}
          </button>
        );
      })}
      <Tooltip content="新建预设">
        <button
          type="button"
          className="chip add flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.075] bg-white/[0.03] text-ink-dim transition-colors duration-150 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-ink active:scale-95"
          onClick={add}
          title="新建预设"
          aria-label="新建预设"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.1} />
        </button>
      </Tooltip>
    </div>
  );
}
