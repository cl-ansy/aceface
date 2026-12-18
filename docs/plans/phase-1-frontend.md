# Phase 1 plan: frontend on Vite and Workers, no backend

## Goal

The table runs as a Vite + React SPA served from Cloudflare Workers Static Assets, with no Next, no Firebase and no login. It's set up the way Cloudflare sets up new projects today: `cf`, `cloudflare.config.ts` and the Cloudflare Vite plugin 2.x. Lint, format, typecheck and tests each run as their own tool with their own config. The UI talks to the table only through a `TableConnection`, and `LocalTable` is the only implementation, with today's mock behavior. Production deploys from `main` and every branch gets a preview URL. CI runs format, lint and type checks, tests and the build.

Every claim is marked **checked** (with what was read or run) or **unchecked**. Checks ran on 2026-12-18 in scratch copies under `$TMPDIR` with Node 26.15.0 and npm, because pnpm couldn't open its store lock inside the sandbox. The main check converted a copy of this repo end to end: the `src/` move, `cf init .`, Tailwind 4, then `vp migrate`. On that copy I ran `tsc -b`, `cf build`, `cf deploy --dry-run`, `vp lint` and `vp test`. Commit 4 later dropped Vite+ for the standalone tools (see Decisions); claims checked through `vp` are marked as such. `cf build` and `vp test` bind local ports, so they ran outside the sandbox. `cf dev` and `vite preview` were never run.

## Out of scope

- The reducer, game state, redaction, `CardName` and the `Hand` array change. Phase 4.
- React 19, R3F v9, drei v10, and removing react-spring. Phase 6.
- Camera, controls, lighting and the debug `Ground` grid. Phase 5.
- `RemoteTable`, auth, D1, Durable Objects and Workers-runtime tests. Phase 7.
- Deleting the Firebase project, its keys and the Actions secret. Phase 2.
- A client router.

## Steps

One PR, eight commits, each passing its own "Verify" line. Commit 1 still runs on Next and nothing deploys from it: there are no more Firebase deploys, and phase 0 already removed `firebase-tools` and the `deploy` script. Commit 2's first deploy runs by hand from the PR branch, which is safe because the new `workers.dev` site has no users yet. Connect Workers Builds (commit 3) once that Worker exists, so the rest of the PR gets preview builds and the merge is the first production build. None of this needs a second PR. Commits 4 to 6 only depend on commit 2, though 5 is simpler after 4. Each commit updates the `AGENTS.md` sections it invalidates. The roadmap has one box for the whole phase, checked in commit 7.

### Commit 1: Guest play, Firebase out of the app code

- Delete `src/firebase/` (all five files), `src/components/AuthDialog.tsx`, `AuthDropdownMenu.tsx`, `UserAvatar.tsx`, `forms/LoginForm.tsx` and `forms/RegisterForm.tsx`. The two forms only exist for the auth dialog. Keep `components/ui/` and its deps (`react-hook-form`, `zod`) because `ui/Form.tsx` uses them.
- Move `atomStore` from `src/state/userAtoms.ts` into a new `src/state/store.ts`. Replace the rest of `userAtoms.ts` with `src/state/wallet.ts`, holding `balanceAtom = atom(STARTING_BALANCE)` with `STARTING_BALANCE = 1000`, the same number `createUserWallet` grants (read in `aceface.firebase/functions`). The wallet subscription and `replaceWalletUnsubAtom` go.
- `src/state/AtomStoreProvider.tsx` drops `<Subscribers />`. `src/components/Navbar.tsx` drops the auth UI and always shows the balance badge.
- `next.config.mjs` loses the Firebase `env` block. `package.json` loses `firebase`. `firebase.json` and `.firebaserc` go in commit 2 with the rest of the hosting files.
- Verify: `pnpm typecheck`, `pnpm dev` shows the table, the badge reads 1000, and no Log in button.

### Commit 2: Vite, `cf init` and the new layout

This one is big because a half-migrated app doesn't build. Do the moves as their own commit (`git mv` only) before the edits so rename detection and blame survive. Then get a plain Vite build working, then run `cf init .` on it.

