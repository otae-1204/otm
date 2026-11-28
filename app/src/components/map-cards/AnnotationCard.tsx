// 点标注弹出的战术信息卡片。

import { motion } from "motion/react";
import { X } from "lucide-react";
import type { Annotation } from "../../data/annotations";
import { CATEGORY_NAMES } from "../../data/annotations";
import { iconUrl } from "../../map/icons";
import { meters } from "../../util";
import type { Position } from "../../types";
import { CARD_POP } from "../../lib/motion";

export function AnnotationCard({
  a,
  pos,
  x,
  y,
  maxW,
  maxH,
  onClose,
}: {
  a: Annotation;
  pos: Position | null;
  x: number;
  y: number;
  maxW: number;
  maxH: number;
  onClose: () => void;
}) {
  const d = pos ? Math.hypot(a.x - pos.x, a.z - pos.z) : null;
  const left = Math.max(12, Math.min(x + 18, maxW - 276));
  const top = Math.max(12, Math.min(y - 64, maxH - 128));

  return (
    <motion.div
      key={a.key}
      variants={CARD_POP}
      initial="initial"
      animate="animate"
      exit="exit"
      style={{ left, top }}
      className="card otm-glass-solid absolute z-20 w-[264px] rounded-lg p-3 text-[13px]"
    >
      <div className="flex items-start gap-2.5 pr-5">
        <img src={iconUrl(a.icon)} alt="" className="mt-0.5 h-5 w-5 shrink-0 object-contain" />
        <h4 className="m-0 min-w-0 flex-1 truncate text-[14px] font-semibold leading-snug text-ink">
          {a.name}
        </h4>
        {d !== null ? (
          <span className="shrink-0 text-[13px] font-bold tabular-nums text-accent">{meters(d)}</span>
        ) : null}
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="关闭"
        className="close absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-md text-ink-dim transition-colors hover:bg-white/[0.08] hover:text-ink"
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} />
      </button>

      <div className="meta mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
        <span className="tagc rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[11px] font-medium text-ink">
          {CATEGORY_NAMES[a.category]}
        </span>
        {a.floorTag ? (
          <span className="ctag rounded-md bg-accent/14 px-1.5 py-0.5 text-[11px] font-semibold text-accent">
            {a.floorTag}
          </span>
        ) : null}
        <span className="ml-auto font-mono text-[11px] tabular-nums text-ink-dim">
          {Math.round(a.x)}, {Math.round(a.z)}
        </span>
      </div>

      {a.note ? (
        <div className="meta mt-2 border-t border-white/[0.06] pt-2 text-xs leading-relaxed text-ink-muted">
          {a.note}
        </div>
      ) : null}
    </motion.div>
  );
}
