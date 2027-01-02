import { DurableObject, exports } from "cloudflare:workers";
import { z } from "zod";

import { GAME_NAMES, LOBBY_CLOSE_CODES } from "../../apiContract.ts";
import type { LobbyView } from "../../apiContract.ts";
import { readNames } from "../accounts/playerNames.ts";
import { deploymentId } from "./deployment.ts";
import { closeLobby, reportLobby } from "./lobbies.ts";
import type { LobbyGames } from "./lobbies.ts";
import {
  EMPTY_MS,
  HOSTED_EMPTY_MS,
  LOBBY_CAP,
  LOBBY_LIMITS,
  LOOK_AGAIN_MS,
} from "./lobbyConfig.ts";
import {
  readLobby,
  saveClosing,
  saveGames,
  saveLobby,
  saveTelling,
} from "./lobbyStorage.ts";
import type { StoredLobby } from "./lobbyStorage.ts";
import { freeSeatsIn, tableViewsIn } from "./lobbyTables.ts";
import type { TableTelling } from "./lobbyView.ts";
import {
  answerClose,
  closeOldest,
  closeSilent,
  closeSocket,
  INTERNAL_ERROR,
  isOpen,
  MAX_ATTACHED_PER_PLAYER,
  playerSocketSchema,
  POLICY_VIOLATION,
  USER_ID_HEADER,
} from "../playerSockets.ts";
import { withClient } from "../postgres.ts";
import {
  CONFLICT,
  GONE,
  SWITCHING_PROTOCOLS,
  TOO_MANY_REQUESTS,
} from "../status.ts";
import { RETRY_MS } from "../table/retries.ts";

/** Set by the Worker alone: whether the player has money at one of the lobby's tables. */
export const HAS_SEAT_HEADER = "x-has-seat";
/** Set by the Worker alone: a hosted lobby's games as Postgres has them, with commas between. A public one's request has none. */
export const GAMES_HEADER = "x-lobby-games";

const gamesSchema = z.array(z.enum(GAME_NAMES));

/** What a socket keeps through hibernation. */
const attachmentSchema = playerSocketSchema.extend({ openedAt: z.number() });

type SocketAttachment = Readonly<z.infer<typeof attachmentSchema>>;
type AttachedSocket = SocketAttachment & { readonly socket: WebSocket };
type Counts = { readonly people: number; readonly freeSeats: number };

/** One lobby: a socket for each tab in it, and what its tables have told it. */
export class LobbyObject extends DurableObject<Env> {
  readonly #code: string;
  /** Null until someone gets here, and again once the lobby is closed. */
  #lobby: Omit<StoredLobby, "code"> | null;
  /** By user id, everyone's as of the last read. */
  #names: ReadonlyMap<string, string> = new Map();
  /** What Postgres has, or null when it may have something else. */
  #reported: Counts | null = null;
  /** What everyone has been sent, or null when someone may not have it. */
  #sent: string | null = null;
  /** Whether someone here may have a new name since the last read began. */
  #areNamesStale = false;
  #isStale = false;
  #isRefreshing = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const stored = readLobby(ctx.storage.sql);
    const code = stored?.code ?? ctx.id.name;
    if (code === undefined) {
      throw new Error("A lobby's object needs a name");
    }
    this.#code = code;
    this.#lobby = stored;
    if (stored !== null) {
      void ctx.blockConcurrencyWhile(() => this.#restoreAlarm());
    }
    // Answered without waking the object.
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
  }

