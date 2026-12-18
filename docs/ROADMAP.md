# AceFace roadmap

Each phase or large item gets its own implementation plan in `docs/plans/` before work starts. Check items off here as they land.

## Order

0, 1a, 7, 3, 4, then 1b. The reducer from phase 3 is what makes `LocalTable` playable, and the dealer reuses it unchanged. Phase 4 animates the events phase 3 produces, so by 1b the game is playable and animated locally.

- Phase 2 is research with no code dependencies, so it can start any time. It has to finish before phase 3.
- Phase 7 runs as soon as the 1a deploy is live. After 1a nothing uses Firebase, so there's no reason to keep the project, its keys or its sign-in trigger around.
- Phase 5 can start any time after 1a and runs in parallel with the rest. Its card build script comes first, because the phase 4 card layer needs it. The asset pipeline lives in its own repo.
- Phase 6 comes after phases 3, 4 and 5, so the redesign lands on a working, animated game with fixed models.

## 0. Baseline: pnpm, install and typecheck

The code hasn't been installed or built since 2024. Get a known starting point before the migration moves files around. The stricter compiler and lint settings land in 1a, so they guard the new code instead of the Next code that's about to go.

- [ ] Switch to pnpm. `pnpm import` builds `pnpm-lock.yaml` from `package-lock.json` at the same resolved versions, so the baseline doesn't drift. Set `packageManager` in `package.json` and delete `package-lock.json`.
  - [ ] pnpm's strict `node_modules` fails on imports of packages that aren't declared. Declare them.
  - [ ] pnpm 10 and later skip dependency install scripts until they're allowed (esbuild, sharp and workerd later on). Allow them in the workspace config.
- [ ] `pnpm install` on the current code, then confirm `next dev` renders the table and `tsc --noEmit` passes
- [ ] Add a `typecheck` script
- [ ] Add a CI workflow that runs typecheck on every PR and push to `main`, separate from deploy

## 1. Migrate from Firebase to Cloudflare

### Code layout

This repo stays a single package, shaped like Cloudflare's Vite + React template. `@cloudflare/vite-plugin` expects the Worker and its wrangler config inside the Vite project, so splitting them into workspaces would fight it.

- `app/` is the Vite + React client (replacing Next), moved from today's `src/`.
- `worker/` holds the Worker: auth, API and the table Durable Objects. One `wrangler.jsonc` at the root.
- `game/` holds the pure reducer, types and card logic, shared by the client and the Worker through a path alias. It must not import from `app/` or `worker/`. Split it into a workspace package only if something forces it.

The private repo `aceface-assets` (`~/Code/aceface-assets`) holds the purchased source art and will hold the scripts that build web-ready assets. This repo only gets the built output (card textures, KTX2, optimized GLBs).

- [x] Create the private `aceface-assets` repo with the source art and license notes

### 1a. Frontend first, working without a backend

- [ ] Drop Next for Vite with `@cloudflare/vite-plugin`, which decides the layout above. It needs Vite 6+ and Wrangler 4; `package.json` pins `wrangler ^3.29.0`. Only three Next imports exist (`next/font`, the `Metadata`/`Viewport` types, `next/link`).
  - [ ] Move `src/` to `app/` and point the `@/*` alias at it
  - [ ] Swap `@svgr/webpack` for `vite-plugin-svgr`
  - [ ] Remove the `"use client"` directives
  - [ ] Drop the zoom lock in the new `index.html`. Today's viewport sets `maximumScale: 1` and `userScalable: false`.
- [ ] Stricter types:
  - [ ] A shared `tsconfig.base.json` that the client, worker and game configs extend, with `noUncheckedIndexedAccess` on top of `strict`
  - [ ] Lint with typescript-eslint's type-aware rules (`recommended-type-checked`), including `no-explicit-any` and `no-floating-promises`, and add lint to the phase 0 CI workflow
