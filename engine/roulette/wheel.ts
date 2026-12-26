/** Where the ball can land. The order round the wheel is the model's. */
export const POCKETS = [
  "0",
  "00",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "21",
  "22",
  "23",
  "24",
  "25",
  "26",
  "27",
  "28",
  "29",
  "30",
  "31",
  "32",
  "33",
  "34",
  "35",
  "36",
] as const;

export type Pocket = (typeof POCKETS)[number];

export const HIGHEST_NUMBER = 36;

const NUMBERS_START = POCKETS.indexOf("1");

/** The pocket for a number from 1 to 36. */
export function numberPocket(number: number): Pocket {
  const pocket = POCKETS[NUMBERS_START + number - 1];
  if (number < 1 || pocket === undefined) {
    throw new RangeError(`No pocket for ${number}`);
  }
  return pocket;
}

/** Every other number is black, and 0 and 00 are green. */
export const RED_POCKETS: ReadonlyArray<Pocket> = [
  "1",
  "3",
  "5",
  "7",
  "9",
  "12",
  "14",
  "16",
  "18",
  "19",
  "21",
  "23",
  "25",
  "27",
  "30",
  "32",
  "34",
  "36",
];
