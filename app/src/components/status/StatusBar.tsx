// 地图与对局状态头（DESIGN 7.8）：停靠侧栏展开时在侧栏顶部，收起时退回左下角紧凑条。
// 地图选择弹层（.maplist）挂在侧栏外部，避免被折叠裁剪。

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, ChevronDown, FolderOpen } from "lucide-react";
import type { MapChoice, MapMeta } from "../../data/mapsMeta";
import { layerName } from "../../data/annotations";
import type { AppState } from "../../state";
import { clock, duration, mmss } from "../../util";
import { iconUrl } from "../../map/icons";
import { cn } from "../../lib/cn";
import { CARD_POP, POPOVER_UP } from "../../lib/motion";

export interface StatusBarProps {
  state: AppState;
  meta: MapMeta | null;
  gameMap: string | null;
  mapLabel: string;
  choices: MapChoice[];
  layer: number;
  staleSeconds: number;
  ageSeconds: number | null;
  manualMap: string | null;
  onPickMap: (gameMap: string | null) => void;
  season: { count: number; limit: number } | null;
  onOpenSeason: () => void;
  /** 地图列表是否打开（由外层协调，确保弹层挂在工作区不被侧栏裁掉）。 */
  mapMenuOpen: boolean;
  onToggleMapMenu: () => void;
  variant: "sidebar" | "floating";
}

