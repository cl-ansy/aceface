# AGENTS.md

This file provides guidance to coding agents working in this repository.

## Project

AceFace is a browser-based multiplayer casino game, currently a single 3D blackjack table. A Vite + React SPA served from Cloudflare Workers Static Assets, React Three Fiber for rendering, Jotai for state. There is no backend or login yet: everyone plays as a guest. `docs/ROADMAP.md` is the plan of record. It groups work into initiatives, each a numbered run of phases, plus a backlog. The active initiative, Rebuild, runs from Next to Vite through the state machine, the models and animation, a new theme, the backend and the brand, and "phase N" in these docs means a Rebuild phase. Implementation plans for individual phases or items go in `docs/plans/`, named as the roadmap says. A plan lands as one PR. Split its buildable work into commit-sized sections under stable headings (`### Commit 1: ...`), each ending with a "Verify" line, and build it with `/work docs/plans/<plan>.md`. Split a plan into separate PRs (`### PR 1: ...`) only when CI/CD needs it, such as a setting that has to be on `main` before the next step can build. Start any step that needs the owner's account (a dashboard or console setting, a login, a manual deploy, creating or deleting a cloud resource, a remote D1 migration) with **You:**, and give the exact console path or `!` command; agents stop at those steps. Once a plan exists, replace that phase's roadmap section with a brief overview, a link to the plan and one checkbox; the detailed steps live in the plan. Check items off as they land. A local player can play full rounds against the reducer. Multiplayer, the backend and the new models come in later phases.

## Commands

```sh
pnpm install
pnpm dev         # cf dev (Vite with the Cloudflare plugin)
pnpm build       # cf build, output in .cloudflare/output/
pnpm preview     # cf build, then vite preview
pnpm typecheck   # cf workers types, then tsc -b over the per-folder tsconfigs
pnpm lint        # cf workers types, then oxlint with @cloudflare/oxlint-config and type-aware rules (oxlint.config.ts)
pnpm format      # prettier --write over the repo (tailwind + classnames plugins)
pnpm test        # vitest run over game/**/*.test.ts and app/**/*.test.{ts,tsx}
pnpm verify      # format:check, lint, typecheck, test: what CI and Workers Builds run
```

Tests import from `vitest` and run in Node; the Cloudflare plugin is skipped under Vitest. `.cloudflare/types/index.d.ts` is generated and gitignored, so run `pnpm typecheck` (not bare `tsc -b`) on a fresh checkout.

Production serves on `aceface.io` (a Workers Custom Domain in `cloudflare.config.ts`) and the Worker's `workers.dev` URL. Deploys come from Workers Builds: a merge to `main` deploys production, and every PR branch gets a Preview URL. Its settings (build `pnpm run verify`, deploy `pnpm exec cf deploy`, preview `pnpm exec cf previews deploy`) live in the Cloudflare dashboard and are copied in the README's Deploys section, so change both together. Agents never deploy or touch a cloud account: anything on Cloudflare outside a merge is a **You:** step. A global hook asks the owner before `cf` deploys, logins and remote commands, the `deploy` script, and any `firebase`, `gcloud` or `wrangler` command.

## Architecture

The repo is a single package, shaped like what `cf init` scaffolds for a Vite + React app, with the `cf` CLI, `@cloudflare/vite-plugin` v2 and a typed `cloudflare.config.ts` instead of Wrangler. The plugin expects the Worker and its config inside the Vite project, so don't split the repo into workspaces. `game/` becomes a workspace package only if something forces it.

