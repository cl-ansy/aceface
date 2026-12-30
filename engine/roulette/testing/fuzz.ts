import { MARKER_CENTS } from "../../markers.ts";
import type { RandomInt } from "../../shoe.ts";
import { seededRandom } from "../../testing/random.ts";
import type { Random } from "../../testing/random.ts";
import { deepFreeze, firstDifference } from "../../testing/values.ts";
import type { TableEvent, TableEventType } from "../events.ts";
import { canTakeMarker, isLate } from "../host.ts";
import type { PlayerAction, TableIntent } from "../intents.ts";
import { applyClientEvent, publicView } from "../project.ts";
import type { PublicView } from "../project.ts";
import { legalActions, reduce } from "../reducer.ts";
import type { LegalAction } from "../reducer.ts";
import { CENTS_PER_CREDIT, createTableRules, SEAT_NUMBERS } from "../rules.ts";
import type { SeatNumber, TableRules } from "../rules.ts";
import { SPOTS } from "../spots.ts";
import { createTable, stakeCents } from "../state.ts";
import type { Bets, TableState } from "../state.ts";
import { redactEvent, viewFor } from "../view.ts";
import { POCKETS } from "../wheel.ts";

export const INVARIANTS = [
  "legalActions",
  "money",
  "deadline",
  "draw",
  "projection",
  "late",
] as const;

type Invariant = (typeof INVARIANTS)[number];

type FuzzReport = {
  readonly violations: Readonly<Record<Invariant, ReadonlyArray<string>>>;
  readonly eventTypes: ReadonlySet<TableEventType>;
  readonly spins: number;
  /** Times every seat was released because nobody bet. */
  readonly idleReleases: number;
};

type FuzzOptions = {
  readonly seed: number;
  readonly tables: number;
  readonly steps: number;
};

const LEGAL_ACTIONS: ReadonlyArray<LegalAction> = ["ready", "leave"];
const MIN_BETS_CENTS = [100, 500, 1000] as const;
const MAX_BET_MULTIPLES = [10, 50, 100] as const;
const STEP_MS = 5000;
const FUNDED_BALANCE_CENTS = 100_000;
const SHORT_BALANCE_CENTS = 10_000;
const MOST_BETS_AT_ONCE = 6;
const BET_MULTIPLES = 5;

/** Each step's odds, tuned so tables fill, spin and empty, with refused and stale intents mixed in. */
const ODDS = {
  fillSeat: 0.5,
  join: 0.05,
  leave: 0.03,
  credit: 0.03,
  timer: 0.08,
  staleTimer: 0.02,
  fundedJoin: 0.8,
  pickSeated: 0.95,
  ready: 0.5,
  clear: 0.1,
  repeat: 0.2,
  betInRange: 0.95,
} as const;
// Recorded per invariant, so a broken one doesn't bury the others.
const VIOLATIONS_KEPT = 5;

function randomRules(random: Random): TableRules {
  const minBetCents = random.pick(MIN_BETS_CENTS);
  return createTableRules({
    minBetCents,
    maxBetCents: random.flip()
      ? null
      : minBetCents * random.pick(MAX_BET_MULTIPLES),
  });
}

function seatedSeats(state: TableState): Array<SeatNumber> {
  return SEAT_NUMBERS.filter((seat) => state.seats[seat] !== undefined);
}

function randomBets(random: Random, state: TableState, seat: SeatNumber): Bets {
  if (random.chance(ODDS.clear)) {
    return {};
  }
  if (random.chance(ODDS.repeat)) {
    return state.seats[seat]?.lastBets ?? {};
  }
  const { minBetCents } = state.rules;
  return Object.fromEntries(
    Array.from({ length: 1 + random.int(MOST_BETS_AT_ONCE) }, () => [
      random.pick(SPOTS).id,
      random.chance(ODDS.betInRange)
        ? minBetCents * (1 + random.int(BET_MULTIPLES))
        : random.pick([minBetCents - CENTS_PER_CREDIT, minBetCents + 1]),
    ]),
  );
}

