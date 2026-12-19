# AGENTS.md

This file provides guidance to coding agents working in this repository.

## Project

AceFace is a browser-based multiplayer casino game, currently a single 3D blackjack table. A Vite + React SPA served from Cloudflare Workers Static Assets, React Three Fiber for rendering, Jotai for state. There is no backend or login yet: everyone plays as a guest. `docs/ROADMAP.md` is the plan of record. It groups work into initiatives, each a numbered run of phases, plus a backlog. The active initiative, Rebuild, runs from Next to Vite through the state machine, the backend and the frontend and model refresh, and "phase N" in these docs means a Rebuild phase. Implementation plans for individual phases or items go in `docs/plans/`, named as the roadmap says. A plan lands as one PR. Split its buildable work into commit-sized sections under stable headings (`### Commit 1: ...`), each ending with a "Verify" line, and build it with `/work docs/plans/<plan>.md`. Split a plan into separate PRs (`### PR 1: ...`) only when CI/CD needs it, such as a setting that has to be on `main` before the next step can build. Start any step that needs the owner's account (a dashboard or console setting, a login, a manual deploy, creating or deleting a cloud resource, a remote D1 migration) with **You:**, and give the exact console path or `!` command; agents stop at those steps. Once a plan exists, replace that phase's roadmap section with a brief overview, a link to the plan and one checkbox; the detailed steps live in the plan. Check items off as they land. A local player can play full rounds against the reducer. Multiplayer, the backend and the new models come in later phases.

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
  - `testing/`: the scenario runner and table helpers for tests.
- `tsconfig.game.json` has no DOM or Node libs and no `@/*`, so the typecheck rejects browser or app imports in `game/`, and `oxlint.config.ts` bans imports from `@/`, `app/` and `worker/` there, plus `Date`, `crypto` and `Math.random`: time and shuffles come from the host. Tests and `testing/` are exempt, and typecheck under `tsconfig.game-test.json`, which adds Node types.
- `worker/`: the Worker entry, a 404 stub until phase 7 adds auth, the API and the table Durable Objects. `cloudflare.config.ts` configures the Worker and serves the app in SPA mode, and typechecks with `tsconfig.worker.json`.
- Tailwind 4 through `@tailwindcss/vite`. The theme is the `@theme` block in `app/styles/globals.css`.

### Rendering pipeline

`app/main.tsx` renders `scene/blackjack/Blackjack.tsx`, which sets up two layers:

- An HTML UI layer (`<ui.Out />`) and the R3F `<Canvas>` (`scene/Canvas.tsx`). `ui` is a `tunnel-rat` tunnel in `scene/ui.ts`. Components inside the 3D tree (e.g. `TableHud`, the loading bar and the asset retry) render HTML through `<ui.In>`, never drei's `Html`, whose separate React root throws under React 19 when it unmounts during a commit, as a Suspense fallback does, so 3D and DOM components share the same Jotai Provider and component tree.
- Canvas nesting is `Canvas > TableScene (camera, controls, lighting, floor, AssetErrorBoundary, Suspense) > BlackjackScene > TableMesh + Stools + InstanceProvider > BlackjackGameManager`. `scene/common/` holds game-agnostic pieces (cameras, controls, meshes, table scene); `scene/blackjack/` holds blackjack-specific pieces.

### Models and card instancing

Source art (purchased CGTrader packs) lives in the private repo `~/Code/aceface-assets`, whose scripts build everything under `public/assets/`. Only those builds belong in this public repo, never the original files. Its `AGENTS.md` has the license rules.

`public/assets/models/Blackjack.glb` (7.5 MB) holds the table and the bar stool, each one mesh with one material and KTX2 maps, compressed with meshopt. `useTableModel` loads it with three's `GLTFLoader` through R3F's `useLoader`, not drei's `useGLTF`, whose three-stdlib loader rejects three's `KTX2Loader`. meshopt keeps each mesh's dequantization in its node's transform, so `TableMesh` and `Stools` render with the node's position, quaternion and scale. The GLB serves only meshes the scene renders: `TABLE_MODEL_MESHES` lists them, and its test checks the GLB against it. `Stools` puts seven stool instances behind the rail's cup holders, and `app/lib/table.ts` holds those and the `BETTING_BOXES` centres, measured off the table.

