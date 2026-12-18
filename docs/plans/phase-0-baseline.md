# Phase 0 plan: pnpm, install and typecheck

## Goal

A known-good baseline before phase 1 moves files around. The repo installs with pnpm at the same resolved versions as `package-lock.json`, `next dev` renders the table, `pnpm typecheck` passes, and CI runs typecheck on every PR and push to `main`.

Every claim below is marked **checked** (with what was run or read) or **unchecked**. The checks ran on 2026-12-18 against scratch copies of the repo under `$TMPDIR` with pnpm 12.29.0 and Node 26.15.0, with no `.env*` files present.

## Out of scope

- Strict lint, typescript-eslint, `noUncheckedIndexedAccess` and fixes to loose types. Phase 1.
- Lint or `next build` in CI. Phase 1 adds lint to this workflow and replaces the build.
- Upgrading any dependency. The point of `pnpm import` is zero drift.
- `.github/workflows/firebase-hosting-merge.yml`. It's disabled in GitHub, and phase 1 removes it.
- The deprecation warnings pnpm prints (19 packages) and the stale `caniuse-lite` warning from Next.

## Steps

Each step ends in something you can run. Commit after each one if you want a clean history.

1. **Pin Node.** Add `.nvmrc` containing `26`. Touches `.nvmrc`.
2. **Import the lockfile.** Run `pnpm import`, then delete `package-lock.json` and add `"packageManager": "pnpm@12.29.0"` to `package.json`. Touches `pnpm-lock.yaml` (new), `package-lock.json` (deleted), `package.json`.
   - Verify: resolved versions match the old lockfile. **Checked**: next 14.2.0, react 18.2.0, three 0.163.0, typescript 5.4.5, @react-three/fiber 8.16.2, @react-three/drei 9.105.4, firebase 10.11.0 and wrangler 3.51.2 are identical in both lockfiles. `pnpm import` doesn't touch `package.json` or create `pnpm-workspace.yaml`.
3. **Remove the Firebase deploy tooling.** No more Firebase deploys: the hosting workflow is disabled, and the next deploy is the Workers one in phase 1. Delete the `deploy` script and run `pnpm remove firebase-tools`. The Firebase SDK, `.firebaserc`, `firebase.json` and the workflow file stay until phase 1 removes them. Touches `package.json`, `pnpm-lock.yaml`.
   - Verify: resolved versions of everything else are unchanged (diff the lockfile).
4. **Allow build scripts.** With firebase-tools still in, the first `pnpm install` failed with `ERR_PNPM_IGNORED_BUILDS` for esbuild, protobufjs (two versions), re2 and workerd (**checked**). re2 came in through superstatic under firebase-tools (**checked**), so it should drop out with step 3; whether either protobufjs version survives through the Firebase SDK is **unchecked**. pnpm 12 fails the install outright instead of warning, so every package left with a build script needs an explicit true or false. Run `pnpm approve-builds`, allowing esbuild and workerd and denying protobufjs and re2 if they're still listed. It writes an `allowBuilds` map to `pnpm-workspace.yaml` (**checked**: that's the key and file pnpm 12.29.0 writes, and `package.json` is untouched). Touches `pnpm-workspace.yaml` (new).
   - Verify: `rm -rf node_modules && pnpm install --frozen-lockfile` exits 0 (**checked**).
5. **Declare the undeclared deps.** `pnpm add three-stdlib@^2.29.6` and `pnpm add -D @types/three@~0.163.0`. Touches `package.json`, `pnpm-lock.yaml`.
   - These are the only gaps (**checked**: compared every bare import in `src/` and the root config files against `package.json`, and ran `tsc`). Before this step `tsc --noEmit` reports 4 errors. Three are TS7016 "no declaration file for module 'three'" in `RoundedBoxFlat.ts`, `TableLighting.tsx` and `InstanceProvider.tsx`, and one is TS2307 "cannot find module 'three-stdlib'" in `InstanceProvider.tsx`. npm hoisted both packages from drei and stats-gl, which is why they never showed up.
   - Verify: `pnpm exec tsc --noEmit` exits 0 (**checked**), and the lockfile resolves to `three-stdlib@2.29.6` and `@types/three@0.163.0`, the versions npm had hoisted (**checked**).
6. **Scripts.** Add `"typecheck": "tsc --noEmit"`. Change `format` from `npx prettier . --write` to `prettier . --write`, since `npx` is npm's runner and scripts already have `node_modules/.bin` on the path. Touches `package.json`.
   - Verify: `pnpm typecheck` exits 0.
7. **Smoke test the app.** `pnpm dev`, open `http://localhost:3000`. Expect the green felt table, two dealt cards near the shoe, the H and S buttons, and the Log in button.
   - **Checked** in the scratch copy: `next dev` compiles and serves `/` with a 200, the 13 MB GLB serves, and a headless Chrome screenshot (SwiftShader WebGL) shows the table, cards and buttons. `next lint` reports no errors and `next build` succeeds. **Unchecked**: a real browser on a real GPU, and the login flow (no `.env.development` in the scratch copy).
