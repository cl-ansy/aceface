import type { LobbyTableView } from "../../apiContract.ts";

/** How many seats a table has left, as its label and its row say it. */
export function FreeSeats({
  seats,
  taken,
}: Pick<LobbyTableView, "seats" | "taken">) {
  const free = Math.max(seats - taken.length, 0);
  return free === 0 ? (
    <span>No seats free</span>
  ) : (
    <span>
      <span className="text-text font-bold">{free}</span>{" "}
      {free === 1 ? "seat free" : "seats free"}
    </span>
  );
}
