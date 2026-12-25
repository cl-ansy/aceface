import { forwardRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { LuX } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;

/** A sheet from the bottom edge, over the bar, its contents as wide as the bar's keys. */
const DialogContent = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="bg-scrim fixed inset-0 z-50" />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        `border-line bg-surface
        bar:max-w-[calc(var(--spacing-keys)+--spacing(12))] bar:px-safe-6
        bar:pt-2 bar:pb-[max(1.5rem,env(safe-area-inset-bottom))] px-safe-4
        fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] flex-col
        overflow-y-auto border-t-4 pt-1
        pb-[max(1rem,env(safe-area-inset-bottom))] outline-none`,
        className,
      )}
      {...props}
    >
      {children}
      {/* Last, so a sheet's first field is what takes focus. */}
      <DialogPrimitive.Close asChild>
        <Button
          variant="icon"
          size="flushIcon"
          aria-label="Close"
          className="bar:top-2
            bar:right-[max(0.75rem,env(safe-area-inset-right))] absolute top-1
            right-[env(safe-area-inset-right)]"
        >
          <LuX aria-hidden className="size-7" />
        </Button>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogTitle = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      `caps text-title-phone bar:text-title flex min-h-12 shrink-0 items-center
      pr-12`,
      className,
    )}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-body-large", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

/** A sheet's keys, half its width each: the side one first, if it has one. The main one alone fills a phone. */
function DialogKeys({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        `bar:*:only:col-span-1 bar:*:only:col-start-2 mt-5 grid grid-cols-2
        gap-2 *:only:col-span-2`,
        className,
      )}
      {...props}
    />
  );
}

/** Why what a sheet asked for didn't happen. */
function DialogError({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p role="alert" className={cn("text-error mt-2", className)} {...props} />
  );
}

export {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogKeys,
  DialogError,
};
