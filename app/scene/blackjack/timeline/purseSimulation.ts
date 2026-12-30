import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type {
  PlayerAction,
  TableIntent,
  PublicView,
  LegalAction,
  SeatNumber,
  TableState,
  ClientEvent,
} from "@aceface/engine/blackjack";
import {
  canTakeMarker,
  MARKER_CENTS,
  publicView,
  legalActions,
  CENTS_PER_CREDIT,
  DEFAULT_TABLE_RULES,
  SEAT_NUMBERS,
  redactEvent,
  viewFor,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import type { TableMessage } from "@/connection/blackjack";

import { CHIP_CAPACITY } from "@/scene/blackjack/pieces/chipStack";
import { MAX_PURSE_CHIPS } from "@/scene/blackjack/pieces/purse";
import {
  chipLayout,
  chipSeat,
  isChipKey,
  isPurseKey,
} from "@/scene/blackjack/pieces/layout";
import type { ChipKey, PieceKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import { seededRandom } from "@/scene/common/timeline/random";
import { layoutSteps } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";

const SESSION_COUNT = 70;
const ROUNDS = 12;
const MOST_SEATS = 7;
/** The chance a seated player leaves at any step of a round, hands still in play. */
const LEAVE_CHANCE = 0.01;
/** The chance a broke player leaves rather than take a marker. */
const BROKE_LEAVE_CHANCE = 0.3;
const MOST_STEPS_PER_ROUND = 60;
const MOST_BET_EDITS = 3;
const SMALLEST_BALANCE_CENTS = 150;
const LARGEST_BALANCE_CENTS = 99_999_900;
// 40 million credits: past what a purse can draw at its fewest chips.
const HUGE_BALANCE_CENTS = 4_000_000_000;
const HUGE_EVERY = 20;
const TABLE_MAX_CENTS = 1_000_000;
// A minimum this high leaves a broke seat chips in its purse, which a
// marker's fresh purse trades through the rack.
const HIGH_MINIMUM_CHANCE = 0.4;
const HIGH_MINIMUM_CREDITS = { least: 25, most: 100 } as const;
const AWKWARD_BET_CREDITS = 4999;
// Actions arrive faster than they play, so chips leaving overlap the next
// event's arriving, the way a busy table runs.
const STEP_GAP_MS = 200;
const FRAME_MS = 16;
const LATER_MS = 60_000;
const PLAY_ACTIONS: ReadonlySet<LegalAction> = new Set([
  "insurance",
  "evenMoney",
  "hit",
  "stand",
  "double",
  "split",
  "surrender",
]);

function playAction(type: LegalAction, random: () => number): PlayerAction {
  switch (type) {
    case "insurance":
    case "evenMoney":
      return { type, take: random() < 0.5 };
    case "hit":
    case "stand":
    case "double":
    case "split":
    case "surrender":
    case "withdrawBet":
    case "sitOut":
    case "leave":
      return { type };
  }
}

function pick<T>(items: ReadonlyArray<T>, random: () => number): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) {
    throw new Error("Nothing to pick from");
  }
  return item;
}

function shuffled<T>(items: ReadonlyArray<T>, random: () => number): Array<T> {
  const order = [...items];
  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    const [a, b] = [order[index], order[other]];
    if (a !== undefined && b !== undefined) {
      [order[index], order[other]] = [b, a];
    }
  }
  return order;
}

/** A bet in whole credits the seat covers within the table's limits: small, awkward or all of it. */
function betCredits(
  mostCents: number,
  minBetCents: number,
  random: () => number,
): number {
  const least = Math.ceil(minBetCents / CENTS_PER_CREDIT);
  const most = Math.floor(mostCents / CENTS_PER_CREDIT);
  const choices = [
    1,
    5,
    1 + Math.floor(random() * 50),
    1 + Math.floor(random() * most),
    most,
    ...(most >= AWKWARD_BET_CREDITS ? [AWKWARD_BET_CREDITS] : []),
  ];
  return Math.max(least, Math.min(pick(choices, random), most));
}

