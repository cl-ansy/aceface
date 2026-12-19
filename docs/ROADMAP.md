# AceFace roadmap

The roadmap is a list of initiatives. An initiative is a run of numbered phases toward one outcome, and one runs at a time. Each phase gets its own implementation plan in `docs/plans/` before work starts. Once a plan exists, its section here shrinks to a brief overview and a link, with one checkbox for the whole phase, and the plan holds the detailed steps. A plan lands as one PR, with a commit per section, and splits into more PRs only when CI/CD needs it. Check items off here as they land.

When every item in an initiative is checked, its section shrinks to one line under Done that links its plans. The next initiative comes from the Backlog. Its phases are numbered from 1, and its plan files are named `<initiative>-<n>-<topic>.md`, such as `lobby-1-table-list.md`. Rebuild's plans keep their `phase-<n>-` names.

## Rebuild

Take the paused Next and Firebase app to blackjack that plays online on Cloudflare. It's done when one table plays a full round end to end, first on `LocalTable` and then with anonymous players online.

### Order

Phases run in number order, with three that can overlap and one that runs early. Phase 3 is research with no code dependencies, so it can start any time, as long as it finishes before phase 4. Phase 5 can start any time after phase 1 and runs alongside the rest; its card build script comes first, because the phase 6 card layer needs it, and its asset pipeline lives in its own repo.

- Phase 2 ran as soon as the phase 1 deploy was live. After that nothing used Firebase, so there was no reason to keep the project, its keys or its sign-in trigger around.
- The reducer from phase 4 is what makes `LocalTable` playable, and the phase 7 dealer reuses it unchanged. Phase 6 animates the events phase 4 produces, so by phase 7 the game is playable and animated locally.
- Phase 8 comes after phases 4, 5 and 6, so the redesign lands on a working, animated game with fixed models. It runs before phase 7, since it needs only `LocalTable`, and phase 7 then builds its seat picker, sign-in dialogs and connection line once, on the new theme.
- Phase 9 keeps the pack table's layout and felt height, so it can start once phase 5 merges and run alongside phases 6, 7, 8 and 10. Phase 10's felt logo sits on either table.
- Phase 10 comes after phases 7 and 8. It designs phase 7's online pieces in phase 8's bars, and the domain decision touches what phase 7 ties to the domain.

### 0. Baseline: pnpm, install and typecheck

A known starting point before the migration moves files around. Switch to pnpm at the same resolved versions, pin Node 26, drop the Firebase deploy tooling, get `next dev` and `tsc --noEmit` working, and add a typecheck CI job. Stricter types wait for phase 1.

- [x] [Phase 0 plan](plans/phase-0-baseline.md)

### 1. Frontend first, working without a backend

One PR in eight commits. Guest play with Firebase removed. Next becomes Vite with `cf init`, plugin v2 and `cloudflare.config.ts`, with the `src/` to `app/` move and Tailwind 4. Workers Builds deploys production and previews with the `cf` commands, and `aceface.io` moves from Firebase Hosting to the Worker. Oxlint with Cloudflare's type-aware preset replaces ESLint, next to Prettier, `tsc` on TypeScript 7 and Vitest, each with its own config. Then the `TableConnection` interface with a `LocalTable` that keeps today's mock behavior until phase 4.

- [x] [Phase 1 plan](plans/phase-1-frontend.md)

### 2. Retire Firebase

Runs once the phase 1 deploy is live. Nothing gets migrated: chips are play money, and players start fresh on the new backend. Delete the GitHub secret, the deploy service account and the web API key first, then turn off billing and shut the project down, since a shut-down project sits 30 days before it's gone. Archive `aceface.firebase`; nothing later needs it. Nearly every step is in the owner's accounts; the repo change is one docs commit.

- [x] [Phase 2 plan](plans/phase-2-retire-firebase.md)

### 3. Blackjack rules

Research and writing, no code. Write the real casino rules up in `docs/rules.md` from regulator texts, pick the default table rules (7 seats, one per betting box on the felt), decide which ones a table can override, and turn them into scenario files that phase 4's tests run.

- [x] [Phase 3 plan](plans/phase-3-rules.md)

### 4. Build the state machine

One PR in thirteen commits. A pure reducer in `game/blackjack/` plays blackjack from the phase 3 rules, with a validated `TableRules` kept in table state, host-supplied time and shuffles, and numbered events. All 48 phase 3 scenarios run as tests. It also exports the per-viewer view and event redaction that keep the hole card and shoe order off the client. `LocalTable` runs the reducer with real shuffles and no timers, since it only seats one player, and a bare HUD makes a round playable.

- [x] [Phase 4 plan](plans/phase-4-state-machine.md)

### 5. Models and scene

