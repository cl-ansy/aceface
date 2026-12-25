import type {
  ClientEvent,
  PublicView,
  SeatNumber,
} from "@aceface/engine/blackjack";
import { CENTS_PER_CREDIT, SEAT_NUMBERS } from "@aceface/engine/blackjack";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import type { ChipDenomination } from "@/lib/chips";

/** A purse column holds at most this many chips before another starts. */
export const MAX_PURSE_COLUMN = 20;
/** A purse colours up when a round ends once it holds more than this many chips. */
export const MAX_PURSE_CHIPS = 70;
/**
 * A purse's top denomination is the largest it holds at least this many of.
 * Twelve keeps the starting balance off a boundary, where a small bet would
 * re-break the whole purse, and the purse within MAX_PURSE_CHIPS.
 */
export const PURSE_TOP_MIN = 12;
/** A purse draws its top denomination and the values just below it, this many in all. */
export const PURSE_DENOMINATIONS = 4;
/** The top denomination's columns. Each one below it takes one. */
export const PURSE_TOP_COLUMNS = 3;
/**
 * A purse's column places, from the player's left: room for the starting
 * purse's widest break. Between rounds a purse colours up to fit them.
 */
export const PURSE_SLOTS = PURSE_TOP_COLUMNS + PURSE_DENOMINATIONS - 1;

/** How many chips of one denomination a purse holds. */
export type PurseRun = {
  readonly denomination: ChipDenomination;
  readonly chips: number;
};

/**
 * A balance's chips by denomination, largest first: from the largest it
 * holds PURSE_TOP_MIN of, up to PURSE_TOP_COLUMNS columns of it, then the
 * rest broken greedily into the values just below it, PURSE_DENOMINATIONS
 * values in all, up to MAX_PURSE_CHIPS chips. What's left under them, and
 * a fraction of a credit, draws no chip.
 */
export function purseRuns(balanceCents: number): ReadonlyArray<PurseRun> {
  let credits = Math.floor(balanceCents / CENTS_PER_CREDIT);
  const topIndex = CHIP_DENOMINATIONS.findIndex(
    (denomination) => Math.floor(credits / denomination) >= PURSE_TOP_MIN,
  );
  let room = MAX_PURSE_CHIPS;
  const runs: Array<PurseRun> = [];
  const top = topIndex === -1 ? CHIP_DENOMINATIONS.length - 1 : topIndex;
  for (const denomination of CHIP_DENOMINATIONS.slice(
    top,
    top + PURSE_DENOMINATIONS,
  )) {
    const cap =
      runs.length === 0
        ? Math.min(room, PURSE_TOP_COLUMNS * MAX_PURSE_COLUMN)
        : room;
    const chips = Math.min(Math.floor(credits / denomination), cap);
    if (chips > 0) {
      runs.push({ denomination, chips });
      credits -= chips * denomination;
      room -= chips;
    }
  }
  return runs;
}

/**
 * A seat's chips, largest value first, and the slot each value's first
 * column stands in. A value's further columns stand to the left of it.
 */
export type Purse = {
  readonly runs: ReadonlyArray<PurseRun>;
  readonly places: ReadonlyMap<ChipDenomination, number>;
};

/** The chips a purse pays into its seat's boxes in one event, and the chips it gets back. */
export type PurseFlow = {
  readonly out: ReadonlyArray<ChipDenomination>;
  readonly back: ReadonlyArray<ChipDenomination>;
};

const NO_FLOW: PurseFlow = { out: [], back: [] };

type Counts = Map<ChipDenomination, number>;

function countsOf(runs: ReadonlyArray<PurseRun>): Counts {
  return new Map(runs.map(({ denomination, chips }) => [denomination, chips]));
}

function runsOf(counts: Counts): ReadonlyArray<PurseRun> {
  return CHIP_DENOMINATIONS.flatMap((denomination) => {
    const chips = counts.get(denomination) ?? 0;
    return chips > 0 ? [{ denomination, chips }] : [];
  });
}

