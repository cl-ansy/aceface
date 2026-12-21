# Backlog plan: the engine as a package

Issue #51.

## Goal

`game/` becomes `engine/`, a workspace package named `@aceface/engine`. Its `exports` map lists what the app may import, so the app can't reach into how the reducer works, and the engine's public surface is one file per game that a change to it shows up in. "Game" also means the product and the scene, while "engine" says what this is: intents in, state and events out, and what each viewer may see.

The `TableGame` contract from #51 waits for the table Durable Object (#46), its first consumer. Moving the package to its own repo waits until the contract and blackjack's rules settle.

Claims are marked **checked** (with what was read or run) or **computed**. Checks ran on 2026-12-21 against `main` at `7fb84d5`.

## Where things stand

- The app imports from 11 engine modules through the `@game/*` alias: `blackjack/{events,hand,intents,project,reducer,rules,state,view}`, `blackjack/testing/{scenarioRunner,tables}`, `cards` and `shoe`. No app file imports a round-stage file (`betting`, `deal`, `peek`, `play`, `dealer`, `settlement`, `round`, `draft`, `rejections`, `shoe` under `blackjack/`) (**checked**, grep over `app/`).
- Every value the app imports is either the host's (`reduce`, `createTable`, `createTableRules`, `shuffleCards`), the view's vocabulary (`HIDDEN_CARD`, `SEAT_NUMBERS`, `DECK`, `HOLE_CARD_INDEX`, `MAX_DECK_COUNT`) or a rule the engine itself runs on (`handValue`, `isTwoCardTwentyOne`, `BLACKJACK_TOTAL`, the payouts, `cutCardPosition`, `CENTS_PER_CREDIT`, which `betting.ts` uses to refuse bets that aren't whole credits) (**checked**, grep over `game/` for each).
- `testing/scenarios.ts` reads `docs/scenarios/` with `node:fs`, through a URL three folders up, which `engine/blackjack/testing/` keeps. `scenarioRunner.ts` and `tables.ts` have no Node imports, and the replay page uses the runner (**checked**).
- `tsconfig.app.json` includes `app` only, and its program pulls in the `game/` files the app imports, as a package's `.ts` files would be (**checked**). `vite.config.ts` resolves with `tsconfigPaths` and lists `game/**` in its test globs. `oxlint.config.ts` scopes its purity rules to `game/**` (**checked**).
- `pnpm-workspace.yaml` exists, for build and permission settings, with no `packages` (**checked**).

## Design

- **Engine decides, game shows.** What the server needs, or what a client getting wrong would be a bug, is the engine's. What says how a thing looks, moves or reads is the app's. By that line nothing in `game/` moves out. Multiplayer 1 (#43) moves the host loop, the wire messages and `createRandomInt` in.
- **One entry per game.** `exports` maps `.` to `index.ts` (cards and shoe), `./blackjack` to `blackjack/index.ts`, and `./blackjack/testing` to `blackjack/testing/index.ts` (the scenario runner and the table helpers, not `scenarios.ts`, which needs Node). Each index names its exports one by one: the functions, constants and types the app uses today. A name the app newly needs is added to the index on purpose. Deep paths such as `@aceface/engine/blackjack/state` fail to resolve in both TypeScript and Vite.
- **The root is a package of the workspace too.** `cf build` refuses to run at a workspace root that isn't one of its packages ("run in the root of a workspace instead of targeting a specific project"), so `pnpm-workspace.yaml` lists `.` beside `engine` (**checked**, `cf build` with and without it).
- **Source, not a build.** The exports point at `.ts` files, which Vite and TypeScript's `bundler` resolution read through pnpm's workspace link. The package declares `zod`, the one dependency it imports.
- **Relative imports are linted out.** `oxlint.config.ts` bans imports from `app/` and `worker/` that are `../` segments then `engine`, so the exports map can't be skipped with `../../engine/...`. A module named `engine` elsewhere in the app, imported as `./engine`, stays allowed.
- **No gates.** The owner is the only one who merges, so CODEOWNERS, a hook or a CI check for mixed PRs would guard nothing. AGENTS.md says it instead: engine changes go in PRs of their own, and the app never changes the engine to make itself easier.

### Commit 1: Move game/ to the @aceface/engine package

- `git mv game engine`. `engine/package.json`: `@aceface/engine`, private, `"type": "module"`, the `exports` map above, `zod` as a dependency. `pnpm-workspace.yaml` lists `.` and `engine` under `packages`, the root `package.json` depends on `"@aceface/engine": "workspace:*"`, and `pnpm install` updates the lockfile.
- `engine/index.ts`, `engine/blackjack/index.ts` and `engine/blackjack/testing/index.ts`, each naming its exports.
- Every `@game/...` import in `app/` becomes `@aceface/engine`, `@aceface/engine/blackjack` or `@aceface/engine/blackjack/testing`, with the `import type` lines kept apart as today.
- `tsconfig.game.json` and `tsconfig.game-test.json` become `tsconfig.engine.json` and `tsconfig.engine-test.json` over `engine/`, and `tsconfig.json` references them. The `@game/*` path goes from `tsconfig.base.json` and `tsconfig.app.json`.
- `vite.config.ts`'s test and simulation globs, and `oxlint.config.ts`'s `game/**` overrides, say `engine/**`. Its message says `engine/`.
- Verify: `pnpm verify` and `pnpm test:sim` pass, and `pnpm build` builds. A scratch import of `@aceface/engine/blackjack/state` in `app/` fails `pnpm typecheck`.

### Commit 2: Lint relative engine imports, and the docs

- `oxlint.config.ts`: `app/**` and `worker/**` ban imports matching `^(\.\./)+engine(/|$)` with "Import the engine through @aceface/engine", and `oxlint.config.test.ts` holds the pattern to the paths it refuses and allows. A later override's `no-restricted-imports` replaces an earlier one's for the same files, so `app/lib/**`'s override lists the engine pattern beside its scene ban.
- AGENTS.md: the Architecture section allows the one workspace package and says why the root stays the Vite app with the Worker. `engine/` replaces `game/` and `@game/*` throughout, with the entries and what goes where (engine decides, game shows). A note under it says engine changes land in PRs of their own and a new export is a deliberate change to an index. The Commands and simulation paragraphs say `engine/`.
- `docs/rules.md`'s paths, and the unbuilt plans' (`phase-7-backend.md`, `phase-10-brand.md`), say `engine/`. Built plans stay as they were written.
- Verify: `pnpm verify` passes. A scratch `import ... from "../../engine/blackjack/state.ts"` in `app/` fails `pnpm lint`. `grep -rn "@game/\|game/" AGENTS.md docs/rules.md docs/plans/phase-7-backend.md docs/plans/phase-10-brand.md app engine *.ts *.json` finds no old path.

## Out of scope

- The `TableGame` contract (#46), and moving `TableConnection` or the timeline onto it.
- The host loop, wire messages and `createRandomInt` (#43).
- Hand totals, the cut card's position or the payouts in the view.
- Moving the scenarios into the package, a build step, publishing, or a repo of its own.
- Declaring `vitest` and `@types/node` in `engine/package.json`. The engine's tests and `testing/scenarios.ts` import them, and they resolve from the root's `node_modules` because the package sits inside the repo. The move to a repo of its own gives the package its own test setup.
- CODEOWNERS, branch protection, a Claude Code hook or a CI check.