Two repos. `aceface-assets` gets a scripted pipeline: a card build that cuts the 52 faces and the back from the tykryk sheets into per-card KTX2 files (first, since phase 6's card layer needs it), the table rebuilt from the original maps as 2048 KTX2 with one single-sided material and the dealer rule painted off the felt, and the bar stool and chips. This repo serves only models the scene renders, so the chips wait for phase 6. It drops the Editorial cards, renders the new ones through the existing per-card instancing until phase 6, self-hosts the KTX2 transcoder, places a stool at each of the seven seats, fixes the camera and controls, and adds image-based lighting, shadows and a plain floor.

- [x] [Phase 5 plan](plans/phase-5-models.md)

### 6. Table animation

Animation problems are part of why the project stalled, so this gets its own phase, with a fixed flow and tests. One PR in seventeen commits, plus three in `aceface-assets`. The spring animation library goes first, then React 19, R3F 9, drei 10 and three 0.187. A timeline outside React turns each event into tracks by diffing a layout of the displayed view, which `game/` rebuilds from events, and one `useFrame` plays them through one `InstancedMesh` of cards with a KTX2 texture array and one per chip denomination. Seven seats get slots, the hole card flips with its face swapped in while edge-on, and the HUD, its actions and an `aria-live` region follow `displayedSeq`. Snapshots and instant mode place everything at rest, and a dev page replays the phase 3 scenarios to tune timing. A follow-up in the same PR derives card and chip spacing from their sizes, with tests that hold the sizes to the shipped assets, fills the dealer's rack with a float and puts each seat's balance on the table as a purse.

- [x] [Phase 6 plan](plans/phase-6-animation.md)

### 7. Backend

One PR in eleven commits. The same Worker serves the app and an API, with `runWorkerFirst` for `/api/*` and `/table/*`. D1 holds Better Auth's tables, wallets, a ledger and round history, in raw SQL with numbered migrations. Better Auth signs guests in on load behind Turnstile, and email one-time codes keep a guest's account or sign in elsewhere, with no passwords. Money moves in keyed batches that can't overdraw or double-apply. One SQLite-backed Durable Object per table runs the phase 4 reducer over a hibernating WebSocket, with one alarm, spectators, and an outbox for D1 writes. A player may hold up to two seats, each with its own buy-in and balance. `RemoteTable` connects the app, and production switches to it. The owner picks Workers Free or Paid first, since email to any address needs Paid.

- [ ] [Phase 7 plan](plans/phase-7-backend.md)

### 8. Theme and table UI

Runs after phase 6 and before phase 7. One PR in eight commits. Both themes from the mocks ship, switched by `data-theme` with soft brutal the default, and commit 2 builds them with a contrast test and a dev style guide the owner signs off before anything is restyled. On `LocalTable`, a panel in the top-right corner takes the rules button and the wallet, a bottom bar takes the bet control and the actions, badges show every hand's total and result at the table, and a placard and a dialog show the table's rules. Every action gets a single-letter key.

- [x] [Phase 8 plan](plans/phase-8-table-ui.md)

### 9. A table built in code

The pack's table has a wood rail, wood grain mapped as one bent strip, faceted curves, no seams between its parts, and a felt print capped at 2048. This phase builds the table top in code from the pack table's measured shape: a padded leather rail, wood trim in planks, round cup holders, a recessed chip tray and a felt printed with vector text and lines, with CC0 materials. `?table=pack` and `?table=built` switch between the two until the owner signs off, with the layout, cup holders and `BETTING_BOXES` exactly as they are. Once the built table is the default, the boxes spread out so neighbouring seats can split sideways without their hands overlapping.

- [ ] [Phase 9 plan](plans/phase-9-table.md)

### 10. Brand and online UI

One PR in five commits, plus three in `aceface-assets`. The owner decides the name and domain, the currency's name and symbol, and the logo first. The brand reaches the favicon set, the corner panel, a drawn currency symbol on every amount, the card back, a logo decal on the felt and the floor. Phase 7's online pieces get their design: Sit buttons at the boxes, an account menu, the connection line and a sentence for every rejection.

- [ ] [Phase 10 plan](plans/phase-10-brand.md)

### Across phases

- [ ] Play money only: a made-up currency worth the same as dollars, decimals included, that's never called dollars or shown with `$`, and never sold.
- [ ] Set a mobile performance budget: load time and frame rate on a mid-range phone
- [ ] Observability: Workers logs, plus an error trail for failed table actions
- [ ] Keep `AGENTS.md`, the README and this roadmap current as each phase lands

## Done

Nothing yet. Rebuild is the first initiative.

## Backlog

- [ ] More games, after blackjack. House-banked games such as roulette or baccarat fit the table model as it is: each gets its own reducer under `game/`, next to `game/blackjack/`, and its own scene under `app/scene/`. Player-against-player poker (a pot, no house bank, collusion) would be an initiative of its own.
- [ ] Lobby: a table list from D1, once there's a second table or a second game
- [ ] A client router (React Router or TanStack Router), once there's a lobby
- [ ] Provable fairness: commit to a hash at shuffle time and reveal it at the end
- [ ] Stats
- [ ] Leaderboards. A raw balance board ranks luck and max bets, since the house edge wins over enough hands, so rank something else:
  - Runs: each re-up through phase 7's daily refill starts a run, and the board ranks each player's best peak from 1,000.00 before going broke or cashing out. Phase 7's ledger writes a `refill` row for each one.
  - Daily seeded shoe: everyone plays the same shuffle that day, solo, and compares results. The reducer is pure and the shuffle order comes from the host, so a challenge is a seed and a local table.
  - Strategy accuracy: how often a player's action matches the best one for the cards they can see, with a minimum number of hands. Pairs with the card counting trainer.
  - Seasons: everyone starts a week or a month at the same stake with no refills, tracked apart from the wallet.
  - Longevity: hands played before needing a refill.
  - Table session: net for the players at your table this session.
- [ ] Chat
- [ ] Private tables: a player creates a table, sets its rules and its chips, and invites people with a link. It isn't listed anywhere.
  - Rules: the creator picks from what `tableRulesSchema` allows, so the form and the server validate against the same schema.
  - Chips come from the creator, not the wallets. The creator sets the buy-in and how re-ups work: on request with their approval, automatic up to a limit, or none. A buy-in or re-up at a private table never touches a wallet or phase 7's ledger, and leaving never cashes out, or a creator could mint credits for friends. Each player's balance stays with the table, in its Durable Object, so they can leave and sit back down with it.
  - The reducer's `join` already takes the seat's balance from the host, so buying in needs no reducer change. A re-up does: a host intent that adds to a seated player's balance between rounds.
  - Leaderboards and stats leave private tables out, since their chips are whatever the creator hands out.
- [ ] Custom draw animations
- [ ] Flourishes: cosmetic moves a player sets off while they wait, played for the whole table. The first is the chip riffle, a button that splits a stack from your purse in two and riffles them back together, the one-handed thumb shuffle players do at a real table. Chips only, no hand.
  - A flourish plays outside the timeline, so it never holds up a deal or `displayedSeq`. `TablePlayer`'s frame callback draws the flourish's slots after the timeline's own and invalidates while it runs. The moment the timeline moves one of those slots (a bet, a payout), or instant mode turns on, the flourish stops and the slots redraw from the timeline.
  - Everyone at the table sees it, through a cosmetic message on the table connection beside the reducer's intents, never one of them: kept out of the event log and snapshots, and rate-limited by the server. The message names the flourish, so a new one adds a name and its motion.
- [ ] The shoe as a stack of cards, with no case. Today the layout's `shoe` key is one face-down card at `SHOE_POSE`. It becomes a stack whose height follows `shoe.remaining`, and each deal comes off the stack.
  - One box mesh, the back on top and card edges on the sides, scaled to the count, costs less than an instance per card.
  - Six decks are 312 cards, about 0.94 tall at `CARD_THICKNESS`, nearly a card's length, so the stack may lean on its edge the way a dealer's shoe holds it.
  - Showing the cut card in the stack needs the view to say how many cards sit above it. That's public: players at a real table can see the cut card in the shoe.
- [ ] Bigger chips and a fuller purse. A purse shows at most `MAX_PURSE_CHIPS` (40) chips, broken largest first, and 50 is the pack's biggest chip, so every balance from 2,000 credits up looks the same.
  - Add 100, 500 and 1,000 chips, in colours the pack's five don't use, since its 50 is the black a casino gives 100. `aceface-assets` recolours the pack's chip texture and prints the new values as `Chip100`, `Chip500` and `Chip1000` in the GLB. This repo adds them to `CHIP_DENOMINATIONS`, the purse's columns, the rack float and the bet control, where a 500 chip bets the table's maximum in one tap.
  - Break a purse with no chip bigger than a twentieth of the balance, so it never shrinks as the balance grows: 1,000 stays 20 fifties, 4,500 is 45 hundreds and 50,000 is 50 thousands. Largest first alone would draw 4,500 as five chips.
  - Raise `MAX_PURSE_CHIPS` and give the purse a second row of columns for the balances in between.
- [ ] Basic strategy helper, optional. A pure `game/blackjack/strategy.ts` computes the best play for the table's `TableRules` (an infinite-deck EV calculation covers every rules combination, where hardcoded charts don't). The overlay, the strategy accuracy leaderboard and the card counting trainer all build on it.
  - Modes to choose from: highlight the recommended action button, a hint on request, feedback after a mistake ("Basic strategy doubles 11 against a 6"), or the chart with the current cell lit.
  - Hands played with the helper on are recorded on the server and left out of the strategy accuracy board and the daily seeded shoe, or the helper is off for ranked play.
- [ ] Card counting trainer

### Stretch: walkable casino floor

- [ ] A Floor Durable Object per floor for avatar presence (about 10 position updates a second, smoothed on the client), pushing a summary of each table
- [ ] The client opens table sockets for the two or three nearest tables and closes them when the player walks away
- [ ] Build the scene on `FloorCamera`/`FloorControls`/`FloorMesh`, with low-detail distant tables drawn from the summaries
- [ ] Split into floor instances if one floor gets past low hundreds of players