function creditsOf(runs: ReadonlyArray<PurseRun>): number {
  return runs.reduce(
    (credits, { denomination, chips }) => credits + denomination * chips,
    0,
  );
}

function add(counts: Counts, denomination: ChipDenomination, chips = 1): void {
  counts.set(denomination, (counts.get(denomination) ?? 0) + chips);
}

/** The fewest chips of `values` worth `credits`, however many that is. Every value set here holds the 1. */
function fewestChips(
  credits: number,
  values: ReadonlyArray<ChipDenomination> = CHIP_DENOMINATIONS,
): Counts {
  const counts: Counts = new Map();
  let left = credits;
  for (const denomination of values) {
    const chips = Math.floor(left / denomination);
    if (chips > 0) {
      add(counts, denomination, chips);
      left -= chips * denomination;
    }
  }
  return counts;
}

function columnsOf(chips: number): number {
  return Math.ceil(chips / MAX_PURSE_COLUMN);
}

function columnsIn(counts: Counts): number {
  let columns = 0;
  for (const chips of counts.values()) {
    columns += columnsOf(chips);
  }
  return columns;
}

/**
 * The fewest chips of `values`, largest first, worth `credits` in at most
 * `columns` columns and fewer than `under` chips, with at least one of
 * each value, or undefined when there's no such mix.
 */
function fewestOf(
  credits: number,
  values: ReadonlyArray<ChipDenomination>,
  columns: number,
  under: number,
): Counts | undefined {
  let best: Counts | undefined;
  let bound = under;
  const chosen: Array<number> = [];
  const search = (
    index: number,
    left: number,
    columnsLeft: number,
    chips: number,
  ): void => {
    const value = values[index];
    const smaller = values[index + 1];
    if (value === undefined) {
      return;
    }
    if (smaller === undefined) {
      const count = left / value;
      if (
        Number.isInteger(count) &&
        count >= 1 &&
        columnsOf(count) <= columnsLeft &&
        chips + count < bound
      ) {
        chosen[index] = count;
        bound = chips + count;
        best = new Map(values.map((each, at) => [each, chosen[at] ?? 0]));
      }
      return;
    }
    const valuesAfter = values.length - index - 1;
    const most = Math.min(
      Math.floor((left - 1) / value),
      (columnsLeft - valuesAfter) * MAX_PURSE_COLUMN,
    );
    for (let count = most; count >= 1; count--) {
      const leftAfter = left - count * value;
      const columnsAfter = columnsLeft - columnsOf(count);
      // Fewer of this value leaves more for smaller ones, so neither the
      // chips needed nor the credits left can come back down from here.
      if (
        chips + count + Math.ceil(leftAfter / smaller) >= bound ||
        leftAfter > columnsAfter * MAX_PURSE_COLUMN * smaller
      ) {
        break;
      }
      chosen[index] = count;
      search(index + 1, leftAfter, columnsAfter, chips + count);
    }
  };
  search(0, credits, columns, 0);
  return best;
}

/** Every way to pick `size` of `values`, keeping their order. */
function choices<T>(values: ReadonlyArray<T>, size: number): Array<Array<T>> {
  if (size === 0) {
    return [[]];
  }
  return values.flatMap((value, index) =>
    choices(values.slice(index + 1), size - 1).map((rest) => [value, ...rest]),
  );
}

/**
 * `credits` in `values` standing in the fewest columns up to `columns`, then
 * the fewest chips, within `mostChips`, or undefined when no mix of them
 * fits.
 */
