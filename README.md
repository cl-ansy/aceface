## Local development

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:up
pnpm db:migrate:local
pnpm dev
```

`pnpm dev` downloads the game's models first, which needs the two variables Game assets describes below, in `.env.local` (copied from `.env.example`) or in the environment, unless the files are already there. `pnpm test` doesn't, so run `pnpm assets:pull` or `pnpm verify` once in a fresh checkout.

`.dev.vars` holds the Worker's secrets for `pnpm dev` and is gitignored. The example's values work as they are: `TURNSTILE_SECRET_KEY` is Turnstile's published test key, which passes any token.

`pnpm db:up` starts a Postgres 18 with podman, on port 54320, and leaves it running. The Worker's and the database's tests need it, so run it before `pnpm test` or `pnpm verify` too. `pnpm db:migrate:local` applies `db/migrations/` to the database `aceface_dev`, which `pnpm dev` uses. Run it again after pulling a new file there. `podman stop aceface-postgres` stops the server and keeps its data, and `podman rm -f -v aceface-postgres` removes both. To use another server on this machine for the tests, set `POSTGRES_ADMIN_URL` to its admin's URL and run `node db/setUp.ts` once.

The page signs a visitor in as a guest and plays at the server's table, so it needs `.dev.vars` and the migrations. To see two players, open a second browser or a private window, since tabs of one browser share a guest. `VITE_TABLE_CONNECTION=local pnpm dev` plays a table in the page instead, with no server, sign-in or saved wallet.

On `localhost` the page uses Turnstile's test site key, which passes everyone, because the live widget only works on the live hostnames. Set `VITE_TURNSTILE_SITE_KEY` to try [another test key](https://developers.cloudflare.com/turnstile/troubleshooting/testing/): `2x00000000000000000000AB` always fails, and `3x00000000000000000000FF` asks for a click. Local sign-in still calls Cloudflare, so it doesn't work offline.

The API can be called by hand too:

```sh
curl -c jar -X POST localhost:5173/api/auth/sign-in/anonymous -H 'Origin: http://localhost:5173' -H 'x-captcha-response: XXXX.DUMMY.TOKEN.XXXX'
curl -b jar localhost:5173/api/me
```

| Route                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/me`                   | The player as `{"user": {...}, "tableId": "...", "balanceCents": n}`, where `tableId` is the name of the table that has their money, or null, and `balanceCents` is what's in their wallet, which leaves out what's at a table. It opens their wallet with the starting grant the first time. At a table, its socket reports the wallet. The user's `name` is what others see, their username or else a guest name such as `Guest 4821`. `canPickName` is true for a saved player with no username yet                                              |
| `POST /api/wallet/markers`      | Lends a marker while the player is broke, to their seat if they have one                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `POST /api/wallet/repayments`   | Pays `{"amountCents": n}` of the debt from the balance                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `POST /api/wallet/bankruptcies` | While the player is broke and in debt, once a UTC day, clears the debt and gives the starting grant again. `applied` says whether this request did                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GET /api/tables?code=`         | Answers `{"code": "..."}` when the table exists, with the code as it's stored whatever case it came in, and 404 `{"error": "tableNotFound"}` when it doesn't                                                                                                                                                                                                                                                                                                                                                                                        |
| `GET /api/lobby`                | The tables players made that have someone seated, up to 50, as `{"tables": [{"code", "name", "game", "minBetCents", "seats", "seatsTaken"}]}`. Tables with an open seat come first, most seated first, then full ones. The permanent tables and the lobbies' tables aren't in it                                                                                                                                                                                                                                                                    |
| `POST /api/lobbies`             | Makes a lobby from `{"name": "...", "games": ["blackjack", "roulette"]}` and answers 201 with its `{"code": "..."}`. The name can be null, and `games` has one entry for each table, 1 to 4 of them. A repeat with the same key gets the first lobby as it was, whatever it asks for. 403 `{"error": "notSaved"}` for a guest, 400 `nameNotAllowed` for a name strangers shouldn't see or one with the game's name in it, and `invalidLobby` for any other body. 429 `{"error": "tooManyLobbies"}` past 10 in a day by one player or 20 from one IP |
| `GET /api/lobbies`              | The public lobbies, and those players made that have someone in them, up to 50, as `{"lobbies": [{"code", "name", "games", "people", "freeSeats", "isFull"}]}`. Those with room come first, most people first, then the newest. The name is null for a public one. With `?code=` it's the one lobby with that code, in either case and empty or not, or none                                                                                                                                                                                        |
| `POST /api/canvas-failures`     | Logs that a page couldn't draw the table, as `canvasFailed` in Workers Logs, with the browser and its reason, and answers 204. 400 `{"error": "invalidFailure"}` for any other body. Needs no session                                                                                                                                                                                                                                                                                                                                               |

A player can send each signed-in route 100 requests a minute, and one more is a 429 with `{"error": "tooManyRequests"}`. Canvas failures are limited to 10 a minute from one IP, with the same answer past it. The counts are Cloudflare's, roughly right and kept apart in each of its locations, and the limits are set in `cloudflare.config.ts`.

These routes refuse with `{"error": "<reason>"}`, and one that takes a body answers 413 `bodyTooLarge` past its limit. A 401 with no session, a 403 for the origin, a 404 for no such route and a 500 have no body. Every route that needs a session answers a banned player with a 403 `{"error": "banned"}`.

The POST routes need an `Origin` header that matches the request's own origin, which a browser sends by itself:

```sh
curl -b jar -X POST localhost:5173/api/wallet/bankruptcies -H 'Origin: http://localhost:5173'
```

Markers, repayments and new lobbies also need an `Idempotency-Key` header, a UUID made once per marker, repayment or lobby and sent again on every try. One that's missing or isn't a UUID is a 400 with `{"error": "idempotencyKeyRequired"}`. A wallet route answers `{"applied": true}`. `applied` is false when nothing moved because an earlier request already did it: a retry of the same key, or another bankruptcy that day from a player with no debt. Bankruptcy has no key of its own, so those two look alike, and `applied` says only that this request changed nothing. A refusal is a 409 with `{"error": "<reason>"}`: `noDebt` for a first bankruptcy with nothing to clear, and `alreadyBankruptToday` for another one that day with a new debt.

The root puts a player in a lobby and becomes that lobby's address, and so does any address the app doesn't know. The page of a table outside the lobbies is `/t/<name>`, with the main blackjack table at `/t/blackjack`. A table's socket is `/table/<name>/socket`, where the name is `main`, `roulette` or a code in either case. `main` and `roulette` let in only a player who still has money there, and tell anyone else the table is full, with a `tableFull` message and a close with 4001. A code of six characters is a blackjack table, and one with an `R` before its six is roulette. Players made those before there were lobbies, and nobody can make another. The page opens one only for a player with money there, and a code is a 404 once its table has been empty for a day.

A lobby's socket is `/lobby/socket`, which puts the player in a lobby with room, or `/lobby/<code>/socket`, which asks for one. The first message's `code` says where they are. Whoever asks for one gets that one or none, so when it can't take them the socket opens and closes at once, with 4004 when it's full and 4003 when there's no such lobby. One a player made is never picked for anyone who didn't ask for it, has only the tables it was made with, and closes once it has been empty for a day. Each message is the whole lobby, as `lobbyMessageSchema` in `apiContract.ts` has it, and the page sends nothing but `ping`. The socket closes with 4002 when the player has opened too many, and with 4003 when the lobby it's in is gone. A 503 comes from `/lobby/socket` after several full lobbies in a row, and is one to try again. A lobby's table has a name such as `K7M2QX-roulette-1`, for the first roulette table in the lobby `K7M2QX`, and its socket is `/table/<name>/socket` like any other's. The addresses are `/l/<code>` for a lobby and `/l/<code>/roulette` or `/l/<code>/roulette-2` for a table in it. A page for a lobby that's full or gone says so and goes nowhere else by itself. One for a table that isn't in its lobby opens the lobby and says why. The page of a table outside the lobbies opens only for a player with money there, and leads anyone else to a lobby that says why.

### Accounts

A guest saves their account by asking for a link to their email and setting a password from it, and signs in with both on another device. Until then nothing about them changes. Nothing is emailed locally. `pnpm dev` writes each email to a file and prints its path after `Text:`.

| Route under `/api/auth`        | Body                                               | What it does                                                                                                                                                                                    |
| ------------------------------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /request-save`           | `{"email": "..."}`                                 | Emails a guest a link to save their account                                                                                                                                                     |
| `POST /request-password-reset` | `{"email": "..."}`                                 | Emails a link to set a new password                                                                                                                                                             |
| `POST /set-password`           | `{"token": "...", "newPassword": "..."}`           | Sets the password a link is for, signs in, and signs out everywhere else. A guest is saved, with their id and wallet, their debt cleared, and a low balance brought up to `SAVED_BALANCE_CENTS` |
| `POST /sign-in/email`          | `{"email": "...", "password": "..."}`              | Signs in. A guest's wallet stays apart                                                                                                                                                          |
| `POST /change-password`        | `{"currentPassword": "...", "newPassword": "..."}` | Changes it, and signs out everywhere else                                                                                                                                                       |
| `POST /update-user`            | `{"username": "..."}`                              | Sets a saved player's username, once, which others see in place of their guest name. It's stored in lowercase, with the spaces around it gone                                                   |