- `app/`: the React app. `app/main.tsx` is the entry, loaded by the root `index.html`. Path alias `@/*`.
- `app/scene/`: the R3F scene. `oxlint.config.ts` turns off `react/no-unknown-property` here, since it flags R3F props such as `args`.
- `app/connection/`: the `TableConnection` interface, `LocalTable` and the factory that picks one (see State below).
- `game/`: game logic with no DOM, alias `@game/*`. Code any game can use sits at the top: `cards.ts` (card names and `DECK`) and `shoe.ts` (`shuffleCards`, with its random source passed in). Blackjack is in `game/blackjack/`:
  - `reducer.ts`: the pure `reduce(state, intent, now)` and `legalActions`, with one file per round stage behind it (`betting.ts`, `round.ts`, `deal.ts`, `peek.ts`, `insurance.ts`, `play.ts`, `dealer.ts`, `settlement.ts`, and `shoe.ts` for draws and the cut card).
  - `rules.ts`: `TableRules`, its zod schema and the fixed rules. `state.ts`, `intents.ts` and `events.ts`: the reducer's types. Hands are `ReadonlyArray<CardName>`.
  - `view.ts`: `viewFor` and `redactEvent`, which keep the hole card and the shoe's order off the client.
  - `project.ts`: `applyClientEvent`, which rebuilds the public view one redacted event at a time, so a client can show the table as of any event without the server sending a view per event. A test walks every scenario and checks it against the reducer's own views.
  - `testing/`: the scenario runner and table helpers for tests. `scenarioRunner.ts` has no Node imports, so the replay page can use it; only `scenarios.ts` reads the files.
- `tsconfig.game.json` has no DOM or Node libs and no `@/*`, so the typecheck rejects browser or app imports in `game/`, and `oxlint.config.ts` bans imports from `@/`, `app/` and `worker/` there, plus `Date`, `crypto` and `Math.random`: time and shuffles come from the host. Tests and `testing/` are exempt, and typecheck under `tsconfig.game-test.json`, which adds Node types.
- `worker/`: the Worker entry, a 404 stub until phase 7 adds auth, the API and the table Durable Objects. `cloudflare.config.ts` configures the Worker and serves the app in SPA mode, and typechecks with `tsconfig.worker.json`.
- Tailwind 4 through `@tailwindcss/vite`. The theme is the `@theme` block in `app/styles/globals.css`.

### Rendering pipeline

`app/main.tsx` renders `scene/blackjack/Blackjack.tsx`, which sets up two layers:

- An HTML UI layer (`<ui.Out />`) and the R3F `<Canvas>` (`scene/Canvas.tsx`). `ui` is a `tunnel-rat` tunnel in `scene/ui.ts`. Components inside the 3D tree (e.g. `TableHud`, the loading bar and the asset retry) render HTML through `<ui.In>`, never drei's `Html`, whose separate React root throws under React 19 when it unmounts during a commit, as a Suspense fallback does, so 3D and DOM components share the same Jotai Provider and component tree.
- Canvas nesting is `Canvas > TableScene (camera, controls, lighting, floor, AssetErrorBoundary, Suspense) > BlackjackScene > TableMesh + Stools + RackFloat + BlackjackGameManager (TableHud, TablePlayer > CardLayer + ChipLayer)`. `scene/common/` holds game-agnostic pieces (cameras, controls, meshes, table scene); `scene/blackjack/` holds blackjack-specific pieces.

### Models and card instancing

Source art (purchased CGTrader packs) lives in the private repo `~/Code/aceface-assets`, whose scripts build everything under `public/assets/`. Only those builds belong in this public repo, never the original files. Its `AGENTS.md` has the license rules.

`public/assets/models/Blackjack.glb` (8.2 MB) holds the table, the bar stool and the five chips (`Chip1`, `Chip5`, `Chip10`, `Chip25`, `Chip50`, each standing on its origin), each one mesh with one material and KTX2 maps, compressed with meshopt. `useTableModel` loads it with three's `GLTFLoader` through R3F's `useLoader`, not drei's `useGLTF`, whose three-stdlib loader rejects three's `KTX2Loader`. meshopt keeps each mesh's dequantization in its node's transform, so `TableMesh`, `Stools` and `ChipLayer` render with the node's position, quaternion and scale. The GLB serves only meshes the scene renders: `TABLE_MODEL_MESHES` lists them, and its test checks the GLB against it. `Stools` puts seven stool instances behind the rail's cup holders, and `app/lib/table.ts` holds those and the `BETTING_BOXES` centres, measured off the table.

