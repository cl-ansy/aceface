import { forwardRef } from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

const Switch = forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      `peer border-control data-[state=checked]:bg-accent
      data-[state=unchecked]:bg-line
      soft-brutal:data-[state=unchecked]:bg-surface-raised
      focus-visible:focus-ring inline-flex h-6 w-11 shrink-0 cursor-pointer
      items-center rounded-full transition-colors disabled:cursor-not-allowed
      disabled:opacity-50`,
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        `bg-text soft-brutal:bg-surface-raised border-control
        pointer-events-none block h-4 w-4 rounded-full transition-transform
        data-[state=checked]:translate-x-5.5
        data-[state=unchecked]:translate-x-1`,
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
