# Phase 2 plan: retire Firebase

## Goal

Nothing of AceFace runs on Firebase or Google Cloud, and nothing can. The GitHub secret, the deploy service account and the web API key are gone, billing is off, the `aceface-49d4b` project is shut down, and `aceface.firebase` is archived. Nothing gets migrated: chips are play money, and players start fresh on the phase 7 backend.

Almost all of this happens in the owner's accounts, so most steps are **You:** steps. The repo change is one docs commit at the end.

Claims are marked **checked** (with what was read or run) or **unchecked**. Checks ran on 2026-12-18 from this machine, with `gh` logged in as `cl-ansy` and a local clone of `aceface.firebase`. Nothing on Google Cloud or the Firebase console was read.

## Where things stand

- Phase 1 is live. `https://aceface.io/` returns 200 with `server: cloudflare` (**checked**, curl).
- The old Firebase Hosting site still serves. `https://aceface-49d4b.web.app/` returns 200 (**checked**, curl). Phase 1 left it up, frozen at its last deploy with the login dialog.
- The web API key is in this public repo's history. Commit `8ba64b1` added it to `next.config.mjs`, and phase 1 commit `e1ce04b` removed it (**checked**, `git log -S`). The project ID is `aceface-49d4b`, sender ID `509486152466`. There's no `measurementId` anywhere in history, so the web app never used Google Analytics (**checked**, `git log -S`). Whether the project has an Analytics property linked anyway is **unchecked**.
- The only secret the old workflows read is `FIREBASE_SERVICE_ACCOUNT_ACEFACE_49D4B`, apart from `GITHUB_TOKEN` (**checked**, `firebase-hosting-merge.yml` before `bd31e83` and `firebase-hosting-pull-request.yml` before `cefacaa`).
- GitHub has one secret to delete. `cl-ansy/aceface` has `FIREBASE_SERVICE_ACCOUNT_ACEFACE_49D4B` (created 2024-04-17) and no variables, environments, deploy keys or webhooks, and its only active workflow is CI (**checked**, `gh secret list`, `gh variable list`, `gh api`). `cl-ansy/aceface.firebase` is private and not archived, with no secrets, variables, environments, deploy keys, webhooks or workflows (**checked**, same commands and the clone).
- `aceface.firebase` deploys Firestore rules and indexes plus one Cloud Function, `createUserWallet`, a v1 auth `onCreate` trigger on the Node 18 runtime (**checked**, `firebase.json`, `functions/package.json`, `functions/src/index.ts`). Its last commit is from 2024-05-09 (**checked**, `git log`). Whether the function was ever deployed is **unchecked**.
- No `.env.development` exists on this machine (**checked**, `find` under `$HOME` to depth 4, plus the main checkout and the phase 1 worktree). `.gitignore` covers `.env*.development`, and git history has no such file (**checked**).
- The Firebase CLI isn't installed and `~/.config/configstore/` doesn't exist, so there's no CLI token to log out of (**checked**, `which`, `ls`). Phase 0 removed `firebase-tools` from the repo. `gcloud` isn't installed either (**checked**).

## Out of scope

- Moving any data. Firestore, Auth users and wallets are deleted with the project.
- Copying `SCHEMA.md` or `StateDiagram.drawio.xml` into this repo. No later phase needs them (see Decisions).
- Deleting the phase 1 worktree at `~/Code/dump/worktrees/phase-1-frontend`. That's cleanup for whoever owns it, not Firebase.
- The `aceface.io` DNS records. Phase 1 already removed the Firebase `A` and `TXT` records.

## Steps

The order is credentials, then billing, then the project. A shut-down project sits in `DELETE_REQUESTED` for 30 days, and Google's docs don't say whether its API keys and service account keys stop working at shutdown (**checked**, Resource Manager "Delete and restore projects" and the Firebase Help "Delete your project" page, read through search). Deleting them first means the answer doesn't matter.

Steps 1 to 7 are all **You:** steps. An agent running this plan with `/work` stops at step 1, and picks up at commit 1 once you say the console work is done.

