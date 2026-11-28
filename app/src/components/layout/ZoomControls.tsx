// 右下角缩放与视角复位控件。

import { Maximize2, Minus, Plus } from "lucide-react";
import { Tooltip } from "../ui/Tooltip";

export interface ZoomControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}

export function ZoomControls({ onZoomIn, onZoomOut, onFit }: ZoomControlsProps) {
  return (
    <div className="otm-glass absolute right-3 bottom-3 z-20 flex flex-col gap-0.5 rounded-lg p-1">
      <Tooltip content="放大" side="left">
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="放大"
          className="flex h-7 w-7 items-center justify-center rounded-[5px] text-ink-muted transition-colors duration-150 hover:bg-white/[0.08] hover:text-ink active:scale-90"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </Tooltip>
      <Tooltip content="缩小" side="left">
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="缩小"
          className="flex h-7 w-7 items-center justify-center rounded-[5px] text-ink-muted transition-colors duration-150 hover:bg-white/[0.08] hover:text-ink active:scale-90"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </Tooltip>
      <div className="mx-1 my-0.5 h-px bg-white/[0.08]" />
      <Tooltip content="适应窗口" side="left">
        <button
          type="button"
          onClick={onFit}
          aria-label="适应窗口"
          className="flex h-7 w-7 items-center justify-center rounded-[5px] text-ink-muted transition-colors duration-150 hover:bg-white/[0.08] hover:text-ink active:scale-90"
        >
          <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.85} />
        </button>
      </Tooltip>
    </div>
  );
}
