# Phase 7 plan: backend

Plan for roadmap phase 7. The `aceface` Worker gains an API, D1 for users, wallets, a ledger and round history, Better Auth with guest and email sign-in, and one Durable Object per table that runs the phase 4 reducer over a WebSocket. `RemoteTable` connects the app to it, and production switches from `LocalTable` to the remote table.

Codebase claims come from reading `main` at `06c0595`, where phase 4 has merged. Phases 6 and 8 land before this phase starts, so re-read `app/connection/`, `app/state/` and the HUD, which phase 8 splits into `TableCorner` (the rules button and the wallet, in a panel in the top-right corner) and `BottomBar`, against what merged before commit 5. Claims about tools and libraries are marked **checked** with what was run, or **unchecked**. Every check ran on 2026-12-18 in scratch projects, never against a Cloudflare account.

## Goal

A guest opens `aceface.io`, gets an anonymous account and a starting wallet behind Turnstile, sits at the one table in one or two seats, and plays rounds with other people. The table runs in a Durable Object with the same reducer `LocalTable` runs. Money moves between the wallet in D1 and the table through a ledger that can't overdraw and can't double-apply a retry. A guest can attach an email to keep their account, and sign in with a one-time code on another device. Spectators watch on the same socket and see what seated players see, minus the actions.

## Decision for the owner first

**You:** pick Workers Free or Workers Paid before commit 4.