type Session = {
  readonly id: number;
  readonly seats: ReadonlyArray<SeatNumber>;
  readonly balanceCents: number;
  readonly minBetCents: number;
  readonly maxBetCents: number | null;
};

function sessionFor(id: number): Session {
  const random = seededRandom(id);
  const seatCount = 1 + Math.floor(random() * MOST_SEATS);
  const balanceCents =
    id % HUGE_EVERY === 0
      ? HUGE_BALANCE_CENTS
      : CENTS_PER_CREDIT *
          Math.round(
            (SMALLEST_BALANCE_CENTS +
              random() ** 3 *
                (LARGEST_BALANCE_CENTS - SMALLEST_BALANCE_CENTS)) /
              CENTS_PER_CREDIT,
          ) +
        (random() < 0.5 ? CENTS_PER_CREDIT / 2 : 0);
  return {
    id,
    seats: shuffled(SEAT_NUMBERS, random)
      .slice(0, seatCount)
      .toSorted((a, b) => a - b),
    balanceCents,
    maxBetCents: random() < 0.5 ? TABLE_MAX_CENTS : null,
    // Drawn last, so the other draws stay what they were before it.
    minBetCents:
      random() < HIGH_MINIMUM_CHANCE
        ? CENTS_PER_CREDIT *
          (HIGH_MINIMUM_CREDITS.least +
            Math.floor(
              random() *
                (HIGH_MINIMUM_CREDITS.most - HIGH_MINIMUM_CREDITS.least + 1),
            ))
        : DEFAULT_TABLE_RULES.minBetCents,
  };
}

/**
 * Seats playing random rounds: the first seat's snapshot and every event
 * after it, and the messages its connection would get. Each seat bets in turn, and every seat but the last can take
 * its bet back, bet again, or change it up or down while the others are
 * still to bet. A seat that can't cover a bet takes a marker, or now and
 * then leaves.
 */
export function play({
  id,
  seats,
  balanceCents,
  minBetCents,
  maxBetCents,
}: Session) {
  const random = seededRandom(id + SESSION_COUNT);
  let state: TableState = seatedTable(seats, {
    balanceCents,
    rules: { minBetCents, maxBetCents },
  });
  const viewer = seats.slice(0, 1);
  const snapshot = publicView(viewFor(state, viewer));
  const events: Array<ClientEvent> = [];
  const messages: Array<TableMessage> = [
    { kind: "snapshot", view: viewFor(state, viewer) },
  ];
  const apply = (intent: TableIntent) => {
    const step = applied(state, intent);
    state = step.state;
    const redacted = step.events.map(redactEvent);
    events.push(...redacted);
    messages.push({
      kind: "update",
      view: viewFor(state, viewer),
      events: redacted,
    });
  };
  const shuffleIfAsked = () => {
    if (state.pendingShuffle !== null) {
      apply({ type: "shuffle", order: shuffled(state.pendingShuffle, random) });
    }
  };
  const mostBetCents = (seat: SeatNumber) => {
    const available = viewFor(state, []).seats[seat]?.balanceCents ?? 0;
    return maxBetCents === null ? available : Math.min(available, maxBetCents);
  };
  const bet = (seat: SeatNumber) =>
    apply({
      type: "bet",
      seat,
      amountCents:
        betCredits(mostBetCents(seat), minBetCents, random) * CENTS_PER_CREDIT,
    });
  for (let round = 0; round < ROUNDS; round++) {
    shuffleIfAsked();
    for (const seat of SEAT_NUMBERS) {
      if (!canTakeMarker(viewFor(state, []), seat)) {
        continue;
      }
      apply(
        random() < BROKE_LEAVE_CHANCE
          ? { type: "leave", seat }
          : { type: "credit", seat, amountCents: MARKER_CENTS },
      );
    }
    const betting = shuffled(
      SEAT_NUMBERS.filter((seat) => state.seats[seat] !== undefined),
      random,
    );
    if (betting.length === 0) {
      break;
    }
    betting.forEach((seat, order) => {
      bet(seat);
      const last = order === betting.length - 1;
      for (let edit = 0; !last && edit < MOST_BET_EDITS; edit++) {
        if (random() < 0.3) {
          apply({ type: "withdrawBet", seat });
          bet(seat);
        } else if (random() < 0.6) {
          bet(seat);
        }
      }
    });
    for (let step = 0; step < MOST_STEPS_PER_ROUND; step++) {
      shuffleIfAsked();
      const acting = SEAT_NUMBERS.flatMap((seat) =>
        legalActions(state, seat)
          .filter((type) => PLAY_ACTIONS.has(type))
          .map((type) => ({ seat, type })),
      );
      if (acting.length === 0) {
        break;
      }
      const { seat, type } = pick(acting, random);
      const leaving = SEAT_NUMBERS.filter(
        (other) =>
          state.seats[other] !== undefined &&
          legalActions(state, other).includes("leave"),
      );
      if (leaving.length > 0 && random() < LEAVE_CHANCE) {
        apply({ type: "leave", seat: pick(leaving, random) });
        continue;
      }
      apply({ ...playAction(type, random), seat });
    }
  }
  return { snapshot, events, messages, seats };
}