/** Mostly moves the reducer takes, with refused and stale ones mixed in. */
function randomIntent(
  random: Random,
  state: TableState,
  crowd: number,
): TableIntent {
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
        : random.int(SHORT_BALANCE_CENTS),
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
  const seat =
    seated.length > 0 && random.chance(ODDS.pickSeated)
      ? random.pick(seated)
      : random.pick(SEAT_NUMBERS);
  return random.chance(ODDS.ready)
    ? { type: "ready", seat }
    : { type: "setBets", seat, bets: randomBets(random, state, seat) };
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
    case "betsSettled":
      ledger.settledNetCents += event.netCents;
      return;
    default:
  }
}

/** Every balance has one seat pointing at it, and every seat a balance. */
function balanceIdViolation({ seats, balances }: TableState): string | null {
  const held = Object.values(seats).map(({ balanceId }) => balanceId);
  const kept = Object.keys(balances).map(Number);
  return firstDifference(
    held.toSorted((a, b) => a - b),
    kept.toSorted((a, b) => a - b),
    "balances",
  );
}

function moneyViolation(state: TableState, ledger: Ledger): string | null {
  const balances = Object.values(state.balances);
  const overdrawn = balances.some((balanceCents) => balanceCents < 0);
  if (overdrawn) {
    return "a balance is below zero";
  }
  const balanceCents = balances.reduce((sum, cents) => sum + cents, 0);
  const held = Object.values(state.seats).reduce(
    (sum, { bets }) => sum + stakeCents(bets),
    balanceCents + ledger.departedCents,
  );
  const owed = ledger.depositedCents + ledger.settledNetCents;
  return held === owed ? null : `table and wallets hold ${held}, owed ${owed}`;
}

/** Seated players with nothing to move them on would stall the table. */
function deadlineViolation(state: TableState): string | null {
  const isEmpty = seatedSeats(state).length === 0;
  const seatedTimer = state.phase === "waiting" ? "idle" : "betting";
  const expected = isEmpty ? null : seatedTimer;
  const timer = state.nextDeadline?.timer ?? null;
  return timer === expected
    ? null
    : `${state.phase} with ${seatedSeats(state).length} seated has the timer ${timer}`;
}

/** A number is drawn at most once an update, right in the one that locks the bets it's for, and sent in it. */
function drawViolation(
  events: ReadonlyArray<TableEvent>,
  bounds: ReadonlyArray<number>,
): string | null {
  const types = events.map(({ type }) => type);
  const drawn = types.filter((type) => type === "numberDrawn").length;
  if (bounds.length !== drawn || drawn > 1) {
    return `${bounds.length} draws for ${drawn} numbers sent`;
  }
  if (bounds.some((bound) => bound !== POCKETS.length)) {
    return `a draw below ${bounds.join(",")}`;
  }
  const lockedAt = types.indexOf("betsLocked");
  return drawn === 1 &&
    (lockedAt === -1 || lockedAt > types.indexOf("numberDrawn"))
    ? "a draw before the bets locked"
    : null;
}

function legalActionViolations(state: TableState, now: number): Array<string> {
  return SEAT_NUMBERS.flatMap((seat) => {
    const legal = legalActions(state, seat);
    return LEGAL_ACTIONS.flatMap((type) => {
      const accepted =
        reduce(state, { type, seat }, now, () => 0).kind === "applied";
      return accepted === legal.includes(type)
        ? []
        : [`seat ${seat} ${type}: reduce ${accepted ? "accepts" : "refuses"}`];
    });
  });
}

