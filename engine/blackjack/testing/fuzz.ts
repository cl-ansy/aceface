import { DECK } from "../../cards.ts";
import type { CardName } from "../../cards.ts";
import { MARKER_CENTS } from "../../markers.ts";
import { shuffleCards } from "../../shoe.ts";
import type { TableEvent, TableEventType } from "../events.ts";
import type { SeatedAction, TableIntent } from "../intents.ts";
import { isLate, roundResult } from "../host.ts";
import { legalActions, reduce } from "../reducer.ts";
import type { LegalAction } from "../reducer.ts";
import { canTakeMarker } from "../markers.ts";
import { CENTS_PER_CREDIT, createTableRules, SEAT_NUMBERS } from "../rules.ts";
import type { SeatNumber, TableRules } from "../rules.ts";
import { createTable, HOLE_CARD_INDEX } from "../state.ts";
import type { TableState } from "../state.ts";
import { applyClientEvent, publicView } from "../project.ts";
import type { PublicView } from "../project.ts";
import { HIDDEN_CARD, redactEvent, viewFor } from "../view.ts";
import type { Viewer } from "../view.ts";
import { seededRandom } from "../../testing/random.ts";
import type { Random } from "../../testing/random.ts";
import { deepFreeze, firstDifference } from "../../testing/values.ts";
import { comparableView } from "./projection.ts";

export const INVARIANTS = [
  "legalActions",
  "money",
  "cards",
  "deadline",
  "holeCardInView",
  "holeCardInEvent",
  "projection",
  "late",
  "roundResult",
] as const;

type Invariant = (typeof INVARIANTS)[number];

type FuzzReport = {
  readonly violations: Readonly<Record<Invariant, ReadonlyArray<string>>>;
  readonly eventTypes: ReadonlySet<TableEventType>;
  readonly rounds: number;
  readonly midRoundShuffles: number;
  /** Times every seat was released because nobody bet. */
  readonly idleReleases: number;
  /** Bets of at least a funded join's balance placed at tables without a maximum. */
  readonly fundedBetsWithoutMaximum: number;
};

type FuzzOptions = {
  readonly seed: number;
  readonly tables: number;
  readonly steps: number;
};

const ACTION_TYPES: ReadonlyArray<LegalAction> = [
  "withdrawBet",
  "sitOut",
  "insurance",
  "evenMoney",
  "hit",
  "stand",
  "double",
  "split",
  "surrender",
  "leave",
];
const DECK_COUNTS = [1, 2, 4, 6, 8] as const;
const MIN_BETS_CENTS = [100, 500, 1000] as const;
const MAX_BET_MULTIPLES = [10, 50, 100] as const;
const STEP_MS = 5000;
const LOWEST_PENETRATION = 0.5;
const PENETRATION_SPAN = 0.25;
const FUNDED_BALANCE_CENTS = 100_000;
const SHORT_BALANCE_CENTS = 10_000;
const BET_MULTIPLES = 5;

/**
 * Each step's odds, tuned so tables fill, bet and play enough rounds to run
 * one-deck shoes out mid-round, with refused and stale intents mixed in.
 */
const ODDS = {
  shuffle: 0.9,
  fillSeat: 0.5,
  join: 0.06,
  leave: 0.03,
  credit: 0.03,
  timer: 0.04,
  staleTimer: 0.02,
  oneDeck: 0.5,
  fullTable: 1 / 3,
  fundedJoin: 0.8,
  pickMover: 0.9,
  bet: 0.9,
  betInRange: 0.8,
  legalMove: 0.85,
} as const;
// Recorded per invariant, so a broken one doesn't bury the others.
const VIOLATIONS_KEPT = 5;

function randomRules(random: Random): TableRules {
  const minBetCents = random.pick(MIN_BETS_CENTS);
  return createTableRules({
    deckCount: random.chance(ODDS.oneDeck) ? 1 : random.pick(DECK_COUNTS),
    penetration: LOWEST_PENETRATION + random.next() * PENETRATION_SPAN,
    dealerHitsSoft17: random.flip(),
    doubleOn: random.pick(["anyTwo", "nineToEleven", "tenToEleven"] as const),
    doubleAfterSplit: random.flip(),
    maxSplitHands: random.pick([2, 3] as const),
    resplitAces: random.flip(),
    hitSplitAces: random.flip(),
    surrender: random.pick(["none", "late"] as const),
    minBetCents,
    maxBetCents: random.flip()
      ? null
      : minBetCents * random.pick(MAX_BET_MULTIPLES),
  });
}

