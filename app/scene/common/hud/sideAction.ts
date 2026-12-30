import type { IconType } from "react-icons";

/** A key at the side of the bar's own. */
export type SideAction = {
  readonly label: string;
  /** Shown bare in place of the key, and then the label only names it. */
  readonly Icon?: IconType;
  readonly letter?: string;
  readonly disabled: boolean;
  /** Whether a hint picks this key. */
  readonly isHinted?: boolean;
  readonly onClick: () => void;
};
