import { forwardRef } from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

const Switch = forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      `rounded-control border-edge bg-surface-raised
      data-[state=checked]:bg-accent focus-visible:focus-ring inline-flex h-7
      w-12 shrink-0 items-center border-2 disabled:cursor-not-allowed
      disabled:opacity-50`,
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className="bg-text data-[state=checked]:bg-accent-text block size-4
        data-[state=checked]:translate-x-6 data-[state=unchecked]:translate-x-1"
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