8. **CI workflow.** Add `.github/workflows/ci.yml`:

   ```yaml
   name: CI
   on:
     pull_request:
     push:
       branches: [main]
   permissions:
     contents: read
   concurrency:
     group: ci-${{ github.ref }}
     cancel-in-progress: true
   jobs:
     typecheck:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v7
         - uses: pnpm/action-setup@v6
         - uses: actions/setup-node@v7
           with:
             node-version-file: .nvmrc
             cache: pnpm
         - run: pnpm install --frozen-lockfile
         - run: pnpm typecheck
   ```

   `pnpm/action-setup` runs first so `setup-node` can find pnpm for its cache. With no `version` input it reads `packageManager` from `package.json`. **Checked**: latest releases are checkout v7.0.1, action-setup v6.1.1 and setup-node v7.2.0 (GitHub releases API), and their `action.yml` files document `packageManager` lookup, pnpm 12 support, `node-version-file` and `cache: pnpm`. **Unchecked**: the workflow itself. The first PR is its test.

9. **Docs and roadmap.** In `AGENTS.md`, switch the Commands block to pnpm and add `pnpm typecheck`. Rewrite the README "Deploys" section, which still says pushes to `main` deploy: nothing deploys until phase 1. Check off the phase 0 box in `docs/ROADMAP.md`. Touches `AGENTS.md`, `README.md`, `docs/ROADMAP.md`.

## Roadmap mapping

| Roadmap checkbox                                                             | Steps   |
| ---------------------------------------------------------------------------- | ------- |
| Switch to pnpm (`pnpm import`, `packageManager`, delete `package-lock.json`) | 2       |
| Declare undeclared packages                                                  | 5       |
| Allow dependency install scripts in the workspace config                     | 4       |
| `pnpm install`, `next dev` renders the table, `tsc --noEmit` passes          | 4, 5, 7 |
| Add a `typecheck` script                                                     | 6       |
| CI workflow for typecheck on PRs and pushes to `main`                        | 1, 8    |
| (Not a roadmap item) No Firebase deploys                                     | 3       |

## Decisions

- **Pin Node 26 in `.nvmrc`, and skip `engines`.** Node 26 is the active LTS (**checked**: nodejs.org `index.json` lists v26.15.1 as LTS "Lithium"). Next 14.2.0, `tsc`, `next lint` and `next build` all work on it (**checked**), it's what this machine runs, and phase 1's Vite stack has no reason to want older. `.nvmrc` is read by nvm, fnm, mise and `setup-node`, so it's the single source for local and CI. `engines` would repeat the version and pnpm only warns on a mismatch.
- **`packageManager: pnpm@12.29.0`.** It's the version every check here ran on. 12.30.1 is out (**checked**, pnpm's update notice), but bumping can wait for a reason.
- **Remove `firebase-tools` and the `deploy` script now.** There are no more Firebase deploys, so the CLI has no job. Removing it also drops re2 from the build-script list, and it sidesteps the CLI crashing on Node 26 (`SlowBuffer` is gone from Node's `buffer`, **checked**). Phase 2's teardown uses the Firebase and Google Cloud consoles.
- **`allowBuilds`: esbuild and workerd true, protobufjs false if it's still there.** esbuild and workerd come in through wrangler 3, and their postinstalls fetch or verify the platform binary. Wrangler is unused until phase 1, which needs both anyway. protobufjs's postinstall only prints a version-scheme warning (**checked**, read `scripts/postinstall.js`).
- **Fix the `tsc` errors by declaring deps; suppress nothing.** `tsc --noEmit` on today's npm install reports zero errors (**checked**: `npm ci --ignore-scripts` in a second scratch copy, then `tsc --noEmit`, exit 0). All four pnpm errors are missing declarations, not code problems, so there's no code to polish ahead of phase 1.
- **`three-stdlib` goes in `dependencies`.** `InstanceProvider.tsx` imports only the `GLTF` type from it, but with a plain `import`, and changing that line is code churn phase 1 may delete. drei ships it at runtime regardless.
- **CI runs typecheck only.** Lint joins in phase 1 with the new config. `next build` fetches Google Fonts and gets replaced by Vite in phase 1, so it would be a flaky gate on code that's leaving.

## Risks

- **`pnpm deploy` is a pnpm built-in** ("Deploy a package from a workspace", **checked**). It would shadow a `deploy` script, so when phase 1 adds the Workers deploy, run it as `pnpm run deploy` or name the script something else.
- **The old hosting workflow breaks once `package-lock.json` is gone**, because it runs `npm ci` (**unchecked**, but `npm ci` requires a lockfile). Harmless while it's disabled. Don't re-enable it.
- **Any new dependency with a build script fails the install** until it's added to `allowBuilds` (**checked**, that's how step 3's failure looked). Phase 1 hits this with wrangler 4 and possibly sharp.
- **The table check ran headless.** A real browser could still surface WebGL or Firebase console errors the screenshot missed (**unchecked**).

## Done when

- `git status` shows `package-lock.json` deleted and `.nvmrc`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` and `.github/workflows/ci.yml` added. `firebase-hosting-merge.yml` is unchanged.
- `rm -rf node_modules && pnpm install --frozen-lockfile` exits 0 with no ignored-builds error.
- `pnpm typecheck` exits 0.
- `pnpm dev` shows the table in a browser, with no new console errors compared with the npm install.
- The CI workflow passes on the phase 0 PR and shows as its own check, separate from any deploy.
- The phase 0 box in `docs/ROADMAP.md` is checked, and `AGENTS.md` lists pnpm commands.
