# AceFace roadmap

Each phase or large item gets its own implementation plan in `docs/plans/` before work starts. Check items off here as they land.

## Order

0, 1a, 2, 3, then 1b. The reducer from phase 2 is what makes `LocalTable` playable, and the dealer reuses it unchanged. Phase 3 animates the events phase 2 produces, so by 1b the game is playable and animated locally.

- Phase 4 can run any time after 1a, in parallel with the rest. The asset pipeline lives in its own repo.
- Phase 5 comes after phases 2, 3 and 4, so the redesign lands on a working, animated game with fixed models.
- Phase 6 comes after 1b.

## 0. Baseline: install, build and typecheck

The code hasn't been installed or built since 2024. Lock down types before the migration starts moving files around.

- [ ] `npm ci` on the current code, then get `next build`, `tsc --noEmit` and `next lint` passing
- [ ] Add a `typecheck` script
- [ ] Add a CI workflow that runs typecheck and lint on every PR and push to `main`, separate from deploy
- [ ] Turn on `noUncheckedIndexedAccess` on top of the existing `strict`
- [ ] Lint with typescript-eslint's type-aware rules (`recommended-type-checked`), including `no-explicit-any` and `no-floating-promises`. The auth helpers fire async calls without awaiting them.
- [ ] Fix the loose spots already known:
  - [ ] `any` props in `TableCamera`, `TableControls` and the `Spotlight` ref
  - [ ] The `{}` render-prop type in `InstanceProvider`
  - [ ] Card names are bare `string`. Derive a `CardName` type (`${Suit}${Rank}`) from `SUITS`/`RANKS` declared `as const`.
  - [ ] The mock `dealer.hand` is an array, while `Hand` is an index-keyed object
  - [ ] Only `playerThreeAtom` has an explicit type. The other seat atoms lose theirs.

## 1. Migrate from Firebase to Cloudflare

### Code layout

This repo becomes a monorepo (npm workspaces):

- `apps/web` is a Vite + React app (replacing Next).
- `apps/worker` holds the Worker: auth, API and the table Durable Objects.
- `packages/game` holds the pure reducer, types and card logic, shared by both.

The private repo `aceface-assets` (`~/Code/aceface-assets`) holds the purchased source art and will hold the scripts that build web-ready assets. This repo only gets the built output (atlas, KTX2, optimized GLBs).

- [x] Create the private `aceface-assets` repo with the source art and license notes
- [ ] Set up npm workspaces with `apps/web`, `apps/worker` and `packages/game`
- [ ] Move the phase 0 compiler and lint settings into a shared `tsconfig.base.json`, so every package inherits them

### 1a. Frontend first, working without a backend

- [ ] Drop Next for Vite. Only three Next imports exist (`next/font`, the `Metadata`/`Viewport` types, `next/link`).
  - [ ] Swap `@svgr/webpack` for `vite-plugin-svgr`
  - [ ] Remove the `"use client"` directives
- [ ] Add Vitest and run it in the phase 0 CI workflow
- [ ] Add a `TableConnection` interface for the UI: send intents, receive the table view
  - [ ] `LocalTable` runs the `packages/game` reducer in the browser with a local shuffle and a local play-money balance. It's used until the dealer exists, then kept for dev, tests and a possible practice mode. Until phase 2 lands, it keeps today's mock behavior.
  - [ ] Pick the implementation from a build flag or env var. Nothing else in the UI changes.
- [ ] Guest play with no auth. Remove Firebase auth from the client.
- [ ] Deploy the static build to Workers Static Assets, replacing Firebase Hosting

### 1b. Backend

- [ ] **Hosting:** the same Worker serves the static assets and the API. Same origin means no CORS, and cookies work for auth.
- [ ] **Storage:** D1 for users, wallets, a ledger and hand history, with migrations through `wrangler d1 migrations`. Pick Drizzle or raw SQL.
- [ ] **Money:** ledger rows plus conditional debits in `db.batch()`. D1 has no interactive transactions.
- [ ] **Auth:** Better Auth on D1 with anonymous and email sign-in
  - [ ] Turnstile on sign-up
  - [ ] A starting-balance policy that stops chip farming
- [ ] **Dealer:** one Durable Object per table, running the same reducer as `LocalTable`
  - [ ] WebSocket Hibernation for connections
  - [ ] Alarms for countdowns
  - [ ] SQLite storage for the shoe and table state
  - [ ] A redacted view for each client
- [ ] `RemoteTable`: the `TableConnection` implementation over the table's WebSocket
- [ ] **Shuffle:** `crypto.getRandomValues` Fisher-Yates
  - [ ] Optional: commit to a hash at shuffle time and reveal it at the end, for provable fairness
- [ ] **Lobby:** a plain table list from D1, for now
- [ ] **Keep the walkable floor possible:**
  - [ ] The table socket accepts spectators, and sitting down is a `join` message on the same socket
  - [ ] Spectators get the same public view as seated players
  - [ ] Tables are addressed by a stable name, so a future Floor object can refer to them