- **Moves.** `git mv src app`, then `git mv app/game app/scene` (see Decisions). Delete `app/app/` (`layout.tsx`, `page.tsx`, and `404.tsx`, which is a Pages Router name the App Router never used). Move `SUITS`, `RANKS`, `DECK` and `Card` from `app/lib/constants.ts` to `game/cards.ts`. Nothing imports them today except a commented line in `Hit.tsx` (**checked**, grep).
- **Entry.** New `index.html` at the root carries what `layout.tsx` did: `lang="en"` and `class="color-main bg-bg"` on `<html>`, the title, the description meta, `<link rel="icon" href="/favicon.ico">`, and `<meta name="viewport" content="width=device-width, initial-scale=1">` with no `maximum-scale` or `user-scalable`. New `app/main.tsx` imports `@fontsource-variable/inter` and `globals.css`, then renders `<StrictMode>` around `AtomStoreProvider`, `Navbar` and `<main className="h-screen"><Blackjack /></main>`. Next's App Router turns Strict Mode on by default since 13.5.1 (**checked**, nextjs.org `reactStrictMode` page), so adding it keeps today's behavior.
- **Next leftovers.** `Navbar.tsx` swaps `next/link` for `<a href="/">`. Remove the `"use client"` lines from the 14 files that still have one after commit 1 (**checked**, grep finds 17 today, three of them in files commit 1 deletes). Delete `next.config.mjs`, `env.d.ts` (empty), `.eslintrc.json`, `public/next.svg` and `public/vercel.svg`.
- **Tailwind 4.** Run `npx @tailwindcss/upgrade` while Tailwind 3 and the PostCSS config are still installed. It moves the theme from `tailwind.config.ts` into an `@theme` block in `globals.css`, rewrites the renamed utilities in eight `components/ui` files, and adds a compatibility rule for v4's `currentcolor` border default (**checked**, scratch). It writes an `@tailwindcss/postcss` config, so replace that with the `@tailwindcss/vite` plugin and delete `postcss.config.js`, `tailwind.config.ts` and `autoprefixer`. Add `--font-sans: "Inter Variable", ...` to `@theme`. Bump `tailwind-merge` to 3, since v2 is the Tailwind 3 line (**checked**, its README).
- **Vite.** `vite.config.ts` with `react()` and `tailwindcss()`, plus `resolve: { tsconfigPaths: true }` for the `@/` and `@game/` aliases (**checked**, Vite docs and a scratch build). `package.json` gets `"type": "module"`, loses `next`, `eslint-config-next`, `@svgr/webpack`, `sass` and `wrangler`, and gains `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` and `@fontsource-variable/inter` at current majors. Bump `typescript` to `^7` and `@types/node` to `^26` to match `.nvmrc`.
- **`cf init .`.** Commit first, then run it. On the scratch copy it added `@cloudflare/vite-plugin` 2.2 and `cloudflare()` to `vite.config.ts`, a `deploy: cf deploy` script, `.gitignore` entries, and a `cloudflare.config.ts` with the Worker name, a compatibility date, observability, and `assets.notFoundHandling: "single-page-application"` (**checked**). Add `cf` as a dev dependency if it isn't already, because the config imports `cf/config` (**checked**, docs). Add `.cloudflare/` to `.gitignore` yourself, since `cf init` doesn't (**checked**, docs and scratch).
- **Worker.** Add `worker/index.ts`, a stub `fetch` returning 404 with `satisfies ExportedHandler`, and point the config at it with `import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" }` inside `defineConfig`. Set `previewUrls: true` so Previews get a `workers.dev` URL (the option exists, **checked** in the config explorer; that it maps to Wrangler's `preview_urls` is **unchecked**). Build output lands in `.cloudflare/output/v1/workers/default/`, with the client in `assets/` and the Worker in `bundle/` (**checked**, `cf build`).
- **TypeScript.** `tsconfig.json` becomes references only. `tsconfig.base.json` holds `strict`, `module: "preserve"`, `moduleResolution: "bundler"`, `isolatedModules`, `allowImportingTsExtensions`, `noEmit`, `skipLibCheck` and `paths` for `@game/*`, which matches what `cf init` generates for a new Worker (**checked**). `tsconfig.app.json` adds DOM libs, `react-jsx`, `vite/client` and `@/*` → `app/*`. `tsconfig.game.json` has no DOM and no `@/*`. `tsconfig.worker.json` has no DOM and lists `.cloudflare/types/index.d.ts` under `files`. Listing it under `include` left `ExportedHandler` unresolved (**checked**, both ways). `tsconfig.node.json` covers `vite.config.ts` and `cloudflare.config.ts`. A `window` reference in `game/` fails the typecheck (**checked**).
- **Types.** `cf workers types` writes `.cloudflare/types/index.d.ts`, and the plugin regenerates it on `cf dev` and `cf build` (**checked**, docs and scratch). It's gitignored, so anything that typechecks runs `cf workers types` first. That includes `lint`, since Oxlint's type-aware pass reads `tsconfig.worker.json` and fails when the file is missing; the first CI run failed that way because `verify` runs `lint` before `typecheck`.
- **Scripts.** `dev: cf dev`, `build: cf build`, `deploy: cf deploy`, `preview: cf build && vite preview`, and `typecheck: cf workers types && tsc -b`. A `verify` script runs `typecheck` for now. Commits 4 and 5 extend it, and both CI and Workers Builds call it.
- **Firebase hosting.** Delete `firebase.json`, `.firebaserc` and `.github/workflows/firebase-hosting-merge.yml`.
- **CI.** `.github/workflows/ci.yml` runs `pnpm run verify` and `pnpm run build`.
- **You: first deploy.** From the worktree, run `! pnpm exec cf auth login`, then `! pnpm run deploy`, which creates the `aceface` Worker on `workers.dev`. Agents don't run either; the cloud guard hook would ask you first anyway. `cf` keeps its own login, separate from Wrangler's (**checked**, docs).
- Verify: `pnpm dev` and `pnpm preview` show the table, the H button still adds a card, and a reload on `/anything` serves the app. **Checked** in scratch: TypeScript 7.1.2 `tsc` passes with no errors before commit 4's stricter flags, `cf build` succeeds (1.14 MB JS, 320 KB gzipped, with a chunk-size warning), and `cf deploy --dry-run` reads 14 asset files and the Worker bundle. **Unchecked**: the dev server, HMR with R3F, the GLB loading in dev, and the Tailwind 4 output by eye.

### Commit 3: Workers Builds, production and previews

- **You:** in the Cloudflare dashboard (Workers & Pages, `aceface`, Settings, Build), connect `cl-ansy/aceface` to the `aceface` Worker. Production branch `main`, preview builds on. Build command `pnpm run verify`, deploy command `pnpm exec cf deploy`, Preview command `pnpm exec cf previews deploy`. The defaults are Wrangler's, so all three need setting (**checked**, Workers Builds configuration docs; `cf previews deploy` needs `cf` 1.0 or later). Each `cf` command builds the project itself, so the build command only runs checks. `cf previews deploy` builds with `isPreview` set, and `cf deploy` refuses preview build output, which is why the build isn't shared between them (**checked**, `cf` docs).
- A red `verify` fails the build, so a broken `main` doesn't deploy.
- **You:** turn on branch protection for `main` in the GitHub repo settings, requiring the CI check, so PRs can't merge red.
- Repo changes are docs only. Update the README "Deploys" section and the deploy notes in `AGENTS.md`, including the dashboard settings above, since they don't live in the repo.
- Verify: the PR's next push gets a preview URL comment, and merging the PR deploys production.

### Commit 3b: `aceface.io` on the Worker

`aceface.io` is a Cloudflare zone with two records for Firebase Hosting: an `A` record to `199.36.158.100` (DNS only) and a `hosting-site=aceface-49d4b` `TXT` record. Phase 2 deletes that site, so the domain moves to the Worker in this PR.

- `cloudflare.config.ts` gets `domains: ["aceface.io"]`, a Workers Custom Domain serving production only. Setting `domains` turns the `workers.dev` default off, so `workersDev: true` keeps it, and `previewUrls` depends on it (**checked**, `cf/config` types). Domain settings apply on `cf deploy`, and Preview uploads leave them alone (**checked**, same).
- **You:** before merging, in the Cloudflare dashboard (`aceface.io`, DNS, Records), delete both records: the `A` record for `aceface.io` (`199.36.158.100`) and the `hosting-site` `TXT` record. Cloudflare creates the Custom Domain's own DNS record and certificate when it attaches, so no new records are needed (**checked**, Custom Domains docs). The docs say a Custom Domain can't go on a hostname with a `CNAME` record and don't say whether an `A` record blocks it (**checked**), but the `A` record has to go either way, since it routes the name to Firebase. The `TXT` record doesn't conflict, but nothing reads it once the `A` record is gone. There's no `www` record, so `www.aceface.io` doesn't resolve today either. The site is down from the delete until that deploy finishes.
- Verify: after the merge, `aceface.io` serves the app, and the Custom Domain shows under the Worker's Settings, Domains & Routes.

### Commit 4: Type-aware lint, stricter types, format check

- Lint with standalone Oxlint, `tsrs` (its type-aware backend) and `@cloudflare/oxlint-config`, set up in a root `oxlint.config.ts` the way the preset's README shows for standalone use (**checked**, README). `options: { typeAware: true, typeCheck: false }`: the type-aware rules run, and `tsc -b` stays the typecheck. `tsrs` only ships as a release candidate (`7.1.0-rc.5` is its `latest` tag, **checked**, npm).
- Overrides: `react/no-unknown-property` off for `app/scene/**` (it flags R3F props such as `args` and `castShadow`), `import/no-namespace` off for `app/components/ui/**` (the Radix wrapper pattern, which phase 8 reworks) and `cloudflare.config.ts`, and `no-restricted-imports` for `game/**` with the patterns `@/**`, `**/app/**` and `**/worker/**`. A test file in `game/` importing from `@/`, `../app/` and `../worker/` got all three flagged (**checked**). `@/*` alone misses `@/state/store`, since `*` stops at `/` (**checked**).
- Add `noUncheckedIndexedAccess` and `verbatimModuleSyntax` to `tsconfig.base.json`. The first flags the card lookup in `Player.tsx` and the position reads in `RoundedBoxFlat.ts`, the second needs `import type` in about ten places (**checked**). `oxlint --fix` rewrites those.
- Fix what's left by hand, including the type-aware hits: two unhandled promises and an effect with no dependency array in `TableControls.tsx`, `any` props, the `{}`-cast form contexts, and the GLTF cast in `InstanceProvider.tsx`, which becomes a per-node `isMesh` check that throws on a missing mesh. Dead debug code the linter flags goes: `Helpers` in `Canvas.tsx` (and with it `r3f-perf`), the unused lights, `FloorMesh.tsx`, and the unused `jotai-optics` and `optics-ts`. The preset's taste rules (`curly`, generic `array-type`, type import style) stay on; they had a handful of hits, all autofixed.
- Prettier stays the formatter, with its existing config and plugins. `pnpm-lock.yaml` goes in `.prettierignore`, and the docs that already failed `prettier --check` on `main` get formatted once.
- Scripts: `lint: cf workers types && oxlint .`, `format: prettier . --write`, `format:check: prettier . --check`, and `verify` runs `format:check`, `lint` and `typecheck`. `tsc -b` writes `.tsbuildinfo` files, so that `.gitignore` line stays (**checked**).

### Commit 5: Tests

- Standalone Vitest 5 (5.1.2 peers on `vite ^6.4.0 || ^7.0.0 || ^8.0.0`, **checked**, npm). A `test` block in `vite.config.ts` with `include: ["game/**/*.test.ts", "app/**/*.test.{ts,tsx}"]`, and tests import from `vitest`. Skip the Cloudflare plugin under Vitest with `process.env.VITEST ? null : cloudflare()`, because the plugin otherwise starts its dev server and binds ports for unit tests that never touch the Worker (**checked** through `vp test` in scratch: the run failed in the sandbox with the plugin and passed without it).
- First test: `game/cards.test.ts`, `DECK` holds 52 distinct cards. Script `test: vitest run`, and `verify` runs it last.

### Commit 6: `TableConnection` and `LocalTable`

- `game/protocol.ts` holds the phase 1 placeholder types below. `TableView` is today's `Game` type, moved from `app/scene/blackjack/blackjackTypes.ts` along with its parts.
- `app/connection/TableConnection.ts` (the interface), `LocalTable.ts`, `createTableConnection.ts` (reads `import.meta.env.VITE_TABLE_CONNECTION`, defaults to `local`, throws on anything else in phase 1), and `app/vite-env.d.ts` typing that variable.
- `app/state/blackjackAtoms.ts`: `gameAtom` becomes `tableViewAtom`, written by a `bindTableConnection(store, connection)` that `main.tsx` calls once before rendering, outside React so Strict Mode's double effects don't double-subscribe. The per-seat atoms read from it. A `sendIntentAtom` holds the send. Jotai 3 is out and accepts React 18 (**checked**, npm peer deps). This commit rewrites the atoms anyway, so read its changelog and move to it here unless something breaks (**unchecked** what changed).
- `Hit.tsx` sends `{ type: "hit" }`, and `LocalTable` appends `S3` to seat 3, which is today's behavior. `Stand.tsx` sends `{ type: "stand" }`, a no-op as today.
- Tests: the first message is a snapshot, a hit produces an update with the extra card, delivery is async, unsubscribe stops delivery, and the factory picks `local` by default and throws on an unknown value (`vi.stubEnv`).

### Commit 7: Docs sweep

Rewrite `AGENTS.md` Commands and Architecture for `app/`, `app/scene/`, `game/`, `worker/`, the connection, the `cf` commands and the lint, format and test scripts, delete its Firebase setup section, and check off the phase 1 box in the roadmap.

## `TableConnection`

```ts
// game/protocol.ts: placeholders until phase 4 defines real ones
export type TableView = Game; // today's mock shape
export type TableIntent = { type: "hit" } | { type: "stand" };
export type TableEvent = never;

// app/connection/TableConnection.ts
export type TableMessage =
  | { kind: "snapshot"; view: TableView }
  | { kind: "update"; view: TableView; events: readonly TableEvent[] };

export interface TableConnection {
  send(intent: TableIntent): void;
  subscribe(listener: (message: TableMessage) => void): () => void;
  close(): void;
}
```

- **Snapshot first.** Every new subscriber gets a `snapshot`, and phase 7's `RemoteTable` sends another after a reconnect. Phase 6 places snapshot cards at rest and animates `update` events, so the split is already in the type.
- **`send` returns nothing.** Results arrive as messages. A WebSocket can't answer synchronously, so `LocalTable` delivers on a microtask and the UI never learns to expect otherwise.
- **Intents carry no actor.** The host adds it. `LocalTable` uses its local seat, and the Worker uses the session, which is where the roadmap puts actor validation.
- **The view is already for this viewer.** In phase 4, `LocalTable` runs `reduce(state, intent)`, then passes the state and events through the redaction functions before emitting. The shuffle, the `setTimeout` on `nextDeadline` and the reducer all stay inside `LocalTable`, so none of them touch this interface.
- **`TableEvent = never`** so nothing builds on an event shape before phase 4 picks one.
- **No connection status yet.** Nothing in phase 1 would show it. Phase 7 can add a `status` field without breaking callers.

## Scope mapping

The roadmap now has one box for phase 1. This maps the scope it summarizes to commits.

| Scope item                                                                 | Commit                                                                                         |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Next to Vite with the Cloudflare Vite plugin, via `cf init`                | 2                                                                                              |
| Move `src/` to `app/`, point `@/*` at it                                   | 2                                                                                              |
| `@svgr/webpack`                                                            | 2 (dropped, see Decisions)                                                                     |
| Remove the `"use client"` directives                                       | 2                                                                                              |
| Drop the zoom lock in `index.html`                                         | 2                                                                                              |
| Shared `tsconfig.base.json` with `noUncheckedIndexedAccess`                | 2 (base), 4 (flag)                                                                             |
| Type-aware lint in CI                                                      | 4                                                                                              |
| Tests in CI                                                                | 5                                                                                              |
| `TableConnection`, `LocalTable` with today's mock behavior, env var choice | 6                                                                                              |
| Guest play, remove Firebase entirely                                       | 1 (SDK, auth, wallet), 2 (hosting config, workflow). `firebase-tools` already went in phase 0. |
| Serve from Workers Static Assets                                           | 2                                                                                              |
| Workers Builds with the `cf` commands, production and previews             | 3                                                                                              |

## Decisions

- **Start on `cf`, `cloudflare.config.ts` and plugin 2.x.** Cloudflare's changelog says to use `cf` for new projects, and the React guide sets up an existing Vite app with `cf init .` (**checked**, both). Plugin 2.x refuses to build when only a `wrangler.jsonc` exists (**checked**, scratch), and it doesn't depend on Wrangler (**checked**, `cf` docs), so this repo drops Wrangler entirely.
- **Standalone tools, not Vite+.** Cloudflare's `cf init` scaffold uses Vite+, which wraps Vite with one `vp` CLI for lint, format, typecheck and tests (**checked**, a fresh `cf init` in scratch). This repo tried it in commit 4 and backed it out: it swaps `vite` for its own core package, keeps `vite-plus`, the alias and the Vitest override in lockstep, adds `minimumReleaseAgeExclude` entries that bypass pnpm's release-age policy, and installs a pre-commit hook by setting `core.hooksPath` (**checked**, `vp migrate` 1.11.1 on the branch). The owner would rather control each tool's config and checks directly.
  - Lint: Oxlint, not ESLint. typescript-eslint 8.76 declares `typescript >=4.8.4 <6.1.0` (**checked**, npm), so ESLint would mean pinning TypeScript to 6.0. Oxlint's type-aware rules run on `tsrs`, a Rust port of the TypeScript 7 compiler. `@cloudflare/oxlint-config` turns on `no-floating-promises`, `no-misused-promises`, `no-explicit-any` and the five `no-unsafe-*` rules, plus `no-unsafe-type-assertion` and `switch-exhaustiveness-check` (**checked**, read the preset, and the run found real hits for several). React hooks rules come through the `react` plugin, including `exhaustive-deps` (**checked**, read the nkzw preset it extends).
  - Typecheck: `tsc -b` over the per-folder tsconfigs, as in commit 2.
  - Format: Prettier with its existing plugins, including `prettier-plugin-classnames`, which Oxfmt can't replace (**checked**, `vp migrate` warnings).
  - Tests: Vitest 5 on its own. The phase 1 tests need only the Node environment. A React component test would need jsdom or browser mode (**unchecked**, not run).
- **Rename `app/game/` to `app/scene/`.** Root `game/` is the pure reducer. Leaving the R3F folder at `app/game/` puts `@/game/...` and `@game/...` one character apart with different meanings. Every import line changes in this move anyway.
- **Drop svgr and Sass instead of porting them.** No file imports an `.svg` or a `.scss` (**checked**, grep). Add `vite-plugin-svgr` when something does.
- **Tailwind 4 in commit 2, not later.** The v3 PostCSS config would need rewriting for `"type": "module"` anyway (**checked**, it fails as CommonJS). The upgrade tool did the migration on this codebase, and v4's Vite plugin replaces PostCSS and autoprefixer (**checked**). Phase 8 redesigns the UI on top of it.
- **`@fontsource-variable/inter` replaces `next/font`.** It self-hosts, as `next/font` did. All subsets ship in the build, but `unicode-range` means a browser only fetches the ones it renders (**checked**, scratch build output).
- **Keep the explicit Jotai store and Provider, for different reasons.** With SSR gone, the cross-request concern in `layout.tsx` and `AGENTS.md` is moot (**checked**, Jotai Provider docs: provider-less mode uses one default store). The store stays because `bindTableConnection` writes to it from outside React, and tests can give each case a fresh `createStore()`. Rewrite the comment and the `AGENTS.md` note.
- **tunnel-rat needs nothing.** It's a zustand-based portal with no Next coupling (**checked**, npm deps, and the converted copy built).
- **Balance is an in-memory atom.** `wallet.ts` starts at 1000 and nothing spends it until phase 4, which decides whether it moves into `LocalTable`'s state. No `localStorage` until there's something to lose.
- **Deploy with Workers Builds, not GitHub Actions.** No Cloudflare API token goes into GitHub secrets, which fits phase 2 deleting the Firebase service-account secret. Builds reads `packageManager` and `.nvmrc`, and posts the preview URL on the PR (**checked**, Workers Builds docs). The cost is that build settings live in the dashboard, so commit 3 writes them into the README.
- **Worker Previews for branch testing.** Cloudflare recommends Previews over Version URLs and named environments for branch testing, and each Preview gets its own Durable Object namespace, which phase 7's tables want (**checked**, Previews and Compare workflows docs). Preview-specific settings branch on `isPreview` in `cloudflare.config.ts`. Phase 1 needs none. `workers.dev` preview URLs send `X-Robots-Tag: noindex` (**checked**, docs).
- **A stub Worker in phase 1.** An assets-only Worker would work, but the stub means the Worker build, its tsconfig and its generated types exist before phase 7 adds routes. With SPA mode and a compatibility date after 2025-04-01, navigations never invoke it (**checked**, SPA routing docs). Phase 7 can route `/api/*` to it with `runWorkerFirst` (the option exists, **checked**, config explorer).

## Pins and old majors

The earlier draft of this plan pinned plugin `~1.72`, Wrangler `^4.175`, TypeScript `~5.9` and Vitest `~4.1`, and kept ESLint 9 and Tailwind 3. Each of those traced back to the Wrangler-era toolchain. None survive.

| Was                                                                  | Now                                                     | Why it's gone                                                                                                                                                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@cloudflare/vite-plugin ~1.72`, `wrangler ^4.175`, `wrangler.jsonc` | Plugin 2.x, `cf`, `cloudflare.config.ts`, no Wrangler   | Cloudflare's current path (see Decisions)                                                                                                                                             |
| `typescript ~5.9`                                                    | `typescript ^7`                                         | The cap came from typescript-eslint, which supports `<6.1.0` (**checked**, npm peer deps). Oxlint lints through `tsrs`, and `cf init` itself writes `typescript ^7` (**checked**)     |
| `vitest ~4.1`                                                        | Vitest 5                                                | The cap came from `@cloudflare/vitest-pool-workers`, which is deprecated and renamed to `@cloudflare/vitest-plugin`, and that peers on `vitest ^4.1.0 \|\| ^5.0.0` (**checked**, npm) |
| `eslint ^9`, typescript-eslint                                       | Oxlint with `tsrs`                                      | Replaced, see Decisions                                                                                                                                                               |
| Tailwind 3 with PostCSS, `tailwind-merge` 2                          | Tailwind 4 with `@tailwindcss/vite`, `tailwind-merge` 3 | See Decisions                                                                                                                                                                         |
| `@types/node ^20`                                                    | `^26`                                                   | Matches `.nvmrc`                                                                                                                                                                      |

What's left:

- **`tsrs` is a release candidate.** Oxlint's type-aware backend has no stable release yet (**checked**, npm). Move to a stable `tsrs` once one ships.
- **Baseline packages phase 1 doesn't touch.** React 18, R3F 8, drei 9, react-spring 9 and three 0.163 stay at the phase 0 baseline because the roadmap upgrades them in phase 6, and react-spring 9 has to go before React 19 can land. `zod` 3, `react-hook-form` and the Radix packages only serve `components/ui`, which phase 8 reworks.

## Risks

- **Workers Builds with Node 26 and pnpm 12 is untested.** Phase 0 pins Node 26 in `.nvmrc`. The build image preinstalls 22 and 24, so 26 gets installed on demand (**unchecked**). Builds runs pnpm through Corepack, and Node 26 still bundles Corepack (**checked**, the v26 changelog updates it to 0.36.0). Whether that Corepack runs pnpm 12 is **unchecked**. If the first build fails, set `NODE_VERSION=24` as a build variable; `cf` and Vitest 5 both accept 24 (**checked**, their `engines`).
- **The `cf` toolchain is new.** `cf` 1.0 and plugin 2.0 went GA on December 8 (**checked**, changelog). Some Workers docs pages still describe the Wrangler flow, so check that a page is about `cf` before following it.
- **Preview command details.** How `cf previews deploy` names a Preview under Workers Builds (branch or PR) is **unchecked**. If the PR comment says "No Preview URL", the Builds troubleshooting page lists the causes.
- **Pinch zoom.** camera-controls sets `touch-action: none` on the canvas while connected (**checked**, `camera-controls.module.js` line 1092), so pinching the table should drive the camera and pinching the HTML UI zooms the page (**unchecked** on a phone).
- **The commit 2 rename touches nearly every file.** Keeping the `git mv` in a commit of its own, ahead of the edits, keeps history readable. Other open PRs against `src/` will conflict, so land this PR with nothing else in flight.
- **Two live sites.** The old Firebase Hosting site stays up, frozen at its last deploy with the login dialog, until phase 2 deletes the project.

## Notes for phase 7

- Workers-runtime tests: `cf init` scaffolds them with `@cloudflare/vitest-plugin` and `cloudflareTest({ config: true })` in a `vitest.config.ts`, importing from `vite-plus/test` and `cloudflare:workers` (**checked**, fresh `cf init` in scratch). Without Vite+, those imports come from `vitest`. That's the replacement for `vitest-pool-workers`.
- Durable Objects are declared with the `exports` model in `cloudflare.config.ts`, not Wrangler's `migrations` list (**checked**, `cf migrate` docs).

## Done when

- `pnpm install --frozen-lockfile`, `pnpm run verify` and `pnpm run build` exit 0 locally, in CI and in Workers Builds.
- `pnpm dev` and `pnpm preview` show the table with no console errors, the H button adds a card to seat 3 through `LocalTable`, the badge reads 1000, and there's no login UI.
- `grep -rE 'firebase|from "next|"use client"' app game worker` finds nothing, and `package.json` lists no `next`, `firebase`, `wrangler` or `eslint`.
- `aceface.io` and the production `workers.dev` URL serve the app, a reload on a deep path serves the app, and a PR gets a working preview URL.
- On a phone, pinch zoom works on the page and pinching the table moves the camera.
- The phase 1 box in `docs/ROADMAP.md` is checked, and `AGENTS.md` describes the new layout and commands.

## Sources

- `cf`: https://developers.cloudflare.com/cf/get-started/, `/cf/get-started/first-worker/`, `/cf/projects/`, `/cf/projects/cloudflare-config/`, `/cf/projects/config-explorer/`, `/cf/wrangler/`, `/cf/wrangler/migrate/`
- React guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/react/
- Oxlint: https://oxc.rs/docs/guide/usage/linter
- Vitest: https://vitest.dev/config/
- `@cloudflare/oxlint-config`: https://github.com/cloudflare/oxlint-config
- SPA routing: https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/
- Custom Domains: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- Workers Builds: https://developers.cloudflare.com/workers/ci-cd/builds/configuration/, `/build-branches/`, `/build-image/`, `/troubleshoot/`
- Previews: https://developers.cloudflare.com/workers/previews/, `/custom-domains/`, `/compare-workflows/`
- Limits: https://developers.cloudflare.com/workers/platform/limits/ (25 MiB per asset; the GLB is 13 MB)
- Tailwind upgrade: https://tailwindcss.com/docs/upgrade-guide; `tailwind-merge` support: https://github.com/dcastil/tailwind-merge
- Vite `resolve.tsconfigPaths` and env typing: https://vite.dev/config/shared-options#resolve-tsconfigpaths, https://vite.dev/guide/env-and-mode
- Jotai Provider: https://jotai.org/docs/core/provider
- Next Strict Mode default: https://nextjs.org/docs/app/api-reference/config/next-config-js/reactStrictMode
- Node 26 changelog (Corepack): https://github.com/nodejs/node/blob/main/doc/changelogs/CHANGELOG_V26.md
