import * as SliderPrimitive from "@radix-ui/react-slider";
import { cn } from "../../lib/cn";

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onValueChange: (value: number) => void;
  ariaLabel?: string;
  className?: string;
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onValueChange,
  ariaLabel,
  className,
}: SliderProps) {
  return (
    <SliderPrimitive.Root
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={([v]) => {
        if (typeof v === "number") onValueChange(v);
      }}
      aria-label={ariaLabel}
      className={cn(
        "relative flex h-5 w-40 touch-none items-center select-none cursor-pointer group",
        className,
      )}
    >
      <SliderPrimitive.Track className="relative h-[4px] w-full grow overflow-hidden rounded-full bg-white/[0.12]">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-accent" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block h-3.5 w-3.5 rounded-full bg-[#f0ede6] shadow-[0_1px_6px_rgba(0,0,0,0.65)] ring-2 ring-[#131416]/50 transition-transform duration-150 group-hover:scale-110 focus-visible:scale-115 focus-visible:outline-none focus-visible:ring-accent" />
    </SliderPrimitive.Root>
  );
}
