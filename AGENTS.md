# AGENTS.md

This file provides guidance to coding agents working in this repository.

## Project

Gambaly is a browser-based multiplayer casino game, currently with 3D blackjack and roulette tables. It was called AceFace, and the repo, the Worker and the packages keep the `aceface` name, so use Gambaly in anything a player sees. A Vite + React SPA served from Cloudflare Workers Static Assets, React Three Fiber for rendering, Jotai for state. A visitor becomes a guest on load, behind Turnstile, and lands in a lobby, at `/` and then `/l/<code>`, which lists its own blackjack and roulette tables (`/l/<code>/blackjack`). They play there with a wallet in Postgres. A saved player can host a lobby of their own, with one to four tables. The tables from before the lobbies, `/t/blackjack`, `/t/roulette` and those players made at `/t/<code>`, open only for players who still have money there. A guest can save the account with an email and a password, set from a link sent to the email, and sign in with them on another browser. `VITE_TABLE_CONNECTION=local` plays the reducer in the browser instead, with no sign-in.

Work is tracked in GitHub issues on `cl-ansy/aceface`, and the AceFace project board shows their status. Nothing in the repo records what's done. Work runs in initiatives, and several can be open at once. An initiative is an issue labelled `initiative`, and its numbered phases are its sub-issues, labelled `phase` and titled `<Initiative> <n>: <topic>`. The initiative's body says what order its phases run in. A dependency between issues, across initiatives too, is a GitHub blocked-by link, and which initiative goes first is the board's order. Ideas outside an initiative are issues labelled with their kind, the prefix their branch takes (`feat`, `fix`, `refactor`, `perf`, `chore` or `docs`), plus `stretch` for far-off ones. File issues with the `issue` skill and start an initiative with the `initiative` skill, both in `.claude/skills/`. Rebuild (#10) runs from Next to Vite through the state machine, the models and animation, a new look and the brand, and "phase N" in these docs means a Rebuild phase.

The repo keeps no plan files. Build an issue with `/work <issue link>`, which plans in the session from the issue's body and comments, and builds on a branch with the kind as a folder (`fix/bet-panel-layout`). Its PR says `Closes #<n>`, or `Refs #<n>` when it builds part of the issue. Research worth keeping for later work goes in a comment on the issue it's for. A PR splits only when CI/CD needs it, such as a setting that has to be on `main` before the next step can build. In an issue or a session plan, start any step that needs the owner's account (a dashboard or console setting, a login, a manual deploy, creating or deleting a cloud resource, a migration of a hosted database) with **You:**, and give the exact console path or `!` command; agents stop at those steps.

## Commands

```sh
pnpm install
pnpm dev         # assets:pull, then cf dev (Vite with the Cloudflare plugin)
pnpm db:up       # the local Postgres, with podman: pnpm dev, pnpm test and pnpm verify need it running
pnpm db:migrate:local  # db/migrations/ onto pnpm dev's Postgres database; the README covers .dev.vars
pnpm db:migrate:preview     # the preview database: Workers Builds and the owner run it, never an agent
pnpm db:migrate:production  # production's, the same
pnpm db:reset:preview       # empties the preview database and migrates it again: the owner runs it, never an agent
pnpm assets:pull  # the models, textures and sounds the checkout lacks: run it before pnpm test in a fresh checkout, or after assets.json changes
pnpm build       # assets:pull, then cf build, output in .cloudflare/output/
pnpm preview     # pnpm build, then vite preview
pnpm cf:deploy   # Workers Builds' deploy command: assets:pull, check, the migration, the deploy. Never an agent's to run
pnpm cf:preview  # its preview command, the same
pnpm typecheck   # cf workers types, then tsc -b over the per-folder tsconfigs
pnpm lint        # cf workers types, then oxlint with @cloudflare/oxlint-config and type-aware rules (oxlint.config.ts)
pnpm format      # prettier --write over the repo (tailwind + classnames plugins)
pnpm test        # vitest run over the unit, db and worker projects
pnpm test:sim    # the simulation tests, *.sim.test.ts: about 20 seconds
pnpm check       # format:check, lint, typecheck
pnpm verify      # assets:pull, check, test. CI runs all but format:check, with db/tests/run.sh, test:sim and the build; Workers Builds runs all but the tests, in cf:deploy and cf:preview
```

Tests import from `vitest`. A test's kind is in its file's name, and each kind is a project in `vitest.config.ts` and a job in CI. Put a test at the lowest kind that can catch the bug.

