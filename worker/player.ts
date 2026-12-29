import { exports } from "cloudflare:workers";
import { z } from "zod";

import {
  API_PATHS,
  GAME_NAMES,
  IDEMPOTENCY_KEY_HEADER,
} from "../apiContract.ts";
import type {
  LobbyTables,
  MeAnswer,
  NewTableRequest,
  RepaymentRequest,
  TableAnswer,
} from "../apiContract.ts";
import { readJson } from "./body.ts";
import { ipFrom } from "./clientIp.ts";
import { errorResponse } from "./errorResponse.ts";
import type { Queryable } from "./postgres.ts";
import type { SeatMarkerResult } from "./table/hostedTable.ts";
import { readLobby } from "./table/lobby.ts";
import {
  declareBankruptcy,
  openWallet,
  repayDebt,
  takeMarker,
} from "./money.ts";
import type { LedgerSitting, MoneyResult } from "./money.ts";
import {
  BAD_REQUEST,
  CONFLICT,
  CREATED,
  NOT_FOUND,
  TOO_MANY_REQUESTS,
} from "./status.ts";
import { createTable, hasTable, parseCode } from "./table/tableCodes.ts";
import { isTableNameAllowed, tidyTableName } from "./table/tableNames.ts";
import { tellTables } from "./table/tellTables.ts";

export type Player = {
  readonly id: string;
  readonly isAnonymous: boolean;
  /** Null for a guest, whose stored address is a placeholder. */
  readonly email: string | null;
  /** What others see them as. Only `/api/me` reads it fresh. Any other route's can be 5 minutes old. */
  readonly name: string;
  /** Whether they can pick a username, which is once and never as a guest. As fresh as `name`. */
  readonly canPickName: boolean;
};

type PlayerRoute = (
  request: Request,
  db: Queryable,
  player: Player,
) => Promise<Response>;

const MAX_BODY_BYTES = 1024;
const idempotencyKeySchema = z.uuid();
const repaymentSchema = z.object({
  amountCents: z.int().positive(),
}) satisfies z.ZodType<RepaymentRequest>;
// Strict, so a page that asks for anything else, such as a private table, isn't given a public one.
const newTableSchema = z.strictObject({
  name: z.string().nullable(),
  game: z.enum(GAME_NAMES).optional(),
}) satisfies z.ZodType<NewTableRequest>;

/** What a signed-in player can ask for, by method and path. */
export const PLAYER_ROUTES: ReadonlyMap<string, PlayerRoute> = new Map([
  [`GET ${API_PATHS.me}`, getMe],
  [`POST ${API_PATHS.markers}`, postMarker],
  [`POST ${API_PATHS.repayments}`, postRepayment],
  [`POST ${API_PATHS.bankruptcies}`, postBankruptcy],
  [`GET ${API_PATHS.tables}`, getTable],
  [`POST ${API_PATHS.tables}`, postTable],
  [`GET ${API_PATHS.lobby}`, getLobby],
]);

async function getMe(
  _request: Request,
  db: Queryable,
  player: Player,
): Promise<Response> {
  const { tableId } = await openWallet(db, player.id);
  return Response.json({ user: player, tableId } satisfies MeAnswer);
}

async function postMarker(
  request: Request,
  db: Queryable,
  player: Player,
): Promise<Response> {
  const key = idempotencyKey(request);
  if (key === null) {
    return errorResponse("idempotencyKeyRequired", BAD_REQUEST);
  }
  const lent = await takeMarker(db, player.id, key);
  return moneyResponse(
    player,
    !lent.ok && lent.reason === "atTable"
      ? await takeMarkerAtTable(lent.sitting, key)
      : lent,
  );
}

/** A seated player's money is at their table, so it's the table that knows if they're broke. */
async function takeMarkerAtTable(
  sitting: LedgerSitting,
  key: string,
): Promise<SeatMarkerResult> {
  return exports.TableObject.getByName(sitting.tableId).takeMarker(
    sitting,
    key,
  );
}

async function postRepayment(
  request: Request,
  db: Queryable,
  player: Player,
): Promise<Response> {
  const key = idempotencyKey(request);
  if (key === null) {
    return errorResponse("idempotencyKeyRequired", BAD_REQUEST);
  }
  const repayment = await readJson(
    request,
    MAX_BODY_BYTES,
    repaymentSchema,
    "invalidAmount",
  );
  if (!repayment.ok) {
    return repayment.refusal;
  }
  return moneyResponse(
    player,
    await repayDebt(db, player.id, key, repayment.body.amountCents),
  );
}

async function postBankruptcy(
  _request: Request,
  db: Queryable,
  player: Player,
): Promise<Response> {
  return moneyResponse(
    player,
    await declareBankruptcy(db, player.id, new Date()),
  );
}

async function getTable(request: Request, db: Queryable): Promise<Response> {
  const code = parseCode(new URL(request.url).searchParams.get("code") ?? "");
  return code !== null && (await hasTable(db, code))
    ? Response.json({ code } satisfies TableAnswer)
    : errorResponse("tableNotFound", NOT_FOUND);
}

async function postTable(
  request: Request,
  db: Queryable,
  player: Player,
): Promise<Response> {
  const key = idempotencyKey(request);
  if (key === null) {
    return errorResponse("idempotencyKeyRequired", BAD_REQUEST);
  }
  const newTable = await readJson(
    request,
    MAX_BODY_BYTES,
    newTableSchema,
    "invalidTable",
  );
  if (!newTable.ok) {
    return newTable.refusal;
  }
  const { game = "blackjack" } = newTable.body;
  const name = tidyTableName(newTable.body.name ?? "");
  if (!isTableNameAllowed(name)) {
    return errorResponse("nameNotAllowed", BAD_REQUEST);
  }
  const code = await createTable(
    db,
    player.id,
    key,
    ipFrom(request.headers),
    name === "" ? null : name,
    game,
    new Date(),
  );
  return code === null
    ? errorResponse("tooManyTables", TOO_MANY_REQUESTS)
    : Response.json({ code } satisfies TableAnswer, { status: CREATED });
}

async function getLobby(_request: Request, db: Queryable): Promise<Response> {
  return Response.json({
    tables: await readLobby(db),
  } satisfies LobbyTables);
}

function idempotencyKey(request: Request): string | null {
  const key = idempotencyKeySchema.safeParse(
    request.headers.get(IDEMPOTENCY_KEY_HEADER),
  );
  return key.success ? key.data : null;
}

/** Answers as soon as Postgres has: a slow table mustn't make a movement that's done look like one that failed. */
function moneyResponse(
  player: Player,
  result: MoneyResult | SeatMarkerResult,
): Response {
  // A player's pages, other tabs included, hear about their wallet only from a
  // table. After a refusal too, since the page asked because it had it wrong.
  tellTables(player.id, (table) => table.reportWallet(player.id));
  return result.ok
    ? Response.json({ applied: result.applied })
    : errorResponse(result.reason, CONFLICT);
}