function actionFor(
  type: LegalAction,
  seat: SeatNumber,
  take: boolean,
): SeatedAction {
  switch (type) {
    case "insurance":
    case "evenMoney":
      return { type, seat, take };
    case "withdrawBet":
    case "sitOut":
    case "leave":
    case "hit":
    case "stand":
    case "double":
    case "split":
    case "surrender":
      return { type, seat };
  }
}

function seatedSeats(state: TableState): Array<SeatNumber> {
  return SEAT_NUMBERS.filter((seat) => state.seats[seat] !== undefined);
}

/** What the seat could bet, counting a bet it already placed, in whole credits. */
function wholeAvailableCents(state: TableState, seat: SeatNumber): number {
  const seatState = state.seats[seat];
  const available = seatState
    ? seatState.balanceCents + (seatState.betCents ?? 0)
    : 0;
  return Math.floor(available / CENTS_PER_CREDIT) * CENTS_PER_CREDIT;
}

function randomBetCents(
  random: Random,
  state: TableState,
  seat: SeatNumber,
): number {
  const { minBetCents, maxBetCents } = state.rules;
  const top = maxBetCents ?? wholeAvailableCents(state, seat);
  if (random.chance(ODDS.betInRange)) {
    return random.pick([
      minBetCents,
      top,
      minBetCents * (1 + random.int(BET_MULTIPLES)),
    ]);
  }
  return random.pick([minBetCents - 100, top + 100, minBetCents + 50]);
}

/** Leaving gets its own, lower odds, or tables would empty. */
function playerMoves(state: TableState, seat: SeatNumber): Array<LegalAction> {
  return legalActions(state, seat).filter((type) => type !== "leave");
}

/** Mostly moves the reducer takes, with refused and stale ones mixed in. */
function randomIntent(
  random: Random,
  state: TableState,
  crowd: number,
): TableIntent {
  if (state.pendingShuffle !== null && random.chance(ODDS.shuffle)) {
    return {
      type: "shuffle",
      order: shuffleCards(state.pendingShuffle, random.int),
    };
  }
  const seated = seatedSeats(state);
  if (
    (seated.length < crowd && random.chance(ODDS.fillSeat)) ||
    random.chance(ODDS.join)
  ) {
    return {
      type: "join",
      seat: random.pick(SEAT_NUMBERS),
      balanceCents: random.chance(ODDS.fundedJoin)
        ? FUNDED_BALANCE_CENTS + random.int(FUNDED_BALANCE_CENTS)
        : random.pick([
            0,
            state.rules.minBetCents,
            random.int(SHORT_BALANCE_CENTS),
          ]),
    };
  }
  if (random.chance(ODDS.leave)) {
    return { type: "leave", seat: random.pick(SEAT_NUMBERS) };
  }
  if (random.chance(ODDS.credit)) {
    const broke = seated.filter((seat) => canTakeMarker(state, seat));
    return {
      type: "credit",
      seat: random.pick(broke.length > 0 ? broke : SEAT_NUMBERS),
      amountCents: MARKER_CENTS,
    };
  }
  if (state.nextDeadline !== null && random.chance(ODDS.timer)) {
    return { type: "timerExpired", deadlineId: state.nextDeadline.id };
  }
  if (random.chance(ODDS.staleTimer)) {
    return { type: "timerExpired", deadlineId: random.int(state.seq + 1) };
  }
  const isBettingOpen = state.phase === "waiting" || state.phase === "betting";
  const movers = seated.filter(
    (seat) =>
      (isBettingOpen && state.seats[seat]?.betCents === null) ||
      playerMoves(state, seat).length > 0,
  );
  const seat =
    movers.length > 0 && random.chance(ODDS.pickMover)
      ? random.pick(movers)
      : random.pick(SEAT_NUMBERS);
  const legal = playerMoves(state, seat);
  if (isBettingOpen && random.chance(ODDS.bet)) {
    return {
      type: "bet",
      seat,
      amountCents: randomBetCents(random, state, seat),
    };
  }
  const type =
    legal.length > 0 && random.chance(ODDS.legalMove)
      ? random.pick(legal)
      : random.pick(ACTION_TYPES);
  return actionFor(type, seat, random.flip());
}

type Ledger = {
  depositedCents: number;
  /** What the host has paid into the wallets of players who left. */
  departedCents: number;
  settledNetCents: number;
};