- [ ] Add Vitest and run it in CI
- [ ] Add a `TableConnection` interface for the UI: send intents, receive the table view and events
  - [ ] `LocalTable` runs the `game/` reducer in the browser with a local shuffle and a local play-money balance. It's used until the dealer exists, then kept for dev, tests and a possible practice mode. Until phase 3 lands, it keeps today's mock behavior. Once it does, `LocalTable` passes its output through the phase 3 redaction functions, so the UI only ever sees what `RemoteTable` will send.
  - [ ] Pick the implementation from a build flag or env var. Nothing else in the UI changes.
- [ ] Guest play with no auth. Remove Firebase from this repo entirely: the SDK, `firebase-tools`, `src/firebase/`, the wallet listener, `.firebaserc`, `firebase.json` and the hosting workflow. The local balance replaces the wallet.
- [ ] Deploy:
  - [ ] Serve the static build from Workers Static Assets, replacing Firebase Hosting
  - [ ] Workers Builds or `wrangler-action` replaces the Firebase deploy workflow
  - [ ] Separate preview and production environments

### 1b. Backend

- [ ] **Hosting:** the same Worker serves the static assets and the API. Same origin means no CORS, and cookies work for auth.
- [ ] **Storage:** D1 for users, wallets, a ledger and hand history, with migrations through `wrangler d1 migrations`. Pick Drizzle or raw SQL.
- [ ] **Money:** ledger rows plus conditional debits in `db.batch()`. D1 has no interactive transactions.
  - [ ] `CHECK (balance >= 0)` on wallets. A conditional `UPDATE ... WHERE balance >= ?` that matches zero rows isn't an error, so without the check the ledger insert in the same batch still commits. A failed check rolls back the whole batch.
  - [ ] A unique ledger key on (round id, user id, kind). The Durable Object commits table state and writes D1 as two steps, so it retries settlements against that key instead of risking a double debit or payout.
- [ ] **Auth:** evaluate options first (Better Auth, others, or something hand-rolled). It needs anonymous and email sign-in on Workers and D1.
  - [ ] Whatever gets picked, check these gaps (seen in Better Auth, unverified):
    - [ ] Upgrading an anonymous user to email keeps their wallet. Better Auth creates a new user and deletes the anonymous one unless the data moves in `onLinkAccount`.
    - [ ] An email sender for verification and reset, or magic links only
    - [ ] Password hashing CPU time on the Workers free plan. Better Auth's scrypt has been reported to exceed it. Decide up front whether to pay for Workers Paid.
  - [ ] Turnstile on sign-up
  - [ ] A starting-balance policy that stops chip farming
- [ ] **Table socket security.** Browsers apply no CORS to WebSockets, so a cookie session alone allows cross-site WebSocket hijacking.
  - [ ] The Worker checks `Origin` and the session on upgrade, then passes the user id to the Durable Object
  - [ ] The reducer validates the actor on every intent: their own seat, their turn
  - [ ] Decide on one user in two seats or two tabs
  - [ ] Cap message size and rate per connection
- [ ] **Dealer:** one Durable Object per table, running the same reducer as `LocalTable`
  - [ ] WebSocket Hibernation for connections
  - [ ] One alarm, set from the reducer's `nextDeadline`. A Durable Object holds one alarm at a time and `setAlarm` overwrites it.
  - [ ] SQLite storage for the shoe and table state
  - [ ] Table configs (stable name plus rules) live in D1 or a config file. A table's Durable Object loads its rules on first start, and the view sends them to clients.
  - [ ] Sends each client the redacted view and events from `game/`
  - [ ] Shuffles with `crypto.getRandomValues` Fisher-Yates and passes the order in as an intent
- [ ] `RemoteTable`: the `TableConnection` implementation over the table's WebSocket
- [ ] **Keep the walkable floor possible:**
  - [ ] The table socket accepts spectators, and sitting down is a `join` message on the same socket
  - [ ] Spectators get the same public view as seated players
  - [ ] Tables are addressed by a stable name, so a future Floor object can refer to them
- [ ] **Worker tests:** `@cloudflare/vitest-pool-workers`

