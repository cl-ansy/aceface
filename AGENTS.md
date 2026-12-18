# AGENTS.md

This file provides guidance to coding agents working in this repository.

## Project

AceFace is a browser-based multiplayer casino game, currently a single 3D blackjack table. A Vite + React SPA served from Cloudflare Workers Static Assets, React Three Fiber for rendering, Jotai for state. There is no backend or login yet: everyone plays as a guest. `docs/ROADMAP.md` is the plan of record (Firebase to Cloudflare, Next to Vite, the state machine, the frontend and model refresh). Implementation plans for individual phases or items go in `docs/plans/`. A plan lands as one PR. Split its buildable work into commit-sized sections under stable headings (`### Commit 1: ...`), each ending with a "Verify" line, and build it with `/work docs/plans/<plan>.md`. Split a plan into separate PRs (`### PR 1: ...`) only when CI/CD needs it, such as a setting that has to be on `main` before the next step can build. Start any step that needs the owner's account (a dashboard or console setting, a login, a manual deploy, creating or deleting a cloud resource, a remote D1 migration) with **You:**, and give the exact console path or `!` command; agents stop at those steps. Once a plan exists, replace that phase's roadmap section with a brief overview, a link to the plan and one checkbox; the detailed steps live in the plan. Check items off as they land. The project was paused partway through, and most gameplay (shoe, wagers, dealing, payouts) isn't built yet.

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

Production serves on `aceface.io` (a Workers Custom Domain in `cloudflare.config.ts`) and the Worker's `workers.dev` URL. Deploys come from Workers Builds: a merge to `main` deploys production, and every PR branch gets a Preview URL. Its settings (build `pnpm run verify`, deploy `pnpm exec cf deploy`, preview `pnpm exec cf previews deploy`) live in the Cloudflare dashboard and are copied in the README's Deploys section, so change both together. The Firebase Hosting workflow is gone, and there are no more Firebase deploys. Agents never deploy or touch a cloud account: anything on Cloudflare or Firebase outside a merge is a **You:** step. A global hook asks the owner before `cf` deploys, logins and remote commands, the `deploy` script, and any `firebase`, `gcloud` or `wrangler` command.

## Architecture

- `app/`: the React app. `app/main.tsx` is the entry, loaded by the root `index.html`. Path alias `@/*`.
- `app/scene/`: the R3F scene. `oxlint.config.ts` turns off `react/no-unknown-property` here, since it flags R3F props such as `args`.
- `app/connection/`: the `TableConnection` interface, `LocalTable` and the factory that picks one (see State below).
- `game/`: game logic with no DOM, alias `@game/*`. `tsconfig.game.json` has no DOM libs and no `@/*`, so the typecheck rejects browser or app imports there, and `oxlint.config.ts` bans imports from `@/`, `app/` and `worker/`.
- `worker/`: the Worker entry, a 404 stub until phase 7. `cloudflare.config.ts` configures the Worker and serves the app in SPA mode, and typechecks with `tsconfig.worker.json`.
- Tailwind 4 through `@tailwindcss/vite`. The theme is the `@theme` block in `app/styles/globals.css`.

### Rendering pipeline

`app/main.tsx` renders `scene/blackjack/Blackjack.tsx`, which sets up two layers:

- An HTML UI layer (`<ui.Out />`) and the R3F `<Canvas>` (`scene/Canvas.tsx`). `ui` is a `tunnel-rat` tunnel exported from `Blackjack.tsx`. Components inside the 3D tree (e.g. `PlayerUI`) render HTML buttons through `<ui.In>`, so 3D and DOM components share the same Jotai Provider and component tree.
- Canvas nesting is `Canvas > TableScene (camera, controls, lighting, Suspense) > BlackjackScene > InstanceProvider > TableMesh + BlackjackGameManager`. `scene/common/` holds game-agnostic pieces (cameras, controls, meshes, table scene); `scene/blackjack/` holds blackjack-specific pieces.

### Models and card instancing

Source art (purchased CGTrader packs) lives in the private repo `~/Code/aceface-assets`. Only optimized builds belong in this public repo, never the original files. Its `AGENTS.md` has the license rules. The cards in the current GLB come from an Editorial-licensed pack and are being replaced.

All meshes come from one GLB, `public/assets/models/Blackjack.glb` (~13 MB, preloaded). `InstanceProvider` loads it with drei `useGLTF` and wraps nodes in `<Merged>` for instanced rendering, exposing them via context. `MeshInstance name="..."` renders an instance by key.

