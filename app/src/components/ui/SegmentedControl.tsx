import { useId } from "react";
import { motion } from "motion/react";
import { cn } from "../../lib/cn";
import { SPRING_PILL } from "../../lib/motion";

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  size?: "sm" | "md";
  className?: string;
}

/** 分段切换器：平滑滑动选中底片；保留 `.seg` 和 `span` 兼容回归脚本。 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  size = "sm",
  className,
}: SegmentedControlProps<T>) {
  const layoutId = useId();
  return (
    <div
      role="radiogroup"
      className={cn(
        "seg inline-flex items-center rounded-md bg-white/[0.04] p-[2px] border border-white/[0.075] select-none",
        size === "sm" ? "h-[26px] text-xs" : "h-8 text-[13px]",
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <span
            key={opt.id}
            role="radio"
            aria-checked={active}
            tabIndex={0}
            onClick={() => onChange(opt.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onChange(opt.id);
              }
            }}
            className={cn(
              "relative z-0 flex h-full cursor-pointer items-center justify-center rounded-[4px] px-2.5 font-medium transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-accent/55",
              active ? "on text-ink" : "text-ink-muted hover:text-ink/85",
            )}
          >
            {active ? (
              <motion.i
                layoutId={`seg-${layoutId}`}
                transition={SPRING_PILL}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 rounded-[4px] bg-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
              />
            ) : null}
            {opt.label}
          </span>
        );
      })}
    </div>
  );
}