## 2. Blackjack rules

Research and writing, no code. The output is the spec phase 3 checks the state machine against and writes its tests from.

- [ ] Research the real rules of casino blackjack and write them up in `docs/rules.md` with sources: order of play, the dealer peek, insurance and even money, surrender (late and early), splitting and resplitting, doubling, dealer play (S17 and H17), payouts, and shoe and penetration conventions
- [ ] Pick the default table rules from that doc. The felt art already says blackjack pays 3 to 2, insurance pays 2 to 1, and the dealer stands on all 17s. Still decide the deck count, penetration, double after split, resplitting aces, the split limit, surrender, bet limits and turn timeouts, and check that the seat count matches the felt.
- [ ] Decide which rules a table can override and which stay fixed. The seat count, for one, is tied to the table model.
- [ ] Turn the rules into test scenarios: a seeded shoe, the rules in effect, the actions taken, and the expected outcome and payout for each. Cover the edge cases (split aces, dealer blackjack under insurance, soft 17, a bust after a double), and run the rule-sensitive ones under each variant, such as the same deal under S17 and H17.

## 3. Evaluate and finish the state machine

- [ ] Review `StateDiagram.drawio.xml` against `docs/rules.md`, `SCHEMA.md` (both in `aceface.firebase`) and the gameplay checklist below
- [ ] Settle the known gaps:
  - [ ] "Yield" looks like the insurance and even money window, not surrender. In the diagram it opens only on an Ace upcard, before the dealer checks for blackjack. Surrender isn't in the diagram at all.
  - [ ] The diagram never peeks on a ten-value upcard
  - [ ] The diagram has no dealer draw step. `More hands (false)` goes straight to `Calculate wagers`, and `Reveal dealer cards` only happens on the dealer blackjack branch.
  - [ ] How bet limits and turn timeouts (auto-stand) play out
  - [ ] A player who disconnects or leaves mid-hand with a bet out
  - [ ] When to reshuffle once penetration is reached
- [ ] Table rules are a `TableRules` config, not constants: the phase 2 defaults, with per-table overrides. A table's rules are set when it's created and live in its state, so they never change mid-round. Every rule decision in the reducer reads from them.
- [ ] Reducer contract: `(state, intent) => { state, events }`, pure.
  - [ ] Events carry a sequence number (`cardDealt`, `holeCardRevealed`, `handSettled`, ...) and are what phase 4 animates
  - [ ] Randomness comes from the host: `LocalTable` or the Durable Object shuffles and passes the order in as an intent
  - [ ] Time comes from the host: timeouts arrive as `timerExpired` intents, and the state exposes `nextDeadline`. The Durable Object sets its alarm from it, and `LocalTable` uses `setTimeout`.
- [ ] Redaction: `game/` exports a view function and an event redactor for each viewer (a seat or a spectator). The hole card is `CardName | "hidden"` in the client types, and a `cardDealt` for it never carries the face. Both hosts use these.
- [ ] Types:
  - [ ] Card names are bare `string` today. Derive a `CardName` type (`${Suit}${Rank}`) from `SUITS`/`RANKS` declared `as const`.
  - [ ] `Hand` becomes `readonly CardName[]`. The index-keyed object was a Firestore workaround.
- [ ] Gameplay, each covered by tests built from the phase 2 scenarios:
  - [ ] Join table
  - [ ] Create and shuffle the shoe
  - [ ] Place a wager
  - [ ] Deal the round
  - [ ] Dealer peek on Ace and ten-value upcards
  - [ ] Insurance and even money
  - [ ] Surrender
  - [ ] Hit
  - [ ] Stand
  - [ ] Split
  - [ ] Double
  - [ ] Dealer plays out to 17
  - [ ] Calculate winnings
  - [ ] Start a new round

## 4. Table animation

Animation problems are part of why the project stalled, so this gets its own phase, with a fixed flow and tests.

### Rules