  /** Lets a player in, or refuses them when the lobby is full or closing. */
  fetch(request: Request): Response {
    const userId = request.headers.get(USER_ID_HEADER);
    if (userId === null) {
      throw new Error("A lobby's socket needs a user");
    }
    const attached = this.#attachedSockets();
    const own = attached.filter((socket) => socket.userId === userId);
    if (own.length >= MAX_ATTACHED_PER_PLAYER) {
      return this.#refuse(TOO_MANY_REQUESTS);
    }
    const people = this.#people();
    const isNew =
      !people.has(userId) && request.headers.get(HAS_SEAT_HEADER) !== "true";
    if (isNew && this.#lobby?.isClosing === true) {
      return this.#refuse(GONE);
    }
    if (isNew && people.size >= LOBBY_CAP) {
      return this.#refuse(CONFLICT);
    }
    if (this.#lobby === null) {
      this.#start();
      console.info(JSON.stringify({ log: "lobbyOpened", lobby: this.#code }));
    }
    this.#learnGames(gamesIn(request.headers));
    const { 0: client, 1: server } = new WebSocketPair();
    const open = attached.filter(({ socket }) => isOpen(socket));
    const attachment: SocketAttachment = {
      userId,
      order: Math.max(0, ...open.map(({ order }) => order)) + 1,
      isClosed: false,
      openedAt: Date.now(),
    };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);
    closeOldest(
      own.filter(({ socket }) => isOpen(socket)),
      LOBBY_CLOSE_CODES.replaced,
    );
    server.send(this.#message());
    this.#sent = null;
    this.#peopleChanged();
    return new Response(null, {
      status: SWITCHING_PROTOCOLS,
      webSocket: client,
    });
  }

  /** Turns a player away, and has Postgres count again, since it counted them as it sent them here. */
  #refuse(status: number): Response {
    this.#reported = null;
    void this.#refresh();
    return new Response(null, { status });
  }

  /** A page has nothing to say here yet but its pings, which never get this far. */
  webSocketMessage(socket: WebSocket): void {
    if (!attachmentOf(socket).isClosed) {
      closeSocket(socket, POLICY_VIOLATION, "Nothing to say here");
      this.#peopleChanged();
    }
  }

  webSocketClose(socket: WebSocket, code: number, reason: string): void {
    answerClose(socket, code, reason);
    this.#peopleChanged();
  }

  /** Takes what a table says it's like now, in place of what it said before. */
  tableChanged(table: string, telling: TableTelling): void {
    const lobby = this.#lobby ?? this.#start();
    saveTelling(this.ctx.storage.sql, table, telling);
    this.#lobby = {
      ...lobby,
      tellings: new Map([...lobby.tellings, [table, telling]]),
    };
    void this.#refresh();
    void this.#continueClosing();
  }

  /** Takes nobody new, and closes its tables and then everyone's sockets. Its row goes as any empty lobby's does. */
  async close(): Promise<void> {
    const lobby = this.#lobby ?? this.#start();
    saveClosing(this.ctx.storage.sql);
    this.#lobby = { ...lobby, isClosing: true };
    this.#reported = null;
    void this.#refresh();
    await this.#continueClosing();
  }

  /** Whether it's being closed by hand, for the admin page. */
  isClosing(): boolean {
    return this.#lobby?.isClosing === true;
  }

  /** Reads everyone's names again, after one of them may have picked a username. */
  renamed(): void {
    this.#areNamesStale = true;
    void this.#refresh();
  }

  /** Closes a player's sockets, which were let in on a session that may be gone. A page that still has one connects again. */
  recheckSessions(userId: string): void {
    for (const attached of this.#attachedSockets()) {
      if (attached.userId === userId && isOpen(attached.socket)) {
        closeSocket(attached.socket, POLICY_VIOLATION, "Session changed");
      }
    }
    this.#peopleChanged();
  }

  /** Looks again at who's here, since a socket can go without a close, as in a deploy, or stay with no page behind it, and closes the lobby once it's been empty for long enough. */
  async alarm(): Promise<void> {
    if (this.#lobby === null) {
      return;
    }
    // Before anything that can fail, since an alarm that fails too often never runs again.
    this.#setAlarm();
    closeSilent(this.ctx, this.#attachedSockets());
    this.#reported = null;
    this.#noteEmptiness();
    await this.#askTables();
    await this.#continueClosing();
    await this.#refresh();
    try {
      await this.#closeIfUnused();
    } catch (error) {
      this.#logError("lobbyNotClosed", error);
      this.#retrySoon();
    }
  }

  /** Has each table that last said someone was seated, or that it was closing, tell it again, since that can have changed unheard. */
  async #askTables(): Promise<void> {
    const tellings = [...(this.#lobby?.tellings ?? [])];
    await Promise.all(
      tellings.map(async ([table, { taken, closing }]) => {
        if (taken.length === 0 && closing !== "closing") {
          return;
        }
        try {
          await exports.TableObject.getByName(table).tellLobby();
        } catch (error) {
          this.#logError("tableUnasked", error);
        }
      }),
    );
  }

  /** Has each of a closing lobby's tables close, and everyone here go once they all have. */
  async #continueClosing(): Promise<void> {
    if (this.#lobby?.isClosing !== true) {
      return;
    }
    await Promise.all(
      [...this.#lobby.tellings].map(async ([table, { closing }]) => {
        if (closing !== undefined) {
          return;
        }
        try {
          await exports.TableObject.getByName(table).setStanding("closing");
        } catch (error) {
          this.#logError("tableNotClosed", error);
          this.#retrySoon();
        }
      }),
    );
    const tellings = [...(this.#lobby?.tellings.values() ?? [])];
    if (tellings.every(({ closing }) => closing === "closed")) {
      this.#disconnect();
      this.#peopleChanged();
    }
  }

  #start(): Omit<StoredLobby, "code"> {
    const lobby = {
      emptySince: Date.now(),
      games: null,
      tellings: new Map(),
      isClosing: false,
    };
    saveLobby(this.ctx.storage.sql, this.#code, lobby.emptySince);
    this.#lobby = lobby;
    this.#setAlarm();
    return lobby;
  }

  /** Keeps the tables a hosted lobby was made with. A table can tell it something before anyone comes who brings them. */
  #learnGames(games: LobbyGames): void {
    if (games === null || this.#lobby === null || this.#lobby.games !== null) {
      return;
    }
    saveGames(this.ctx.storage.sql, games);
    this.#lobby = { ...this.#lobby, games };
  }

  #peopleChanged(): void {
    this.#reported = null;
    this.#noteEmptiness();
    void this.#refresh();
  }

  #noteEmptiness(): void {
    if (this.#lobby === null) {
      return;
    }
    const before = this.#lobby.emptySince;
    const emptySince = this.#people().size > 0 ? null : (before ?? Date.now());
    if (emptySince !== before) {
      saveLobby(this.ctx.storage.sql, this.#code, emptySince);
      this.#lobby = { ...this.#lobby, emptySince };
      this.#setAlarm();
    }
  }

  /**
   * Has every page and Postgres hear how the lobby is now. One runs at a time,
   * and goes round again for what changed meanwhile, so a rush of arrivals
   * shares its reads.
   */
  async #refresh(): Promise<void> {
    this.#isStale = true;
    if (this.#isRefreshing) {
      return;
    }
    this.#isRefreshing = true;
    try {
      while (this.#isStale && this.#lobby !== null) {
        this.#isStale = false;
        const isNameMissing = [...this.#shown()].some(
          (userId) => !this.#names.has(userId),
        );
        if (!isNameMissing) {
          this.#broadcast();
        }
        if (isNameMissing || this.#areNamesStale || !this.#isReported()) {
          await this.#syncPostgres();
        }
      }
    } catch (error) {
      this.#logError("lobbyUnreported", error);
      this.#reported = null;
      // With the names it has, since a table's change can't wait for Postgres.
      this.#broadcast();
      this.#retrySoon();
    } finally {
      this.#isRefreshing = false;
    }
  }

