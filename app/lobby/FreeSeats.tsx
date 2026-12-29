/** How many seats a table or a lobby has left, as every row and label says it. */
export function FreeSeats({ free }: { free: number }) {
  return free <= 0 ? (
    <span>No seats free</span>
  ) : (
    <span>
      <span className="text-text font-bold">{free}</span>{" "}
      {free === 1 ? "seat free" : "seats free"}
    </span>
  );
}