/**
 * Plays the messages through a timeline a step apart, and what went wrong:
 * any error it reported, and any frame with more chip slots in use than
 * the meshes hold.
 */
function timelineErrors(
  messages: ReadonlyArray<TableMessage>,
): ReadonlyArray<string> {
  const errors: Array<string> = [];
  const timeline = createTimeline({
    onWake: () => undefined,
    onError: (error) => errors.push(String(error)),
  });
  let now = 0;
  const advance = () => {
    timeline.advance(now);
    const slots = timeline.slotCount("chip");
    if (slots > CHIP_CAPACITY) {
      errors.push(`${slots} chip slots at ${now} ms`);
    }
  };
  for (const message of messages) {
    timeline.receive(message, now);
    for (const end = now + STEP_GAP_MS; now < end; now += FRAME_MS) {
      advance();
    }
  }
  now += LATER_MS;
  advance();
  return errors;
}

type Layout = ReadonlyMap<PieceKey, PieceTarget>;

type Chip = { readonly key: ChipKey; readonly credits: number };
type Purses = ReadonlyMap<SeatNumber, ReadonlyArray<Chip>>;

/** Each seat's purse chips in a layout. */
function pursesIn(layout: Layout): Purses {
  const purses = new Map<SeatNumber, Array<Chip>>();
  for (const key of layout.keys()) {
    if (!isChipKey(key) || !isPurseKey(key)) {
      continue;
    }
    const seat = chipSeat(key);
    const chips = purses.get(seat) ?? [];
    purses.set(seat, chips);
    chips.push({ key, credits: Number(key.split(":")[2]) });
  }
  return purses;
}

function purseChips(purses: Purses, seat: SeatNumber): ReadonlyArray<Chip> {
  return purses.get(seat) ?? [];
}

function purseCredits(purses: Purses, seat: SeatNumber): number {
  return purseChips(purses, seat).reduce(
    (sum, { credits }) => sum + credits,
    0,
  );
}

function wholeCredits(view: PublicView, seat: SeatNumber): number {
  return Math.floor((view.seats[seat]?.balanceCents ?? 0) / CENTS_PER_CREDIT);
}

/** The fewest chips worth `credits`, by value. */
function fewestChips(credits: number): ReadonlyArray<number> {
  let left = credits;
  return CHIP_DENOMINATIONS.map((denomination) => {
    const chips = Math.floor(left / denomination);
    left -= chips * denomination;
    return chips;
  });
}

/**
 * Every amount under this stands in a purse's six columns within its 70
 * chips: up to 33 of the 10,000s in two columns, then at most nine each of
 * the 1,000, the 100, the 10 and the 1. Past it some odd amounts can't.
 */
const ALWAYS_DRAWN_CREDITS = 340_000;