function record(ledger: Ledger, event: TableEvent): void {
  switch (event.type) {
    case "seatJoined":
      ledger.depositedCents += event.balanceCents;
      return;
    case "seatCredited":
      ledger.depositedCents += event.amountCents;
      return;
    case "seatLeft":
    case "seatReleased":
      ledger.departedCents += event.balanceCents;
      return;
    case "handSettled":
    case "insuranceSettled":
      ledger.settledNetCents += event.netCents;
      if (event.balanceCents === null) {
        ledger.departedCents += event.creditCents;
      }
      return;
    default:
  }
}

/** Every cent at the table: balances, open bets, unsettled stakes and insurance. */
function tableCents(state: TableState): number {
  const seats = Object.values(state.seats).reduce(
    (sum, seat) => sum + seat.balanceCents + (seat.betCents ?? 0),
    0,
  );
  const round = state.round;
  if (round === null) {
    return seats;
  }
  const stakes = round.hands.reduce(
    (sum, hand) => sum + (hand.settlement === null ? hand.betCents : 0),
    0,
  );
  const insurance = round.insurance.reduce(
    (sum, offer) =>
      sum +
      (offer.kind === "insurance" && offer.answer === "taken"
        ? offer.amountCents
        : 0),
    0,
  );
  return seats + stakes + insurance;
}

function moneyViolation(state: TableState, ledger: Ledger): string | null {
  const held = tableCents(state) + ledger.departedCents;
  const owed = ledger.depositedCents + ledger.settledNetCents;
  return held === owed ? null : `table and wallets hold ${held}, owed ${owed}`;
}

/**
 * Every card is in the shoe, the discards, a pending shuffle or on the
 * table, as many times as there are decks. A shoe that ran out with every
 * card on the table adds a fresh deck, so a round may hold `extraDecks` more.
 */
function cardsViolation(state: TableState, extraDecks: number): string | null {
  const { shoe, pendingShuffle, round } = state;
  const copies = state.rules.deckCount + extraDecks;
  const held =
    round === null && pendingShuffle !== null
      ? pendingShuffle
      : [
          ...shoe.cards.slice(shoe.dealt),
          ...shoe.discards,
          ...(pendingShuffle ?? []),
          ...(round?.dealer ?? []),
          ...(round?.hands.flatMap((hand) => hand.cards) ?? []),
        ];
  const counts = new Map<CardName, number>();
  for (const card of held) {
    counts.set(card, (counts.get(card) ?? 0) + 1);
  }
  const miscounted = DECK.filter((card) => counts.get(card) !== copies);
  return held.length === DECK.length * copies && miscounted.length === 0
    ? null
    : `${held.length} cards held, ${DECK.length * copies} expected; off: ${miscounted.join(",")}`;
}

/** A round, a betting window or seated players with nothing to move them on would stall the table. */
function deadlineViolation(state: TableState): string | null {
  const timer = state.nextDeadline?.timer ?? null;
  const isIdle = state.phase === "waiting" && seatedSeats(state).length > 0;
  if (isIdle !== (timer === "idle")) {
    return `${state.phase} with ${seatedSeats(state).length} seated has the timer ${timer}`;
  }
  const isOpen = state.round !== null || state.phase === "betting";
  return isOpen && state.nextDeadline === null && state.pendingShuffle === null
    ? `${state.phase} has no deadline and no pending shuffle`
    : null;
}

function legalActionViolations(state: TableState, now: number): Array<string> {
  return SEAT_NUMBERS.flatMap((seat) => {
    const legal = legalActions(state, seat);
    const openNow = Math.max(now, state.round?.opensAt ?? now);
    return ACTION_TYPES.flatMap((type) => {
      const accepted =
        reduce(state, actionFor(type, seat, true), openNow).kind === "applied";
      return accepted === legal.includes(type)
        ? []
        : [`seat ${seat} ${type}: reduce ${accepted ? "accepts" : "refuses"}`];
    });
  });
}

function holeCardInViewViolations(state: TableState): Array<string> {
  const round = state.round;
  if (round === null || round.holeCardRevealed) {
    return [];
  }
  const viewers: ReadonlyArray<Viewer> = [
    "spectator",
    ...seatedSeats(state).map((seat) => [seat]),
  ];
  return viewers.flatMap((viewer) => {
    const card = viewFor(state, viewer).round?.dealer[HOLE_CARD_INDEX];
    return card === undefined || card === HIDDEN_CARD
      ? []
      : [`${String(viewer)} sees ${card}`];
  });
}

/** The events that open the decision an action answers. */
function openers(type: LegalAction): ReadonlyArray<TableEventType> {
  switch (type) {
    case "hit":
    case "stand":
    case "double":
    case "split":
    case "surrender":
      return ["turnStarted"];
    case "insurance":
    case "evenMoney":
      return ["insuranceOffered"];
    case "withdrawBet":
    case "sitOut":
      return ["betsLocked", "roundEnded"];
    case "leave":
      return [];
  }
}

