export const BAR_ID = "your-seat";
/** What's along the top of the lobby. Labels in the scene stay between it and the bar. */
export const LOBBY_HEADER_ID = "lobby-header";

/** For a button that goes away once pressed, such as Leave, Sit or Surrender: hands its focus to the bar rather than losing it. */
export function focusBar(): void {
  document.getElementById(BAR_ID)?.focus();
}