export function StatusBar(props: StatusBarProps) {
  const {
    state,
    meta,
    mapLabel,
    layer,
    staleSeconds,
    ageSeconds,
    season,
    onOpenSeason,
    mapMenuOpen,
    onToggleMapMenu,
    variant,
  } = props;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const raid = state.raid;
  const inRaid = !!raid?.started;
  const noGameDir = state.paths !== null && !state.paths.game_dir;
  const noMap = !meta;
  const waitingShot = inRaid && !state.position;
  const stale = inRaid && !!state.position && ageSeconds !== null && ageSeconds >= staleSeconds;

  const dotClass = noGameDir
    ? "red bg-danger"
    : noMap || waitingShot
      ? "yellow bg-accent otm-dot-wait"
      : inRaid
        ? "bg-ok otm-dot-live"
        : "gray bg-[#5f5e59]";

  const mode = state.mode === "Pve" ? "PVE" : state.mode === "PvpSeason" ? "赛季" : state.mode === "Regular" ? "PVP" : null;
  const floor = inRaid && meta?.layers && layer >= 0 ? layerName(meta.layers[layer].name) : null;

  if (variant === "floating") {
    return (
      <div className="status otm-glass absolute bottom-3 left-3 z-20 flex h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] text-ink-muted">
        <span className={cn("dot h-2 w-2 shrink-0 rounded-full", dotClass)} />
        {noGameDir ? (
          <span className="err flex items-center gap-1.5 font-medium text-danger">
            <FolderOpen className="h-4 w-4" strokeWidth={1.8} />
            选择游戏目录
          </span>
        ) : (
          <button
            type="button"
            className="mapbtn group flex items-center gap-1 font-semibold text-ink transition-colors hover:text-accent outline-none"
            onClick={onToggleMapMenu}
          >
            <span>{noMap ? "选择地图" : mapLabel}</span>
            <ChevronDown
              className={cn("h-3.5 w-3.5 text-ink-muted transition-transform", mapMenuOpen && "rotate-180")}
              strokeWidth={2}
            />
          </button>
        )}
        {floor ? <span className="text-ink/85">{floor}</span> : null}
        {inRaid && raid ? <span className="tabular-nums">{duration(raid.started_at, now)}</span> : null}
        {waitingShot ? (
          <span className="warn flex items-center text-accent" title="进图后还没截过图">
            <Camera className="h-3.5 w-3.5" strokeWidth={1.9} />
          </span>
        ) : null}
        {stale && ageSeconds !== null ? (
          <span className="warn flex items-center gap-1 rounded bg-accent/15 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-accent">
            <Camera className="h-3.5 w-3.5" strokeWidth={2} />
            {mmss(ageSeconds)}
          </span>
        ) : null}
        {mode ? (
          <>
            <span className="h-3.5 w-px bg-white/[0.1]" aria-hidden="true" />
            <span>{mode}</span>
          </>
        ) : null}
        {inRaid && state.position ? (
          <b className="font-semibold tabular-nums text-ink">{clock(state.position.time)}</b>
        ) : null}
        {season ? (
          <button
            type="button"
            className="seas flex items-center gap-1.5 border-l border-white/[0.1] pl-2.5 text-ink-muted transition-colors hover:text-ink"
            onClick={onOpenSeason}
            title="赛季文件"
          >
            <img src={iconUrl("season")} alt="" className="block h-4 w-4" />
            <b className="font-bold tabular-nums text-[#8ea5ff]">{season.count}</b>
            <span className="of text-xs tabular-nums text-ink-muted">/ {season.limit}</span>
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="status border-b border-white/[0.075] px-3 py-3">
      {/* 第一行：状态点 + 当前地图切换 + 赛季计数 */}
      <div className="flex items-center gap-2">
        <span className={cn("dot h-2 w-2 shrink-0 rounded-full", dotClass)} />
        {noGameDir ? (
          <span className="err flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-medium text-danger">
            <FolderOpen className="h-4 w-4 shrink-0" strokeWidth={1.8} />
            <span className="truncate">选择游戏目录</span>
          </span>
        ) : (
          <button
            type="button"
            className="mapbtn group flex min-w-0 flex-1 items-center gap-1.5 text-left text-[15px] font-bold tracking-tight text-ink transition-colors hover:text-accent outline-none"
            onClick={onToggleMapMenu}
          >
            <span className="truncate">{noMap ? "选择地图" : mapLabel}</span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150 group-hover:text-accent",
                mapMenuOpen && "rotate-180",
              )}
              strokeWidth={2.1}
            />
          </button>
        )}

        {season ? (
          <button
            type="button"
            className="seas flex shrink-0 items-center gap-1 rounded-[5px] border border-white/[0.08] bg-white/[0.035] px-2 py-1 text-xs text-ink-muted transition-colors duration-150 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-ink"
            onClick={onOpenSeason}
            title="赛季文件"
          >
            <img src={iconUrl("season")} alt="" className="block h-3.5 w-3.5" />
            <b className="font-bold tabular-nums text-[#8ea5ff]">{season.count}</b>
            <span className="of text-[11px] tabular-nums text-ink-dim">/ {season.limit}</span>
          </button>
        ) : null}
      </div>

      {/* 第二行：楼层、对局时间、档案、上次截图时间、过时或等待截图提示 */}
      {(floor || (inRaid && raid) || mode || (inRaid && state.position) || waitingShot || stale) ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-4 text-[11.5px] text-ink-muted">
          {floor ? <span className="font-medium text-ink/85">{floor}</span> : null}
          {inRaid && raid ? <span className="tabular-nums">{duration(raid.started_at, now)}</span> : null}
          {mode ? <span>{mode}</span> : null}
          {inRaid && state.position ? (
            <b className="font-medium tabular-nums text-ink/90">{clock(state.position.time)}</b>
          ) : null}
          {waitingShot ? (
            <span className="warn inline-flex items-center text-accent" title="进图后还没截过图">
              <Camera className="h-3.5 w-3.5" strokeWidth={1.9} />
            </span>
          ) : null}
          {stale && ageSeconds !== null ? (
            <span className="warn inline-flex items-center gap-1 rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-accent">
              <Camera className="h-3 w-3" strokeWidth={2} />
              {mmss(ageSeconds)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export interface MapPickerPopoverProps {
  open: boolean;
  choices: MapChoice[];
  manualMap: string | null;
  sidebarOpen: boolean;
  onPickMap: (gameMap: string | null) => void;
  onClose: () => void;
}

export function MapPickerPopover({
  open,
  choices,
  manualMap,
  sidebarOpen,
  onPickMap,
  onClose,
}: MapPickerPopoverProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <>
          <div className="fixed inset-0 z-20" onClick={onClose} aria-hidden="true" />
          <motion.div
            key="maplist"
            variants={sidebarOpen ? CARD_POP : POPOVER_UP}
            initial="initial"
            animate="animate"
            exit="exit"
            className={cn(
              "maplist otm-glass-solid absolute z-30 flex w-[388px] max-w-[calc(100vw-28px)] flex-wrap gap-1.5 rounded-lg p-2.5",
              sidebarOpen ? "top-3 left-[256px]" : "bottom-14 left-3",
            )}
          >
            <span
              role="button"
              tabIndex={0}
              className={cn(
                "flex h-7 cursor-pointer items-center justify-center rounded-md px-2.5 text-[12.5px] font-medium transition-all duration-150 active:scale-95",
                manualMap === null
                  ? "on bg-accent text-accent-ink font-bold"
                  : "bg-white/[0.05] text-ink hover:bg-white/[0.1]",
              )}
              onClick={() => {
                onPickMap(null);
                onClose();
              }}
            >
              自动
            </span>
            {choices.map((c) => {
              const active = manualMap === c.gameMap;
              return (
                <span
                  key={c.gameMap}
                  role="button"
                  tabIndex={0}
                  className={cn(
                    "flex h-7 cursor-pointer items-center justify-center rounded-md px-2.5 text-[12.5px] font-medium transition-all duration-150 active:scale-95",
                    active
                      ? "on bg-accent text-accent-ink font-bold"
                      : "bg-white/[0.05] text-ink hover:bg-white/[0.1]",
                  )}
                  onClick={() => {
                    onPickMap(c.gameMap);
                    onClose();
                  }}
                >
                  {c.label}
                </span>
              );
            })}
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}