| Kind                                                                            | File name          | Runs in | Project  |
| ------------------------------------------------------------------------------- | ------------------ | ------- | -------- |
| Unit: rules and decisions, with no server                                       | `*.test.ts(x)`     | Node    | `unit`   |
| Database: calls functions or tools and checks a real Postgres                   | `*.db.test.ts`     | Node    | `db`     |
| Worker: goes through the Worker's requests, sockets, Durable Objects or runtime | `*.worker.test.ts` | workerd | `worker` |
| Simulation: plays many seeded random sessions through the real code             | `*.sim.test.ts`    | Node    | `sims`   |

`pnpm exec vitest run --project unit` runs one kind. On a fresh checkout run `pnpm typecheck`, not bare `tsc -b`, since `.cloudflare/types/index.d.ts` is generated and gitignored.

- Unit files share one process's modules and globals, so a test undoes whatever it changes in them, and a file with `vi.mock` calls `vi.resetModules()` in a `vi.hoisted` and in an `afterAll`. A test that clicks or types starts with `// @vitest-environment happy-dom` and uses Testing Library.
- A database test in `worker/` gets a database of its own through the Worker's login. `cloudflare:workers` is a stand-in there (`worker/testing/cloudflareWorkers.ts`), so a test that needs more of it is a Worker test.
- A Worker test calls the Worker with `exports.default.fetch` from `cloudflare:workers`. Keep `@cloudflare/vitest-plugin` on the miniflare version `@cloudflare/vite-plugin` brings (`pnpm why miniflare`), so tests and `pnpm dev` run the same workerd.
- Tests in `worker/` wait with `waitFor` from `worker/testing/`, never `vi.waitFor`, which checks ten times less often.

Simulations take about a minute of CPU time, so only `pnpm test:sim` and CI run them. The reducer's checks that the engine agrees with itself (such as cards conserved, money summing and views matching the projection) and keeps the hole card hidden, and the purse's checks that its chips add up to the money and nothing breaks over a session. Payouts and legal play are the unit tests' and the scenarios' job. Any other slow test is made faster, not moved there. Run `pnpm test:sim` once before committing a change to code a simulation covers (`reducer.sim.test.ts` in each game: `engine/blackjack/` and `engine/roulette/`; `purse.1.sim.test.ts` to `purse.4.sim.test.ts`, a quarter of the sessions of `purseSimulation.ts` each: `purse.ts`, `chipStack.ts`, `layout.ts` and `rack.ts` in `pieces/`, and `timeline/` in both `blackjack/` and `common/`), never to investigate; reproduce a failure in a unit test instead.

