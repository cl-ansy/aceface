import type { IconType } from "react-icons";

import { Button } from "@/components/ui/Button";
import type { ButtonProps } from "@/components/ui/Button";

/** One of the bar's actions as a bare icon, level with the keys' faces beside it. It has the bar's ground of its own, since under `wide` it's on the table. */
export function BarIcon({
  label,
  Icon,
  ...props
}: Pick<ButtonProps, "shortcut" | "disabled" | "aria-disabled" | "onClick"> & {
  label: string;
  Icon: IconType;
}) {
  return (
    <Button
      variant="icon"
      size="icon"
      className="bg-surface pb-lip wide:h-15 wide:w-12
        max-wide:pointer-events-auto size-11 -outline-offset-3!
        disabled:*:opacity-40 aria-disabled:cursor-default
        aria-disabled:*:opacity-40"
      aria-label={label}
      {...props}
    >
      <Icon aria-hidden className="size-6" />
    </Button>
  );
}
