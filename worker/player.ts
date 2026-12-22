import { z } from "zod";

import {
  declareBankruptcy,
  openWallet,
  repayDebt,
  takeMarker,
} from "./money.ts";
import type { MoneyResult } from "./money.ts";
import { BAD_REQUEST, CONFLICT } from "./status.ts";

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
  return moneyResponse(await takeMarker(db, player.id, key.data));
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
  const body: unknown = await request.json().catch(() => null);
  const repayment = repaymentSchema.safeParse(body);
  if (!repayment.success) {
    return errorResponse("invalidAmount", BAD_REQUEST);
  }
  await openWallet(db, player.id);
  return moneyResponse(
    await repayDebt(db, player.id, key.data, repayment.data.amountCents),
  );
}

async function postBankruptcy(
  _request: Request,
  db: D1Database,
  player: Player,
): Promise<Response> {
  await openWallet(db, player.id);
  return moneyResponse(await declareBankruptcy(db, player.id, new Date()));
}

function moneyResponse(result: MoneyResult): Response {
  return result.ok
    ? Response.json({ applied: result.applied, wallet: result.wallet })
    : errorResponse(result.reason, CONFLICT);
}

function errorResponse(error: string, status: number): Response {
  return Response.json({ error }, { status });
}
