import { exports } from "cloudflare:workers";
import { z } from "zod";

import {
  API_PATHS,
  GAME_NAMES,
  IDEMPOTENCY_KEY_HEADER,
  MAX_LOBBY_TABLES,
} from "../apiContract.ts";
import type {
  LobbyList,
  LobbyTables,
  MeAnswer,
  NewLobbyAnswer,
  NewLobbyRequest,
  NewTableRequest,
  RepaymentRequest,
  TableAnswer,
} from "../apiContract.ts";
import { isLobbyNameAllowed } from "./accounts/playerNames.ts";
import { readJson } from "./body.ts";
import { ipFrom } from "./clientIp.ts";
import { errorResponse } from "./errorResponse.ts";
import { deploymentId } from "./lobby/deployment.ts";
import { createLobby, listLobbies } from "./lobby/lobbies.ts";
import type { Hosting } from "./lobby/lobbies.ts";
import { parseLobbyCode, randomCode } from "./lobby/lobbyCodes.ts";
import {
  LOBBY_CAP,
  LOBBY_GAMES,
  LOST_MS,
  MAX_LISTED_LOBBIES,
  MAX_LOBBIES_PER_HOST_DAY,
  MAX_LOBBIES_PER_IP_DAY,
} from "./lobby/lobbyConfig.ts";
import { freeSeatsIn } from "./lobby/lobbyTables.ts";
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
  FORBIDDEN,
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

const newLobbySchema = z.strictObject({
  name: z.string().nullable(),
  games: z.array(z.enum(GAME_NAMES)).min(1).max(MAX_LOBBY_TABLES),
}) satisfies z.ZodType<NewLobbyRequest>;

/** What a signed-in player can ask for, by method and path. */
export const PLAYER_ROUTES: ReadonlyMap<string, PlayerRoute> = new Map([
  [`GET ${API_PATHS.me}`, getMe],
  [`POST ${API_PATHS.markers}`, postMarker],
  [`POST ${API_PATHS.repayments}`, postRepayment],
  [`POST ${API_PATHS.bankruptcies}`, postBankruptcy],
  [`GET ${API_PATHS.tables}`, getTable],
  [`POST ${API_PATHS.tables}`, postTable],
  [`GET ${API_PATHS.lobby}`, getLobby],
  [`GET ${API_PATHS.lobbies}`, getLobbies],
  [`POST ${API_PATHS.lobbies}`, postLobby],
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

async function getLobbies(request: Request, db: Queryable): Promise<Response> {
  const text = new URL(request.url).searchParams.get("code");
  const code = text === null ? null : parseLobbyCode(text);
  const lobbies =
    text !== null && code === null
      ? []
      : await listLobbies(db, {
          deployment: deploymentId(),
          code,
          cap: LOBBY_CAP,
          limit: MAX_LISTED_LOBBIES,
          lostBefore: new Date(Date.now() - LOST_MS),
        });
  return Response.json({
    lobbies: lobbies.map((lobby) => ({
      ...lobby,
      games: lobby.games ?? LOBBY_GAMES,
    })),
  } satisfies LobbyList);
}

async function postLobby(
  request: Request,
  db: Queryable,
  player: Player,
): Promise<Response> {
  const key = idempotencyKey(request);
  if (key === null) {
    return errorResponse("idempotencyKeyRequired", BAD_REQUEST);
  }
  const newLobby = await readJson(
    request,
    MAX_BODY_BYTES,
    newLobbySchema,
    "invalidLobby",
  );
  if (!newLobby.ok) {
    return newLobby.refusal;
  }
  const { games } = newLobby.body;
  const name = tidyTableName(newLobby.body.name ?? "");
  if (!isLobbyNameAllowed(name)) {
    return errorResponse("nameNotAllowed", BAD_REQUEST);
  }
  return hostLobby(db, {
    hostId: player.id,
    hostIp: ipFrom(request.headers),
    requestKey: key,
    name: name === "" ? null : name,
    games,
  });
}

async function hostLobby(
  db: Queryable,
  asked: Pick<Hosting, "hostId" | "hostIp" | "requestKey" | "name" | "games">,
): Promise<Response> {
  const newCode = randomCode();
  const answer = await createLobby(db, {
    ...asked,
    deployment: deploymentId(),
    newCode,
    freeSeats: freeSeatsIn(newCode, asked.games, new Map()),
    now: new Date(),
    maxPerHostDay: MAX_LOBBIES_PER_HOST_DAY,
    maxPerIpDay: MAX_LOBBIES_PER_IP_DAY,
  });
  switch (answer.outcome) {
    case "codeTaken":
      return hostLobby(db, asked);
    case "notSaved":
      return errorResponse("notSaved", FORBIDDEN);
    case "tooManyLobbies":
      return errorResponse("tooManyLobbies", TOO_MANY_REQUESTS);
    case "made":
      console.info(
        JSON.stringify({
          log: "lobbyMade",
          lobby: answer.code,
          user: asked.hostId,
        }),
      );
      return newLobbyResponse(answer.code);
    case "repeat":
      return newLobbyResponse(answer.code);
  }
}

function newLobbyResponse(code: string): Response {
  return Response.json({ code } satisfies NewLobbyAnswer, { status: CREATED });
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