function fittingChips(
  credits: number,
  values: ReadonlyArray<ChipDenomination>,
  columns: number,
  mostChips = Number.POSITIVE_INFINITY,
): Counts | undefined {
  if (credits === 0) {
    return columns >= 0 ? new Map() : undefined;
  }
  for (let width = 1; width <= columns; width++) {
    let best: Counts | undefined;
    let bestChips = mostChips + 1;
    for (let size = 1; size <= Math.min(width, values.length); size++) {
      for (const picked of choices(values, size)) {
        const found = fewestOf(credits, picked, width, bestChips);
        if (found !== undefined) {
          best = found;
          bestChips = [...found.values()].reduce(
            (sum, chips) => sum + chips,
            0,
          );
        }
      }
    }
    if (best !== undefined) {
      return best;
    }
  }
  return undefined;
}

function addAll(counts: Counts, more: Counts): void {
  for (const [denomination, chips] of more) {
    add(counts, denomination, chips);
  }
}

/**
 * Adds `credits` of change in values under `below` to a purse: their
 * fewest chips if they fit its free columns, and otherwise in the fewest
 * columns that fit, then the fewest chips. When none fit, the dealer takes
 * its smallest value as well and makes change for the lot. A purse that
 * can't fit its columns even then keeps what fits, largest first, and the
 * HUD carries the rest.
 */
function makeChange(counts: Counts, credits: number, below: number): void {
  let pool = credits;
  let values = CHIP_DENOMINATIONS.filter((value) => value < below);
  for (;;) {
    const free = PURSE_SLOTS - columnsIn(counts);
    const fewest = fewestChips(pool, values);
    const change =
      columnsIn(fewest) <= free ? fewest : fittingChips(pool, values, free);
    if (change !== undefined) {
      addAll(counts, change);
      return;
    }
    const smallest = CHIP_DENOMINATIONS.findLast(
      (denomination) => (counts.get(denomination) ?? 0) > 0,
    );
    if (smallest === undefined) {
      break;
    }
    pool += smallest * (counts.get(smallest) ?? 0);
    counts.delete(smallest);
    values = CHIP_DENOMINATIONS.filter((value) => value <= smallest);
  }
  let columnsLeft = PURSE_SLOTS;
  for (const [denomination, chips] of fewestChips(pool, values)) {
    const kept = Math.min(chips, columnsLeft * MAX_PURSE_COLUMN);
    if (kept > 0) {
      add(counts, denomination, kept);
      columnsLeft -= columnsOf(kept);
    }
  }
}

/** A purse that has grown past its columns, laid back within them by making change for its smallest values. */
function withinColumns(counts: Counts): void {
  if (columnsIn(counts) > PURSE_SLOTS) {
    makeChange(counts, 0, 0);
  }
}

/**
 * Chips coming home during a round, standing in the purse's columns without
 * changing a chip it holds. Each one that fits goes in as it is, largest
 * first. The rest come home through the rack as the fewest chips of values
 * the purse holds that fit, and what those can't make waits at the rack
 * until the round ends.
 */
function comeHome(counts: Counts, back: ReadonlyArray<ChipDenomination>): void {
  let pool = 0;
  for (const denomination of back.toSorted((a, b) => b - a)) {
    add(counts, denomination);
    if (columnsIn(counts) > PURSE_SLOTS) {
      add(counts, denomination, -1);
      pool += denomination;
    }
  }
  for (const denomination of CHIP_DENOMINATIONS) {
    while ((counts.get(denomination) ?? 0) > 0 && denomination <= pool) {
      add(counts, denomination);
      if (columnsIn(counts) > PURSE_SLOTS) {
        add(counts, denomination, -1);
        break;
      }
      pool -= denomination;
    }
  }
}

/** A way to pay with a purse's chips, for the values from one on, in CHIP_DENOMINATIONS order. */
type Payment = {
  readonly matched: number;
  readonly chips: number;
  readonly counts: ReadonlyArray<number>;
};

function isBetterPayment(payment: Payment, than: Payment | null): boolean {
  return (
    than === null ||
    payment.matched > than.matched ||
    (payment.matched === than.matched && payment.chips < than.chips)
  );
}

