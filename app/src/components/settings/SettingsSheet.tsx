// 设置面板：Radix Dialog + 左侧垂直图标导航 + 分页切换动效。

import { useState, type ComponentType } from "react";
import { motion } from "motion/react";
import { Database, Eye, Keyboard, Layers, MapPin, SlidersHorizontal, X } from "lucide-react";
import type { AnnotationSet } from "../../data/annotations";
import type { DataBundle } from "../../data/loader";
import { cn } from "../../lib/cn";
import { FAST_FADE, SPRING_PILL } from "../../lib/motion";
import { Dialog } from "../ui/Dialog";
import { PresetEditor } from "./PresetEditor";
import { DisplayPanel } from "./DisplayPanel";
import { OverlayPanel } from "./OverlayPanel";
import { HotkeyPanel } from "./HotkeyPanel";
import { LocatePanel } from "./LocatePanel";
import { DataPanel } from "./DataPanel";

type TabId = "presets" | "display" | "overlay" | "hotkeys" | "locate" | "data";

const TABS: { id: TabId; label: string; icon: ComponentType<{ className?: string; strokeWidth?: number }> }[] = [
  { id: "presets", label: "预设", icon: SlidersHorizontal },
  { id: "display", label: "显示", icon: Eye },
  { id: "overlay", label: "叠加层", icon: Layers },
  { id: "hotkeys", label: "热键", icon: Keyboard },
  { id: "locate", label: "定位", icon: MapPin },
  { id: "data", label: "数据", icon: Database },
];

export interface SettingsSheetProps {
  open: boolean;
  set: AnnotationSet;
  data: DataBundle;
  mock: boolean;
  onClose: () => void;
}

export function SettingsSheet({ open, set, data, mock, onClose }: SettingsSheetProps) {
  const [tab, setTab] = useState<TabId>("presets");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="设置"
      className="h-[540px] max-h-[calc(100vh-48px)] w-[760px] max-w-[calc(100vw-32px)] rounded-xl"
    >
      {/* 左侧导航栏 */}
      <nav className="tabs flex w-[152px] shrink-0 flex-col gap-1 border-r border-white/[0.075] bg-[#121315] p-2.5">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "tab relative z-0 flex h-8 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-accent/55",
                active ? "on text-ink font-semibold" : "text-ink-muted hover:text-ink hover:bg-white/[0.04]",
              )}
            >
              {active ? (
                <motion.span
                  layoutId="otm-settings-tab"
                  transition={SPRING_PILL}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 rounded-md bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                />
              ) : null}
              <Icon
                className={cn("h-4 w-4 shrink-0 transition-colors", active ? "text-accent" : "text-ink-dim")}
                strokeWidth={1.85}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* 右侧内容区 */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭设置"
          className="absolute top-3 right-3 z-10 flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-white/[0.08] hover:text-ink active:scale-95"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>

        <div className="sbody flex-1 overflow-y-auto py-5 pl-6 pr-11">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={FAST_FADE}
          >
            {tab === "presets" ? <PresetEditor set={set} /> : null}
            {tab === "display" ? <DisplayPanel /> : null}
            {tab === "overlay" ? <OverlayPanel /> : null}
            {tab === "hotkeys" ? <HotkeyPanel /> : null}
            {tab === "locate" ? <LocatePanel /> : null}
            {tab === "data" ? <DataPanel data={data} mock={mock} /> : null}
          </motion.div>
        </div>
      </div>
    </Dialog>
  );
}