`set-password`, `change-password` and `update-user` need no Turnstile token. The rest need one in `x-captcha-response`, a new one for each request. A link is `/#save=<token>` or `/#reset=<token>`, with the email and the player's id after it, and works once, for an hour. The page reads it and posts the token. Asking for a link answers the same whether or not an account has the email, and the email says which. For a save, an account that has the email is sent a link to reset its password.

```sh
curl -b jar -c jar -X POST localhost:5173/api/auth/request-save -H 'Origin: http://localhost:5173' -H 'x-captcha-response: XXXX.DUMMY.TOKEN.XXXX' -H 'Content-Type: application/json' -d '{"email":"ada@example.com"}'
curl -b jar -c jar -X POST localhost:5173/api/auth/set-password -H 'Origin: http://localhost:5173' -H 'Content-Type: application/json' -d '{"token":"<token from the link>","newPassword":"correct horse"}'
```

An error's body has a `code`:

| Status | `code`                      | When                                                                                            |
| ------ | --------------------------- | ----------------------------------------------------------------------------------------------- |
| 400    | `INVALID_EMAIL`             | It isn't an email                                                                               |
| 400    | `INVALID_BODY`              | The body has something else wrong, such as a new password not 8 to 128 characters long          |
| 400    | `INVALID_PASSWORD`          | The current password is wrong                                                                   |
| 400    | `INVALID_TOKEN`             | The link is used or too old                                                                     |
| 400    | `USERNAME_TOO_SHORT`        | It's under 3 characters                                                                         |
| 400    | `USERNAME_TOO_LONG`         | It's over 16 characters                                                                         |
| 400    | `INVALID_USERNAME`          | It has what a table's name can't, has no letter or digit, or looks like a guest's or staff's    |
| 400    | `USERNAME_IS_ALREADY_TAKEN` | Another player has it, in any case                                                              |
| 401    | `INVALID_EMAIL_OR_PASSWORD` | They don't match, or no account has the email                                                   |
| 401    | `UNAUTHORIZED`              | A route that needs a session has none, or one that has ended                                    |
| 403    | `NOT_SAVED`                 | A guest has no password to change and can't pick a username                                     |
| 403    | `ALREADY_SAVED`             | The guest has been saved already                                                                |
| 403    | `NAME_ALREADY_PICKED`       | The player has a username, which can't be changed                                               |
| 409    | `EMAIL_IN_USE`              | Another account has taken the link's email                                                      |
| 413    | `BODY_TOO_LARGE`            | The body is over 4 KB                                                                           |
| 429    | `TOO_MANY_GUESSES`          | In 15 minutes, 5 wrong passwords for one email from one IP, 20 for one email, or 20 from one IP |
| 429    | `TOO_MANY_EMAILS`           | Over 5 emails an hour or 10 a day to one address, or 20 a day from one IP                       |
| 503    | `EMAIL_NOT_SENT`            | The Email Service refused it, or everyone together reached 500 emails a day                     |

