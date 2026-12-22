## Deploys

The app is the `aceface` Worker, served from Workers Static Assets on `gambaly.com` and `aceface.io` (Workers Custom Domains set in `cloudflare.config.ts`) and its `workers.dev` URL. Workers Builds deploys it from GitHub: a merge to `main` deploys production, and every other branch gets a Preview with its own URL, posted on the PR. Nothing deploys from GitHub Actions.

The build settings live in the Cloudflare dashboard (Workers & Pages, `aceface`, Settings, Build), not in the repo:

- Git repository: `cl-ansy/aceface`
- Production branch: `main`, with preview builds on for other branches
- Build command: `pnpm run verify`
- Deploy command: `pnpm exec cf deploy`
- Preview command: `pnpm exec cf previews deploy`

The defaults are Wrangler's, so all three commands need setting. Each `cf` command builds the project itself, so the build command only runs checks, and a failing `verify` stops the deploy. Builds reads the Node version from `.nvmrc` and pnpm from `packageManager`.

CI (`.github/workflows/ci.yml`) runs `pnpm run verify` and `pnpm run build` on every PR and push to `main`. Branch protection on `main` requires it to pass.

## Roadmap

Work is tracked in [GitHub issues](https://github.com/cl-ansy/aceface/issues), with status on the [AceFace project board](https://github.com/cl-ansy/aceface/projects). An [initiative](https://github.com/cl-ansy/aceface/issues?q=is%3Aissue%20label%3Ainitiative) is a run of numbered phases, which are its sub-issues.

## Theme

The UI has two themes, soft brutal (the default) and game night. The Dev panel, opened from the menu in the bottom-left corner, switches between them, and its Style guide switch shows every token and component in the current one. AGENTS.md describes the tokens and the contrast test.
