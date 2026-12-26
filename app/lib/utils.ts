import { clsx } from "clsx";
import type { ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The `--text-*` sizes in globals.css, which tailwind-merge would otherwise take for colors. */
export const TEXT_SIZES: ReadonlyArray<string> = [
  "action",
  "action-phone",
  "state",
  "side",
  "side-phone",
  "key-hint",
  "total-yours",
  "total-dealer",
  "total-other",
  "amount",
  "amount-other",
  "spot",
  "spot-phone",
  "title",
  "title-phone",
  "tab",
  "tab-phone",
  "heading",
  "chart",
  "body",
  "body-large",
  "help",
];

/** The `--spacing-*` sizes in globals.css, which tailwind-merge would otherwise keep beside the size they replace. */
export const SPACING_SIZES: ReadonlyArray<string> = [
  "keys",
  "side-key",
  "side-key-short",
  "lip",
];

const twMerge = extendTailwindMerge({
  extend: { theme: { text: [...TEXT_SIZES], spacing: [...SPACING_SIZES] } },
});

export function cn(...inputs: Array<ClassValue>) {
  return twMerge(clsx(inputs));
}