/**
 * The chips a purse holds worth exactly `credits`, with as many of the
 * values in `matching` as it can, then the fewest chips, or undefined when
 * none add up to it.
 */
function exactPayment(
  counts: Counts,
  credits: number,
  matching: ReadonlyArray<ChipDenomination>,
): Counts | undefined {
  const values = CHIP_DENOMINATIONS.filter(
    (denomination) =>
      denomination <= credits && (counts.get(denomination) ?? 0) > 0,
  );
  const wanted: Counts = new Map();
  for (const denomination of matching) {
    add(wanted, denomination);
  }
  // What the values from each index on are worth together.
  const worthFrom = values.map((_, index) =>
    values
      .slice(index)
      .reduce(
        (sum, denomination) =>
          sum + denomination * (counts.get(denomination) ?? 0),
        0,
      ),
  );
  const found = new Map<string, Payment | null>();
  const search = (index: number, owed: number): Payment | null => {
    if (owed === 0) {
      return { matched: 0, chips: 0, counts: [] };
    }
    const value = values[index];
    if (value === undefined || owed > (worthFrom[index] ?? 0)) {
      return null;
    }
    const id = `${index}:${owed}`;
    const known = found.get(id);
    if (known !== undefined) {
      return known;
    }
    const worthAfter = worthFrom[index + 1] ?? 0;
    const most = Math.min(counts.get(value) ?? 0, Math.floor(owed / value));
    const least = Math.max(0, Math.ceil((owed - worthAfter) / value));
    let best: Payment | null = null;
    for (let count = most; count >= least; count--) {
      const rest = search(index + 1, owed - count * value);
      if (rest === null) {
        continue;
      }
      const payment = {
        matched: rest.matched + Math.min(count, wanted.get(value) ?? 0),
        chips: rest.chips + count,
        counts: [count, ...rest.counts],
      };
      if (isBetterPayment(payment, best)) {
        best = payment;
      }
    }
    found.set(id, best);
    return best;
  };
  const payment = search(0, credits);
  return payment === null
    ? undefined
    : new Map(
        values.map((value, index) => [value, payment.counts[index] ?? 0]),
      );
}

/**
 * Takes `credits` out of a purse: the chips it holds that add up to them,
 * as many of the values in `matching` as it can, then the fewest. When
 * none do, the chips in `matching` it holds, then its largest chips that
 * still fit, then its smallest chip left, whose change it keeps. A purse
 * that runs out pays what it has.
 */
function pay(
  counts: Counts,
  credits: number,
  matching: ReadonlyArray<ChipDenomination>,
): void {
  const exact = exactPayment(counts, credits, matching);
  if (exact !== undefined) {
    for (const [denomination, chips] of exact) {
      add(counts, denomination, -chips);
    }
    return;
  }
  let owed = credits;
  const take = (denomination: ChipDenomination) => {
    add(counts, denomination, -1);
    owed -= denomination;
  };
  for (const denomination of matching) {
    if ((counts.get(denomination) ?? 0) > 0 && denomination <= owed) {
      take(denomination);
    }
  }
  for (const denomination of CHIP_DENOMINATIONS) {
    while ((counts.get(denomination) ?? 0) > 0 && denomination <= owed) {
      take(denomination);
    }
  }
  const broken = CHIP_DENOMINATIONS.findLast(
    (denomination) => (counts.get(denomination) ?? 0) > 0,
  );
  if (owed > 0 && broken !== undefined) {
    const change = broken - owed;
    take(broken);
    makeChange(counts, change, broken);
  }
}

function chipsOf(runs: ReadonlyArray<PurseRun>): number {
  return runs.reduce((total, run) => total + run.chips, 0);
}

function fits(runs: ReadonlyArray<PurseRun>): boolean {
  const columns = runs.reduce((total, run) => total + columnsOf(run.chips), 0);
  return chipsOf(runs) <= MAX_PURSE_CHIPS && columns <= PURSE_SLOTS;
}