- **Motion runs outside React.** React owns structure and state. It mounts the card layer once and never re-renders per card.
- **No react-spring.** Choreographed moves (deal, flip, collect, chips) are timed tweens with a known duration and easing, so the queue knows when each one ends. Reactive motion (hover lift, camera follow) uses `maath`'s `easing.damp3`; drei already depends on `maath`.
- Per-card random values, like the rotation jitter, are seeded from the card's id and created once.

### Flow

1. **Events in.** `LocalTable` or the dealer sends each event with the new state. Joining mid-round sends only a snapshot, and cards are placed at rest with no animation.
2. **Events become tracks.** A plain store outside React maps each event to tracks: card instance, waypoints (shoe, lift, seat slot), duration and start time. Deals are staggered so they land one at a time.
3. **One `useFrame` plays them.** It advances the active tracks, writes matrices with `setMatrixAt`, and calls `invalidate()` only while something is moving, which keeps the demand frameloop idle otherwise.
4. **The HUD follows what's been shown.** Totals and action buttons read the state as of the last finished event (`displayedSeq`), not the newest one received, so "21" never shows before the card lands.
5. **Instant mode.** It skips straight to rest when the tab is hidden, on reconnect, when the queue falls too far behind, or when the player prefers reduced motion.

### Checklist

- [ ] Remove react-spring and `getCardSpring` first
- [ ] Then upgrade React 19, R3F v9, drei v10 and three, before any new rendering code. R3F v9 requires React 19 and moves the element types to `ThreeElements`. `@react-spring/three` v9 doesn't support React 19, which is why it goes first.
- [ ] Animation queue: event-to-track mapping, staggering, `displayedSeq`
- [ ] Single `useFrame` player that invalidates only while tracks are active
- [ ] Snapshot placement with no animation, for joins and reconnects
- [ ] Instant mode, including `prefers-reduced-motion`
- [ ] HUD reads from `displayedSeq`
- [ ] An `aria-live` region fed from the `displayedSeq` HUD state: cards dealt, totals, results
- [ ] Card layer: one `InstancedMesh` with a per-instance card index, shaped by `RoundedBoxFlat.ts`. This removes the `scale-y={2}` hack. It uses the textures from the phase 5 card build script. The phase 4 plan picks a texture array (one layer per card) or a padded atlas. Either way the per-instance index needs an `onBeforeCompile` patch on `MeshStandardMaterial`.
- [ ] Hole card: dealt showing the back. On `holeCardRevealed` a flip track runs, and the card index swaps to the real face at the midpoint while the card is edge-on. The face is never on the client before the reveal.
- [ ] Unit tests for the queue and track timing with a fake clock: ordering, staggering, `displayedSeq` and instant mode
- [ ] A dev page that replays scripted event sequences (a full round, a split, a dealer blackjack, a reconnect mid-deal) to tune timing by eye

## 5. Models and scene

Textures are the problem, not polygon count: about 167 MB of GPU memory for card textures, and 53 materials. The pipeline lives in `aceface-assets`; this repo gets the built files and the rendering changes.

- [ ] **Card build script, first.** The phase 4 card layer depends on it. Build the 52 faces and the back from the tykryk sheets: PNG output first, KTX2 once the pipeline has `toktx`. The SVG set can't ship, because its origin is unknown. If it's an atlas, pad the cells so they don't bleed at low mips.
- [ ] **Replace the current cards** in the shipped GLB. They're the Editorial-licensed pack, which allows no modification and no use in a product.
- [ ] Table: build from the original 4096 PBR maps in the YuriBarinov pack (AO, roughness and metalness included)
  - [ ] Resize the maps to a power of two
  - [ ] Convert them to KTX2
  - [ ] Switch to a single-sided `MeshStandardMaterial`
