import { readdirSync, readFileSync } from "node:fs";

import { z } from "zod";

import { isCardName } from "../../cards.ts";
import type { CardName } from "../../cards.ts";
import { EVENT_TYPES } from "../events.ts";
import type { TableEvent } from "../events.ts";
import { REJECT_REASONS } from "../intents.ts";
import type { RejectReason, TableIntent } from "../intents.ts";
import { reduce } from "../reducer.ts";
import { createTableRules, isSeatNumber, tableRulesSchema } from "../rules.ts";
import type { SeatNumber } from "../rules.ts";
import { createTable, fullShoe, HAND_RESULTS } from "../state.ts";
import type { Hand, HandResult, TableState } from "../state.ts";

const SCENARIO_DIR = new URL("../../../docs/scenarios/", import.meta.url);

/** Scenarios run at a fixed time, so deadlines are plain window lengths. */
export const SCENARIO_NOW = 0;

/** No deadline ever has this id, so the reducer ignores the expiry. */
const STALE_DEADLINE_ID = -1;

const cardSchema = z.custom<CardName>(
  (value) => typeof value === "string" && isCardName(value),
  { message: "Not a card name" },
);

const seatSchema = z.custom<SeatNumber>(
  (value) => typeof value === "number" && isSeatNumber(value),
  { message: "Not a seat number" },
);

const seatKeySchema = z
  .string()
  .refine((key) => isSeatNumber(Number(key)), { message: "Not a seat number" });

const centsSchema = z.number().int();

const intentSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("join"),
      seat: seatSchema,
      balanceCents: centsSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("bet"),
      seat: seatSchema,
      amountCents: centsSchema,
    })
    .strict(),
  z.object({ type: z.literal("withdrawBet"), seat: seatSchema }).strict(),
  z.object({ type: z.literal("sitOut"), seat: seatSchema }).strict(),
  z.object({ type: z.literal("leave"), seat: seatSchema }).strict(),
  z
    .object({
      type: z.literal("insurance"),
      seat: seatSchema,
      take: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("evenMoney"),
      seat: seatSchema,
      take: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal("hit"), seat: seatSchema }).strict(),
  z.object({ type: z.literal("stand"), seat: seatSchema }).strict(),
  z.object({ type: z.literal("double"), seat: seatSchema }).strict(),
  z.object({ type: z.literal("split"), seat: seatSchema }).strict(),
  z.object({ type: z.literal("surrender"), seat: seatSchema }).strict(),
  z
    .object({
      type: z.literal("timerExpired"),
      timer: z.enum(["betting", "insurance", "turn"]),
    })
    .strict(),
  z.object({ type: z.literal("shuffle"), top: z.array(cardSchema) }).strict(),
]);

const handExpectSchema = z
  .object({
    seat: seatSchema,
    cards: z.array(cardSchema),
    result: z.enum(HAND_RESULTS),
    netCents: centsSchema,
  })
  .strict();

const insuranceExpectSchema = z.record(seatKeySchema, centsSchema);

const roundExpectSchema = z
  .object({
    dealer: z.array(cardSchema),
    hands: z.array(handExpectSchema),
    insurance: insuranceExpectSchema.optional(),
  })
  .strict();

const expectSchema = z
  .object({
    dealer: z.array(cardSchema).optional(),
    hands: z.array(handExpectSchema).optional(),
    insurance: insuranceExpectSchema.optional(),
    rounds: z.array(roundExpectSchema).optional(),
    balances: z.record(seatKeySchema, centsSchema),
    seated: z.array(seatSchema).optional(),
    rejects: z
      .array(
        z
          .object({
            intent: z.number().int().nonnegative(),
            reason: z.enum(REJECT_REASONS),
          })
          .strict(),
      )
      .optional(),
    events: z.array(z.enum(EVENT_TYPES)),
  })
  .strict();

const rulesOverrideSchema = tableRulesSchema.partial();

const variantSchema = z
  .object({
    rules: rulesOverrideSchema,
    intents: z.array(intentSchema).optional(),
    expect: expectSchema,
  })
  .strict();

const scenarioSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    rules: rulesOverrideSchema.optional(),
    seats: z.record(seatKeySchema, centsSchema),
    shoeTop: z.array(cardSchema),
    intents: z.array(intentSchema).optional(),
    expect: expectSchema.optional(),
    variants: z.record(z.string(), variantSchema).optional(),
  })
  .strict();

export type ScenarioIntent = z.infer<typeof intentSchema>;
export type ScenarioExpect = z.infer<typeof expectSchema>;
export type RoundExpect = z.infer<typeof roundExpectSchema>;

export type ScenarioCase = {
  readonly id: string;
  readonly variant: string;
  readonly rules: z.infer<typeof rulesOverrideSchema>;
  readonly seats: ReadonlyArray<{
    readonly seat: SeatNumber;
    readonly balanceCents: number;
  }>;
  readonly shoeTop: Hand;
  readonly intents: ReadonlyArray<ScenarioIntent>;
  readonly expect: ScenarioExpect;
};

export type Scenario = {
  readonly id: string;
  readonly cases: ReadonlyArray<ScenarioCase>;
};

const DEFAULT_VARIANT = "default";

/** `top` first, then the rest of `pool` in its own order, one copy fewer of each card in `top`. */
export function orderFromTop(top: Hand, pool: Hand): Array<CardName> {
  const rest = [...pool];
  for (const card of top) {
    const index = rest.indexOf(card);
    if (index === -1) {
      throw new Error(`${card} appears more often than the cards hold`);
    }
    rest.splice(index, 1);
  }
  return [...top, ...rest];
}

export function parseScenario(json: unknown, fileId: string): Scenario {
  const parsed = scenarioSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`${fileId}: ${parsed.error.message}`);
  }
  const scenario = parsed.data;
  if (scenario.id !== fileId) {
    throw new Error(
      `Scenario id ${scenario.id} doesn't match its file ${fileId}`,
    );
  }
  if ((scenario.expect === undefined) === (scenario.variants === undefined)) {
    throw new Error(`${fileId}: needs exactly one of expect and variants`);
  }

  const seats = Object.entries(scenario.seats).map(([seat, balanceCents]) => {
    const seatNumber = Number(seat);
    if (!isSeatNumber(seatNumber)) {
      throw new Error(`${fileId}: ${seat} is not a seat`);
    }
    return { seat: seatNumber, balanceCents };
  });

  const variants = scenario.variants
    ? Object.entries(scenario.variants)
    : [
        [
          DEFAULT_VARIANT,
          { rules: {}, intents: undefined, expect: scenario.expect },
        ] as const,
      ];

  const cases = variants.map(
    ([variant, { rules, intents, expect }]): ScenarioCase => {
      const caseIntents = intents ?? scenario.intents;
      if (expect === undefined || caseIntents === undefined) {
        throw new Error(`${fileId} ${variant}: needs intents and expect`);
      }
      const merged = { ...scenario.rules, ...rules };
      // Validates the merged rules, and the shoe top against the deck count.
      orderFromTop(
        scenario.shoeTop,
        fullShoe(createTableRules(merged).deckCount),
      );
      return {
        id: scenario.id,
        variant,
        rules: merged,
        seats,
        shoeTop: scenario.shoeTop,
        intents: caseIntents,
        expect,
      };
    },
  );

  return { id: scenario.id, cases };
}

export function loadScenarios(): ReadonlyArray<Scenario> {
  return readdirSync(SCENARIO_DIR)
    .filter((file) => file.endsWith(".json"))
    .toSorted()
    .map((file) => {
      const json: unknown = JSON.parse(
        readFileSync(new URL(file, SCENARIO_DIR), "utf8"),
      );
      return parseScenario(json, file.replace(/\.json$/, ""));
    });
}

export function isSubsequence(
  expected: ReadonlyArray<string>,
  actual: ReadonlyArray<string>,
): boolean {
  let position = 0;
  for (const item of actual) {
    if (item === expected[position]) {
      position += 1;
    }
  }
  return position === expected.length;
}

export type RoundOutcome = {
  dealer: Hand;
  hands: Array<{
    seat: SeatNumber;
    cards: Hand;
    result: HandResult;
    netCents: number;
  }>;
  insurance: Record<string, number>;
};

