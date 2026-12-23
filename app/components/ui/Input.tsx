import { forwardRef } from "react";

import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        `rounded-control border-edge bg-surface-raised text-text text-state
        font-condensed placeholder:text-text-muted selection:bg-accent
        selection:text-accent-text focus-visible:focus-ring block h-12 w-full
        border-2 px-3 font-black disabled:cursor-not-allowed
        disabled:opacity-50`,
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