- [ ] Decide on a custom felt texture with AceFace branding. The felt gets little texture space in the current layout. Today's felt prints the rules (3 to 2, insurance 2 to 1, stands on all 17s), which goes wrong once tables have their own rules. Either keep the rule text off the baked felt, or draw it from the table's config.
- [ ] Bring in the bar stool for the seats and the chips (1/5/10/25/50) for wagers, from the separate objects in `BlackJack_OBJ.obj`
- [ ] Script the pipeline with `gltf-transform` plus `toktx`. Use Blender only if the table's geometry needs fixes.
- [ ] Fix cameras and controls:
  - [ ] `TableControls` resets the camera on every render (its effect has no deps)
  - [ ] It aims at y = -1, below the table at 9.5
  - [ ] It calls `update()` alongside drei's own call, and `removeAllEventListeners()` strips drei's listeners
  - [ ] `near={0.01}` wastes depth precision, so cards stacked 0.01 apart will z-fight. Use about 0.5.
- [ ] Fix lighting. Today there's one straight-down directional light and no environment, so PBR materials render flat and dark.
  - [ ] Image-based lighting: drei `Environment` with Lightformers or a self-hosted HDR
  - [ ] A key light with shadows
  - [ ] Contact shadows under the cards
- [ ] Remove the debug `Ground` grid from `Canvas.tsx`. It renders in production.

## 6. Frontend refresh

- [ ] Overhaul the design and UI. Rework or replace the neobrutalism theme.
- [ ] Show the table's rules in the UI
- [ ] Keyboard shortcuts for the table actions
- [ ] Improve branding: name, logo, favicon, domain. The felt texture and card back from phase 5 are branding surfaces too.

## 7. Retire Firebase

Runs once the 1a deploy is live. Nothing gets migrated: chips are play money, and players start fresh on the new backend.

Clean up credentials first, then delete the project. A deleted Google Cloud project sits in a 30-day pending state before it's gone, so don't count on deletion alone to kill keys.

- [ ] Secrets and keys:
  - [ ] Delete the `FIREBASE_SERVICE_ACCOUNT_ACEFACE_49D4B` Actions secret from `cl-ansy/aceface`
  - [ ] Check `cl-ansy/aceface.firebase` for Actions secrets and delete any
  - [ ] Delete the keys, then the deploy service account itself, in the Google Cloud project's IAM (created by `firebase init hosting:github`)
  - [ ] Delete or restrict the Firebase web API key under Google Cloud credentials. It's public by design and committed in `next.config.mjs`, but it shouldn't outlive the project.
  - [ ] Delete the local `.env.development` with the Firebase test config
  - [ ] Run `firebase logout` to remove the CLI token from this machine
- [ ] Data and billing:
  - [ ] Check Firebase Auth for real user accounts (emails) and decide whether anyone needs notice before deletion
  - [ ] Unlink the billing account if the project was on the Blaze plan
- [ ] Delete the Firebase functions, then the project
- [ ] Archive the `aceface.firebase` repo

## 8. What else

- [ ] Define the MVP: one table, a full round playable end to end, first on `LocalTable` and then with anonymous players online
- [ ] Play money only: state that chips have no cash value, and never sell chips
- [ ] Set a mobile performance budget: load time and frame rate on a mid-range phone
- [ ] Observability: Workers logs, plus an error trail for failed table actions
- [ ] Keep `CLAUDE.md`, the README and this roadmap current as each phase lands

### Later

- [ ] Lobby: a table list from D1, once there's a second table
- [ ] A client router (React Router or TanStack Router), once there's a lobby
- [ ] Provable fairness: commit to a hash at shuffle time and reveal it at the end
- [ ] Stats
- [ ] Chat
- [ ] Private tables
- [ ] Custom draw animations
- [ ] Card counting trainer

## Stretch: walkable casino floor

- [ ] A Floor Durable Object per floor for avatar presence (about 10 position updates a second, smoothed on the client), pushing a summary of each table
- [ ] The client opens table sockets for the two or three nearest tables and closes them when the player walks away
- [ ] Build the scene on `FloorCamera`/`FloorControls`/`FloorMesh`, with low-detail distant tables drawn from the summaries
- [ ] Split into floor instances if one floor gets past low hundreds of players
