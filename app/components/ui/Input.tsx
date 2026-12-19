import { forwardRef } from "react";

import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          `rounded-control border-panel bg-surface-raised text-text
          placeholder:text-text-muted selection:bg-accent
          selection:text-accent-text focus-visible:focus-ring
          game-night:border-text-muted flex h-10 w-full px-3 py-2 text-sm
          file:border-0 file:bg-transparent file:text-sm file:font-medium
          disabled:cursor-not-allowed disabled:opacity-50
          pointer-coarse:min-h-11`,
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