The limits are in `worker/accounts/emailLimits.ts` and `worker/accounts/passwordGuesses.ts`. An IPv6 address counts as its /48. Better Auth also allows 3 sign-ins or password changes in 10 seconds, and 3 reset requests a minute, from one IP, and its 429 has a `message` and no `code`.

`/admin` shows an admin what's going on in every lobby and at its tables, and looks up a player by their id or email, with their credits and rounds. An admin can pause, resume and close a table, close a lobby and rename a hosted one. On a player's page they can give or take credits, remove the player from a seat, sign them out everywhere, and ban or unban them. Each change takes a reason and is listed on `/admin`. It's a 404 to everyone else. An admin is a saved player with `admin` as their `role`, which no request can set. **You:** to make one, run this in your own terminal with the account's email in it, and the same with `PREVIEW_MIGRATION_DATABASE_URL` for previews. It prints the account's row. Keep the `isAnonymous` condition, which keeps guests out.

```sh
psql "$PRODUCTION_MIGRATION_DATABASE_URL" -c 'UPDATE "user" SET "role" = $$admin$$ WHERE "email" = $$<your email>$$ AND "isAnonymous" = false RETURNING "id", "name", "role"'
```

For `pnpm dev`, save an account there and run it on the local database:

```sh
podman exec aceface-postgres psql -U postgres -d aceface_dev -c 'UPDATE "user" SET "role" = $$admin$$ WHERE "email" = $$<your email>$$ AND "isAnonymous" = false RETURNING "id", "name", "role"'
```

