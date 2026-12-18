# AGENTS.md

This file provides guidance to coding agents working in this repository.

## Project

AceFace is a browser-based multiplayer casino game, currently a single 3D blackjack table. Next.js 14 (App Router) + React Three Fiber for rendering, Jotai for state, Firebase for auth and Firestore. `docs/ROADMAP.md` is the plan of record (Firebase to Cloudflare, Next to Vite, the state machine, the frontend and model refresh). Implementation plans for individual phases or items go in `docs/plans/`. A plan lands as one PR. Split its buildable work into commit-sized sections under stable headings (`### Commit 1: ...`), each ending with a "Verify" line, and build it with `/work docs/plans/<plan>.md`. Split a plan into separate PRs (`### PR 1: ...`) only when CI/CD needs it, such as a setting that has to be on `main` before the next step can build. Start any step that needs the owner's account (a dashboard or console setting, a login, a manual deploy, creating or deleting a cloud resource, a remote D1 migration) with **You:**, and give the exact console path or `!` command; agents stop at those steps. Once a plan exists, replace that phase's roadmap section with a brief overview, a link to the plan and one checkbox; the detailed steps live in the plan. Check items off as they land. The project was paused partway through, and most gameplay (shoe, wagers, dealing, payouts) isn't built yet.

## Commands

```sh
pnpm install
pnpm dev         # next dev
pnpm build       # next build
pnpm lint        # next lint (eslint-config-next)
pnpm typecheck   # tsc --noEmit, also run by CI on every PR and push to main
pnpm format      # prettier --write over the repo (tailwind + classnames plugins)
```

There is no test runner or test suite yet.

Nothing deploys until the Workers deploy lands in roadmap phase 1. The Firebase Hosting workflow (`.github/workflows/firebase-hosting-merge.yml`) is disabled in GitHub, and there are no more Firebase deploys. Agents never deploy or touch a cloud account: after phase 1, deploys come from Workers Builds when a PR merges, and anything else on Cloudflare or Firebase is a **You:** step. A global hook asks the owner before `cf` deploys, logins and remote commands, the `deploy` script, and any `firebase`, `gcloud` or `wrangler` command.

## Firebase setup

Firebase web config is public by design and lives in `next.config.mjs` `env`, read by `src/firebase/config.ts`. The production Firebase app only accepts connections from production domains, so local dev needs Firebase testing env vars in `.env.development` (gitignored). `NEXT_PUBLIC_FIREBASE_API_KEY` overrides the committed key.

## Architecture

Path alias `@/*` maps to `src/*`.

### Rendering pipeline

`app/page.tsx` renders `game/blackjack/Blackjack.tsx`, which sets up two layers:

- An HTML UI layer (`<ui.Out />`) and the R3F `<Canvas>` (`game/Canvas.tsx`). `ui` is a `tunnel-rat` tunnel exported from `Blackjack.tsx`. Components inside the 3D tree (e.g. `PlayerUI`) render HTML buttons through `<ui.In>`, so 3D and DOM components share the same Jotai Provider and component tree.
- Canvas nesting is `Canvas > TableScene (camera, controls, lighting, Suspense) > BlackjackScene > InstanceProvider > TableMesh + BlackjackGameManager`. `game/common/` holds game-agnostic pieces (cameras, controls, meshes, table scene); `game/blackjack/` holds blackjack-specific pieces.

### Models and card instancing

Source art (purchased CGTrader packs) lives in the private repo `~/Code/aceface-assets`. Only optimized builds belong in this public repo, never the original files. Its `AGENTS.md` has the license rules. The cards in the current GLB come from an Editorial-licensed pack and are being replaced.

All meshes come from one GLB, `public/assets/models/Blackjack.glb` (~13 MB, preloaded). `InstanceProvider` loads it with drei `useGLTF` and wraps nodes in `<Merged>` for instanced rendering, exposing them via context. `MeshInstance name="..."` renders an instance by key.

Card names are a suit letter plus a rank: suits `H S C D`, ranks `2-9 T J Q K A` (e.g. `HA`, `ST`, `DK`), matching `DECK` in `lib/constants.ts`. The GLB nodes are numbered (`H1`..`H13`), and `InstanceProvider` maps them to these names (1 → A, 10 → T, 11-13 → J/Q/K). `Joker` is used as the shoe/card-back placeholder. Adding a mesh to the GLB means updating both the `GLTFResult` type and the instance map.

### Animation and the demand frameloop

The Canvas uses `frameloop="demand"`, so nothing re-renders unless invalidated. `CardMesh` drives position/rotation through `@react-spring/three` and calls `invalidate()` in `useFrame` only while its spring is animating. Any new animated thing must do the same or it will freeze. Known flaw: `Player.tsx` calls `getCardSpring` on every render, which returns a new config object (with a new random rotation), so any re-render restarts a card's deal. `memo` only hides this. Don't build new animation on that pattern; `docs/ROADMAP.md` phase 6 moves motion out of React into `useFrame` and an animation event queue. Card paths (shoe → lift → seat position) are computed in `lib/animations.ts` from `TABLE_HEIGHT` and per-seat offsets in `getHandPositionBySeat` (seats 1-5).

### State (Jotai)

- One explicit store, `atomStore` in `state/userAtoms.ts`, provided by `state/AtomStoreProvider.tsx` in the root layout. Keep the explicit Provider; provider-less mode would share state across Next.js server requests.
- `state/userAtoms.ts`: auth user (fed by `Subscribers` → `onAuthStateChanged`) and wallet. A store subscription on `userUidAtom` opens a Firestore `onSnapshot` on `wallets/{uid}` and swaps out the previous unsubscribe via `replaceWalletUnsubAtom`.
- `state/blackjackAtoms.ts`: `gameAtom` holds the whole game shape (`Game` in `game/blackjack/blackjackTypes.ts`), with derived read-only atoms per section and per seat. It is currently seeded with hardcoded mock data and not synced to Firestore. `HitButton` appends a hardcoded card to seat 3 as a placeholder.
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

`components/ui/` are shadcn-style Radix wrappers styled with a neobrutalism theme (https://neobrutalism-components.vercel.app/docs). Forms use react-hook-form + zod. SVGs import as React components via `@svgr/webpack`.