/**
 * A purse too big for its place, traded up: its smallest value for the
 * fewest chips worth as much, or the fewest chips in the fewest columns
 * that fit when those don't, then its two smallest, and so on, so it never breaks a
 * chip bigger than the ones it trades. Past every value it can still be
 * too big.
 */
function colouredUp(runs: ReadonlyArray<PurseRun>): ReadonlyArray<PurseRun> {
  let traded = runs;
  for (let kept = runs.length - 1; kept >= 0 && !fits(traded); kept--) {
    const counts = countsOf(runs.slice(0, kept));
    const credits = creditsOf(runs.slice(kept));
    const free = PURSE_SLOTS - columnsIn(counts);
    const fewest = fewestChips(credits);
    const room = MAX_PURSE_CHIPS - chipsOf(runs.slice(0, kept));
    addAll(
      counts,
      columnsIn(fewest) <= free
        ? fewest
        : (fittingChips(credits, CHIP_DENOMINATIONS, free, room) ?? fewest),
    );
    traded = runsOf(counts);
  }
  return traded;
}

function widthOf(run: PurseRun): number {
  return columnsOf(run.chips);
}

/**
 * Every value's columns side by side, largest on the left, the largest
 * value's first column in the slot right of its PURSE_TOP_COLUMNS, as far
 * as the purse has room. A purse wider than its slots spreads evenly past
 * both ends.
 */
function packedPlaces(
  runs: ReadonlyArray<PurseRun>,
): ReadonlyMap<ChipDenomination, number> {
  const widths = runs.map(widthOf);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const first = widths[0] ?? 0;
  const left =
    total > PURSE_SLOTS
      ? Math.floor((PURSE_SLOTS - total) / 2)
      : Math.max(0, Math.min(PURSE_TOP_COLUMNS - first, PURSE_SLOTS - total));
  const places = new Map<ChipDenomination, number>();
  let place = left - 1;
  runs.forEach((run, index) => {
    place += widths[index] ?? 0;
    places.set(run.denomination, place);
  });
  return places;
}

function isLaidOut(
  runs: ReadonlyArray<PurseRun>,
  places: ReadonlyMap<ChipDenomination, number>,
): boolean {
  let lastUsed = -1;
  for (const run of runs) {
    const place = places.get(run.denomination);
    if (place === undefined) {
      return false;
    }
    const leftmost = place - widthOf(run) + 1;
    if (leftmost <= lastUsed || leftmost < 0 || place >= PURSE_SLOTS) {
      return false;
    }
    lastUsed = place;
  }
  return true;
}

/**
 * Where each value's columns stand: every value keeps its place, and a new
 * one takes the place beside its larger neighbour, or for a new largest
 * value beside its smaller one. When they don't fit, every column is laid
 * out again.
 */
function placesFor(
  runs: ReadonlyArray<PurseRun>,
  previous: ReadonlyMap<ChipDenomination, number>,
): ReadonlyMap<ChipDenomination, number> {
  const firstKept = runs.findIndex((run) => previous.has(run.denomination));
  if (firstKept === -1) {
    return packedPlaces(runs);
  }
  const places = new Map<ChipDenomination, number>();
  for (const run of runs) {
    const place = previous.get(run.denomination);
    if (place !== undefined) {
      places.set(run.denomination, place);
    }
  }
  for (let index = firstKept - 1; index >= 0; index--) {
    const run = runs[index];
    const right = runs[index + 1];
    const rightPlace = right && places.get(right.denomination);
    if (run && right && rightPlace !== undefined) {
      places.set(run.denomination, rightPlace - widthOf(right));
    }
  }
  runs.forEach((run, index) => {
    const left = runs[index - 1];
    const leftPlace = left && places.get(left.denomination);
    if (!places.has(run.denomination) && leftPlace !== undefined) {
      places.set(run.denomination, leftPlace + widthOf(run));
    }
  });
  return isLaidOut(runs, places) ? places : packedPlaces(runs);
}