- [ ] **Dev and CI:**
  - [ ] `@cloudflare/vite-plugin` for local dev: one dev server runs the frontend, the Worker, D1 and the Durable Objects
  - [ ] `@cloudflare/vitest-pool-workers` for Worker tests
  - [ ] Workers Builds or `wrangler-action` replaces the Firebase deploy workflow
  - [ ] Separate preview and production environments

## 2. Evaluate and finish the state machine

- [ ] Review `StateDiagram.drawio.xml` against `SCHEMA.md` (both in `aceface.firebase`) and the gameplay checklist below
- [ ] Settle the known gaps:
  - [ ] Insurance and surrender aren't in the diagram. Is "yield" surrender?
  - [ ] Table rules. The felt art says blackjack pays 3 to 2, insurance pays 2 to 1, and the dealer stands on all 17s. Still decide double after split, resplitting aces and the split limit, and check that the seat count matches the felt.
  - [ ] Bet limits and turn timeouts (auto-stand)
  - [ ] A player who disconnects or leaves mid-hand with a bet out
  - [ ] When to reshuffle once penetration is reached
- [ ] The reducer returns events with the new state: `(state, intent) => { state, events }`. Events carry a sequence number (`cardDealt`, `holeCardRevealed`, `handSettled`, ...) and are what phase 3 animates.
- [ ] Gameplay, each covered by tests that play rounds from a seeded shoe:
  - [ ] Join table
  - [ ] Create and shuffle the shoe
  - [ ] Place a wager
  - [ ] Deal the round
  - [ ] Hit
  - [ ] Stand
  - [ ] Split
  - [ ] Double
  - [ ] Insurance
  - [ ] Surrender
  - [ ] Calculate winnings
  - [ ] Start a new round

## 3. Table animation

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
5. **Instant mode.** It skips straight to rest when the tab is hidden, on reconnect, or when the queue falls too far behind.

### Checklist

- [ ] Animation queue: event-to-track mapping, staggering, `displayedSeq`
- [ ] Single `useFrame` player that invalidates only while tracks are active
- [ ] Snapshot placement with no animation, for joins and reconnects
- [ ] Instant mode
- [ ] HUD reads from `displayedSeq`
- [ ] Card layer: one `InstancedMesh` with a per-instance atlas index, shaped by `RoundedBoxFlat.ts`. This removes the `scale-y={2}` hack.
- [ ] Placeholder atlas built from the tykryk sheets, until the phase 4 atlas exists
- [ ] Hole card: dealt showing the back. On `holeCardRevealed` a flip track runs, and the atlas index swaps to the real face at the midpoint while the card is edge-on. The face is never on the client before the reveal.
- [ ] Remove react-spring and `getCardSpring`
- [ ] Unit tests for the queue and track timing with a fake clock: ordering, staggering, `displayedSeq` and instant mode
- [ ] A dev page that replays scripted event sequences (a full round, a split, a dealer blackjack, a reconnect mid-deal) to tune timing by eye

## 4. Models and scene

Textures are the problem, not polygon count: about 167 MB of GPU memory for card textures, and 53 materials. The pipeline lives in `aceface-assets`; this repo gets the built files and the rendering changes.

- [ ] **Replace the current cards.** They're the Editorial-licensed pack, which allows no modification and no use in a product.
- [ ] Pick the card source: the tykryk pack (royalty-free; 3509x2484 sheets plus a 2048 back; Blender, FBX, OBJ and GLB in `aceface-assets`) or the SVG set (origin unknown)
- [ ] Card atlas: pack the 52 faces and the back into one KTX2 atlas for the phase 3 card layer
- [ ] Table: build from the original 4096 PBR maps in the YuriBarinov pack (AO, roughness and metalness included)
  - [ ] Resize the maps to a power of two
  - [ ] Convert them to KTX2
  - [ ] Switch to a single-sided `MeshStandardMaterial`
- [ ] Decide on a custom felt texture with AceFace branding. The felt gets little texture space in the current layout.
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

## 5. Frontend refresh

- [ ] Update packages: React 19, R3F v9, drei, three. R3F v9 requires React 19.
- [ ] Add a client router (React Router or TanStack Router) once there's a lobby
- [ ] Overhaul the design and UI. Rework or replace the neobrutalism theme.
- [ ] Improve branding: name, logo, favicon, domain. The felt texture and card back from phase 4 are branding surfaces too.

## 6. Retire Firebase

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
- [ ] Remove `firebase`, `firebase-tools`, `.firebaserc`, `firebase.json` and the hosting workflow from this repo

## 7. What else

- [ ] Define the MVP: one table, a full round playable end to end, first on `LocalTable` and then with anonymous players online
- [ ] Play money only: state that chips have no cash value, and never sell chips
- [ ] Set a mobile performance budget: load time and frame rate on a mid-range phone
- [ ] Observability: Workers logs, plus an error trail for failed table actions
- [ ] Keep `CLAUDE.md`, the README and this roadmap current as each phase lands

### Later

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