Check the app in a browser with the chrome-devtools MCP, which runs headless and closes its own Chrome. A script that has to launch Chrome itself passes `--headless=new --enable-gpu --use-angle=vulkan --mute-audio` (without the GPU flag there's no WebGL2, without Vulkan, headless Chrome on an NVIDIA OpenGL driver drops parts of a table, #279, and without the mute the table's sounds play on the owner's speakers), closes it in a `finally` and runs under `timeout`, or the Chrome outlives the session.

Production serves on `gambaly.com` and `aceface.io` (Workers Custom Domains in `cloudflare.config.ts`) and the Worker's `workers.dev` URL. Deploys come from Workers Builds: a merge to `main` deploys production, and every PR branch gets a Preview URL. Its settings (which run `cf:deploy` and `cf:preview`) live in the Cloudflare dashboard and are copied in the README's Deploys section, so change both together. Agents never deploy or touch a cloud account: anything on Cloudflare outside a merge is a **You:** step. A global hook asks the owner before `cf` deploys, logins and remote commands, the `deploy` script, and any `firebase`, `gcloud` or `wrangler` command.

## Map

The repo is shaped like what `cf init` scaffolds for a Vite + React app, with the `cf` CLI, `@cloudflare/vite-plugin` v2 and a typed `cloudflare.config.ts` instead of Wrangler. The plugin expects the Worker and its config inside the Vite project, so the root stays the app and the Worker, and the one other package is the engine. `pnpm-workspace.yaml` lists the root (`.`) beside `engine`, since `cf build` refuses to run at a workspace root that isn't one of its packages. Don't split the repo further.

- `app/`: the React app, with the path alias `@/*`. `app/main.tsx` is the entry, loaded by the root `index.html`.
  - `navigation/`: the router, opening and leaving tables, and the page they all share. Only `main.tsx` imports the router.
  - `scene/`: the R3F scene and the HUD. `common/` is game-agnostic, and `blackjack/` is the table, in `bar/`, `badges/`, `panels/`, `pieces/` for the cards and chips, and `timeline/` for its motion, which runs on `common/timeline/`. `roulette/` is the roulette table.
  - `admin/`: the page at `/admin`, which only an admin can load.
  - `lobby/`: the lobby's screen, a list of its tables that works with no WebGL. `navigation/`: the address, and what it opens.
  - `state/`: Jotai atoms on one explicit store. `connection/`: `TableConnection`, `RemoteTable`, `LocalTable` and the factory that picks one.
  - `session/` and `account/`: who the player is to the server, and the account's screens.
  - `audio/`: the page's sounds. `soundPlayer.ts` is the only code that touches Web Audio.
  - `components/ui/`: Radix wrappers. `styles/`: the design's tokens. `dev/`: the Dev panel, the style guide and `/?replay`.
  - `lib/`: what the app shares, such as the table's measures (`table.ts`) and the chip values (`chips.ts`), with no scene imports.
- `engine/`: the rules engine, the workspace package `@aceface/engine`. Intents go in, state and events come out, and it says what each viewer may see.
- `apiContract.ts`: the paths, answers, error codes and limits the app and the Worker share. `cloudflare.config.ts` must never import it, or `pnpm dev` won't serve it to the Worker.
- `worker/`: the Worker. It routes `/admin`, `/api/*`, `/lobby/*` and `/table/*`, and keeps auth and money in Postgres. Every change to a wallet is in `money.ts`.
  - `accounts/`: Better Auth, accounts with an email and a password, the emails and players' names.
  - `table/`: a Durable Object per table and the game it hosts, the tables players made and the list of them.
  - `lobby/`: a Durable Object per lobby, which holds a socket for everyone in it, and who goes in which.
- `assets/`: downloads the files `assets.json` lists into the gitignored `public/assets/game/`, for the builds and the unit tests. The README's Game assets section says how a file gets there.
- `db/`: Postgres, where the Worker keeps accounts, money, rounds, the lobbies and the tables players made. `migrations/` has the schema, `queries.sql` the queries, and `db/tests/run.sh` tests both, with podman or on the server in `POSTGRES_ADMIN_URL`. The rest is the local server, the tests' databases and the preview's reset. A change to the schema is a new file in `db/migrations/`, and one that's on `main` is never edited. A database applies the files it lacks in any order across branches, so a new one relies only on those on `main`.
- `docs/rules.md` and `docs/scenarios/` for blackjack's rules, `docs/roulette.md` and `docs/scenarios/roulette/` for roulette's, and `DESIGN.md` for the design.
- Source art lives in the private repo `~/Code/aceface-assets`. Its builds are in the R2 bucket `aceface-assets`, never in git, and `assets.json` lists them, copied by hand from that repo's manifest. Never commit one, or an original file.

## Read before you change

Each folder below has an `AGENTS.md` of its own, with the constraints its code can't show. Open it before you change anything there, or plan a change to it, a search or a one-line edit included. Some tools load it when you read a file in its folder, and none can be counted on to.

| Before you touch                                                                                                     | Read                                     |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `worker/`, `db/migrations/`, `cloudflare.config.ts`, `cloudflare.resources.ts`                                       | `worker/AGENTS.md`                       |
| `worker/accounts/`, a session, an email, a password or a username                                                    | `worker/accounts/AGENTS.md`              |
| `worker/table/`, the table's Durable Object, `/api/lobby`, a table's code or name                                    | `worker/table/AGENTS.md`                 |
| `worker/lobby/`, the lobby's Durable Object, who's placed where, which tables a lobby has                            | `worker/lobby/AGENTS.md`                 |
| `engine/`                                                                                                            | `engine/AGENTS.md`                       |
| `app/scene/`, `assets.json`, `app/lib/table.ts`, the models, cards, the shoe                                         | `app/scene/AGENTS.md`                    |
| `app/scene/blackjack/`: `bar/`, `badges/`, `panels/`, `pieces/`, chips, purses or keys                               | `app/scene/blackjack/AGENTS.md`          |
| `app/scene/common/timeline/`, or anything that moves                                                                 | `app/scene/common/timeline/AGENTS.md`    |
| `blackjack/timeline/`, `layout.ts`, `cardRests.ts`, `rack.ts` or `purse.ts` in `pieces/`, or what moves in blackjack | `app/scene/blackjack/timeline/AGENTS.md` |
| `app/scene/roulette/`, the wheel, the spin or `app/lib/rouletteTable.ts`                                             | `app/scene/roulette/AGENTS.md`           |
| `app/state/`                                                                                                         | `app/state/AGENTS.md`                    |
| `app/connection/`                                                                                                    | `app/connection/AGENTS.md`               |
| `app/session/`, `app/account/`                                                                                       | `app/session/AGENTS.md`                  |
| `app/styles/`, `app/components/ui/`, a token or a restyle                                                            | `app/styles/AGENTS.md`                   |
| `app/dev/`, the replay page                                                                                          | `app/dev/AGENTS.md`                      |

## Rules that hold everywhere

These are the ones that cost the most when broken. Each folder's file has the rest, and the reasons.

### Engine and app

- The engine decides and the game shows. What the server needs, or what a client getting wrong would be a bug, is the engine's: rules, hand math, views and their projection, the host loop and the wire format. How a thing looks, moves or reads is the app's. The engine is what the server will trust, so changes to it land in PRs of their own, never in a UI change, and the app never changes the engine to make itself easier. A name the app newly needs is added to an index on purpose.
- The app and the Worker import the engine only through `@aceface/engine`, `@aceface/engine/blackjack`, `@aceface/engine/blackjack/testing` and `@aceface/engine/roulette`.
- The engine has no DOM, `Date`, `crypto` or `Math.random`. Time and randomness come from the host.
- Tables are stored as `TableState` JSON, so a change to `TableState` has to load what's already stored, or come with a conversion. The fixtures behind `storedTable.test.ts` are never regenerated.

### What a player may see

- `viewFor` and `redactEvent` keep the hole card and the shoe's order off the client. The scene shows neither the hole card nor the result before the reveal.
- A log line never holds a card, the shoe's order, a token or a password.
- Each game's About tab says how it's kept fair, so a change to a game's `viewFor` or `redactEvent`, `shuffleCards`, roulette's draw or `createRandomInt` has to keep its text true.

### Money

- Every change to a wallet is one insert into `ledger`. Never update `wallets` directly.
- Every movement has a `ref` that a retry sends again, so a repeat does nothing.
- A write that depends on something locks first and checks it in a later statement, never in the same one, which can read what was there before the wait. Account writes follow the same rule.
- Every table session, a player's stay at a table, gets a `cashOut`, even of nothing, as the last row a table writes for it.
- At a table, only the table tells a page its wallet. `/api/me` gives the balance for the lobby to show.

### Accounts and sessions

- A guest is made only on a 401 from `/api/me`, never on an error or a timeout, since a new guest's cookie replaces the only key to the old one's wallet.
- An email is saved only by `finishLink`, from a link sent to it, and the password is set after the link, never before. Never link an account to another by an email that isn't confirmed on both sides (#99).
- Signing in and asking for a link answer alike whether or not an account has the email, limits included.
- Anything new that makes a session from a password checks it with `keepSession`.
- `better-auth` is pinned exactly, and a plugin or a version bump that adds a column needs a migration.

### Connection and state

- The UI talks to the table only through a `TableConnection`, and to the lobby through a `LobbyConnection`, and nothing is ever sent again on a new socket.
- Anything new that sends goes through `canSendAtom`.
- An atom that shouldn't outlive a table is put back when the table's left, since going to another one no longer loads the page.
- Go to a table with `switchTableAtom`, never by changing the address, or a seat is left behind with your money in it.
- Ask the table's view, never the displayed one, whether there was a last round.

### Scene and UI

- Meshes and printed art come from the models, never from code or an SVG.
- The Canvas renders on demand. Anything new that moves goes through the timeline or calls `invalidate()` itself, or it freezes.
- HTML inside the 3D tree goes through `<ui.In>`, never drei's `Html`.
- The GLB loads with three's `GLTFLoader` through `useLoader`, not drei's `useGLTF`.
- Sizes and places come from `TABLE`, `cards.ts` and `chipModel.ts`, never a copied number.
- A chunk loaded for part of the table goes through `orLoadFailed` (`app/components/LoadFailed.tsx`). A deploy replaces the files under an open page, and a `lazy` that rejects takes the table down. Each game, the account screens, the table dialogs and the repayment form load this way, and the last three keep the form library out of the main chunk.
- Every sound goes through `soundPlayer.play` (`app/audio/`), and nothing waits on it: one that can't play yet is dropped.
- `DESIGN.md` is the design. Read it before changing how anything in the HUD looks, and use the Tailwind tokens in `app/styles/globals.css`, which has its values.
- Amounts go through `formatAmount`, and the currency is credits.
- Every table action has one key in `SHORTCUTS`, with a hint on its button unless that's an icon.

### Worker

- An error a handler catches goes to `console.error`. Anything else worth a line in Workers Logs is one JSON object through `console.info`.
- The Worker can't import a file `cloudflare.config.ts` imports.
- Renaming `TableObject` or `LobbyObject` needs a migration in `cloudflare.config.ts`'s `exports`.

## Keeping this file short

A PR adds a line here only for a rule an agent would break without being told, and that no type, test or lint already catches. One rule, one line. How a feature works stays in the code, and a constraint for one folder goes in that folder's `AGENTS.md`.