/** Maybe too big to draw: past MAX_PURSE_CHIPS at its fewest chips, or past what six columns always hold. */
function isTooBigToDraw(credits: number): boolean {
  return (
    credits >= ALWAYS_DRAWN_CREDITS ||
    fewestChips(credits).reduce((sum, chips) => sum + chips, 0) >
      MAX_PURSE_CHIPS
  );
}

/** Every session the simulation plays. */
export const SESSIONS: ReadonlyArray<Session> = Array.from(
  { length: SESSION_COUNT },
  (_, index) => sessionFor(index + 1),
);

type Analysis = {
  readonly seats: ReadonlyArray<SeatNumber>;
  readonly ends: ReadonlyArray<{
    readonly view: PublicView;
    readonly purses: Purses;
  }>;
  readonly errors: ReadonlyArray<string>;
  readonly creditsNotFresh: ReadonlyArray<string>;
};

/** Plays a session and keeps what the checks read: the purses at each round's end, each credit that didn't break as a new seat's purse, and what the timeline couldn't play. */
function analysed(session: Session): Analysis {
  const { snapshot, events, messages, seats } = play(session);
  const ends: Array<Analysis["ends"][number]> = [];
  const creditsNotFresh: Array<string> = [];
  for (const { event, view, next } of layoutSteps(snapshot, events)) {
    if (event.type === "roundEnded") {
      ends.push({ view, purses: pursesIn(next) });
    }
    if (event.type === "seatCredited") {
      const keysOf = (layout: Layout) =>
        purseChips(pursesIn(layout), event.seat).map(({ key }) => key);
      if (keysOf(next).join() !== keysOf(chipLayout(view)).join()) {
        creditsNotFresh.push(`${event.type} ${event.seq}: seat ${event.seat}`);
      }
    }
  }
  return { seats, ends, errors: timelineErrors(messages), creditsNotFresh };
}

/** The files `SESSIONS` are split over, to play on as many cores: `purse.1.sim.test.ts` to `purse.4.sim.test.ts`. */
const PARTS = 4;

/** Plays one part of the sessions and checks that their chips add up to the money and that nothing breaks. */
export function describeSessions(part: 1 | 2 | 3 | 4): void {
  describe.each(SESSIONS.filter(({ id }) => id % PARTS === part - 1))(
    "a random session $id, seats $seats from $balanceCents cents, table min $minBetCents and max $maxBetCents",
    (session) => {
      let run: Analysis | undefined;
      beforeAll(() => {
        run = analysed(session);
      });
      // Seven seats' layouts for every event add up, so let each session go.
      afterAll(() => {
        run = undefined;
      });
      const ran = (): Analysis => {
        if (run === undefined) {
          throw new Error("The session hasn't been played");
        }
        return run;
      };
      const seatedAt = (view: PublicView) =>
        ran().seats.filter((seat) => view.seats[seat] !== undefined);

      it("plays at least one round", () => {
        expect(ran().ends.length).toBeGreaterThan(0);
      });

      it("leaves every purse holding its balance's whole credits", () => {
        const off = ran().ends.flatMap(({ view, purses }) =>
          seatedAt(view).flatMap((seat) =>
            isTooBigToDraw(wholeCredits(view, seat)) ||
            purseCredits(purses, seat) === wholeCredits(view, seat)
              ? []
              : [
                  `seat ${seat}: ${purseCredits(purses, seat)} for ${wholeCredits(view, seat)}`,
                ],
          ),
        );

        expect(off).toEqual([]);
      });

      it(`ends every round with no purse past ${MAX_PURSE_CHIPS} chips`, () => {
        const oversize = ran().ends.flatMap(({ view, purses }) =>
          seatedAt(view).flatMap((seat) =>
            purseChips(purses, seat).length > MAX_PURSE_CHIPS
              ? [`seat ${seat}: ${purseChips(purses, seat).length} chips`]
              : [],
          ),
        );

        expect(oversize).toEqual([]);
      });

      it("breaks a credited balance as a new seat's purse", () => {
        expect(ran().creditsNotFresh).toEqual([]);
      });

      it("plays every event with the chips the meshes hold", () => {
        expect(ran().errors).toEqual([]);
      });
    },
  );
}