Hashing a password takes about 90 ms of CPU, over the 10 ms a Worker gets on the Free plan, so accounts need Workers Paid.

## Game assets

The built models, textures and sounds are in a private R2 bucket, `aceface-assets`, and not in git. `aceface-assets`, the repo of the same name, builds them. `assets.json` lists each one's file name, size and sha256, and the name holds the start of the hash, so a changed file is a new one and the old one stays in the bucket for older commits.

`pnpm assets:pull` downloads what's missing into `public/assets/game/`, which is gitignored, and refuses a file that isn't the one listed. `pnpm dev`, `pnpm build` and `pnpm verify` run it first. `pnpm test` doesn't, and the tests that read a model fail without it. With every file there it makes no request and needs no variables. The app is served the files from `/assets/game/` like the rest of `public/`, and never talks to R2.

Browsers check these files with the server on each load, and `public/_headers` has no long cache rule for them. A name that doesn't exist answers 200 with the app's page, as a preview did on 2027-01-01, and the rule would pin that page under a model's name for a year. A long cache needs the Worker to answer for `/assets/game/` first.

To change a file:

1. In `aceface-assets`, build it and run `pnpm export`.
2. Commit `dist/` and `assets.json` there and push. Its Upload workflow sends the new files to R2.
3. Copy its entries from that repo's manifest into `assets.json` here, with the keys sorted.

To try a file before it's uploaded, do step 3 first and copy it from that repo's `dist/` into `public/assets/game/` under the same name. Let that repo's Upload run finish before you push the branch here, or its builds can't find the file.

A pull needs two variables, `CLOUDFLARE_ACCOUNT_ID` and `ASSETS_READ_TOKEN`. To set it all up:

1. **You:** create the bucket in the dashboard under R2 object storage, Create bucket, with the name `aceface-assets` and no jurisdiction. Leave its public access off.
2. **You:** set up the upload token and secrets in `aceface-assets`, as the Uploads section of its README describes, then push there or re-run its Upload workflow.
3. **You:** create `ASSETS_READ_TOKEN`, a read-only R2 API token that can read the `aceface-assets` bucket, in the dashboard under R2 object storage, Overview, Account Details, Manage next to API Tokens. Copy the token's value, not the access key.
4. **You:** set both variables in three places:
   - GitHub Actions secrets, in the repo's Settings, Secrets and variables, Actions. Add them under Dependabot there too, since its PRs can't read the Actions ones.
   - Workers Builds' build variables, type Secret, in the production settings and under Previews Base, as listed under Deploys. A preview that already exists needs them in its own settings.
   - On your machine, `.env.local` at the repo root, which is gitignored. A variable in the environment wins over it. `cf` and the Vite plugin read `CLOUDFLARE_ACCOUNT_ID` from it too, so `cf` commands run in the repo use that account. Copy the example and fill in both values, or add its two lines to the `.env.local` you have, since the copy replaces it:

     ```sh
     cp .env.example .env.local
     ```

     A new worktree can skip the token. Copy `public/assets/game/` into it from a checkout that has the files, since the pull makes no request when they're all there.

5. **You:** check that the token works, with the `file` of any entry in `assets.json`. Run it at the repo root. It has to print 200:

   ```sh
   (. <(grep -E '^(CLOUDFLARE_ACCOUNT_ID|ASSETS_READ_TOKEN)=' .env.local) && curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $ASSETS_READ_TOKEN" "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/r2/buckets/aceface-assets/objects/<file>")
   ```

## Accounts and databases

