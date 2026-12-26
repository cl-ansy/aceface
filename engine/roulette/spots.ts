import { HIGHEST_NUMBER, numberPocket, POCKETS, RED_POCKETS } from "./wheel.ts";
import type { Pocket } from "./wheel.ts";

export type SpotKind =
  | "straight"
  | "split"
  | "street"
  | "corner"
  | "sixLine"
  | "dozen"
  | "column"
  | "evenMoney";

/** A place on the layout that takes a bet, which wins when the ball lands in one of its pockets. */
export type Spot = {
  readonly id: string;
  readonly kind: SpotKind;
  readonly pockets: ReadonlyArray<Pocket>;
};

/** A stake comes back this many times over, shared among the spot's pockets, as if the wheel had no zeros. */
const FAIR_POCKET_COUNT = 36;

const COLUMN_COUNT = 3;
const DOZEN_SIZE = 12;
const LOW_COUNT = HIGHEST_NUMBER / 2;

const NUMBERS = Array.from({ length: HIGHEST_NUMBER }, (_, index) => index + 1);
/** The first number of each row of three. */
const ROW_STARTS = NUMBERS.filter((number) => number % COLUMN_COUNT === 1);

const ZERO_SPLITS: ReadonlyArray<ReadonlyArray<Pocket>> = [
  ["0", "00"],
  ["0", "1"],
  ["0", "2"],
  ["00", "2"],
  ["00", "3"],
];
const ZERO_STREETS: ReadonlyArray<ReadonlyArray<Pocket>> = [
  ["0", "1", "2"],
  ["0", "00", "2"],
  ["00", "2", "3"],
];

function hasRightNeighbor(number: number): boolean {
  return number % COLUMN_COUNT !== 0;
}

function hasRowBelow(number: number): boolean {
  return number + COLUMN_COUNT <= HIGHEST_NUMBER;
}

function insideSpot(kind: SpotKind, pockets: ReadonlyArray<Pocket>): Spot {
  return { id: pockets.join("-"), kind, pockets };
}

/** One spot from each start, on the numbers these offsets away. */
function gridSpots(
  kind: SpotKind,
  starts: ReadonlyArray<number>,
  offsets: ReadonlyArray<number>,
): ReadonlyArray<Spot> {
  return starts.map((start) =>
    insideSpot(
      kind,
      offsets.map((offset) => numberPocket(start + offset)),
    ),
  );
}

function outsideSpot(
  id: string,
  kind: SpotKind,
  covers: (number: number) => boolean,
): Spot {
  return { id, kind, pockets: NUMBERS.filter(covers).map(numberPocket) };
}

function isRed(number: number): boolean {
  return RED_POCKETS.includes(numberPocket(number));
}

export const SPOTS: ReadonlyArray<Spot> = [
  ...POCKETS.map((pocket) => insideSpot("straight", [pocket])),
  ...ZERO_SPLITS.map((pockets) => insideSpot("split", pockets)),
  ...gridSpots("split", NUMBERS.filter(hasRightNeighbor), [0, 1]),
  ...gridSpots("split", NUMBERS.filter(hasRowBelow), [0, 3]),
  ...ZERO_STREETS.map((pockets) => insideSpot("street", pockets)),
  ...gridSpots("street", ROW_STARTS, [0, 1, 2]),
  ...gridSpots(
    "corner",
    NUMBERS.filter((number) => hasRightNeighbor(number) && hasRowBelow(number)),
    [0, 1, 3, 4],
  ),
  ...gridSpots("sixLine", ROW_STARTS.filter(hasRowBelow), [0, 1, 2, 3, 4, 5]),
  ...[1, 2, 3].map((dozen) =>
    outsideSpot(
      `dozen${dozen}`,
      "dozen",
      (number) => Math.ceil(number / DOZEN_SIZE) === dozen,
    ),
  ),
  ...[1, 2, 3].map((column) =>
    outsideSpot(
      `column${column}`,
      "column",
      (number) => (number - column) % COLUMN_COUNT === 0,
    ),
  ),
  outsideSpot("red", "evenMoney", isRed),
  outsideSpot("black", "evenMoney", (number) => !isRed(number)),
  outsideSpot("odd", "evenMoney", (number) => number % 2 === 1),
  outsideSpot("even", "evenMoney", (number) => number % 2 === 0),
  outsideSpot("low", "evenMoney", (number) => number <= LOW_COUNT),
  outsideSpot("high", "evenMoney", (number) => number > LOW_COUNT),
];

const SPOTS_BY_ID: ReadonlyMap<string, Spot> = new Map(
  SPOTS.map((spot) => [spot.id, spot]),
);

export function isSpotId(value: string): boolean {
  return SPOTS_BY_ID.has(value);
}

/** What a bet gives back once the ball lands, stake included, or 0 when it loses. */
export function spotCreditCents(
  spotId: string,
  amountCents: number,
  pocket: Pocket,
): number {
  const spot = SPOTS_BY_ID.get(spotId);
  if (spot === undefined) {
    throw new Error(`No spot ${spotId}`);
  }
  return spot.pockets.includes(pocket)
    ? (amountCents * FAIR_POCKET_COUNT) / spot.pockets.length
    : 0;
}
