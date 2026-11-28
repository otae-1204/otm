// 统一动效配置：所有面板、弹窗、抽屉、标签与微交互共享同一套战术物理曲线。

import type { Transition, Variants } from "motion/react";

export const SPRING_SNAPPY: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 36,
  mass: 0.75,
};

export const SPRING_GENTLE: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 32,
  mass: 0.9,
};

export const SPRING_PILL: Transition = {
  type: "spring",
  stiffness: 560,
  damping: 38,
  mass: 0.65,
};

export const EASE_TACTICAL: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const FAST_FADE: Transition = {
  duration: 0.14,
  ease: EASE_TACTICAL,
};

export const MODAL_BACKDROP: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.18, ease: "easeOut" } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: "easeIn" } },
};

export const MODAL_SURFACE: Variants = {
  initial: { opacity: 0, scale: 0.96, y: 10 },
  animate: { opacity: 1, scale: 1, y: 0, transition: SPRING_GENTLE },
  exit: { opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.13, ease: "easeIn" } },
};

export const DRAWER_RIGHT: Variants = {
  initial: { opacity: 0, x: 28, scale: 0.985 },
  animate: { opacity: 1, x: 0, scale: 1, transition: SPRING_GENTLE },
  exit: { opacity: 0, x: 24, scale: 0.985, transition: { duration: 0.15, ease: "easeIn" } },
};

export const POPOVER_UP: Variants = {
  initial: { opacity: 0, y: 8, scale: 0.96 },
  animate: { opacity: 1, y: 0, scale: 1, transition: SPRING_SNAPPY },
  exit: { opacity: 0, y: 6, scale: 0.96, transition: { duration: 0.12, ease: "easeIn" } },
};

export const CARD_POP: Variants = {
  initial: { opacity: 0, scale: 0.94, y: 4 },
  animate: { opacity: 1, scale: 1, y: 0, transition: SPRING_SNAPPY },
  exit: { opacity: 0, scale: 0.95, y: 3, transition: { duration: 0.1, ease: "easeIn" } },
};

export const MINI_CARD_MOTION: Variants = {
  initial: { opacity: 0, y: -8, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1, transition: SPRING_SNAPPY },
  exit: { opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.12, ease: "easeIn" } },
};