Production and previews each have a Postgres database, so a preview never touches a real wallet. How to set one up is under Postgres, below. The ids of their Hyperdrive configs and Turnstile's site key are in `cloudflare.resources.ts`. None of them is secret.

1. **You:** create the Turnstile widget in the dashboard under Turnstile, Add widget. Use managed mode and the hostnames `gambaly.com`, `aceface.io` and `<your account subdomain>.workers.dev`, which covers every preview since a hostname covers its subdomains. Put the site key in `TURNSTILE_SITE_KEY`, which the page uses everywhere but `localhost`, and keep the secret key for step 3. Nobody new can play until both are in place, since every visitor signs in through the widget.
2. **You:** turn on HTTPS for everyone, before the first deploy with accounts. In the dashboard, on the `gambaly.com` zone, SSL/TLS, Edge Certificates, turn on Always Use HTTPS. Do the same on the `aceface.io` zone while it serves the app. Over plain HTTP a guest's session cookie has no `Secure`, and the HTTPS site then gives them a second account.
3. **You:** set `BETTER_AUTH_SECRET` and `TURNSTILE_SECRET_KEY`, type Secret, in the dashboard under Workers & Pages, `aceface`, Settings, Variables and secrets, once under **Production** and once under **Previews Base**. Make each `BETTER_AUTH_SECRET` with `openssl rand -base64 32` in your own terminal, a different one for each. Don't set them with `!`, which would put them in the chat. A deploy fails while one is missing, and a preview takes the base secrets only when it's first created, so set them before pushing the branch.

Changing `BETTER_AUTH_SECRET` signs everyone out. A player with a saved account can sign in again. A guest can't, since the cookie is the only key to a guest's wallet.

### Email

Emails come from `accounts@gambaly.com` (`SENDER` in `worker/accounts/email.ts`) through Cloudflare Email Service. Until the domain is onboarded, asking for a link answers 503 `EMAIL_NOT_SENT`, so no guest can save their account and nobody who forgets their password can get back in. Everything else works.

1. **You:** onboard the sender domain. In the dashboard, Compute, Email Service, Email Sending, Onboard Domain, pick `gambaly.com`, then Done. It adds DNS records under `cf-bounce.gambaly.com`, and a DMARC record of `p=reject` if the domain has none, which makes other servers reject mail from any other service that sends as `gambaly.com`.
2. **You:** turn off Email preview, which starts on and keeps every email's text, links included, in the dashboard for about a week. In Email Sending, pick `gambaly.com`, Settings, Enable email preview.
3. **You:** check the account's daily sending limit in the dashboard under Manage account, Settings, Limits. A new account starts with a low one. If it's under the 500 in `MAX_PER_DAY` (`worker/accounts/emailLimits.ts`), request an increase there.

### Migrations

Migrations are numbered SQL files, in `db/migrations/`. They run before the new code deploys, so each one has to work with the code already running: add tables and columns, and never drop or rename one in the PR that stops using it.

Workers Builds runs them in the deploy and preview commands listed under Deploys. **You:** to run them by hand, use `pnpm db:migrate:preview` or `pnpm db:migrate:production` in your own terminal, with that database's variable from Deploys set.

## Deploys

The app is the `aceface` Worker, served from Workers Static Assets on `gambaly.com` and `aceface.io` (Workers Custom Domains set in `cloudflare.config.ts`) and its `workers.dev` URL. Workers Builds deploys it from GitHub: a merge to `main` deploys production, and every other branch gets a Preview with its own URL, posted on the PR. Nothing deploys from GitHub Actions.

A deploy restarts the table, so every open page reconnects over the next second or so and finds its seat as it was.

A version from before a Durable Object class was added can't be rolled back to, so a bad release after the one that added `LobbyObject` is fixed with a new one.

The build settings live in the Cloudflare dashboard (Workers & Pages, `aceface`, Settings, Build), not in the repo:

- Git repository: `cl-ansy/aceface`
- Production branch: `main`, with preview builds on for other branches
- Build command: left blank
- Deploy command: `pnpm cf:deploy`
- Preview command: `pnpm cf:preview`

- Build variables, type Secret: `PRODUCTION_MIGRATION_DATABASE_URL` in the production settings only, and `PREVIEW_MIGRATION_DATABASE_URL` under Previews Base. Never put production's under Previews Base, since a PR's code can read everything there
- Build variables, type Secret, in both: `CLOUDFLARE_ACCOUNT_ID` and `ASSETS_READ_TOKEN`, which download the game's assets

