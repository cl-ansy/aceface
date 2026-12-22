import { exports, waitUntil } from "cloudflare:workers";
import { z } from "zod";

import { readBody } from "./body.ts";
import {
  declareBankruptcy,
  markerAt,
  openWallet,
  repayDebt,
  takeMarker,
} from "./money.ts";
import type { MoneyResult } from "./money.ts";
import { BAD_REQUEST, CONFLICT, PAYLOAD_TOO_LARGE } from "./status.ts";
import { TABLE_NAMES } from "./tables.ts";

export type Player = {
  readonly id: string;
  readonly isAnonymous: boolean;
  /** Null for a guest, whose stored address is a placeholder. */
  readonly email: string | null;
};

type PlayerRoute = (
  request: Request,
  db: D1Database,
  player: Player,
) => Promise<Response>;

const IDEMPOTENCY_KEY_HEADER = "idempotency-key";
const MAX_BODY_BYTES = 1024;
/** How long to wait before asking a table that failed again. They fit in the 30 seconds a response's waitUntil has. */
export const TELL_RETRY_WAITS_MS: ReadonlyArray<number> = [1000, 4000, 10_000];
const idempotencyKeySchema = z.uuid();
const repaymentSchema = z.object({ amountCents: z.int().positive() });

/** What a signed-in player can ask for, by method and path. */
export const PLAYER_ROUTES: ReadonlyMap<string, PlayerRoute> = new Map([
  ["GET /api/me", getMe],
  ["POST /api/wallet/markers", postMarker],
  ["POST /api/wallet/repayments", postRepayment],
  ["POST /api/wallet/bankruptcies", postBankruptcy],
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
  await openWallet(db, player.id);
  const lent = await takeMarker(db, player.id, key.data);
  return moneyResponse(
    player,
    lent.ok ? lent : await takeMarkerAtTable(db, player.id, key.data),
  );
}

/** A seated player's money is at their table, so it's the table that knows if they're broke. */
async function takeMarkerAtTable(
  db: D1Database,
  userId: string,
  key: string,
): Promise<MoneyResult> {
  const { isLent, sitting } = await markerAt(db, userId, key);
  if (isLent) {
    return { ok: true, applied: false, wallet: await openWallet(db, userId) };
  }
  if (sitting === null) {
    return { ok: false, reason: "notBroke" };
  }
  const table = exports.TableObject.getByName(sitting.tableId);
  const lent = await table.takeMarker(sitting, key);
  return lent.ok
    ? { ...lent, wallet: await openWallet(db, userId) }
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
    player,
    await declareBankruptcy(db, player.id, new Date()),
  );
}

function parseRepayment(text: string): number | null {
  try {
    return repaymentSchema.parse(JSON.parse(text)).amountCents;
  } catch {
    return null;
  }
}

/** Answers as soon as D1 has: a slow table mustn't make a movement that's done look like one that failed. */
function moneyResponse(player: Player, result: MoneyResult): Response {
  // After a refusal too, since the page asked because it had the wallet wrong.
  waitUntil(Promise.all(TABLE_NAMES.map((name) => tellPages(name, player.id))));
  return result.ok
    ? Response.json({ applied: result.applied, wallet: result.wallet })
    : errorResponse(result.reason, CONFLICT);
}

/** A player's pages, other tabs included, hear about their wallet only from a table. */
async function tellPages(tableName: string, userId: string): Promise<void> {
  const report = () =>
    exports.TableObject.getByName(tableName).reportWallet(userId);
  for (const waitMs of TELL_RETRY_WAITS_MS) {
    try {
      await report();
      return;
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }
  }
  try {
    await report();
  } catch (error) {
    console.error(error);
  }
}

function errorResponse(error: string, status: number): Response {
  return Response.json({ error }, { status });
}