Cards aren't in the GLB. `public/assets/cards/cards.ktx2` is one texture array with a layer per face, in `DECK` order (a suit letter `H S C D` plus a rank `2-9 T J Q K A`, e.g. `HA`, `ST`, `DK`) and then `Back` at `BACK_LAYER`, each layer stored upside down because three doesn't flip compressed textures. `cards.json` beside it lists the layer names, and its test checks them against `CARD_NAMES`. `CardLayer` loads it and draws every card on the table through one `InstancedMesh` (`scene/common/meshes/cardLayer.ts`): a per-instance `cardLayer` attribute picks the face, and `patchCardShader` samples the array in the face material, with the back material always on `BACK_LAYER`. The mesh holds `CARD_CAPACITY` instances, the largest shoe plus the shoe's top card, so it never reallocates; frustum culling is off, since three computes an instanced mesh's bounds once, before any card is dealt. `ChipLayer` does the same for chips with one `InstancedMesh` per denomination, and a chip's layer is its denomination's index in `CHIP_DENOMINATIONS`. Chips draw whole credits only: each wagered stack up to `MAX_CHIPS_PER_STACK`, and each seat's balance as a purse at its rail of up to `MAX_PURSE_CHIPS`, so the HUD keeps the exact numbers. `RackFloat` fills the dealer's rack, whose troughs are measured into `CHIP_RACK` in `app/lib/table.ts`, with a fixed, decorative float: a static instanced mesh per denomination outside the timeline, since the game has no house bank. If the cards or the GLB fail to load, `AssetErrorBoundary` shows a retry that clears suspend-react's cached failure.

One `KTX2Loader` (`scene/common/loaders/ktx2Loader.ts`) serves both, with its transcoder self-hosted at `/decoders/basis/` by `vite-plugin-static-copy`, and it gives every texture it loads the GPU's full anisotropic filtering, which three applies only at a texture's first upload. It sets it in `parse()`, since GLTFLoader parses a texture embedded in a GLB without calling `load()`. Tone mapping is Khronos PBR Neutral, so the card art and felt print keep their colours. The table and stools cast shadows onto each other and the floor. Cards and chips cast none for now: a card lying flat on the felt shouldn't show one under a casino's overhead light, though a card in the air may cast one in a later phase.

### Animation and the demand frameloop

The Canvas uses `frameloop="demand"`, so nothing renders unless invalidated. Motion lives outside React, in the timeline (`scene/blackjack/timeline/`), which `main.tsx` creates and `bindTableConnection` feeds every message:

