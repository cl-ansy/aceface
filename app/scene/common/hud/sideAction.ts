/** A key at the side of the bar's own. */
export type SideAction = {
  readonly label: string;
  readonly letter?: string;
  readonly disabled: boolean;
  /** Basic strategy's pick, while hints are on. */
  readonly isBest?: boolean;
  readonly onClick: () => void;
};