Card names are a suit letter plus a rank: suits `H S C D`, ranks `2-9 T J Q K A` (e.g. `HA`, `ST`, `DK`), matching `DECK` in `game/cards.ts`. The GLB nodes are numbered (`H1`..`H13`), and `InstanceProvider` maps them to these names (1 → A, 10 → T, 11-13 → J/Q/K). `Joker` is used as the shoe/card-back placeholder. Adding a mesh to the GLB means adding it to the instance map, where `meshNode` throws if the GLB has no mesh by that name.

### Animation and the demand frameloop

The Canvas uses `frameloop="demand"`, so nothing re-renders unless invalidated. `CardMesh` drives position/rotation through `@react-spring/three` and calls `invalidate()` in `useFrame` only while its spring is animating. Any new animated thing must do the same or it will freeze. Known flaw: `Player.tsx` calls `getCardSpring` on every render, which returns a new config object (with a new random rotation), so any re-render restarts a card's deal. `memo` only hides this. Don't build new animation on that pattern; `docs/ROADMAP.md` phase 6 moves motion out of React into `useFrame` and an animation event queue. Card paths (shoe → lift → seat position) are computed in `lib/animations.ts` from `TABLE_HEIGHT` and per-seat offsets in `getHandPositionBySeat` (seats 1-5).

### State (Jotai)

- One explicit store, `atomStore` in `state/store.ts`, provided by `state/AtomStoreProvider.tsx` in `main.tsx`. With SSR gone, the old cross-request reason is moot. Keep the explicit store anyway: `main.tsx` binds the table connection to it from outside React, so Strict Mode's double effects can't double-subscribe, and tests can give each case a fresh `createStore()`.
- `state/wallet.ts`: `balanceAtom`, in memory, starting at `STARTING_BALANCE` (1000, what the old `createUserWallet` granted). Nothing spends it until phase 4.
- The UI talks to the table only through a `TableConnection` (`connection/TableConnection.ts`): `send(intent)` returns nothing, and results arrive as messages, a `snapshot` first for every subscriber and `update`s after. `createTableConnection` picks the implementation from `VITE_TABLE_CONNECTION`; `local` (the default) is the only one until phase 7's `RemoteTable`. `LocalTable` holds the mock view and delivers on a microtask, so the UI never relies on synchronous results. Hit appends `S3` to seat 3 and Stand does nothing, as placeholders until phase 4's reducer.
- `state/blackjackAtoms.ts`: `bindTableConnection` writes each message's view into `tableViewAtom` (`TableView`, today's `Game` shape in `game/protocol.ts`), with derived read-only atoms per section and per seat, null until the first snapshot. `sendIntentAtom` forwards an intent to the bound connection.
- `Hand` is an object keyed by card index (`{0: "HA", 1: "HQ"}`), not an array, because Firestore didn't preserve array order. The new `game/` code goes back to `readonly CardName[]` (roadmap phase 4), so don't build on the object shape. The mock `dealer.hand` is still an array.
- `Player.tsx` memoizes each card component so existing cards don't re-animate when a new card is added.

### Backend: the `aceface.firebase` repo

The backend is being moved off Firebase, as of December 2026. The roadmap moves it to Cloudflare: D1 for storage and one Durable Object per table as the dealer, which shuffles and runs the game. Until that lands, treat everything below as the old setup and don't build new features on Firebase.

Firestore rules, indexes and Cloud Functions live in a separate repo, `~/Code/aceface.firebase`. It's read-only reference now: don't deploy from it.

- `functions/src/index.ts` exports one function, `createUserWallet`: an auth `onCreate` trigger that writes `wallets/{uid}` with a balance of 1000. `callables.ts` also has a `createUser` callable, but `index.ts` doesn't export it, so a deploy from this source leaves it out.
- `firestore/SCHEMA.md` is the current data model and matches this repo's `Game` type: a denormalized `games/{gameUid}` doc (rules, shoe summary, current round, seats 1-5, dealer) plus `rounds`, `hands`, `shoes` and `wallets/{userUid}` collections.
- The dealer and game flow are designed but not implemented. `SCHEMA.md` has the trigger tables, and `firestore/StateDiagram.drawio.xml` has the full state machine (join/leave, wager countdown, deal order, yield (which looks like the insurance window on an Ace upcard), hit/stand/split/double, dealer reveal, payout).

The user's Obsidian vault folder `~/Documents/Personal/Blackjack/` is a scratchpad, not a source of truth. Its `Ideas.md` has a few product intentions: minimum $1 balance, display names only on hover, and a game manager that owns hands and passes actions down as callbacks.

### UI components

`components/ui/` are shadcn-style Radix wrappers (`import * as` allowed here by `oxlint.config.ts`) styled with a neobrutalism theme (https://neobrutalism-components.vercel.app/docs). Forms use react-hook-form + zod. Nothing imports SVGs as components; add `vite-plugin-svgr` when something does.
