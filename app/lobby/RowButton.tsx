import type { ReactNode } from "react";

/** A row of a panel or a sheet that's one button, with what it leads to or does at its right end. */
export function RowButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="focus-visible:focus-ring flex h-14 w-full items-center gap-3
        -outline-offset-3!"
      onClick={onClick}
    >
      <span className="mr-auto">{label}</span>
      {children}
    </button>
  );
}
