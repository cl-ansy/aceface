import { exports } from "cloudflare:workers";
import { z } from "zod";

import { readBody } from "./body.ts";
import { ipFrom } from "./clientIp.ts";
import { readLobby } from "./lobby.ts";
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
  PAYLOAD_TOO_LARGE,
  TOO_MANY_REQUESTS,
} from "./status.ts";
import { createTable, hasTable, parseCode } from "./tableCodes.ts";
import { isTableNameAllowed, tidyTableName } from "./tableNames.ts";
import { tellTables } from "./tellTables.ts";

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
  db: D1Database,
  player: Player,
) => Promise<Response>;

const IDEMPOTENCY_KEY_HEADER = "idempotency-key";
const MAX_BODY_BYTES = 1024;
const idempotencyKeySchema = z.uuid();
const repaymentSchema = z.object({ amountCents: z.int().positive() });
// Strict, so a page that asks for anything else, such as a private table, isn't given a public one.
const newTableSchema = z.strictObject({ name: z.string().nullable() });
type NewTable = z.infer<typeof newTableSchema>;

/** What a signed-in player can ask for, by method and path. */
export const PLAYER_ROUTES: ReadonlyMap<string, PlayerRoute> = new Map([
  ["GET /api/me", getMe],
  ["POST /api/wallet/markers", postMarker],
  ["POST /api/wallet/repayments", postRepayment],
  ["POST /api/wallet/bankruptcies", postBankruptcy],
  ["GET /api/tables", getTable],
  ["POST /api/tables", postTable],
  ["GET /api/lobby", getLobby],
]);

async function getMe(
  _request: Request,
  db: D1Database,
  player: Player,
): Promise<Response> {
  const wallet = await openWallet(db, player.id);
  return Response.json({ user: player, wallet });
}

async function postMarker(
  request: Request,
  db: D1Database,
  player: Player,
): Promise<Response> {
  const key = idempotencyKeySchema.safeParse(
    request.headers.get(IDEMPOTENCY_KEY_HEADER),
  );
  if (!key.success) {
    return errorResponse("idempotencyKeyRequired", BAD_REQUEST);
  }
  const lent = await takeMarker(db, player.id, key.data);
  return moneyResponse(
    db,
    player,
    !lent.ok && lent.reason === "atTable"
      ? await takeMarkerAtTable(db, lent.sitting, key.data)
      : lent,
  );
}

/** A seated player's money is at their table, so it's the table that knows if they're broke. */
async function takeMarkerAtTable(
  db: D1Database,
  sitting: LedgerSitting,
  key: string,
): Promise<MoneyResult> {
  const table = exports.TableObject.getByName(sitting.tableId);
  const lent = await table.takeMarker(sitting, key);
  return lent.ok
    ? { ...lent, wallet: await openWallet(db, sitting.userId) }
    : { ...lent };
}

async function postRepayment(
  request: Request,
  db: D1Database,
  player: Player,
): Promise<Response> {
  const key = idempotencyKeySchema.safeParse(
    request.headers.get(IDEMPOTENCY_KEY_HEADER),
  );
  if (!key.success) {
    return errorResponse("idempotencyKeyRequired", BAD_REQUEST);
  }
  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === null) {
    return errorResponse("bodyTooLarge", PAYLOAD_TOO_LARGE);
  }
  const amountCents = parseRepayment(body);
  if (amountCents === null) {
    return errorResponse("invalidAmount", BAD_REQUEST);
  }
  await openWallet(db, player.id);
  return moneyResponse(
    db,
    player,
    await repayDebt(db, player.id, key.data, amountCents),
  );
}

async function postBankruptcy(
  _request: Request,
  db: D1Database,
  player: Player,
): Promise<Response> {
  await openWallet(db, player.id);
  return moneyResponse(
    db,
    player,
    await declareBankruptcy(db, player.id, new Date()),
  );
}

async function getTable(request: Request, db: D1Database): Promise<Response> {
  const code = parseCode(new URL(request.url).searchParams.get("code") ?? "");
  return code !== null && (await hasTable(db, code))
    ? Response.json({ code })
    : errorResponse("tableNotFound", NOT_FOUND);
}

async function postTable(
  request: Request,
  db: D1Database,
  player: Player,
): Promise<Response> {
  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === null) {
    return errorResponse("bodyTooLarge", PAYLOAD_TOO_LARGE);
  }
  const newTable = parseNewTable(body);
  if (newTable === null) {
    return errorResponse("invalidTable", BAD_REQUEST);
  }
  const name = tidyTableName(newTable.name ?? "");
  if (!isTableNameAllowed(name)) {
    return errorResponse("nameNotAllowed", BAD_REQUEST);
  }
  const code = await createTable(
    db,
    player.id,
    ipFrom(request.headers),
    name === "" ? null : name,
    new Date(),
  );
  return code === null
    ? errorResponse("tooManyTables", TOO_MANY_REQUESTS)
    : Response.json({ code }, { status: CREATED });
}

async function getLobby(_request: Request, db: D1Database): Promise<Response> {
  return Response.json({ tables: await readLobby(db) });
}

function parseNewTable(text: string): NewTable | null {
  try {
    return newTableSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

function parseRepayment(text: string): number | null {
  try {
    return repaymentSchema.parse(JSON.parse(text)).amountCents;
  } catch {
    return null;
  }
}

/** Answers as soon as D1 has: a slow table mustn't make a movement that's done look like one that failed. */
function moneyResponse(
  db: D1Database,
  player: Player,
  result: MoneyResult,
): Response {
  // A player's pages, other tabs included, hear about their wallet only from a
  // table. After a refusal too, since the page asked because it had it wrong.
  tellTables(db, player.id, (table) => table.reportWallet(player.id));
  return result.ok
    ? Response.json({ applied: result.applied, wallet: result.wallet })
    : errorResponse(result.reason, CONFLICT);
}

function errorResponse(error: string, status: number): Response {
  return Response.json({ error }, { status });
}