export type ScenarioOutcome = {
  rounds: Array<RoundOutcome>;
  balances: Record<string, number>;
  seated: Array<SeatNumber>;
  rejects: Array<{ intent: number; reason: RejectReason }>;
  eventTypes: Array<string>;
};

export type ScenarioStep = {
  readonly state: TableState;
  readonly events: ReadonlyArray<TableEvent>;
};

/** Freezes the state all the way down, so a reducer that writes to its input throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }
  return value;
}

function applyOrThrow(state: TableState, intent: TableIntent): TableState {
  const result = reduce(state, intent, SCENARIO_NOW);
  if (result.kind === "rejected") {
    throw new Error(`Setup intent ${intent.type} refused: ${result.reason}`);
  }
  return result.state;
}

/** The runner plays the host, so it fills in what a host would. */
function toTableIntent(intent: ScenarioIntent, state: TableState): TableIntent {
  switch (intent.type) {
    case "timerExpired": {
      const deadline = state.nextDeadline;
      return {
        type: "timerExpired",
        deadlineId:
          deadline?.timer === intent.timer ? deadline.id : STALE_DEADLINE_ID,
      };
    }
    case "shuffle":
      return {
        type: "shuffle",
        order:
          state.pendingShuffle === null
            ? intent.top
            : orderFromTop(intent.top, state.pendingShuffle),
      };
    default:
      return intent;
  }
}

/** The table after its first shuffle and the scenario's joins, before any intent. */
export function startTable(scenarioCase: ScenarioCase): TableState {
  let state = createTable(createTableRules(scenarioCase.rules));
  if (state.pendingShuffle === null) {
    throw new Error("A new table asks for a shuffle");
  }
  state = applyOrThrow(state, {
    type: "shuffle",
    order: orderFromTop(scenarioCase.shoeTop, state.pendingShuffle),
  });
  for (const { seat, balanceCents } of scenarioCase.seats) {
    state = applyOrThrow(state, { type: "join", seat, balanceCents });
  }
  return state;
}

function toRoundOutcome(
  event: Extract<TableEvent, { type: "roundEnded" }>,
): RoundOutcome {
  return {
    dealer: event.summary.dealer,
    hands: event.summary.hands.map(({ seat, cards, result, netCents }) => ({
      seat,
      cards,
      result,
      netCents,
    })),
    insurance: Object.fromEntries(
      event.summary.insurance.map(({ seat, netCents }) => [seat, netCents]),
    ),
  };
}

export function runScenario(
  scenarioCase: ScenarioCase,
  onStep: (step: ScenarioStep) => void = () => undefined,
): ScenarioOutcome {
  let state = startTable(scenarioCase);
  const events: Array<TableEvent> = [];
  const rejects: ScenarioOutcome["rejects"] = [];

  for (const [index, intent] of scenarioCase.intents.entries()) {
    const result = reduce(
      deepFreeze(state),
      toTableIntent(intent, state),
      SCENARIO_NOW,
    );
    if (result.kind === "rejected") {
      rejects.push({ intent: index, reason: result.reason });
      continue;
    }
    state = result.state;
    events.push(...result.events);
    onStep({ state, events: result.events });
  }

  // What each departed player's wallet received: the balance they left with,
  // then the credit of every hand that settled after they left.
  const wallets: Record<string, number> = {};
  for (const event of events) {
    if (event.type === "seatLeft" || event.type === "seatReleased") {
      wallets[event.seat] = event.balanceCents;
    } else if (
      (event.type === "handSettled" || event.type === "insuranceSettled") &&
      event.balanceCents === null
    ) {
      wallets[event.seat] = (wallets[event.seat] ?? 0) + event.creditCents;
    }
  }
  for (const [seat, seatState] of Object.entries(state.seats)) {
    wallets[seat] = seatState.balanceCents;
  }

  return {
    rounds: events.flatMap((event) =>
      event.type === "roundEnded" ? [toRoundOutcome(event)] : [],
    ),
    balances: wallets,
    seated: Object.keys(state.seats).map(Number).filter(isSeatNumber),
    rejects,
    eventTypes: events.map((event) => event.type),
  };
}