Cards aren't in the GLB. Each card is a KTX2 file in `public/assets/cards/`, named by its `DECK` name (a suit letter `H S C D` plus a rank `2-9 T J Q K A`, e.g. `HA`, `ST`, `DK`), plus `Back`, stored upside down because three doesn't flip compressed textures. `InstanceProvider` loads them, builds a mesh per card from `RoundedBoxFlat`, and wraps them in `<Merged>` with frustum culling off, since three computes an instanced mesh's bounds once, before any card is dealt. `MeshInstance name="..."` renders an instance by key, typed as a `CardName` or `CARD_BACK`, which today only the shoe uses. If a card or the GLB fails to load, `AssetErrorBoundary` shows a retry that clears suspend-react's cached failure.

One `KTX2Loader` (`scene/common/loaders/ktx2Loader.ts`) serves both, with its transcoder self-hosted at `/decoders/basis/` by `vite-plugin-static-copy`, and it gives every texture it loads the GPU's full anisotropic filtering, which three applies only at a texture's first upload. Tone mapping is Khronos PBR Neutral, so the card art and felt print keep their colours. The table and stools cast shadows onto each other and the floor. Cards cast none for now: a card lying flat on the felt shouldn't show one under a casino's overhead light, though a card in the air may cast one in a later phase.

### Animation and the demand frameloop

The Canvas uses `frameloop="demand"`, so nothing re-renders unless invalidated. `CardMesh` drives position/rotation through `@react-spring/three` and calls `invalidate()` in `useFrame` only while its spring is animating. Any new animated thing must do the same or it will freeze. Known flaw: `Player.tsx` calls `getCardSpring` on every render, which returns a new config object (with a new random rotation), so any re-render restarts a card's deal. `memo` only hides this. Don't build new animation on that pattern; `docs/ROADMAP.md` phase 6 moves motion out of React into `useFrame` and an animation event queue. Card paths (shoe → lift → seat position) are computed in `lib/animations.ts` from `TABLE_HEIGHT` and per-seat offsets in `getHandPositionBySeat` (seats 1-5).

### State (Jotai)

- One explicit store, `atomStore` in `state/store.ts`, provided by `state/AtomStoreProvider.tsx` in `main.tsx`. With SSR gone, the old cross-request reason is moot. Keep the explicit store anyway: `main.tsx` binds the table connection to it from outside React, so Strict Mode's double effects can't double-subscribe, and tests can give each case a fresh `createStore()`.
- The UI talks to the table only through a `TableConnection` (`connection/TableConnection.ts`): `send(action)` takes a `PlayerAction`, returns nothing, and results arrive as messages, a `snapshot` first for every subscriber and `update`s after. `createTableConnection` picks the implementation from `VITE_TABLE_CONNECTION`; `local` (the default) is the only one until phase 7's `RemoteTable`. `LocalTable` runs the reducer. It shuffles with `crypto.getRandomValues` through `createRandomInt`, seats the local player at seat 3 with 100,000 cents (1,000 credits), answers every shuffle request, and sends seat 3's view with the redacted events. It sets no timers, since it only ever seats one player, and a refused action sends nothing. Delivery is on a microtask, so the UI never relies on synchronous results.
- `state/blackjackAtoms.ts`: `bindTableConnection` writes each message's view into `tableViewAtom` (`TableView` from `game/blackjack/view.ts`), with derived read-only atoms for the dealer's cards, each seat's hands and cards, `you`, the legal actions, the last round and `balanceCentsAtom`, null until the first snapshot. The balance lives in table state, and the Navbar reads it through `balanceCentsAtom`. `sendIntentAtom` forwards an intent to the bound connection.
- `Player.tsx` memoizes each card component so existing cards don't re-animate when a new card is added.

### UI components

`components/ui/` are shadcn-style Radix wrappers (`import * as` allowed here by `oxlint.config.ts`) styled with a neobrutalism theme (https://neobrutalism-components.vercel.app/docs). Forms use react-hook-form + zod. Nothing imports SVGs as components; add `vite-plugin-svgr` when something does.
