// 赛季文件详情（v2-d-doc.png）：右侧抽屉，只讲点开的这一个点。

import { motion } from "motion/react";
import { ChevronLeft, ExternalLink, Minus, Plus } from "lucide-react";
import { layerName } from "../../data/annotations";
import type { Position } from "../../types";
import type { SeasonPack, SeasonPoint, SeasonType } from "../../data/season/types";
import { photoUrl } from "../../data/season/types";
import { itemIcon } from "../../data/season/icons";
import { DRAWER_RIGHT, FAST_FADE } from "../../lib/motion";

/** 外部链接。Tauri 里优先走壳的命令，浏览器里就是开新标签页。 */
export function openExternal(url: string) {
  const tauri = (window as unknown as { __TAURI__?: { core?: { invoke?: (c: string, a: unknown) => Promise<unknown> } } })
    .__TAURI__;
  if (tauri?.core?.invoke) {
    tauri.core
      .invoke("plugin:opener|open_url", { url })
      .catch(() => window.open(url, "_blank", "noopener"));
    return;
  }
  window.open(url, "_blank", "noopener");
}

function floorText(p: SeasonPoint): string {
  if (p.floor) return layerName(p.floor);
  return p.floorLabel ?? "地面";
}

function distance(pos: Position | null, p: SeasonPoint): number | null {
  if (!pos) return null;
  return Math.round(Math.hypot(p.x - pos.x, p.z - pos.z));
}

function FileShape({ color }: { color?: string }) {
  return (
    <svg
      className="dibg h-6 w-6 opacity-85"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={color ? { color } : undefined}
      aria-hidden="true"
    >
      <path d="M6.6 2.4h6.9l3.9 3.9v15.3H6.6z" />
      <path d="M13.5 2.4v3.9h3.9" />
    </svg>
  );
}

export interface SeasonSheetProps {
  pack: SeasonPack;
  type: SeasonType;
  point: SeasonPoint;
  pos: Position | null;
  today: { count: number; limit: number } | null;
  onBump: (delta: number) => void;
  onClose: () => void;
}

export function SeasonSheet(props: SeasonSheetProps) {
  const { pack, type, point, pos, today, onBump, onClose } = props;
  const photo = point.images[0] ? photoUrl(pack, point.images[0]) : null;
  const d = distance(pos, point);
  const icon = itemIcon(type.item);
  const pointKey = `${type.id}:${point.x}:${point.z}:${point.desc.slice(0, 12)}`;

  return (
    <motion.aside
      variants={DRAWER_RIGHT}
      initial="initial"
      animate="animate"
      exit="exit"
      className="drawer dpane otm-glass-solid absolute top-3 right-3 z-30 flex max-h-[calc(100%-24px)] w-[400px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl"
    >
      {/* 头部 */}
      <div className="dh flex items-center gap-3 px-4 pt-4 pb-3.5">
        <button
          type="button"
          className="dback flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-ink-muted transition-colors duration-150 hover:bg-white/[0.12] hover:text-ink active:scale-95"
          onClick={onClose}
          title="返回"
          aria-label="返回"
        >
          <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={2.1} />
        </button>

        <span
          className="dibox relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.05] border"
          style={{ borderColor: `${type.color}55` }}
        >
          <FileShape color={type.color} />
          {icon ? (
            <img
              key={type.id}
              className="ditem absolute inset-0 h-full w-full object-contain p-1"
              src={icon}
              width={44}
              height={44}
              alt=""
              onError={(e) => {
                e.currentTarget.style.visibility = "hidden";
              }}
            />
          ) : null}
        </span>

        <div className="min-w-0 flex-1">
          <div className="dtt truncate text-[17px] font-bold leading-tight text-ink">{type.name}</div>
          <div className="dst mt-0.5 text-xs text-ink-muted">赛季文件</div>
        </div>
      </div>

      {/* 切换不同点位时内容立即切换并柔和淡入 */}
      <motion.div
        key={pointKey}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FAST_FADE}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        <div className="dphoto mx-4 grid h-[228px] shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.04] border border-white/[0.06]">
          {photo ? (
            <img
              src={photo}
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
            />
          ) : (
            <FileShape color={type.color} />
          )}
        </div>

        <div className="ddesc px-4 pt-3.5 text-[14px] leading-relaxed text-ink/95">{point.desc}</div>

        <div className="dmeta flex items-center gap-2 px-4 pt-2.5 pb-3.5">
          <span className="fc">{floorText(point)}</span>
          {d !== null ? (
            <span className="dpm rounded-md bg-accent/14 px-2 py-0.5 text-xs font-bold tabular-nums text-accent">
              {d}m
            </span>
          ) : null}
        </div>
      </motion.div>

      {/* 今日计数 */}
      {today ? (
        <div className="drow flex items-center gap-3 border-t border-white/[0.075] px-4 py-3 text-[13px]">
          <span className="dkey w-11 shrink-0 text-ink-muted">今日</span>
          <span className="dtoday tabular-nums text-ink-muted">
            <b className="text-[17px] font-bold text-ink">{today.count}</b> / {today.limit}
          </span>
          <span className="cnt2 ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onBump(-1)}
              disabled={today.count <= 0}
              title="减一"
              aria-label="减一"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.07] text-ink transition-colors hover:bg-white/[0.14] active:scale-90 disabled:opacity-30"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={() => onBump(1)}
              disabled={today.count >= today.limit}
              title="加一"
              aria-label="加一"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.07] text-ink transition-colors hover:bg-white/[0.14] active:scale-90 disabled:opacity-30"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
            </button>
          </span>
        </div>
      ) : null}

      {/* 署名 */}
      <div className="src border-t border-white/[0.075] px-4 py-2.5 text-[11.5px] text-ink-dim">
        <a
          href={pack.source.url}
          onClick={(e) => {
            e.preventDefault();
            openExternal(pack.source.url);
          }}
          className="inline-flex items-center gap-1 text-ink-muted transition-colors hover:text-ink"
        >
          <span>位置与照片：{pack.source.name}</span>
          <ExternalLink className="h-3 w-3 opacity-70" />
        </a>
      </div>
    </motion.aside>
  );
}