- `scene/blackjack/layout.ts` says where every card and chip rests for a view: `tableLayout` merges `cardLayout` and `chipLayout`, keyed by piece (`dealer:0`, `hand:2:1`, `shoe`, `stack:3:0:4`, `insurance:3:0`, `purse:3:50:12`). Purse chips are keyed by denomination, so a bet takes chips off the top and the rest stay still. Seats 1 to 7 come from `BETTING_BOXES`.
- For each event of an update, the timeline projects the view after it with `applyClientEvent`, diffs the two layouts, and asks `choreograph` how the pieces get there. The event picks the motion (a deal from the shoe, the hole card's flip, chips out of the purse and back, lost chips into their trough in the rack, a payout that rises out of the rack and passes through to the purse), never where a piece ends up, so a snapshot and a played-out round land everything in the same place.
- Sizes live in one place each: the card's in `cards.ts` (`CARD_LENGTH` follows the art's aspect) and the chip's in `chips.ts`. The layout's spacing is written from them, and tests hold them to the shipped assets: the GLB's chip bounds and `cards.ktx2`'s pixel size. A new model or new art with a new size fails a test naming the constant to change, and `layout.test.ts`'s overlap tests say whether the table still fits. Neighbouring seats that both split still overlap until phase 9 spreads the boxes.
- Choreographed moves are timed tweens (`tracks.ts`, with durations in `timing.ts`). Deals and settlements start a stagger apart; other events wait for the one before. Reactive motion that follows a moving target, such as a hover lift or a camera follow, should use `damp3` from `maath` instead; nothing needs it yet.
- Each piece has a small jitter (`random.ts`). A dealt card's is seeded from its `cardDealt` seq and every other piece's from its key, so every client watching the same events sees a piece land the same way. A snapshot carries no deal seqs, so after a reconnect the cards reseed from their keys and can shift a little.
- Cards and chips draw from separate slot pools. `TablePlayer` holds the one `useFrame` that calls `timeline.advance(now)`, writes only the slots that changed to the instanced meshes, and calls `invalidate()` while anything still moves; the timeline's `onWake` invalidates when a message arrives. Any new animated thing must go through the timeline, or call `invalidate()` itself, or it will freeze.
- `displayedSeq` is the seq of the last event whose motion has landed, and the timeline tells its subscribers the view as of that event along with what landed.
- Instant mode (`setInstant`) lands every queued move at once and plays new updates without motion. `bindMotionPreferences` turns it on for `prefers-reduced-motion` and while the tab is hidden, and the timeline flushes on its own when more than `MAX_BACKLOG_MS` is queued.

### State (Jotai)

- One explicit store, `atomStore` in `state/store.ts`, provided by `state/AtomStoreProvider.tsx` in `main.tsx`. With SSR gone, the old cross-request reason is moot. Keep the explicit store anyway: `main.tsx` binds the table connection to it from outside React, so Strict Mode's double effects can't double-subscribe, and tests can give each case a fresh `createStore()`.
- The UI talks to the table only through a `TableConnection` (`connection/TableConnection.ts`): `send(action)` takes a `PlayerAction`, returns nothing, and results arrive as messages, a `snapshot` first for every subscriber and `update`s after. `createTableConnection` picks the implementation from `VITE_TABLE_CONNECTION`; `local` (the default) is the only one until phase 7's `RemoteTable`. `LocalTable` runs the reducer. It shuffles with `crypto.getRandomValues` through `createRandomInt`, seats the local player at seat 3 with 100,000 cents (1,000 credits), answers every shuffle request, and sends seat 3's view with the redacted events. It sets no timers, since it only ever seats one player, and a refused action sends nothing. Delivery is on a microtask, so the UI never relies on synchronous results.
- `state/blackjackAtoms.ts`: `bindTableConnection` writes each message's view into `tableViewAtom` (`TableView` from `game/blackjack/view.ts`), the latest the table has sent, and hands the message to the timeline. `displayedViewAtom` is the view as of the timeline's `displayedSeq`, and the HUD and the Navbar's balance (`balanceCentsAtom`) read it, so they never run ahead of the cards. `legalActionsAtom` offers the latest actions only once the display has caught up to the latest seq, and none while a deal is still landing. `BetControl` clamps against `latestBalanceCentsAtom`, since the server checks the real balance. `announcementAtom` holds what just landed, in words, for the HUD's polite live region (`announce.ts`: your seat and the dealer only). `sendIntentAtom` forwards an intent to the bound connection.

### Replay page

In dev, `/?replay` mounts `app/dev/ReplayPanel.tsx` over the table. It plays any scenario variant from `docs/scenarios/` through the same connection binding and timeline, viewed from its lowest seat, with play, step, a step interval, reconnect, restart and a reduced-motion switch. `main.tsx` imports it only under `import.meta.env.DEV`, so it isn't in the production build.

### UI components

`components/ui/` are shadcn-style Radix wrappers (`import * as` allowed here by `oxlint.config.ts`) styled with a neobrutalism theme (https://neobrutalism-components.vercel.app/docs). Forms use react-hook-form + zod. Nothing imports SVGs as components; add `vite-plugin-svgr` when something does.