/**
 * What a seat can do now is late when it was sent from the view before these
 * events and they opened the decision, and never when it's sent from this view.
 */
function lateViolations(
  before: TableState,
  state: TableState,
  events: ReadonlyArray<TableEvent>,
): Array<string> {
  return seatedSeats(state).flatMap((seat) =>
    legalActions(state, seat).flatMap((type) => {
      const action = actionFor(type, seat, true);
      const isNew = events.some((event) => openers(type).includes(event.type));
      return isLate(state, action, before.seq) === isNew &&
        !isLate(state, action, state.seq)
        ? []
        : [`seat ${seat} ${type}: ${isNew ? "not late" : "late"}`];
    }),
  );
}

type ShoeCount = { cardsLeft: number; hiLoCount: number };

const HI_LO_COUNTS: Readonly<Record<string, number>> = {
  "2": 1,
  "3": 1,
  "4": 1,
  "5": 1,
  "6": 1,
  "7": 0,
  "8": 0,
  "9": 0,
  T: -1,
  J: -1,
  Q: -1,
  K: -1,
  A: -1,
};

function hiLo(card: CardName): number {
  const count = HI_LO_COUNTS[card.slice(1)];
  if (count === undefined) {
    throw new Error(`Not a card: ${card}`);
  }
  return count;
}

/** Counts what a player at the table sees, so the hole card counts once it's turned over. */
function countCards(shoe: ShoeCount, event: TableEvent): void {
  switch (event.type) {
    case "shoeShuffled":
      shoe.cardsLeft = event.cardCount;
      shoe.hiLoCount = 0;
      return;
    case "cardDealt":
      shoe.cardsLeft -= 1;
      shoe.hiLoCount += event.faceDown ? 0 : hiLo(event.card);
      return;
    case "holeCardRevealed":
      shoe.hiLoCount += hiLo(event.card);
      return;
    default:
  }
}

// What db/schema.sql takes.
const MOVES = /^[IEN]?[HSDPR]*$/;
const BEST_MOVES = /^N?[HSDPR]*$/;

function roundResultViolations(
  event: TableEvent,
  locked: ShoeCount,
): Array<string> {
  const result = roundResult(event);
  if (result === null) {
    return [];
  }
  const { hands, shoe } = result;
  const shoeDifference = firstDifference(shoe, locked, "shoe");
  return [
    ...(shoeDifference === null ? [] : [shoeDifference]),
    ...(hands.length === 0 ? ["no hands"] : []),
    ...hands.flatMap(({ hand, moves, bestMoves }) =>
      moves.length === bestMoves.length &&
      MOVES.test(moves) &&
      BEST_MOVES.test(bestMoves)
        ? []
        : [`hand ${hand} has moves "${moves}" and best moves "${bestMoves}"`],
    ),
  ];
}

type TableRun = {
  readonly violations: Record<Invariant, Array<string>>;
  readonly eventTypes: Set<TableEventType>;
  rounds: number;
  midRoundShuffles: number;
  idleReleases: number;
  fundedBetsWithoutMaximum: number;
};

function spectatorView(state: TableState): PublicView {
  return publicView(viewFor(state, "spectator"));
}

/** Folds the step's redacted events onto the projection and compares it with the reducer's view. */
function projectionViolation(
  projected: PublicView,
  state: TableState,
  events: ReadonlyArray<TableEvent>,
): { readonly view: PublicView; readonly violation: string | null } {
  const expected = spectatorView(state);
  try {
    const view = events.map(redactEvent).reduce(applyClientEvent, projected);
    return {
      view,
      violation: firstDifference(
        comparableView(view),
        comparableView(expected),
      ),
    };
  } catch (error) {
    // Starting again from the reducer's view keeps one bug from flagging every step after it.
    return { view: expected, violation: `threw ${String(error)}` };
  }
}

