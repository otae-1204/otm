import type { HTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export interface GlassPanelProps extends HTMLAttributes<HTMLDivElement> {
  solid?: boolean;
}

export function GlassPanel({ solid = false, className, ...props }: GlassPanelProps) {
  return (
    <div
      className={cn(solid ? "otm-glass-solid" : "otm-glass", "rounded-xl", className)}
      {...props}
    />
  );
}
