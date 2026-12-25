export const BAR_ID = "your-seat";

/** For a button that goes away once pressed, such as Leave, Sit or Surrender: hands its focus to the bar rather than losing it. */
export function focusBar(): void {
  document.getElementById(BAR_ID)?.focus();
}
