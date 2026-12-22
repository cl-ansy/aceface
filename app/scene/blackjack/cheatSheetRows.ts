import type {
  ChartHand,
  ChartRow,
  ChartSpot,
  PlayMove,
} from "@aceface/engine/blackjack";
import { UP_CARD_VALUES } from "@aceface/engine/blackjack";

import { PLAY_ACTION_KEYS } from "@/scene/blackjack/actions/actionSlots";

export type SheetCell = {
  readonly move: PlayMove;
  /** What to do when `move` isn't allowed, for a double or a surrender. */
  readonly otherwise: PlayMove | null;
  /** The move's key, then the fallback's in lower case, such as "Dh". */
  readonly code: string;
};

export type SheetRow = {
  readonly kind: ChartHand["kind"];
  readonly values: ReadonlyArray<number>;
  readonly label: string;
  readonly cells: ReadonlyArray<SheetCell>;
};

const ACE = 1;

export function cardLabel(value: number): string {
  return value === ACE ? "A" : String(value);
}

function sheetCell(ranked: ReadonlyArray<PlayMove>): SheetCell {
  const [move, next] = ranked;
  if (move === undefined || next === undefined) {
    throw new Error("Every hand can at least hit or stand");
  }
  const otherwise = move === "double" || move === "surrender" ? next : null;
  return {
    move,
    otherwise,
    code:
      PLAY_ACTION_KEYS[move] +
      (otherwise === null ? "" : PLAY_ACTION_KEYS[otherwise].toLowerCase()),
  };
}

function rowLabel(
  kind: ChartHand["kind"],
  values: ReadonlyArray<number>,
): string {
  const [first, last] = [values.at(0) ?? 0, values.at(-1) ?? 0];
  if (kind === "pair") {
    return `${cardLabel(first)},${cardLabel(first)}`;
  }
  return first === last ? String(first) : `${first}–${last}`;
}

function playsAlike(row: SheetRow, cells: ReadonlyArray<SheetCell>): boolean {
  return row.cells.every(({ code }, index) => code === cells[index]?.code);
}

/** The chart's rows for the cheat sheet, with neighbouring totals that play alike in one row. */
export function cheatSheetRows(
  chart: ReadonlyArray<ChartRow>,
): ReadonlyArray<SheetRow> {
  const rows: Array<SheetRow> = [];
  for (const { kind, value, moves } of chart) {
    const cells = moves.map(sheetCell);
    const previous = rows.at(-1);
    const joins =
      kind !== "pair" && previous?.kind === kind && playsAlike(previous, cells);
    const values = joins ? [...previous.values, value] : [value];
    const row = { kind, values, label: rowLabel(kind, values), cells };
    if (joins) {
      rows[rows.length - 1] = row;
    } else {
      rows.push(row);
    }
  }
  return rows;
}

/** Whether a row's cell for an up card is the one your hand is on. */
export function isSpot(
  spot: ChartSpot | null,
  row: SheetRow,
  upCardIndex: number,
): boolean {
  return (
    spot !== null &&
    spot.hand.kind === row.kind &&
    row.values.includes(spot.hand.value) &&
    UP_CARD_VALUES[upCardIndex] === spot.upCardValue
  );
}
