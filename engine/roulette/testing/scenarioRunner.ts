import { z } from "zod";

import type { RandomInt } from "../../shoe.ts";
import { deepFreeze } from "../../testing/values.ts";
import { EVENT_TYPES } from "../events.ts";
import type { TableEvent } from "../events.ts";
import { betsSchema, REJECT_REASONS } from "../intents.ts";
import type { RejectReason, TableIntent } from "../intents.ts";
import { reduce } from "../reducer.ts";
import { createTableRules, isSeatNumber, tableRulesSchema } from "../rules.ts";
import type { SeatNumber } from "../rules.ts";
import { balanceOf, createTable } from "../state.ts";
import type { TableState } from "../state.ts";
import { viewFor } from "../view.ts";
import { POCKETS } from "../wheel.ts";
import type { Pocket } from "../wheel.ts";

const SCENARIO_START = 0;

/** No deadline ever has this id, so the reducer ignores the expiry. */
const STALE_DEADLINE_ID = -1;

const seatSchema = z.custom<SeatNumber>(
  (value) => typeof value === "number" && isSeatNumber(value),
  { message: "Not a seat number" },
);

const seatKeySchema = z
  .string()
  .refine((key) => isSeatNumber(Number(key)), { message: "Not a seat number" });

const centsSchema = z.number().int();

const centsBySeatSchema = z.record(seatKeySchema, centsSchema);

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
      type: z.literal("credit"),
      seat: seatSchema,
      amountCents: centsSchema,
    })
    .strict(),
  z
    .object({ type: z.literal("setBets"), seat: seatSchema, bets: betsSchema })
    .strict(),
  z.object({ type: z.literal("repeatBets"), seat: seatSchema }).strict(),
  z.object({ type: z.literal("ready"), seat: seatSchema }).strict(),
  z.object({ type: z.literal("leave"), seat: seatSchema }).strict(),
  z
    .object({
      type: z.literal("timerExpired"),
      timer: z.enum(["idle", "betting"]),
    })
    .strict(),
]);

const scenarioSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    rules: tableRulesSchema.partial().optional(),
    seats: centsBySeatSchema,
    draws: z.array(z.enum(POCKETS)),
    intents: z.array(intentSchema),
    expect: z
      .object({
        rounds: z.array(
          z
            .object({ pocket: z.enum(POCKETS), netCents: centsBySeatSchema })
            .strict(),
        ),
        balances: centsBySeatSchema,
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
        events: z.array(z.enum(EVENT_TYPES)).optional(),
      })
      .strict(),
  })
  .strict();

type ScenarioIntent = z.infer<typeof intentSchema>;

export type Scenario = Readonly<z.infer<typeof scenarioSchema>>;

type ScenarioOutcome = {
  readonly rounds: ReadonlyArray<{
    readonly pocket: Pocket;
    readonly netCents: Readonly<Record<string, number>>;
  }>;
  /** What each player has at the table, or left it with. */
  readonly balances: Readonly<Record<string, number>>;
  readonly seated: ReadonlyArray<SeatNumber>;
  readonly rejects: ReadonlyArray<{
    readonly intent: number;
    readonly reason: RejectReason;
  }>;
  readonly eventTypes: ReadonlyArray<string>;
  readonly unusedDraws: ReadonlyArray<Pocket>;
};

type ScenarioStep = {
  readonly state: TableState;
  readonly events: ReadonlyArray<TableEvent>;
};

export function parseScenario(json: unknown, fileId: string): Scenario {
  const parsed = scenarioSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`${fileId}: ${parsed.error.message}`);
  }
  if (parsed.data.id !== fileId) {
    throw new Error(
      `Scenario id ${parsed.data.id} doesn't match its file ${fileId}`,
    );
  }
  return parsed.data;
}

function noDraw(): never {
  throw new Error("The table drew a number before any bet");
}

/** The table after the scenario's joins, before any intent. */
export function startTable({ rules, seats }: Scenario): TableState {
  let state = createTable(createTableRules(rules));
  for (const [key, balanceCents] of Object.entries(seats)) {
    const seat = Number(key);
    if (!isSeatNumber(seat)) {
      throw new Error(`${key} is not a seat`);
    }
    const result = reduce(
      state,
      { type: "join", seat, balanceCents },
      SCENARIO_START,
      noDraw,
    );
    if (result.kind === "rejected") {
      throw new Error(`Seat ${key} was refused: ${result.reason}`);
    }
    state = result.state;
  }
  return state;
}

/** The runner plays the host and the client, so it fills in what they would. */
function toTableIntent(intent: ScenarioIntent, state: TableState): TableIntent {
  switch (intent.type) {
    case "timerExpired": {
      const { nextDeadline } = state;
      return {
        type: "timerExpired",
        deadlineId:
          nextDeadline?.timer === intent.timer
            ? nextDeadline.id
            : STALE_DEADLINE_ID,
      };
    }
    case "repeatBets": {
      const { seat } = intent;
      const yourSeat = viewFor(state, [seat]).you?.seats[0];
      return { type: "setBets", seat, bets: yourSeat?.lastBets ?? {} };
    }
    default:
      return intent;
  }
}

export function runScenario(
  scenario: Scenario,
  onStep: (step: ScenarioStep) => void = () => undefined,
): ScenarioOutcome {
  let state = startTable(scenario);
  let now = SCENARIO_START;
  const draws = [...scenario.draws];
  const events: Array<TableEvent> = [];
  const rejects: Array<{ intent: number; reason: RejectReason }> = [];

  const randomInt: RandomInt = () => {
    const pocket = draws.shift();
    if (pocket === undefined) {
      throw new Error(`${scenario.id}: spun more times than it has draws`);
    }
    return POCKETS.indexOf(pocket);
  };

  for (const [index, intent] of scenario.intents.entries()) {
    if (
      intent.type === "timerExpired" &&
      state.nextDeadline?.timer === intent.timer
    ) {
      now = state.nextDeadline.at;
    }
    const result = reduce(
      deepFreeze(state),
      toTableIntent(intent, state),
      now,
      randomInt,
    );
    if (result.kind === "rejected") {
      rejects.push({ intent: index, reason: result.reason });
      continue;
    }
    state = result.state;
    events.push(...result.events);
    onStep({ state, events: result.events });
  }

  const balances: Record<string, number> = {};
  for (const event of events) {
    if (event.type === "seatLeft" || event.type === "seatReleased") {
      balances[event.seat] = event.balanceCents;
    }
  }
  for (const [seat, seatState] of Object.entries(state.seats)) {
    balances[seat] = balanceOf(state, seatState);
  }

  return {
    rounds: events.flatMap((event) =>
      event.type === "roundEnded"
        ? [
            {
              pocket: event.summary.pocket,
              netCents: Object.fromEntries(
                event.summary.seats.map(({ seat, netCents }) => [
                  seat,
                  netCents,
                ]),
              ),
            },
          ]
        : [],
    ),
    balances,
    seated: Object.keys(state.seats).map(Number).filter(isSeatNumber),
    rejects,
    eventTypes: events.map(({ type }) => type),
    unusedDraws: draws,
  };
}
