import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 font-medium transition-all duration-150 select-none outline-none focus-visible:ring-2 focus-visible:ring-accent/55 disabled:opacity-35 disabled:pointer-events-none active:scale-[0.97]",
  {
    variants: {
      variant: {
        subtle:
          "bg-white/[0.055] text-ink border border-white/[0.09] hover:bg-white/[0.1] hover:border-white/[0.16]",
        ghost:
          "bg-transparent text-ink-muted hover:text-ink hover:bg-white/[0.06]",
        accent:
          "bg-accent text-accent-ink font-semibold hover:bg-accent-hover",
        danger:
          "bg-danger/10 text-danger border border-danger/25 hover:bg-danger/18 hover:border-danger/40",
        icon:
          "bg-transparent text-ink-muted hover:text-ink hover:bg-white/[0.07]",
      },
      size: {
        sm: "h-7 px-2.5 text-xs rounded-md",
        md: "h-8 px-3 text-[13px] rounded-md",
        pill: "h-8 px-3.5 text-[13px] rounded-full",
        icon: "h-7 w-7 rounded-md p-0",
        iconCircle: "h-8 w-8 rounded-full p-0",
      },
    },
    defaultVariants: {
      variant: "subtle",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
