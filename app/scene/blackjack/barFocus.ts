export const BAR_ID = "your-seat";

/** Leave and Sit go away once pressed, so each hands its focus to the bar rather than losing it. */
export function focusBar(): void {
  document.getElementById(BAR_ID)?.focus();
}