function playTable(
  run: TableRun,
  random: Random,
  table: number,
  steps: number,
): void {
  let state = createTable(randomRules(random));
  let projected = spectatorView(state);
  // How many players the table fills toward.
  const crowd = random.chance(ODDS.fullTable)
    ? SEAT_NUMBERS.length
    : 1 + random.int(SEAT_NUMBERS.length);
  let now = 0;
  let extraDecks = 0;
  let dealerCards = 0;
  const shoe: ShoeCount = { cardsLeft: 0, hiLoCount: 0 };
  let lockedShoe: ShoeCount = { ...shoe };
  const ledger: Ledger = {
    depositedCents: 0,
    departedCents: 0,
    settledNetCents: 0,
  };

  function flag(invariant: Invariant, step: number, detail: string): void {
    const kept = run.violations[invariant];
    if (kept.length < VIOLATIONS_KEPT) {
      kept.push(`table ${table}, step ${step}: ${detail}`);
    }
  }

  for (let step = 0; step < steps; step += 1) {
    now += random.int(STEP_MS);
    const intent = randomIntent(random, state, crowd);
    if (intent.type === "timerExpired" && state.nextDeadline) {
      now = Math.max(now, state.nextDeadline.at);
    }
    const before = state;
    let result: ReturnType<typeof reduce>;
    try {
      result = reduce(deepFreeze(state), intent, now);
    } catch (error) {
      throw new Error(
        `table ${table}, step ${step}: ${JSON.stringify(intent)} threw`,
        { cause: error },
      );
    }
    if (result.kind === "rejected") {
      continue;
    }
    state = result.state;
    if (
      intent.type === "timerExpired" &&
      before.nextDeadline?.timer === "idle" &&
      before.nextDeadline.id === intent.deadlineId
    ) {
      run.idleReleases += 1;
    }

    for (const event of result.events) {
      run.eventTypes.add(event.type);
      record(ledger, event);
      countCards(shoe, event);
      for (const detail of roundResultViolations(event, lockedShoe)) {
        flag("roundResult", step, detail);
      }
      if (event.type === "roundEnded") {
        run.rounds += 1;
      }
      if (event.type === "betsLocked") {
        dealerCards = 0;
        lockedShoe = { ...shoe };
      }
      if (
        event.type === "betPlaced" &&
        state.rules.maxBetCents === null &&
        event.amountCents >= FUNDED_BALANCE_CENTS
      ) {
        run.fundedBetsWithoutMaximum += 1;
      }
      if (event.type === "shuffleNeeded" && state.round !== null) {
        run.midRoundShuffles += 1;
        // With no discards to reshuffle, the reducer adds a fresh deck.
        if (before.shoe.discards.length === 0) {
          extraDecks += 1;
        }
      }
      const redacted = redactEvent(event);
      if (redacted.type === "cardDealt" && redacted.to === "dealer") {
        if (dealerCards === HOLE_CARD_INDEX && redacted.card !== HIDDEN_CARD) {
          flag("holeCardInEvent", step, `cardDealt shows ${redacted.card}`);
        }
        dealerCards += 1;
      }
    }
    if (state.round === null) {
      extraDecks = 0;
    }

    for (const detail of legalActionViolations(state, now)) {
      flag("legalActions", step, detail);
    }
    const money = moneyViolation(state, ledger);
    if (money !== null) {
      flag("money", step, money);
    }
    const cards = cardsViolation(state, extraDecks);
    if (cards !== null) {
      flag("cards", step, cards);
    }
    const deadline = deadlineViolation(state);
    if (deadline !== null) {
      flag("deadline", step, deadline);
    }
    for (const detail of holeCardInViewViolations(state)) {
      flag("holeCardInView", step, detail);
    }
    for (const detail of lateViolations(before, state, result.events)) {
      flag("late", step, detail);
    }
    const projection = projectionViolation(projected, state, result.events);
    if (projection.violation !== null) {
      flag("projection", step, projection.violation);
      projected = spectatorView(state);
    } else {
      projected = projection.view;
    }
  }
}

/** Plays random tables over random rules and checks the invariants after every intent. */
export function fuzzTables({ seed, tables, steps }: FuzzOptions): FuzzReport {
  const random = seededRandom(seed);
  const violations: Record<Invariant, Array<string>> = {
    legalActions: [],
    money: [],
    cards: [],
    deadline: [],
    holeCardInView: [],
    holeCardInEvent: [],
    projection: [],
    late: [],
    roundResult: [],
  };
  const run: TableRun = {
    violations,
    eventTypes: new Set(),
    rounds: 0,
    midRoundShuffles: 0,
    idleReleases: 0,
    fundedBetsWithoutMaximum: 0,
  };
  for (let table = 0; table < tables; table += 1) {
    playTable(run, random, table, steps);
  }
  return {
    violations,
    eventTypes: run.eventTypes,
    rounds: run.rounds,
    midRoundShuffles: run.midRoundShuffles,
    idleReleases: run.idleReleases,
    fundedBetsWithoutMaximum: run.fundedBetsWithoutMaximum,
  };
}
