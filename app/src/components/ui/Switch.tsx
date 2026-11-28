import * as SwitchPrimitive from "@radix-ui/react-switch";
import { motion } from "motion/react";
import { cn } from "../../lib/cn";
import { SPRING_SNAPPY } from "../../lib/motion";

export interface SwitchProps {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  /** 纯展示模式（外层整行已经是按钮时使用，避免 button 嵌套 button）。 */
  decorative?: boolean;
}

export function Switch({
  checked,
  onCheckedChange,
  ariaLabel,
  disabled,
  className,
  decorative = false,
}: SwitchProps) {
  const trackClass = cn(
    "relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-accent/55",
    checked ? "bg-accent justify-end" : "bg-white/[0.14] justify-start",
    disabled && "opacity-40 pointer-events-none",
    className,
  );

  const thumb = (
    <motion.span
      layout
      transition={SPRING_SNAPPY}
      className={cn(
        "block h-[14px] w-[14px] rounded-full shadow-sm transition-colors duration-150",
        checked ? "bg-accent-ink" : "bg-[#9d9a93]",
      )}
    />
  );

  if (decorative) {
    return (
      <span aria-hidden="true" className={trackClass}>
        {thumb}
      </span>
    );
  }

  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      disabled={disabled}
      className={trackClass}
    >
      <SwitchPrimitive.Thumb asChild>{thumb}</SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );
}