/** The purse a seat's balance breaks into with no chips before it: at the start, or after a reconnect. */
export function startingPurse(balanceCents: number): Purse {
  const runs = purseRuns(balanceCents);
  return { runs, places: packedPlaces(runs) };
}

/**
 * A purse after it gets `flow.back` and then pays `flow.out`, so a chip
 * coming back can pay a bet without breaking one. It never stands in more
 * than PURSE_SLOTS columns, and never holds more than the balance: what a
 * bet's boxes can't draw it pays into the rack. Chips draw whole credits,
 * so a half-credit payout or insurance, or the starting purse's leftovers,
 * put it off its balance until the round ends. Then it holds the balance's
 * whole credits, made up or trimmed at the rack, and colours up, laid out
 * again, if it's too big for its place. A balance too big even at its
 * fewest chips draws its starting purse, and the HUD carries the rest.
 */
export function nextPurse(
  purse: Purse,
  flow: PurseFlow,
  balanceCents: number,
  roundEnded: boolean,
): Purse {
  const counts = countsOf(purse.runs);
  if (roundEnded) {
    for (const denomination of flow.back) {
      add(counts, denomination);
    }
    withinColumns(counts);
  } else {
    comeHome(counts, flow.back);
  }
  const outCredits = flow.out.reduce((sum, chip) => sum + chip, 0);
  pay(counts, outCredits, flow.out);
  if (!roundEnded) {
    // What the boxes can't draw of a bet goes into the rack as it's made.
    const over =
      creditsOf(runsOf(counts)) - Math.ceil(balanceCents / CENTS_PER_CREDIT);
    if (over > 0) {
      pay(counts, over, []);
    }
    const runs = runsOf(counts);
    return { runs, places: placesFor(runs, purse.places) };
  }
  const excess =
    creditsOf(runsOf(counts)) - Math.floor(balanceCents / CENTS_PER_CREDIT);
  if (excess > 0) {
    pay(counts, excess, []);
  }
  for (const [denomination, chips] of fewestChips(Math.max(0, -excess))) {
    add(counts, denomination, chips);
  }
  const made = runsOf(counts);
  if (fits(made)) {
    return { runs: made, places: placesFor(made, purse.places) };
  }
  const runs = colouredUp(made);
  return !fits(runs)
    ? startingPurse(balanceCents)
    : { runs, places: packedPlaces(runs) };
}

/** Every seated player's starting purse for a view. */
export function startingPurses(
  view: PublicView,
): ReadonlyMap<SeatNumber, Purse> {
  return nextPurses(new Map(), new Map(), view, null);
}

/**
 * Every seated player's purse after an event: the purses it had, paid and
 * paid back, made up once the round has ended, and a starting purse for a
 * player new to the table. A credited seat's purse starts again too, the
 * way a dealer breaks a buy-in.
 */
export function nextPurses(
  purses: ReadonlyMap<SeatNumber, Purse>,
  flows: ReadonlyMap<SeatNumber, PurseFlow>,
  view: PublicView,
  event: ClientEvent | null,
): ReadonlyMap<SeatNumber, Purse> {
  const roundEnded = event?.type === "roundEnded";
  const credited = event?.type === "seatCredited" ? event.seat : null;
  const next = new Map<SeatNumber, Purse>();
  for (const seat of SEAT_NUMBERS) {
    const balanceCents = view.seats[seat]?.balanceCents;
    if (balanceCents === undefined) {
      continue;
    }
    const purse = purses.get(seat);
    next.set(
      seat,
      purse === undefined || seat === credited
        ? startingPurse(balanceCents)
        : nextPurse(
            purse,
            flows.get(seat) ?? NO_FLOW,
            balanceCents,
            roundEnded,
          ),
    );
  }
  return next;
}