- Cloudflare Email Service sends to any address only on Workers Paid. On Free it sends only to verified addresses (Email Sending is in beta) ([email-service](https://developers.cloudflare.com/email-service/)). Paid includes 3,000 emails a month, then 0.35 per 1,000 in USD billing ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/)).
- Worker CPU is 10 ms per request on Free and 30 s by default on Paid ([limits](https://developers.cloudflare.com/workers/platform/limits/)). With no passwords (see Decisions), no route here hashes anything, so Free's CPU limit is probably fine. How much CPU Better Auth's routes take on Workers is **unchecked**.
- I'd go with Paid. If you pick Free, commit 4 sends email through Resend's HTTP API instead (3,000 a month, 100 a day on its free tier, [resend.com/pricing](https://resend.com/pricing)), with a `RESEND_API_KEY` secret. Nothing else in the plan changes.

## Out of scope

- A lobby, a table list and a second table. There's one table, `main`.
- More than two seats per player, and one balance shared across a player's seats. Each seat keeps its own balance, as the reducer already has it (see Decisions).
- Password sign-in, OAuth providers, account deletion and cleaning up abandoned guest accounts.
- The design of the new UI. Phase 8's theme lands first, so the seat picker, the sign-in dialogs, the connection line and the rejection line use its components and sit in its top and bottom bars, laid out plainly. Phase 10 designs them.
- The Floor Durable Object and anything else from the walkable floor stretch. This phase only keeps it possible.
- Provable fairness, stats, chat and private tables (backlog).

## Where things stand

- `worker/index.ts` returns 404 for everything. `cloudflare.config.ts` declares the Worker with `assets.notFoundHandling: "single-page-application"` and no bindings (**checked**, read on `main`).
- `TableConnection` has `send(action)`, `subscribe(listener)` and `close()`. `TableMessage` is a `snapshot` or an `update`. `createTableConnection` throws on any `VITE_TABLE_CONNECTION` but `local` (**checked**, phase 4 branch).
- `LocalTable` is most of the host loop the Durable Object needs: reduce, answer `pendingShuffle` until it's null, broadcast `viewFor(state, seat)` with the redacted events. It sets no timers, since its one player has nobody to hold up, and it drops rejections without a message (**checked**, `app/connection/LocalTable.ts`). The phase 4 plan's notes for phase 7 add what the object needs on top: `setAlarm` from `nextDeadline`, before the broadcast, so a broadcast that throws can't leave the table with nothing to move it on.
- `createRandomInt` lives in `app/connection/randomInt.ts`. It takes `getRandomValues` as an argument and touches no global (**checked**).
- The HUD already works per seat in places: `yourRows(view, seat)` in `app/scene/blackjack/yourRows.ts` builds one seat's hand rows, and leaves out hands at a seat its player left mid-round. `clampBetCents` in `betAmount.ts` clamps a bet to the limits and a balance. The Navbar shows `balanceCentsAtom`, which is `you`'s seat balance from the view, through `formatCredits` in `app/lib/currency.ts` (**checked**).
- `join` is a host intent carrying `seat` and `balanceCents`. A seat whose player leaves mid-round is listed in `round.departedSeats`, and its later `handSettled` and `insuranceSettled` events carry `balanceCents: null` with the amount in `creditCents`. `seatLeft` and `seatReleased` carry the whole balance going back to the wallet (**checked**, `game/blackjack/events.ts`, `state.ts`). The reducer has no round id. `roundEnded` carries `seq` like every event.
- `viewFor(state, viewer)` takes one seat or `"spectator"`, and `YouView` holds one `seat` and its `actions`. A spectator's view has `you: null` (**checked**, `game/blackjack/view.ts`). In the app, `youAtom` and `legalActionsAtom` in `app/state/blackjackAtoms.ts` and `TableHud.tsx` read `you` (**checked**, grep).
- Seats are independent in the reducer: each has its own balance, bet, missed windows and turns, and `legalActions(state, seat)` works per seat (**checked**, `state.ts`, `reducer.ts`). Nothing in `game/` knows which player holds a seat, so one player in two seats needs no reducer change.
- The phase 6 plan, not yet built, sends every `TableMessage` through `bindTableConnection(store, connection, timeline)` to a timeline that animates events, and its notes for phase 7 ask three things. `RemoteTable` feeds the same timeline, and a `seq` gap resyncs like a snapshot. Spectators use its `publicView` projection, which leaves `you` out, so the multi-seat `you` in commit 5 doesn't touch it. If turn time runs short in play, the dealer adds an animation allowance to the first turn's deadline, as a host input. Commit 9 handles the first two, and the third waits for play to show it's needed.
- `vite.config.ts` holds the Vitest config, with tests in Node and the Cloudflare plugin skipped under `VITEST` (**checked**).

## Steps

One PR, eleven commits, each passing `pnpm verify` and its own Verify line. Commits 1 to 4 build the Worker's API, D1 and auth. Commit 5 shares the host loop and the wire messages in `game/`. Commits 6 to 8 build the table's Durable Object. Commits 9 and 10 connect the app, and commit 11 is deploy settings and docs.

### Before commit 1

- **You:** create two D1 databases and paste both ids into the PR, or into the chat for the agent: `! pnpm exec cf d1 create aceface` and `! pnpm exec cf d1 create aceface-preview`. Local dev needs a real id in the binding: with a name-only binding, `cf dev` makes an empty local database that `cf d1 migrations apply --local` can't address (**checked**, scratch project).
- **You:** create a Turnstile widget (dashboard: Turnstile, Add widget), managed mode, with hostnames `aceface.io` and `workers.dev`. Paste the site key. Whether adding `workers.dev` covers preview hostnames such as `<branch>-aceface.<account>.workers.dev` is **unchecked**, so check it on the first preview.

### Commit 1: Routing and Worker tests

- `cloudflare.config.ts`: `assets.runWorkerFirst: ["/api/*", "/table/*"]`. A navigation to `/api/x` reaches the Worker and `/lobby` still gets the SPA (**checked**, scratch project under `vite dev`).
- `worker/index.ts` becomes a small router: `/api/*` and `/table/*` go to handlers that later commits fill in, and everything else stays 404. `/table/<name>/socket` without `Upgrade: websocket` returns 426.
- Vitest projects: move the test config from `vite.config.ts` into `vitest.config.ts` with two projects. `node` keeps today's includes, the React plugin and `resolve.tsconfigPaths`. `worker` uses `cloudflareTest(async () => ({ config: true, remoteBindings: false, miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations("migrations") } } }))` from `@cloudflare/vitest-plugin` and includes `worker/**/*.test.ts`. Both ran in one `vitest run` (**checked**, scratch project). Whether `extends: true` carries the React plugin and path aliases into the `node` project is **unchecked**, so list them in the project if it doesn't.
- Add `@cloudflare/vitest-plugin` 1.13.0. It peers on `vitest ^4.1.0 || ^5.0.0` and depends on miniflare 5.20261216.0, newer than the 5.20261210.1 the Vite plugin brings (**checked**, `npm view`). If the two miniflares clash, bump `@cloudflare/vite-plugin` and `cf` so they agree.
- `tsconfig.worker-test.json` for `worker/**/*.test.ts` with the plugin's types, referenced from `tsconfig.json`, the same split phase 4 made for `game/`.
- Tests in `worker/index.test.ts`, through `exports.default.fetch` from `cloudflare:workers` (`SELF` is deprecated, **checked** in the plugin's types): an unknown `/api/` path is 404, and `/table/main/socket` without an upgrade is 426.
- Verify: `pnpm verify` runs both projects. `pnpm dev`, then `curl -i localhost:5173/api/nothing` gives the Worker's 404, and `/` serves the app.

### Commit 2: D1 and Better Auth with guests

- `cloudflare.config.ts` becomes `defineConfig(({ isPreview }) => ...)` with `env.DB: bindings.d1({ id: isPreview ? PREVIEW_DB_ID : PRODUCTION_DB_ID, name })`. Previews sharing a database id share its rows, so previews get their own database ([previews/resources](https://developers.cloudflare.com/workers/previews/resources/)). `cf workers types` then types `env.DB` as `D1Database` (**checked**, scratch).
- `migrations/0001_auth.sql`, generated with `npx auth@1.7.31 generate` from `worker/auth.ts` and committed as written. It creates `user` (with `isAnonymous`), `session`, `account` and `verification` as plain SQLite DDL (**checked**, generated in scratch). Migrations are numbered `.sql` files in `migrations/`, tracked in `d1_migrations` ([d1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)).
- Scripts: `db:migrate:local` runs `cf d1 migrations apply <PRODUCTION_DB_ID> --local`. `apply` takes an id, not a name (**checked**, it rejects names). `pnpm dev`'s local database lives in `.cloudflare/state/v3`, shared with `--local` (**checked**).
- `better-auth` pinned to `1.7.31`. `worker/auth.ts` exports `createAuth(env, request)`, built per request with `baseURL` from the request's origin so previews and `localhost` work without a list. Config:
  - `database: env.DB`. Better Auth detects a D1 binding and uses its own D1 dialect with transactions off (**checked**, `@better-auth/kysely-adapter` source).
  - `anonymous({ disableDeleteAnonymousUser: true })`. The default deletes the guest after it signs in to another account (**checked**, `dist/plugins/anonymous/index.mjs`), and the guest's wallet references it.
  - `captcha({ provider: "cloudflare-turnstile", secretKey: env.TURNSTILE_SECRET_KEY, endpoints: ["/sign-in/anonymous"] })`. `endpoints` replaces the defaults, which only cover email and password ([captcha](https://better-auth.com/docs/plugins/captcha)). Commit 4 adds the email endpoints.
  - `advanced.ipAddress.ipAddressHeaders: ["cf-connecting-ip"]`, or every request shares one rate-limit bucket ([Cloudflare guide](https://better-auth.com/docs/guides/cloudflare)). Better Auth's default rate-limit storage on Workers is **unchecked**: if it's per isolate, Turnstile is the real gate.
  - `session.cookieCache` with a short `maxAge`, so a socket upgrade doesn't read D1.
- `/api/auth/*` goes to `auth.handler(request)`.
- Secrets: `BETTER_AUTH_SECRET` and `TURNSTILE_SECRET_KEY`. Find how `cf dev` reads local secrets (`.dev.vars` or `.env`) and say so in the README. Locally use Turnstile's test secret `1x0000000000000000000000000000000AA`, which always passes. The site key goes in `VITE_TURNSTILE_SITE_KEY`, with the test key `1x00000000000000000000AA` for local dev. The `cf` command for setting a deployed secret is **unchecked**; commit 11 needs it.
- Tests in `worker/auth.test.ts`, with Turnstile's siteverify `fetch` stubbed: a guest sign-in with a passing token sets a session cookie and creates a user with `isAnonymous`, a failing token gets no session, and `getSession` on the cookie returns that user. Stubbing a global `fetch` inside the Workers pool is **unchecked**; if it doesn't take, point the captcha plugin at a test siteverify URL if it accepts one, or use the plugin's outbound fetch mocking.
- Verify: `pnpm verify`. `pnpm db:migrate:local && pnpm dev`, then a guest sign-in with `curl` and the test token returns a `better-auth.session_token` cookie.

### Commit 3: Wallets, the ledger and the starting balance

- `migrations/0002_money.sql`, hand-written:

  ```sql
  CREATE TABLE wallets (
    user_id TEXT PRIMARY KEY REFERENCES user(id),
    balance_cents INTEGER NOT NULL CHECK (balance_cents >= 0),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE TABLE ledger (
    id INTEGER PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES wallets(user_id),
    table_id TEXT NOT NULL,
    ref TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('grant', 'refill', 'buyIn', 'cashOut', 'settlement', 'refund')),
    amount_cents INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE (table_id, ref, user_id, kind)
  );
  CREATE INDEX ledger_user_created ON ledger (user_id, created_at);
  CREATE TABLE rounds (
    id TEXT PRIMARY KEY,
    table_id TEXT NOT NULL,
    ended_at INTEGER NOT NULL,
    summary TEXT NOT NULL
  );
  CREATE TABLE round_players (
    round_id TEXT NOT NULL REFERENCES rounds(id),
    seat INTEGER NOT NULL,
    user_id TEXT NOT NULL REFERENCES user(id),
    net_cents INTEGER NOT NULL,
    PRIMARY KEY (round_id, seat)
  );
  ```

  D1 enforces foreign keys by default (**checked**, `PRAGMA foreign_keys` is 1 and a bad reference throws), so a ledger row for a user with no wallet fails its batch.

- `worker/money.ts`, raw SQL on `env.DB`. Every movement is one signed amount applied as two statements in one `db.batch()`, the wallet update first:

  ```sql
  UPDATE wallets SET balance_cents = balance_cents + ?5, updated_at = unixepoch()
   WHERE user_id = ?1 AND NOT EXISTS (SELECT 1 FROM ledger
     WHERE table_id = ?2 AND ref = ?3 AND user_id = ?1 AND kind = ?4);
  INSERT INTO ledger (user_id, table_id, ref, kind, amount_cents)
  VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (table_id, ref, user_id, kind) DO NOTHING;
  ```

  A retry of the same key changes nothing: the first run returned changes `[1, 1]` and the retry `[0, 0]`, for one seat and for four in one batch, and every wallet equaled the sum of its ledger rows (**checked**, Miniflare D1). An overdraft fails the `CHECK`, and the whole batch rolls back, ledger row included (**checked**). Don't add `WHERE balance_cents >= ?` to a debit: an update that matches nothing isn't an error, so its ledger row would commit (**checked**, changes `[0, 1]`).

- Functions, each taking an explicit key:
  - `ensureWallet(userId)`: inserts the wallet at 0 with `ON CONFLICT DO NOTHING`, then applies a `grant` of `STARTING_GRANT_CENTS` (100,000) keyed `('wallet', 'signup', user, 'grant')`. Safe to call on every request, so it doesn't depend on a Better Auth user-create hook.
  - `refill(userId, utcDay)`: when the wallet is under `REFILL_BELOW_CENTS` (100, one minimum bet), tops it up to `STARTING_GRANT_CENTS`, keyed `('wallet', 'refill:<YYYY-MM-DD>', user, 'refill')`. The amount comes from the wallet read in the same request; the key stops a second refill that day.
  - `buyIn(userId, tableId, sittingRef, amountCents)`: debits the amount the player chose for that seat, then reads the ledger row back and returns its amount, so a retry returns the first amount. An amount over the wallet fails the `CHECK` and comes back as `insufficientFunds`.
  - `cashOut`, `settleDeparted` and `refundSitting`. `refundSitting` credits back a buy-in only if its `buyIn` row exists, with the amount taken from that row in SQL, so a refund for a debit that never happened is a no-op.
  - `recordRound(round, players)`: `INSERT OR IGNORE` into `rounds` and `round_players` in one batch.
- `GET /api/me` returns the session's user (id, whether anonymous, email) and wallet balance, calling `ensureWallet` first. `POST /api/wallet/refill` runs `refill`. Both are 401 without a session.
- Errors: D1 errors are plain `Error`s whose message carries `SQLITE_CONSTRAINT_CHECK`, `_UNIQUE` or `_FOREIGNKEY` (**checked**). `money.ts` turns a `CHECK` failure into an `insufficientFunds` result and lets everything else throw.
- Tests in `worker/money.test.ts`, on the real local D1 with migrations applied in a setup file through `applyD1Migrations(env.DB, env.TEST_MIGRATIONS)`:
  - `ensureWallet` twice grants once.
  - A buy-in moves its amount, two buy-ins with two refs both apply, and a retried buy-in moves nothing more and returns the same amount.
  - A debit past the balance fails and leaves no ledger row.
  - A retried cash-out credits once.
  - `refundSitting` with no buy-in credits nothing, and with one credits it back once.
  - A refill below the threshold tops up to the grant, a second refill the same day does nothing, and a refill above the threshold does nothing.
  - After a sequence of all of the above, each wallet equals the sum of its ledger rows.
- Verify: `pnpm verify`, then `GET /api/me` with the commit 2 cookie shows 1,000.00 credits as 100000 cents.

### Commit 4: Email sign-in and keeping a guest account

- **You:** onboard `aceface.io` as a sender domain for Email Service (dashboard: Email, Email Sending), or with Free, create a Resend account, verify the domain and paste the key into `cf dev`'s local secrets file.
- `emailOTP({ sendVerificationOTP, changeEmail: { enabled: true }, storeOTP: "hashed" })`. Codes are 6 digits, expire in 5 minutes and allow 3 attempts by default ([email-otp](https://better-auth.com/docs/plugins/email-otp)).
- Keeping a guest account: the guest calls `emailOtp.requestEmailChange({ newEmail })`, then `emailOtp.changeEmail({ newEmail, otp })`. That writes the email onto the same user row, so the user id and wallet stay. The anonymous plugin's link hook doesn't match that route, so nothing is deleted (**checked**, `dist/plugins/email-otp/routes.mjs`). `isAnonymous` stays true, so `emailVerification.afterEmailVerification` sets it false (**checked**, that route calls it with the updated user).
- Signing in to an existing account from a guest session: `changeEmail` refuses an email in use, so the client offers `signIn.emailOtp` instead. The guest's wallet isn't merged (see Decisions). `onLinkAccount` stays unset, and `disableDeleteAnonymousUser` keeps the guest's rows.
- `worker/email.ts`: `sendCode(env, to, code, purpose)` through the `send_email` binding, `env.EMAIL.send({ to, from, subject, text })` ([workers-api](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/)), or through Resend with Free. How to declare that binding in `cloudflare.config.ts` is **unchecked**; `@cloudflare/config` 1.2.0's types have a `"send-email"` binding (**checked**). The local `cf dev` stand-in logs the code instead of sending it, so dev and tests need no mail account.
- The captcha plugin's `endpoints` add `/email-otp/send-verification-otp` and `/email-otp/request-email-change`.
- Tests: with the sender stubbed to capture the code, a guest's email change keeps the user id and wallet and clears `isAnonymous`, a second guest asking for the same email is refused, `signIn.emailOtp` with a captured code returns a session for the existing user, and the guest's wallet is unchanged by it.
- Verify: `pnpm verify`, then in `pnpm dev`, the code shows in the Worker log and `curl` completes both flows.

### Commit 5: Shared host loop and wire messages in `game/`

- Move `createRandomInt` and its test to `game/randomInt.ts`. It already takes `getRandomValues` as an argument, so the `game/` lint guard on `crypto` still holds.
- `game/blackjack/host.ts`: `applyIntent(state, intent, now, shuffle)` runs `reduce`, then answers `pendingShuffle` until it's null, and returns `{ kind: "applied", state, events }` or the rejection. A host intent the reducer refuses throws, as `LocalTable`'s `hostApply` does today. `LocalTable` uses it, and so does the Durable Object in commit 7.
- The seat rules both hosts share go in `host.ts` too, since the reducer doesn't know players: `MAX_SEATS_PER_PLAYER` (2), and `buyInRejection(amountCents, rules)`, which refuses an amount that isn't whole credits or is under `rules.minBetCents` with `buyInOutOfRange`. A seat that can't cover the minimum bet could never play.
- Multi-seat view in `game/blackjack/view.ts`: `Viewer` becomes `ReadonlyArray<SeatNumber> | "spectator"`, and `you` becomes `{ seats: ReadonlyArray<{ seat, actions }> } | null`, in seat order. Each seat's actions come from `legalActions(state, seat)` as today. A signed-in player with no seat gets the spectator's view.
- `game/blackjack/messages.ts`, the wire format, with zod schemas for what a client sends, since the server parses untrusted input:
  - Client to server: `{ type: "sit", seat, amountCents }` and `{ type: "act", seat, action }`, with `action` a `PlayerAction` schema. `act` names its seat because a player may hold two. `join`, `shuffle` and `timerExpired` don't parse. Unknown fields fail (`.strict()`).
  - Server to client: `{ kind: "snapshot", view }`, `{ kind: "update", view, events }` and `{ kind: "rejected", reason }`. `reason` is a `RejectReason` or a host reason: `signInRequired`, `seatLimit`, `buyInOutOfRange` or `tableBusy`. A buy-in over the wallet reuses `insufficientBalance`.
- `TableMessage` in `app/connection/TableConnection.ts` becomes the server-to-client type plus `{ kind: "disconnected" }`, which only `RemoteTable` sends. `TableConnection.send` becomes `send(seat, action)`, and it gains `sit(seat, amountCents)`.
- `LocalTable` still seats `LOCAL_SEAT` at creation. Its `sit` seats more seats with the amount given, since there's no wallet locally, up to `MAX_SEATS_PER_PLAYER`, and refuses one past it with `seatLimit`. That lets the multi-seat HUD be built and tried offline. It now sends `rejected` for a refused action instead of dropping it, so both hosts behave alike.
- `bindTableConnection` keeps the view from `snapshot` and `update`, puts `rejected` in a `lastRejectionAtom` and `disconnected` in a `connectionStatusAtom`. `youAtom` gives way to `yourSeatsAtom`, and the legal actions atom becomes one per seat, like the seat hands atoms. The bottom bar acts for the one seat it has until commit 10.
- Tests:
  - `host.test.ts`: a bet with the shuffle pending returns events with the shoe shuffled first, a refused host intent throws, and `buyInRejection` refuses 0, 150 cents and one credit under the minimum, and takes the minimum.
  - `view.test.ts`: a viewer with seats 2 and 5 gets both in `you` with each seat's own actions, and during seat 2's turn only seat 2 has `hit`.
  - `messages.test.ts`: a `join`, a `bet` with a string amount, an `act` without a seat and extra fields fail, and every `PlayerAction` type parses.
  - `LocalTable.test.ts`: a refused action sends `rejected`, seats up to `MAX_SEATS_PER_PLAYER` sit with their amounts, one more is refused with `seatLimit`, and an action for a seat that isn't seated is refused with `notSeated`.
- Verify: `pnpm verify`, and `pnpm dev` plays a local round as before.

### Commit 6: The table socket

- `cloudflare.config.ts`: `exports: { BlackjackTable: exports.durableObject({ storage: "sqlite" }) }`. The Worker reaches it through `ctx.exports.BlackjackTable.getByName(name)`, with no `env` binding (**checked**, types and scratch). Each preview gets its own Durable Object namespace and storage, deleted with the preview, as long as the code uses `ctx.exports` ([previews/resources](https://developers.cloudflare.com/workers/previews/resources/)).
- `worker/tables.ts`: `TABLE_CONFIGS = { main: { game: "blackjack", rules: {} } }`. An unknown name is 404. The Durable Object creates its table from that config the first time it starts and keeps the rules in its state after that, so changing a config takes a new table name.
- `GET /table/<name>/socket` in the Worker:
  - Refuse with 403 unless `Origin` equals the request's own origin. That covers production, `workers.dev`, previews and `localhost` with no list, and a browser always sends `Origin` on a WebSocket.
  - Read the session with `auth.api.getSession({ headers })`. No session means a spectator.
  - Forward a new request to the object with only `X-Table-Name` and, for a signed-in user, `X-User-Id`. It never copies the client's headers, so a client can't set either.
- `worker/table/BlackjackTable.ts`, SQLite-backed, using hibernation:
  - `fetch` accepts with `ctx.acceptWebSocket(server, [userId ?? "spectator"])` and `serializeAttachment({ userId })`. Attachments survive hibernation and cap at 16,384 bytes (**checked**, scratch survived `evictDurableObject`; [websockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)).
  - On start it reads its stored state with the synchronous `ctx.storage.kv.get`. The first start stores the table name, a new `instanceId` (`crypto.randomUUID()`), the table from `TABLE_CONFIGS`, and answers its first shuffle.
  - Each new socket gets a `snapshot` with the view for its user's seats, or the spectator's view.
  - `setWebSocketAutoResponse` answers the client's `ping` with `pong` without waking the object (**checked**, scratch).
  - Caps: a message over `MAX_MESSAGE_BYTES` (4,096) closes the socket with 1009. More than `MAX_MESSAGES_PER_WINDOW` (20) in `RATE_WINDOW_MS` (10,000) closes it with 1008. The counter is in memory and resets on wake, which only makes the cap looser for a moment. A message that fails the schema gets no reply and is logged.
  - `webSocketClose` closes its end.
- Tests in `worker/table.test.ts`: a cross-origin upgrade and one with no `Origin` get 403, a spectator gets a `snapshot` with `you: null`, an oversized message closes with 1009, and 21 quick messages close with 1008. The upgrade through `exports.default.fetch` with `Upgrade: websocket` returned 101 and a socket the test could use (**checked**, scratch).
- Verify: `pnpm verify`.

### Commit 7: Sitting and playing

- The object's state, in `ctx.storage.kv`, written together in `ctx.storage.transactionSync` after every change:
  - `table`: the reducer's `TableState`, stored as is, since phase 4 keeps it plain JSON.
  - `sittings`: per seat, `{ userId, ref }`, with `ref = "sitting:<uuid>"`.
  - `departed`: per seat, the `{ userId, ref }` of a player who left mid-round, until `roundEnded`.
  - `pendingSit`: `{ seat, userId, ref } | null`.
  - `outbox`: D1 writes still owed (commit 8).
- `sit`:
  1. Refuse with `signInRequired` for a spectator, `buyInOutOfRange` from `buyInRejection`, `seatLimit` if the user already holds `MAX_SEATS_PER_PLAYER` seats here, `tableBusy` if another sit is pending, and `seatTaken` if the seat is held or listed in `departed`.
  2. Store `pendingSit`, then `await buyIn` with the amount. A Durable Object only holds its input gate during storage calls, so other messages can run while D1 answers. The pending sit is what keeps a second sit out, including the same player's second seat from another tab.
  3. If the wallet can't cover the amount, clear `pendingSit` and refuse with `insufficientBalance`.
  4. Apply `join` with that amount through `applyIntent`, then store the sitting and clear `pendingSit` in one transaction and broadcast.
  5. On start, a leftover `pendingSit` from a crash is refunded with `refundSitting` and cleared.
- `act`: refuse with `notSeated` unless `sittings` gives that seat to this user, else apply the action with that seat through `applyIntent`. The reducer then checks the phase and the turn for that seat, as for anyone. A rejection goes back to that socket only. Every tab of a player gets the view for all their seats, and any of them can act.
- Broadcast: for each socket from `ctx.getWebSockets()`, the view for its user's seats or the spectator's view, with the same redacted events. `getWebSockets` can return sockets that are closing, so a failed `send` is caught and skipped.
- Shuffles use `shuffleCards` with `createRandomInt((array) => crypto.getRandomValues(array))`.
- One alarm: after every change and before the broadcast, `ctx.storage.setAlarm(nextDeadline.at)`, or `deleteAlarm` when there's none. `setAlarm` replaces the earlier alarm (**checked**, scratch: two `setAlarm` calls, then `runDurableObjectAlarm` ran once). `alarm()` sends `timerExpired` with the deadline's id. It catches its own errors, logs them and sets the alarm again, since a throwing alarm retries on Cloudflare's backoff ([alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)).
- A disconnected player keeps the seat. Their timers run out as for anyone, and three missed betting windows release the seat, as `rules.md` section 11 already says.
- Tests:
  - A signed-in user sits and gets a `you` with their seat, and a spectator's `sit` is refused.
  - One user sits in `MAX_SEATS_PER_PLAYER` seats with a buy-in each, every seat bets and is dealt in, and each plays its own turn. One more seat is refused with `seatLimit`, from the same socket and from a second one.
  - An `act` for a seat the user doesn't hold, including another player's, is refused with `notSeated`.
  - Two users racing for one seat seat exactly one.
  - A buy-in over the wallet is refused with `insufficientBalance` and leaves the wallet as it was.
  - A bet locks and deals, and `runDurableObjectAlarm` stands an idle turn.
  - The second socket of a seated user gets the same view as the first.
  - `evictDurableObject`, then a reconnect, keeps the table and every seat.
- Verify: `pnpm verify`.

### Commit 8: Money out of the table, history and logs

- The outbox. After each applied intent, the object turns the events into D1 writes and stores them in the same `transactionSync` as the state:
  - `seatLeft` and `seatReleased`: a `cashOut` of `balanceCents`, keyed by the sitting's `ref`. A seat left mid-round moves from `sittings` to `departed`.
  - `handSettled` and `insuranceSettled` with `balanceCents: null`: their `creditCents` add up per departed user, across all the seats they left, written as one `settlement` keyed `round:<instanceId>:<seq>`, where `seq` is that round's `roundEnded` event.
  - `roundEnded`: `recordRound` with id `<instanceId>:<seq>` and one `round_players` row per seat in the summary, from `sittings` and `departed`, so a player with several seats gets a row for each. Then `departed` clears.
- After the broadcast, the object writes the outbox to D1 and removes each entry once its batch succeeds. A failure leaves it there, and the alarm is set to the earlier of `nextDeadline.at` and `now + OUTBOX_RETRY_MS` (5,000). `alarm()` flushes the outbox before it handles a deadline. Every write is keyed, so a retry after a crash between D1 and storage applies once.
- `instanceId` goes into every ref because previews share one D1 database and each preview's `main` table starts at seq 0. Without it, two previews would write the same keys, and the second write would be skipped as a retry.
- Logs, which `observability.enabled` already sends to Workers Logs: one JSON line per rejection (table, user, action type, reason) at `info`, and per failed D1 batch, refused host intent or alarm error at `error`, with the table name and the outbox entry.
- Tests: a player who leaves between rounds gets their balance back in the wallet, one who leaves mid-round gets the stake back after the round settles and only then, a player who leaves one of two seats keeps playing the other while the first cashes out, a forced D1 failure keeps the entry and the next alarm writes it, a replayed outbox entry doesn't change the wallet, and `rounds` and `round_players` have the round.
- Verify: `pnpm verify`, then after a full round in a test, each wallet equals the sum of its ledger rows.

### Commit 9: `RemoteTable`

- `app/connection/RemoteTable.ts`: opens `wss://<host>/table/<name>/socket` (`ws://` on `http:`), sends `sit` and `act`, and passes server messages to listeners. It doesn't validate them with zod, since they come from our own server, but it drops a message whose `kind` it doesn't know.
- It reaches phase 6's timeline through `bindTableConnection`, as `LocalTable` does. An update after a `seq` gap already resyncs from its own view there, so the socket needs no message to ask for a snapshot.
- Heartbeat: a `ping` every `HEARTBEAT_MS` (20,000). No `pong` within `HEARTBEAT_TIMEOUT_MS` (10,000) closes the socket.
- Reconnect: on close, send `disconnected`, then retry after 1, 2, 4 and up to 30 seconds. The next `snapshot` replaces the view, and phase 6 places cards from a snapshot with no animation. An action sent while disconnected is dropped, and the HUD disables actions until the snapshot.
- `createTableConnection` takes `remote` with `VITE_TABLE_NAME` (default `main`) and makes it the default. `VITE_TABLE_CONNECTION=local` keeps `LocalTable` for offline work and phase 6's replay page.
- Tests in Node with a fake `WebSocket` class and fake timers: `sit` and `act` send the right JSON, a server `update` reaches listeners, a missed `pong` closes and reconnects with backoff, a reconnect delivers a fresh snapshot, and `close` stops reconnecting.
- Verify: `pnpm verify`, then `pnpm dev` with two browsers signed in as two guests: both sit, both bet, and each sees the other's cards.

### Commit 10: Sign-in and seats in the app

- Session on load: if `/api/me` is 401, render an invisible Turnstile widget, then `authClient.signIn.anonymous()` with the token in `x-captcha-response`. Turnstile tokens are single use and last 300 seconds, so each protected call gets a fresh one ([server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)). Only then does the table connect, so a socket's identity never changes underneath it.
- `app/state/session.ts`: `sessionAtom` from `/api/me` (user, `isAnonymous`, wallet cents).
- Corner panel (`TableCorner`): `balanceCentsAtom` gives way to the wallet from `sessionAtom`, plus the total of your seats' balances while seated, through `formatCredits`. A refill button shows when the wallet is under one minimum bet and nothing is on the table.
- Seats: each empty seat shows a Sit button while you hold fewer than `MAX_SEATS_PER_PLAYER` seats. Sitting asks for a buy-in, which starts at the whole wallet for a first seat, so a player who wants more seats lowers it. `clampBuyInCents`, next to `clampBetCents` in `betAmount.ts`, clamps it to whole credits, at least the table minimum and at most the wallet.
- Your seats in the HUD: the HUD maps over `yourSeatsAtom`, so it has no fixed number of seat slots. Each of your seats gets its own rows from `yourRows`, its own bet control and balance during betting, and its own Leave. During play, the action buttons belong to whichever of your seats has the turn, labeled with that seat, and the HUD sends that seat with each action. Phase 8's keys act for the same seat, and `B` places the bet for your lowest seat with no bet placed. Which seat phase 6's camera follows on your turn is decided here, against what phase 6 built.
- Account: "Keep your account" for a guest (email, then the code, then `changeEmail`), "Sign in" (email, then the code), and "Sign out", which signs in a new guest. Signing in and out are disabled while seated, since a socket keeps the user it opened with.
- The bottom bar shows the last rejection as one line of text for a few seconds, and the corner panel shows "Reconnecting" beside the wallet while disconnected.
- The account controls and the connection line join the Rules button and the wallet in phase 8's corner panel, which has no reserved slots, so they're new items in its row (on a phone the panel stacks above the rules placard), and the dialogs use phase 8's `Dialog`, `Form`, `Input` and `Label` as its style guide shows them.
- Better Auth's client (`better-auth/client` with `anonymousClient` and `emailOTPClient`) adds to the bundle. Measure it.
- Tests: the account dialog's step logic as a pure function (email, code, done; an email in use switches to sign-in), the buy-in clamp, which seat the action buttons and keys act for when either or neither of yours has the turn, which seat `B` bets for with one, two or no seats still unbet, and `sessionAtom`'s derived balance with no seat, one and two. No component tests, since Vitest runs in Node.
- Verify: `pnpm verify`, then `pnpm build` and the gzipped JS size against phase 4's number. In `pnpm dev`: a new browser gets a guest and 1,000.00 credits, sits at two seats with 500.00 each, plays a round with both, leaves both, and the wallet shows the result. Keep the account with an email and the code from the Worker log, sign in from a second browser with the same email, and see the same wallet.

### Commit 11: Deploy settings and docs

- **You:** set the deployed secrets, `BETTER_AUTH_SECRET`, `TURNSTILE_SECRET_KEY` and `RESEND_API_KEY` if on Free, for production and previews. Commit 2 found the command.
- **You:** apply the migrations to both remote databases before the PR's first preview build: `! pnpm exec cf d1 migrations apply <PREVIEW_DB_ID>`, and to production right before merging, `! pnpm exec cf d1 migrations apply <PRODUCTION_DB_ID>`.
- **You:** in Workers & Pages, `aceface`, Settings, Build, prefix the deploy command with `pnpm exec cf d1 migrations apply <PRODUCTION_DB_ID> &&` and the preview command with the same for `<PREVIEW_DB_ID>`, so later migrations apply on merge. Whether the Workers Builds API token can write D1 is **unchecked**. If it can't, add D1 Edit to the token, or keep applying migrations by hand as a **You:** step.
- Migrations apply before the new code deploys, so each one has to work with the code already running: add tables and columns, never rename or drop in the same PR that stops using them.
- README: the Deploys section gets the new commands, the two databases, the secrets and the Turnstile widget, and a Local development section gets `db:migrate:local`, the local secrets file and the test keys.
- `AGENTS.md`: `worker/` describes the router, auth, money and the table object. The Project paragraph drops "There is no backend or login yet: everyone plays as a guest" and "Multiplayer, the backend and the new models come in later phases". The State section describes `RemoteTable` as the default, the session, `send(seat, action)` and `sit`, the `rejected` and `disconnected` messages, and `LocalTable`'s extra seats. The Commands section gets `db:migrate:local`.
- `docs/rules.md` sections 3 (line 39) and 11 (line 172): "A player bets on one box" becomes up to two seats at a table, each with its own buy-in and balance, as a house decision, which NJ and MA allow when the casino permits. The two-tab sentence becomes the decision below, and the disconnect sentence says the host keeps the seat and lets the timers run.
- `docs/ROADMAP.md`: check the phase 7 box.
- Verify: `pnpm verify`, then on the PR's preview: two browsers play a round together, and a reload mid-round comes back to the same seat. After merge, the same on `aceface.io`.

## Decisions

- **Better Auth, with no passwords.** It's the one option with guests, email codes, Turnstile and D1 built in. OpenAuth is in beta and leaves user management out, Auth.js has joined Better Auth, and Lucia is deprecated ([openauth](https://openauth.js.org/docs/), [authjs.dev](https://authjs.dev/), [lucia-auth.com](https://lucia-auth.com/)). Codes by email skip password hashing, whose scrypt default took about 65 ms in Node with Better Auth's parameters (**checked**, a proxy for Workers CPU, not a measurement there), well past Free's 10 ms. Hand-rolling would mean owning code attempts, rate limits and the guest upgrade. A minified Worker with Better Auth came to 805 KB, 217 KB gzipped, against a 64 MiB limit (**checked**, esbuild).
- **Raw SQL for money, no ORM.** The money path is four fixed statements, and their exact text is the argument that they're correct. Drizzle needed a raw `sql` fragment for the `NOT EXISTS` guard anyway (**checked**, Drizzle 0.45.4), and its 1.0 is still a release candidate. Better Auth brings Kysely, so typed queries for non-money reads cost nothing extra later.
- **Ledger key is (table id, ref, user id, kind).** The roadmap's key used a round id. A round can't carry a buy-in or a cash-out, and a key with no room for a second entry silently drops it as a retry (**checked** by reasoning from the guard's behavior), so the object picks a `ref` per movement: the sitting for buy-ins, cash-outs and refunds, and the round for settlements. The table id stays a plain name, so nothing in the wallet or ledger knows blackjack.
- **Up to two seats per player for now, any number of tabs.** `rules.md` left this to phase 7. The reducer already keeps seats independent, so more than one seat is host bookkeeping, a list in the view's `you` and a seat on each `act`, with no change to the reducer or the scenarios. Two is the value of `MAX_SEATS_PER_PLAYER` and nothing else: the view, the messages, the Durable Object's `sittings`, the ledger refs, `round_players` and the HUD all handle any number, and tests read the constant instead of writing 2 or 3. Raising the cap is a one-line change plus whatever layout phase 10 wants for more bet controls. A cap stays so one player can't fill a 7-seat table. One seat past it is refused with `seatLimit`. Every socket of a player gets the view for all their seats and can act for any of them.
- **Each seat buys in its own amount, and keeps its own balance.** A sit carries a buy-in from the wallet, at least the table minimum. Moving the whole wallet would leave nothing for a second seat. One balance shared across a player's seats would move balances from seats to players inside the reducer, changing affordability checks for insurance, double and split, every money event and many scenario fixtures, for little gain. A lobby with more tables reuses the same buy-in.
- **A guest's wallet isn't merged into an existing account.** Merging would let anyone farm guests behind Turnstile and pour their grants into one account. Keeping a guest account in place, by adding an email to it, keeps its wallet.
- **Starting balance: 1,000.00 credits once, then a daily refill.** The grant matches the old starting wallet. A player under one minimum bet can refill to 1,000.00 once per UTC day. Guest creation sits behind Turnstile. Credits have no cash value and aren't sold, so this only has to make farming slower than playing.
- **Guests sign in on load, spectating included.** Signing in when the player first clicks Sit would spare spectators the Turnstile check, but the socket would have to reconnect with the new identity. On load, the socket opens once with the user it keeps.
- **Table configs live in a file.** One table doesn't need an admin path into D1. The backlog's lobby moves them to D1 when there's a list to show.
- **Preview isolation:** previews get their own Durable Object storage per preview from Cloudflare, and one shared preview D1 database from the `isPreview` config branch. `instanceId` in every ref keeps previews' ledger keys apart.
- **The outbox lives in Durable Object storage.** The object commits table state and the D1 writes it owes in one storage transaction, then writes D1. A crash between the two leaves the entry, and the key makes the retry safe. The roadmap's two-step commit needs nothing more.
- **Spectators are sockets with no user.** The walkable floor's needs hold: `sit` is a message on the same socket, spectators get `viewFor(state, "spectator")`, and tables are addressed by stable name.
- **`LocalTable` sends rejections too.** Phase 4 dropped them because the HUD offers only legal actions. With a server and network delay, a refusal is a normal message, and both hosts should give the HUD the same stream.

## Risks

- **Better Auth moves fast.** It published 1.7.31 on the day of this research (**checked**, `npm view`). Pin it exactly, and read the changelog before a bump, since the anonymous and email code plugins' internals are what commit 4 depends on.
- **Better Auth on Free's CPU limit.** OTP and session routes do no hashing, but their CPU on Workers is **unchecked**. Commit 4's Verify on a preview is the first real number. Watch for `exceededCpu` in Workers Logs.
- **Email Service is in beta.** If it fails on Paid, Resend is the fallback with the same `sendCode` boundary.
- **Two miniflare versions.** The test plugin and the Vite plugin each bring one. Commit 1 settles it.
- **Session revocation doesn't reach an open socket.** The Worker checks the session at upgrade only. Signing out closes the app's socket, but a stolen cookie revoked elsewhere keeps its socket until it drops. That's acceptable for play money.
- **Free plan limits.** Durable Objects on Free allow 100,000 requests a day, with incoming WebSocket messages counted 20 to 1, and D1 on Free allows 100,000 rows written a day ([do pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [d1 limits](https://developers.cloudflare.com/d1/platform/limits/)). That's plenty for friends and family, and over a limit, calls fail.
- **The HUD from phases 6 and 8 may change shape.** Commits 5, 9 and 10 touch the connection, atoms and HUD that phases 6 and 8 also change. Re-read them first.
- **Several seats is mostly HUD work.** A bet control per seat and acting for whichever seat has the turn is where the time goes, and phase 6's camera and action bar may assume one seat. If commit 10 runs long, split the multi-seat HUD into its own commit; the server and view already allow it after commit 7.

## Scope mapping

The roadmap's phase 7 section shrinks to one box when this plan lands. This maps what it listed to commits.

| Roadmap item                                                       | Commit   |
| ------------------------------------------------------------------ | -------- |
| Hosting: one Worker for assets and API                             | 1        |
| D1, migrations, Drizzle or raw SQL                                 | 2, 3     |
| Money: batches, `CHECK`, unique ledger key, nothing blackjack      | 3, 8     |
| Auth: evaluate options, anonymous and email on Workers and D1      | 2, 4     |
| Upgrading a guest keeps the wallet                                 | 4        |
| Email sender                                                       | 4        |
| Password hashing CPU                                               | Decided  |
| Turnstile on sign-up                                               | 2, 4     |
| Starting-balance policy                                            | 3        |
| `Origin` and session on upgrade, user id to the object             | 6        |
| Reducer validates the actor (own seat, own turn)                   | 7        |
| One user in two seats or two tabs                                  | 5, 7, 10 |
| Message size and rate caps                                         | 6        |
| Dealer object per table, hibernation, one alarm, SQLite, `exports` | 6, 7     |
| Previews isolate their tables                                      | 2, 6, 8  |
| Table configs, rules loaded on first start and sent in the view    | 6        |
| Redacted view and events per client                                | 6, 7     |
| `crypto.getRandomValues` Fisher-Yates passed in as an intent       | 5, 7     |
| `RemoteTable`                                                      | 9        |
| Walkable floor: spectators, `sit` on the socket, stable names      | 5, 6, 7  |
| Worker tests with `@cloudflare/vitest-plugin`                      | 1        |
| Observability: an error trail for failed table actions             | 8        |

## Done when

- `pnpm verify` runs the Node and Workers test projects, and the money tests show every wallet equal to the sum of its ledger rows.
- A cross-origin upgrade is refused, a spectator can't sit or act, and one user can't hold more than `MAX_SEATS_PER_PLAYER` seats or act for a seat that isn't theirs.
- On `aceface.io`, two people in two browsers sit, one of them in two seats, bet and play a round together, and the round settles to their wallets. A reload mid-round comes back to the same seat with the same cards.
- A guest who adds an email signs in on another device to the same wallet.
- The phase 7 box in `docs/ROADMAP.md` is checked, and `AGENTS.md`, the README and `rules.md` describe what was built.

## Sources

- `cf` config and commands: https://developers.cloudflare.com/cf/projects/, `/cf/projects/cloudflare-config/`, `/cf/wrangler/reference/`
- Static assets routing: https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/
- Durable Objects: https://developers.cloudflare.com/durable-objects/best-practices/websockets/, `/durable-objects/api/state/`, `/durable-objects/api/alarms/`, `/durable-objects/api/sqlite-storage-api/`, `/durable-objects/platform/pricing/`, `/durable-objects/platform/limits/`
- WebSockets: https://developers.cloudflare.com/workers/runtime-apis/websockets/
- Previews: https://developers.cloudflare.com/workers/previews/resources/
- D1: https://developers.cloudflare.com/d1/worker-api/d1-database/, `/d1/reference/migrations/`, `/d1/sql-api/foreign-keys/`, `/d1/platform/limits/`
- Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Vitest integration: https://developers.cloudflare.com/workers/testing/vitest-integration/
- Email Service: https://developers.cloudflare.com/email-service/, `/email-service/platform/pricing/`, `/email-service/api/send-emails/workers-api/`
- Turnstile: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/, `/turnstile/plans/`
- Better Auth: https://better-auth.com/docs/plugins/anonymous, `/docs/plugins/email-otp`, `/docs/plugins/captcha`, `/docs/concepts/database`, `/docs/concepts/session-management`, `/docs/guides/cloudflare`
