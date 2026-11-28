// 鼠标停在合并标注上时弹出的明细列表。

import { motion } from "motion/react";
import type { ClusterHover } from "../../map/annotationsLayer";
import { iconUrl } from "../../map/icons";
import { CARD_POP } from "../../lib/motion";

export function ClusterCard({ hover, maxW, maxH }: { hover: ClusterHover; maxW: number; maxH: number }) {
  const rows = hover.parts.length;
  const left = Math.max(12, Math.min(hover.x + 28, maxW - 248));
  const top = Math.max(12, Math.min(hover.y - 24, maxH - rows * 28 - 28));

  return (
    <motion.div
      variants={CARD_POP}
      initial="initial"
      animate="animate"
      exit="exit"
      style={{ left, top }}
      className="card ccluster otm-glass-solid pointer-events-none absolute z-20 min-w-[200px] rounded-lg px-2.5 py-2"
    >
      {hover.parts.map((p) => (
        <div className="crow flex h-7 items-center gap-2 text-[13px]" key={p.sub || p.name}>
          <img src={iconUrl(p.icon)} alt="" className="h-[18px] w-[18px] shrink-0 object-contain" />
          <span className="whitespace-nowrap text-ink">{p.name}</span>
          {p.floors?.length ? (
            <span className="ctag rounded bg-white/[0.08] px-1.5 py-0.5 text-[10.5px] font-medium leading-none text-ink/90">
              {p.floors.join("·")}
            </span>
          ) : null}
          <b className="ml-auto pl-3 font-semibold tabular-nums text-ink-muted">{p.count}</b>
        </div>
      ))}
    </motion.div>
  );
}