The preview command is under Previews Base. A preview copies those settings when it's created, so a change there doesn't reach the previews that already exist. Change it in each one's own settings too. A preview made before Postgres keeps `pnpm run verify` as its build command and has no migration variable, so its builds fail until its own settings match these.

The defaults are Wrangler's, so the deploy and preview commands need setting. There's no build step: `cf:deploy` and `cf:preview` in `package.json` each download the game's assets, run `pnpm check` (formatting, lint and types), apply the migrations and then deploy, and one that fails stops the rest, so a failed check migrates nothing. A `cf` deploy on its own downloads nothing, and would put out a game with no models. The migrations apply only what's new, and one that fails stops the deploy. What's new is any file whose name the database hasn't applied, whatever its number, so branches can merge out of order and another branch's migration in the preview database stops nothing. A migration can count only on the ones already on `main`. The database is the one in the build variable, which has to be set or nothing is migrated. Each `cf` deploy builds the project itself. The tests are left to CI, since Workers Builds has no Postgres. Builds reads the Node version from `.nvmrc` and pnpm from `packageManager`.

CI (`.github/workflows/ci.yml`) runs on every PR and push to `main`, in parallel jobs. `checks` is lint, typecheck and `pnpm run build`. It and `unit` download the game's assets in a step of their own. `unit`, `db`, `worker` and `sims` each run one kind of test, as `AGENTS.md` lists them, and `db` runs `db/tests/run.sh` too. `db` and `worker` each have a Postgres of their own. The last job, `verify`, passes once all the others have, so it's the one check for branch protection on `main` to require. It leaves the formatting to Workers Builds.

### Postgres

The hosted databases are on PlanetScale, in the database `aceface`, both in AWS us-east-1: branch `main` on PS-5 for production, with a daily backup kept 14 days, and branch `preview` on PS-DEV, which every preview shares. `placement` in `cloudflare.config.ts` runs the Worker in the same region, set in `POSTGRES_REGION` (`cloudflare.resources.ts`), so a move of the databases changes it too.

The Worker reaches each one through a Hyperdrive config, whose id is in `cloudflare.resources.ts`. Caching is off in both, since a cached read could still show a session that has signed out. `cf hyperdrive replace` turns it back on, so change a config with `cf hyperdrive edit`.

When a branch's migration has reached the preview database and is then changed or dropped, the database no longer matches `db/migrations/`. **You:** run `pnpm db:reset:preview` with `PREVIEW_MIGRATION_DATABASE_URL` set in your own terminal. It drops everything in the preview database and migrates it again from your checkout.

To add a database branch, in this order:

1. **You:** create the branch in PlanetScale, on Postgres 18 in AWS us-east-1.
2. **You:** as the branch's default `postgres` role, on port 5432, run `psql "<its URL>" -f db/roles.sql`.
3. **You:** in `psql` as that role, set a password for each login with `\password aceface_owner` and `\password aceface_worker`. They sign in as `aceface_owner.<branch_id>` and `aceface_worker.<branch_id>`.
4. **You:** create a Hyperdrive config that connects as `aceface_worker.<branch_id>` on port 5432, then run `! pnpm exec cf hyperdrive edit <id> --caching-disabled`.
5. Put the config's id in `cloudflare.resources.ts` and bind it in `cloudflare.config.ts`. A branch that replaces `preview` also needs its `<branch_id>` in `PREVIEW_BRANCH_ID` there, or `pnpm db:reset:preview` refuses its URL.
6. **You:** add the URL of `aceface_owner.<branch_id>`, on port 5432, as a build variable, as listed above. Migrations take a lock that a pooler would lose, so it's never the pooler's port or Hyperdrive.

## Roadmap

Work is tracked in [GitHub issues](https://github.com/cl-ansy/aceface/issues), with status on the [AceFace project board](https://github.com/cl-ansy/aceface/projects). An [initiative](https://github.com/cl-ansy/aceface/issues?q=is%3Aissue%20label%3Ainitiative) is a run of numbered phases, which are its sub-issues.

## Design

[DESIGN.md](DESIGN.md) is the UI's design. The Dev panel, opened by `?dev` in the address, has a Style guide switch that shows every token and component. `app/styles/AGENTS.md` describes the tokens and the contrast test.
