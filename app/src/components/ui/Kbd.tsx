import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export interface KbdButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  invalid?: boolean;
}

/** 键帽按钮：热键录入时沙金高亮，冲突时标红。 */
export function KbdButton({ active, invalid, className, children, ...props }: KbdButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        "key inline-flex min-w-[64px] h-7 items-center justify-center rounded-md px-2.5 font-mono text-xs font-medium tracking-tight transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-accent/55 active:scale-[0.96]",
        active
          ? "on bg-accent text-accent-ink font-bold border border-accent shadow-[0_0_14px_rgba(198,173,127,0.3)]"
          : invalid
            ? "bad bg-danger/12 text-danger border border-danger/55 hover:bg-danger/18"
            : "bg-white/[0.06] text-ink border border-white/[0.11] shadow-[inset_0_-1px_0_rgba(0,0,0,0.45)] hover:bg-white/[0.12] hover:border-white/[0.18]",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
