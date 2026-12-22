import { forwardRef } from "react";
import * as MenuPrimitive from "@radix-ui/react-dropdown-menu";

import { cn } from "@/lib/utils";

const TRIGGER_GAP_PX = 8;

const Menu = MenuPrimitive.Root;
const MenuTrigger = MenuPrimitive.Trigger;

const MenuContent = forwardRef<
  React.ElementRef<typeof MenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Content>
>(({ className, sideOffset = TRIGGER_GAP_PX, ...props }, ref) => (
  <MenuPrimitive.Portal>
    <MenuPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        `rounded-panel border-panel bg-surface text-text shadow-panel z-50 flex
        max-h-(--radix-dropdown-menu-content-available-height) min-w-44 flex-col
        overflow-y-auto p-1.5`,
        className,
      )}
      {...props}
    />
  </MenuPrimitive.Portal>
));
MenuContent.displayName = MenuPrimitive.Content.displayName;

const MenuItem = forwardRef<
  React.ElementRef<typeof MenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Item>
>(({ className, ...props }, ref) => (
  <MenuPrimitive.Item
    ref={ref}
    className={cn(
      `rounded-control data-[highlighted]:bg-accent
      data-[highlighted]:text-accent-text flex min-h-9 shrink-0 cursor-pointer
      items-center px-2.5 text-sm font-semibold outline-none select-none
      data-[disabled]:pointer-events-none data-[disabled]:opacity-50
      pointer-coarse:min-h-11`,
      className,
    )}
    {...props}
  />
));
MenuItem.displayName = MenuPrimitive.Item.displayName;

export { Menu, MenuTrigger, MenuContent, MenuItem };
