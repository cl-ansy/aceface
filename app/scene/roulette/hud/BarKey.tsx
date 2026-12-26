import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const OFF_COLORS = {
  main: "aria-disabled:border-key-main-off-lip aria-disabled:bg-key-main-off aria-disabled:text-key-main-off-text",
  side: "aria-disabled:border-key-side-off-lip aria-disabled:bg-key-side-off aria-disabled:text-key-side-off-text",
} as const;

/** Looks and presses as a disabled key does. */
const OFF =
  "aria-disabled:cursor-default aria-disabled:hover:brightness-100 aria-disabled:active:translate-none aria-disabled:active:[clip-path:none]";

/** A key that's off without being disabled, so it keeps its focus as a press turns it off. */
export function BarKey({
  variant,
  label,
  shortcut,
  isOn,
  onPress,
  className,
}: {
  variant: keyof typeof OFF_COLORS;
  label: string;
  shortcut: string;
  isOn: boolean;
  /** Does nothing by itself while the key is off. */
  onPress: () => void;
  className: string;
}) {
  return (
    <Button
      variant={variant}
      size={variant === "main" ? "action" : "side"}
      className={cn(OFF_COLORS[variant], OFF, className)}
      shortcut={shortcut}
      aria-disabled={!isOn}
      onClick={onPress}
    >
      {label}
    </Button>
  );
}
