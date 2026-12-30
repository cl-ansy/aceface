import { forwardRef } from "react";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { KEY_VARIANTS } from "@/styles/keyVariants";
import type { KeyVariant } from "@/styles/keyVariants";

const KEY =
  "key caps inline-flex min-w-0 items-center justify-center whitespace-nowrap hover:brightness-114 disabled:pointer-events-none";

const KEY_STYLES: Readonly<Record<KeyVariant, string>> = {
  hit: "border-key-hit-lip bg-key-hit text-key-hit-text disabled:border-key-hit-off-lip disabled:bg-key-hit-off disabled:text-key-hit-off-text",
  stand:
    "border-key-stand-lip bg-key-stand text-key-stand-text disabled:border-key-stand-off-lip disabled:bg-key-stand-off disabled:text-key-stand-off-text",
  double:
    "border-key-double-lip bg-key-double text-key-double-text disabled:border-key-double-off-lip disabled:bg-key-double-off disabled:text-key-double-off-text",
  split:
    "border-key-split-lip bg-key-split text-key-split-text disabled:border-key-split-off-lip disabled:bg-key-split-off disabled:text-key-split-off-text",
  main: "border-key-main-lip bg-key-main text-key-main-text disabled:border-key-main-off-lip disabled:bg-key-main-off disabled:text-key-main-off-text",
  side: "border-key-side-lip bg-key-side text-key-side-text disabled:border-key-side-off-lip disabled:bg-key-side-off disabled:text-key-side-off-text",
};

const buttonVariants = cva("shrink-0", {
  variants: {
    variant: {
      ...KEY_STYLES,
      /** A plain stroke: the menu, a chevron or close. */
      icon: "text-text focus-visible:focus-ring inline-flex items-center justify-center",
      link: "text-text focus-visible:focus-ring inline-flex items-center underline underline-offset-4",
    },
    size: {
      /** In the bar, and a sheet's at its foot. */
      action: "text-action-phone bar:h-15 bar:text-action h-14 px-2",
      /** Above the bar, in an empty box or in a panel. */
      side: "text-side-phone bar:text-side h-11 px-3",
      icon: "size-12",
      /** Flush with the screen's edge, which would cut off a ring outside it. */
      flushIcon: "size-12 -outline-offset-3!",
      link: "min-h-11",
    },
  },
  compoundVariants: [{ variant: [...KEY_VARIANTS], className: KEY }],
  defaultVariants: {
    variant: "main",
    size: "action",
  },
});

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    /** The key that does the same, shown at the button's right edge. An icon has no room for it. */
    shortcut?: string;
    /** Whether a hint picks this key. */
    isHinted?: boolean;
    "aria-keyshortcuts"?: never;
    "data-hinted"?: never;
  };

function KeyHint({ letter }: { letter: string }) {
  return (
    <span
      aria-hidden
      className="text-key-hint pointer-fine:bar:block absolute right-3 hidden"
    >
      {letter}
    </span>
  );
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, shortcut, isHinted, children, ...props },
    ref,
  ) => (
    <button
      ref={ref}
      type="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
      aria-keyshortcuts={shortcut}
      data-hinted={isHinted || undefined}
    >
      {children}
      {isHinted && <span className="sr-only">(hint)</span>}
      {shortcut && variant !== "icon" && <KeyHint letter={shortcut} />}
    </button>
  ),
);
Button.displayName = "Button";

export { Button };