1. **You: look before deleting.** Read-only checks whose answers shape the later steps.
   - Firebase console, project `aceface-49d4b`, Build, Authentication, Users. Note whether any accounts belong to real people (emails you don't recognize as your own test accounts). If any do, decide whether they get a notice before step 6. Firebase Auth has no "email all users" feature, so a notice means your own mail (**unchecked**).
   - Firebase console, Project settings (gear), Integrations, Google Analytics. If a property is linked, it lives in your Analytics account and the project deletion won't remove it (**unchecked**). Delete it in Analytics, Admin, Property settings, or leave it.
   - Firebase console, Build, Functions. Note whether `createUserWallet` is listed. That answers step 5's billing question.
   - Verify: you know whether anyone needs a notice and whether the project is on Blaze.
2. **You: delete the GitHub secret.** `! gh secret delete FIREBASE_SERVICE_ACCOUNT_ACEFACE_49D4B -R cl-ansy/aceface`. It's the only one on either repo (see Where things stand).
   - Verify: `! gh secret list -R cl-ansy/aceface` no longer lists it.
3. **You: delete the deploy service account.** Google Cloud console, project `aceface-49d4b`, IAM & Admin, Service Accounts. `firebase init hosting:github` creates one with an ID like `github-action-<digits>@aceface-49d4b.iam.gserviceaccount.com` (**unchecked**, from memory of the CLI). Open it, delete every key on the Keys tab, then delete the account. A deleted service account stays disabled and restorable for 30 days (**checked**, same Google Cloud docs), so deleting it is enough.
   - Leave the default accounts (`firebase-adminsdk-...`, the App Engine and Compute ones) to the project deletion. Phase 1 deleted nothing that uses them, and they can't leave the project.
   - Verify: the Service Accounts list has no `github-action-` account.
4. **You: delete the web API key.** Google Cloud console, project `aceface-49d4b`, APIs & Services, Credentials. Delete the browser key Firebase created (labelled "Browser key (auto created by Firebase)" in projects of that era, **unchecked**). Firebase's docs say deleting an app leaves its API keys behind for manual cleanup (**checked**, Firebase Help, through search), so don't count on the project to take it. Deleted keys are restorable for 30 days (**checked**).
   - Verify: Credentials shows no API keys.
5. **You: turn off billing.** Google Cloud console, Billing, Account management, find `aceface-49d4b` under the projects linked to the billing account, Actions, Disable billing. If the project shows no billing account, it was on the Spark plan and there's nothing to do. Google's docs say to disable billing by hand before a shutdown, because charges can run until the billing cycle ends (**checked**, Resource Manager docs, through search). Deploying functions on a current runtime like Node 18 needs the Blaze plan, so if step 1 found `createUserWallet` deployed, billing is on (**unchecked**, from memory of Firebase's pricing docs).
   - Verify: the project's Billing page says it has no billing account.
6. **You: shut down the project.** Firebase console, Project settings, General, Delete project, then confirm. Or Google Cloud console, IAM & Admin, Settings, Shut down, with project ID `aceface-49d4b`. Either one stops traffic serving and disables every Firebase and Google Cloud service in the project (**checked**, Firebase Help "Delete your project"). That takes the Hosting site, the `aceface.io` custom domain on it, the Cloud Functions trigger, Firestore and the Auth users with it.
   - Verify: `curl -sS -o /dev/null -w '%{http_code}\n' https://aceface-49d4b.web.app/` no longer returns 200, and the Google Cloud console lists the project under "Pending deletion". What status the old site returns is **unchecked**.
7. **You: archive the old repo.** `! gh repo archive cl-ansy/aceface.firebase`. Archiving makes it read-only and keeps the history.
   - Verify: `! gh repo view cl-ansy/aceface.firebase --json isArchived` prints `true`.

### Commit 1: Retire Firebase in the docs

Lands after step 7, so the docs describe what's true.

- `AGENTS.md`, Project paragraph: drop "Firebase to Cloudflare" from the roadmap summary, since that move is done.
- `AGENTS.md`, Commands: "anything on Cloudflare or Firebase outside a merge" becomes "anything on Cloudflare outside a merge". Keep the hook sentence as it is; the hook still asks before `firebase` and `gcloud`.
- `AGENTS.md`: delete the "Backend: the `aceface.firebase` repo" section. Nothing later reads that repo, and the Firebase setup it describes no longer exists.
- `docs/ROADMAP.md`: check the phase 2 box, and change "Phase 2 runs as soon as the phase 1 deploy is live" under Order to past tense.
- Verify: `pnpm format:check` passes, and `git grep -n -i firebase -- AGENTS.md README.md` shows only the hook sentence.

## Roadmap mapping

| Old roadmap item                                               | Where                                          |
| -------------------------------------------------------------- | ---------------------------------------------- |
| Delete `FIREBASE_SERVICE_ACCOUNT_ACEFACE_49D4B` from `aceface` | 1, 2                                           |
| Check `aceface.firebase` for Actions secrets and delete any    | None there (see Where things stand)            |
| Delete the deploy service account's keys, then the account     | 3                                              |
| Delete or restrict the Firebase web API key                    | 4 (delete)                                     |
| Delete the local `.env.development`                            | Already gone (see Where things stand)          |
| Run `firebase logout`                                          | Nothing to log out of (see Where things stand) |
| Check Firebase Auth for real users, decide on notice           | 1                                              |
| Unlink billing if on Blaze                                     | 5                                              |
| Remove the `aceface.io` custom domain from Firebase Hosting    | 6, with the project (see Decisions)            |
| Delete the Firebase functions, then the project                | 6, with the project (see Decisions)            |
| Archive the `aceface.firebase` repo                            | 7                                              |

## Decisions

- **Delete the API key, don't restrict it.** Nothing uses it since phase 1, and a restriction is one more setting to get right on a key that's about to be orphaned.
- **No separate step to remove the Hosting custom domain or the functions.** Shutting the project down stops Hosting traffic and disables Cloud Functions (**checked**, Firebase Help). `aceface.io` no longer resolves to Firebase (**checked**, it answers from Cloudflare), so the custom domain entry has nothing left to serve. Deleting each by hand first would add console steps with no effect on the outcome.
- **Credentials before the project.** The docs leave open whether keys die at shutdown, and the 30-day pending window is long. Steps 2 to 4 close that gap without depending on the answer.
- **Billing off before shutdown.** That's Google's own advice, and restoring a project doesn't relink billing (**checked**, Resource Manager docs), so there's no downside.
- **Archive `aceface.firebase` and leave it out of the docs.** No later phase needs it. `docs/rules.md` covers everything in `StateDiagram.drawio.xml` and settles each gap the roadmap's phase 4 listed from it: insurance (§5), the ten-value peek (§6), dealer play (§8), timeouts and disconnects (§11) and the reshuffle (§2) (**checked**, read the diagram's labels against `rules.md`). `SCHEMA.md` is a Firestore document model, and phase 7 uses D1 and Durable Objects. `triggers.ts` only backs the 1000 starting balance, which `app/state/wallet.ts` already has. Archiving instead of deleting keeps the history at no cost.

## Risks

- **Restore window.** For 30 days anyone with owner rights on the project can restore it (**checked**). The deleted deploy account and API key have their own 30-day restore, so a restore alone doesn't bring them back (**unchecked**).
- **The API key stays in git history.** Deleting it in Google Cloud is the fix. Rewriting the history of a public repo isn't worth it for a key that's public by design and soon dead.
- **Nothing on Google Cloud was read.** The service account name, the key label, the billing plan and any linked Analytics property are all **unchecked**. If the console shows something this plan doesn't cover (a second service account with keys, another API key, another project), handle it the same way and note it in the PR body.

## Done when

- `FIREBASE_SERVICE_ACCOUNT_ACEFACE_49D4B` is gone from `cl-ansy/aceface`, and `aceface.firebase` has no Firebase secrets.
- The deploy service account and the web API key are deleted.
- `aceface-49d4b` has no billing account and is pending deletion, and `aceface-49d4b.web.app` no longer serves the app.
- `cl-ansy/aceface.firebase` is archived.
- `AGENTS.md` describes Firebase as gone, and the phase 2 box in `docs/ROADMAP.md` is checked.
