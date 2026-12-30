import type { IconType } from "react-icons";

/** A key at the side of the bar's own. */
export type SideAction = {
  readonly label: string;
  /** Shown bare in place of the key, and then the label only names it. */
  readonly Icon?: IconType;
  readonly letter?: string;
  readonly disabled: boolean;
  /** Basic strategy's pick, while hints are on. */
  readonly isBest?: boolean;
  readonly onClick: () => void;
};
