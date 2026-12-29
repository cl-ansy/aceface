import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";

/** One of a dev panel's choices. */
export function Choice({
  isOn,
  onClick,
  children,
}: {
  readonly isOn?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Button
      className="flex-auto px-1"
      variant={isOn === true ? "main" : "side"}
      size="side"
      aria-pressed={isOn}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** A dev panel's row of choices. */
export function Row({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-0.5">
      {children}
    </div>
  );
}