/** What was sent from the view before the bets locked is late after it, and nothing else is. */
function lateViolations(
  before: TableState,
  state: TableState,
  events: ReadonlyArray<TableEvent>,
): Array<string> {
  const hasLocked = events.some(({ type }) => type === "betsLocked");
  const actions: ReadonlyArray<PlayerAction> = [
    { type: "setBets", bets: {} },
    { type: "ready" },
    { type: "leave" },
  ];
  return actions.flatMap((action) => {
    const shouldBeLate = hasLocked && action.type !== "leave";
    return isLate(state, action, before.seq) === shouldBeLate &&
      !isLate(state, action, state.seq)
      ? []
      : [`${action.type}: ${shouldBeLate ? "not late" : "late"}`];
  });
}

function spectatorView(state: TableState): PublicView {
  return publicView(viewFor(state, []));
}

type TableRun = {
  readonly violations: Record<Invariant, Array<string>>;
  readonly eventTypes: Set<TableEventType>;
  spins: number;
  idleReleases: number;
};

function playTable(
  run: TableRun,
  random: Random,
  table: number,
  steps: number,
): void {
  let state = createTable(randomRules(random));
  let projected = spectatorView(state);
  // How many players the table fills toward.
  const crowd = 1 + random.int(SEAT_NUMBERS.length);
  let now = 0;
  const ledger: Ledger = {
    depositedCents: 0,
    departedCents: 0,
    settledNetCents: 0,
  };

  function flag(
    invariant: Invariant,
    step: number,
    details: ReadonlyArray<string | null>,
  ): void {
    const kept = run.violations[invariant];
    for (const detail of details) {
      if (detail !== null && kept.length < VIOLATIONS_KEPT) {
        kept.push(`table ${table}, step ${step}: ${detail}`);
      }
    }
  }

  for (let step = 0; step < steps; step += 1) {
    now += random.int(STEP_MS);
    const intent = randomIntent(random, state, crowd);
    if (intent.type === "timerExpired" && state.nextDeadline) {
      now = Math.max(now, state.nextDeadline.at);
    }
    const before = state;
    const bounds: Array<number> = [];
    const randomInt: RandomInt = (bound) => {
      bounds.push(bound);
      return random.int(bound);
    };
    let result: ReturnType<typeof reduce>;
    try {
      result = reduce(deepFreeze(state), intent, now, randomInt);
    } catch (error) {
      throw new Error(
        `table ${table}, step ${step}: ${JSON.stringify(intent)} threw`,
        { cause: error },
      );
    }
    if (result.kind === "rejected") {
      flag("draw", step, [drawViolation([], bounds)]);
      continue;
    }
    state = result.state;
    const { events } = result;
    if (
      intent.type === "timerExpired" &&
      before.nextDeadline?.timer === "idle" &&
      before.nextDeadline.id === intent.deadlineId
    ) {
      run.idleReleases += 1;
    }
    for (const event of events) {
      run.eventTypes.add(event.type);
      record(ledger, event);
      if (event.type === "roundEnded") {
        run.spins += 1;
      }
    }

    flag("draw", step, [drawViolation(events, bounds)]);
    flag("legalActions", step, legalActionViolations(state, now));
    flag("money", step, [
      moneyViolation(state, ledger),
      balanceIdViolation(state),
    ]);
    flag("deadline", step, [deadlineViolation(state)]);
    flag("late", step, lateViolations(before, state, events));
    const expected = spectatorView(state);
    projected = events.map(redactEvent).reduce(applyClientEvent, projected);
    flag("projection", step, [firstDifference(projected, expected)]);
    // Starting again from the reducer's view keeps one bug from flagging every step after it.
    projected = expected;
  }
}

/** Plays random tables over random rules and checks the invariants after every intent. */
export function fuzzTables({ seed, tables, steps }: FuzzOptions): FuzzReport {
  const random = seededRandom(seed);
  const run: TableRun = {
    violations: {
      legalActions: [],
      money: [],
      deadline: [],
      draw: [],
      projection: [],
      late: [],
    },
    eventTypes: new Set(),
    spins: 0,
    idleReleases: 0,
  };
  for (let table = 0; table < tables; table += 1) {
    playTable(run, random, table, steps);
  }
  return run;
}