  async #syncPostgres(): Promise<void> {
    const isListed = await withClient(async (client) => {
      this.#areNamesStale = false;
      this.#names = await readNames(client, [...this.#shown()]);
      this.#broadcast();
      const counts = this.#counts();
      // Before the answer, so whoever arrives meanwhile is reported too.
      this.#reported = counts;
      return reportLobby(
        client,
        deploymentId(),
        this.#code,
        counts.people,
        counts.freeSeats,
        new Date(),
      );
    });
    if (!isListed) {
      await this.#end();
    }
  }

  async #closeIfUnused(): Promise<void> {
    const now = Date.now();
    if (
      this.#lobby === null ||
      this.#lobby.emptySince === null ||
      this.#lobby.emptySince > now - this.#emptyMs()
    ) {
      return;
    }
    const inUse = await Promise.all(
      [...this.#lobby.tellings.keys()].map((table) =>
        exports.TableObject.getByName(table).isInUse(),
      ),
    );
    if (inUse.includes(true)) {
      return;
    }
    // Not `emptySince`, which someone who was sent here and never came would be later than for good.
    const isClosed = await withClient((client) =>
      closeLobby(client, {
        ...LOBBY_LIMITS,
        deployment: deploymentId(),
        code: this.#code,
        emptySince: new Date(now - EMPTY_MS),
        hostedEmptySince: new Date(now - HOSTED_EMPTY_MS),
      }),
    );
    if (isClosed) {
      console.info(JSON.stringify({ log: "lobbyClosed", lobby: this.#code }));
      await this.#end();
    }
  }

  /** Forgets a lobby that Postgres no longer has. Whoever is still here is told it closed, and picks another themselves. */
  async #end(): Promise<void> {
    this.#lobby = null;
    this.#names = new Map();
    this.#disconnect();
    await this.ctx.storage.deleteAll();
  }

  /** Tells everyone here that the lobby closed, and closes their sockets. */
  #disconnect(): void {
    for (const { socket } of this.#attachedSockets()) {
      if (isOpen(socket)) {
        closeSocket(socket, LOBBY_CLOSE_CODES.closed, "Lobby closed");
      }
    }
  }

  /** Closes a socket whose message fails, so the rest still get theirs and its page connects again. */
  #broadcast(): void {
    const message = this.#message();
    if (message === this.#sent) {
      return;
    }
    this.#sent = message;
    for (const { socket } of this.#attachedSockets()) {
      if (!isOpen(socket)) {
        continue;
      }
      try {
        socket.send(message);
      } catch (error) {
        this.#logError("lobbyUnsent", error);
        closeSocket(socket, INTERNAL_ERROR, "Update failed");
      }
    }
  }

  #message(): string {
    const tables = tableViewsIn(
      this.#code,
      this.#lobby?.games ?? null,
      this.#lobby?.tellings ?? new Map(),
      this.#names,
    );
    const view: LobbyView = {
      kind: "lobby",
      code: this.#code,
      people: [...this.#people()].flatMap(
        (userId) => this.#names.get(userId) ?? [],
      ),
      tables:
        this.#lobby?.isClosing === true
          ? tables.map((table) => ({ ...table, isClosing: true }))
          : tables,
    };
    return JSON.stringify(view);
  }

  #counts(): Counts {
    return {
      people: this.#people().size,
      // None while it closes, so nobody is placed here.
      freeSeats:
        this.#lobby?.isClosing === true
          ? 0
          : freeSeatsIn(
              this.#code,
              this.#lobby?.games ?? null,
              this.#lobby?.tellings ?? new Map(),
            ),
    };
  }

  #isReported(): boolean {
    const { people, freeSeats } = this.#counts();
    return (
      this.#reported?.people === people &&
      this.#reported.freeSeats === freeSeats
    );
  }

  /** The user ids of everyone here, in the order they arrived. */
  #people(): ReadonlySet<string> {
    return new Set(
      this.#attachedSockets()
        .filter(({ socket }) => isOpen(socket))
        .toSorted((one, other) => one.order - other.order)
        .map(({ userId }) => userId),
    );
  }

  /** The user ids of everyone here or seated at a table. */
  #shown(): ReadonlySet<string> {
    const tellings = [...(this.#lobby?.tellings.values() ?? [])];
    return new Set([
      ...this.#people(),
      ...tellings.flatMap(({ taken }) => taken.map(({ userId }) => userId)),
    ]);
  }

  #attachedSockets(): ReadonlyArray<AttachedSocket> {
    return this.ctx
      .getWebSockets()
      .map((socket) => ({ socket, ...attachmentOf(socket) }));
  }

  /** How long this lobby has to be empty before it closes. */
  #emptyMs(): number {
    const games = this.#lobby?.games ?? null;
    return games === null ? EMPTY_MS : HOSTED_EMPTY_MS;
  }

  /** For when an empty lobby can close, or for the next look if that's sooner. */
  #setAlarm(): void {
    const now = Date.now();
    const closesAt = (this.#lobby?.emptySince ?? -Infinity) + this.#emptyMs();
    const looksAt = now + LOOK_AGAIN_MS;
    void this.ctx.storage.setAlarm(
      closesAt > now ? Math.min(closesAt, looksAt) : looksAt,
    );
  }

  #retrySoon(): void {
    if (this.#lobby !== null) {
      void this.ctx.storage.setAlarm(Date.now() + RETRY_MS);
    }
  }

  /** Sets the alarm when there's none, as when every retry of the last one failed. */
  async #restoreAlarm(): Promise<void> {
    try {
      if ((await this.ctx.storage.getAlarm()) === null) {
        this.#setAlarm();
      }
    } catch (error) {
      this.#logError("alarmNotRestored", error);
    }
  }

  #logError(log: string, error: unknown): void {
    const cause = error instanceof Error ? error.stack : String(error);
    console.error(JSON.stringify({ log, lobby: this.#code, error: cause }));
  }
}

function gamesIn(headers: Headers): LobbyGames {
  const games = headers.get(GAMES_HEADER);
  return games === null ? null : gamesSchema.parse(games.split(","));
}

function attachmentOf(socket: WebSocket): SocketAttachment {
  return attachmentSchema.parse(socket.deserializeAttachment());
}
