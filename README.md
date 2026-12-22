## Local development

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

`.dev.vars` holds the Worker's secrets for `pnpm dev` and is gitignored. The example's values work as they are: `TURNSTILE_SECRET_KEY` is Turnstile's published test key, which passes any token. `pnpm dev` and `pnpm db:migrate:local` share one local D1 database, in `.cloudflare/state`. Run the migration again after pulling a new file in `migrations/`, and after the production database's id changes, since the local database is kept by that id.

The app doesn't sign anyone in yet, so call the API by hand:

```sh
curl -c jar -X POST localhost:5173/api/auth/sign-in/anonymous -H 'Origin: http://localhost:5173' -H 'x-captcha-response: XXXX.DUMMY.TOKEN.XXXX'
curl -b jar localhost:5173/api/me
```

| Route                           | What it does                                                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/me`                   | The player and their wallet, opened with the starting grant the first time                                                          |
| `POST /api/wallet/markers`      | Lends a marker while the player is broke                                                                                            |
| `POST /api/wallet/repayments`   | Pays `{"amountCents": n}` of the debt from the balance                                                                              |
| `POST /api/wallet/bankruptcies` | While the player is broke, once a UTC day, clears the debt and restores the starting grant. `applied` says whether this request did |

The wallet routes need an `Origin` header that matches the request's own origin, which a browser sends by itself:

```sh
curl -b jar -X POST localhost:5173/api/wallet/bankruptcies -H 'Origin: http://localhost:5173'
```

Markers and repayments also need an `Idempotency-Key` header, a UUID made once per tap and sent again on a retry. A wallet route answers `{"applied": true, "wallet": {...}}`. `applied` is false when nothing moved because an earlier request already did it: a retry of the same key, or a second bankruptcy that day from a player who isn't broke. Bankruptcy has no key of its own, so those two look alike, and `applied` says only that this request changed nothing. A refusal is a 409 with `{"error": "<reason>"}`, which is what a second bankruptcy gets while broke (`alreadyBankruptToday`).

## Accounts and databases

Production and previews each have a D1 database, so a preview never touches a real wallet. Their ids and Turnstile's site key are in `cloudflare.resources.ts`. None of them is secret. The site key is Turnstile's test key until step 2 below is done, which works locally and not deployed.

1. **You:** create both databases, and put each `uuid` in `cloudflare.resources.ts`.
   - `! pnpm exec cf d1 create --name aceface`
   - `! pnpm exec cf d1 create --name aceface-preview`
2. **You:** create the Turnstile widget in the dashboard under Turnstile, Add widget. Use managed mode and the hostnames `gambaly.com`, `aceface.io` and `<your account subdomain>.workers.dev`, which covers every preview since a hostname covers its subdomains. Put the site key in `TURNSTILE_SITE_KEY` and keep the secret key for step 4.
3. **You:** turn on HTTPS for everyone, before the first deploy with accounts. In the dashboard, on the `gambaly.com` zone, SSL/TLS, Edge Certificates, turn on Always Use HTTPS. Do the same on the `aceface.io` zone while it serves the app. Over plain HTTP a guest's session cookie has no `Secure`, and the HTTPS site then gives them a second account.
4. **You:** set `BETTER_AUTH_SECRET` and `TURNSTILE_SECRET_KEY`, type Secret, in the dashboard under Workers & Pages, `aceface`, Settings, Variables and secrets, once under **Production** and once under **Previews Base**. Make each `BETTER_AUTH_SECRET` with `openssl rand -base64 32` in your own terminal, a different one for each. Don't set them with `!`, which would put them in the chat. A deploy fails while one is missing, and a preview takes the base secrets only when it's first created, so set them before pushing the branch.

Changing `BETTER_AUTH_SECRET` signs every guest out for good, since the cookie is the only key to a guest's wallet.

### Migrations

Migrations are numbered SQL files in `migrations/`. They run before the new code deploys, so each one has to work with the code already running: add tables and columns, and never drop or rename one in the PR that stops using it.

1. **You:** let Workers Builds write to D1. The token it creates can't. In the dashboard, My Profile, API Tokens, edit the token the build uses (named under Workers & Pages, `aceface`, Settings, Build, API token) and add Account, D1, Edit.
2. **You:** the first time, apply the migrations by hand, to the preview database before the first preview build and to production right before the merge.
   - `! pnpm exec cf d1 migrations apply <PREVIEW_DB id>`
   - `! pnpm exec cf d1 migrations apply <PRODUCTION_DB id>`
3. **You:** right before the merge, put the migration step in the deploy and preview commands, as listed under Deploys. A branch without `migrations/` needs `main` merged into it before its next preview.

## Deploys

The app is the `aceface` Worker, served from Workers Static Assets on `gambaly.com` and `aceface.io` (Workers Custom Domains set in `cloudflare.config.ts`) and its `workers.dev` URL. Workers Builds deploys it from GitHub: a merge to `main` deploys production, and every other branch gets a Preview with its own URL, posted on the PR. Nothing deploys from GitHub Actions.

The build settings live in the Cloudflare dashboard (Workers & Pages, `aceface`, Settings, Build), not in the repo:

- Git repository: `cl-ansy/aceface`
- Production branch: `main`, with preview builds on for other branches
- Build command: `pnpm run verify`
- Deploy command: `pnpm exec cf d1 migrations apply <PRODUCTION_DB id> && pnpm exec cf deploy`
- Preview command: `pnpm exec cf d1 migrations apply <PREVIEW_DB id> && pnpm exec cf previews deploy`

The defaults are Wrangler's, so all three commands need setting. Each `cf` command builds the project itself, so the build command only runs checks, and a failing `verify` stops the deploy. Builds reads the Node version from `.nvmrc` and pnpm from `packageManager`.

CI (`.github/workflows/ci.yml`) runs `pnpm run verify` and `pnpm run build` on every PR and push to `main`. Branch protection on `main` requires it to pass.

## Roadmap

Work is tracked in [GitHub issues](https://github.com/cl-ansy/aceface/issues), with status on the [AceFace project board](https://github.com/cl-ansy/aceface/projects). An [initiative](https://github.com/cl-ansy/aceface/issues?q=is%3Aissue%20label%3Ainitiative) is a run of numbered phases, which are its sub-issues.

## Theme

The UI has two themes, soft brutal (the default) and game night. The Dev panel, opened from the menu in the bottom-left corner, switches between them, and its Style guide switch shows every token and component in the current one. AGENTS.md describes the tokens and the contrast test.
