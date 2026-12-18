# Phase 4 plan: the state machine

Plan for roadmap phase 4. It builds the blackjack reducer in `game/`, runs every phase 3 scenario against it, adds the view and event redaction both hosts share, and puts `LocalTable` on the reducer so one table plays a full round in the browser.

Codebase claims come from reading the repo at `389a90a`. Nothing here ran in a scratch copy, and claims about library or tool behavior are marked **unchecked**.

## Goal

`game/` exports a pure reducer that plays blackjack as `docs/rules.md` describes, reading every rule decision from a validated `TableRules` frozen into table state. Every scenario in `docs/scenarios/` passes, once per variant. `game/` also exports the per-viewer view and the event redactor, and neither ever carries the hole card before its reveal or the shoe order. `LocalTable` runs the reducer, shuffles, and drives the timers, and a bare HUD lets the local player bet and play rounds.

## Out of scope

- Animation, seat slots for seats 6 and 7, the dealer's cards in the 3D scene, and split hand layout. Phase 6. Cards keep rendering through today's `Player.tsx` springs, re-animation flaw included.
- The HUD's look. Phase 8 redesigns it. Phase 4's HUD is text and buttons, enough to play.
- `RemoteTable`, the Durable Object, player ids, one user in two seats, and how a rejection travels over the wire. Phase 7.
- Choosing a seat or leaving from the UI. The reducer handles `join` and `leave` and the scenarios test them, but `LocalTable` seats its one player when it's created. A seat picker waits until there's someone to share the table with.
- Renaming intents or events. Phase 4 keeps the phase 3 names (see Decisions).
- Provable fairness (backlog).

## Steps

One PR, thirteen commits, each passing `pnpm verify` and its own Verify line. Commits 1 to 3 lay down types and the scenario runner. Commits 4 to 9 build the reducer one round stage at a time, and each turns on the scenarios it covers. Commit 10 adds redaction, 11 and 12 put the reducer in the app, and 13 updates the docs.

The scenario test runs from commit 3 on. A `PENDING_SCENARIOS` set in it skips the scenarios the reducer can't play yet. Each commit removes the ids it turns on, and commit 9 deletes the set. The lists below were sorted by the intents, upcards and rules each scenario uses, so a scenario may turn out to need a later commit; move it rather than stub the feature. A scenario that fails once it's on is a reducer bug or a fixture bug, since phase 3 worked out every expectation by hand. Check it against `rules.md` before changing either, and fix a fixture in its own commit that says what was wrong.

Until a commit implements an action, the reducer refuses it with `wrongPhase`.

### Commit 1: `CardName` and hand values

- `game/cards.ts`: `SUITS` and `RANKS` become `as const`, with `Suit`, `Rank` and `` CardName = `${Suit}${Rank}` `` derived from them. `DECK` becomes `readonly CardName[]`. Add `isCardName`, `cardValue`, `handValue(cards)` returning `{ total, soft }`, and `isTwoCardTwentyOne(cards)`. Whether a two-card 21 is a blackjack depends on whether the hand came from a split, so that check lives with the hand state in commit 3. Delete the `Card` type; nothing imports it.
- Tests: A-6 is soft 17, A-6-T is hard 17, A-A-9 is soft 21, A-A is soft 12, every ten-value card counts 10, a three-card 21 isn't a two-card 21, and `isCardName` refuses `"0"`, `"H1"` and `"HA "`.
- Verify: `pnpm test`.

### Commit 2: `TableRules`

- `game/rules.ts`: the `TableRules` type and `DEFAULT_TABLE_RULES` from `rules.md` section 12, a zod schema with the section 12 ranges, and `createTableRules(overrides: Partial<TableRules>): TableRules`, which merges the overrides over the defaults, validates once, and returns a frozen object. The fixed rules are named constants in the same file: 7 seats, blackjack pays 3 to 2, insurance pays 2 to 1, insurance is half the bet, and 3 missed windows release a seat.
- Tests: the defaults validate, each range's edges pass and one past each edge fails, `minBetCents` over `maxBetCents` fails, a bet limit that isn't whole dollars fails, and the result is frozen.
- Verify: `pnpm test`.

### Commit 3: State, intents, events and the scenario runner

- `game/state.ts`: `TableState` and its parts (sketch under Reducer contract). `Hand` is `readonly CardName[]`. `createTable(rules)` returns a table with no seats and `pendingShuffle` set to the full shoe.
- `game/intents.ts`: `PlayerAction` (what a seat does, with no seat number), `TableIntent` (the reducer's input: a `PlayerAction` plus its `seat`, or a host intent, `timerExpired` or `shuffle`), and `RejectReason` with the six reasons from `rules.md` section 11.
- `game/events.ts`: `TableEvent`, a union on `type` with the `rules.md` section 13 names. Every event carries `seq`.
- `game/reducer.ts`: `reduce(state, intent, now)`, refusing everything with `wrongPhase` until commit 4.
- `game/testing/scenarios.ts`: a strict zod schema for the `rules.md` section 13 format, so a typo in a fixture fails at load instead of being ignored, plus the loader and the runner. The runner:
  - creates the table with the scenario's rules and the variant's on top, answers the first shuffle with `shoeTop` followed by the rest of the shoe, and joins the `seats`, dropping the events from that setup
  - runs each intent and records its events and any rejection. A `timerExpired` gets the open deadline's id when its `timer` names the open window, and an id that never matches otherwise, so the reducer ignores it. A `shuffle` becomes a full order: `top`, then the rest of `state.pendingShuffle`.
  - reads `dealer`, `hands`, `insurance` and `rounds` from the `roundEnded` events, which carry each round's summary, and `balances` and `seated` from the final state. A seat that left gets its balance from its `seatLeft` refund plus its later settlement credits, which is the same sum a host writes to that player's wallet.
  - checks `events` as an ordered subsequence of event types
- `game/scenarios.test.ts`: `describe.each` over the files and `it.each` over the variants, with all 48 ids in `PENDING_SCENARIOS`.
- Typecheck: the runner reads `docs/scenarios/` with `node:fs`, and `tsconfig.game.json` has `types: []`. Exclude `game/**/*.test.ts` and `game/testing/` from it, and add a `tsconfig.game-test.json` with `types: ["node"]` that includes them, referenced from `tsconfig.json`. The production files keep their no-Node, no-DOM check, and the oxlint ban on app imports covers both since it matches `game/**`.
- Tests for the runner itself: subsequence matching, the shoe built from `shoeTop` for one and six decks, and a `shoeTop` with too many copies of a card fails to load.
- Verify: `pnpm verify` passes, with 48 scenarios reported as skipped.

### Commit 4: Seats, betting and the shoe

- `join`, `leave` outside a round, `bet` (placing or replacing), `withdrawBet` and `sitOut`.
- The betting window opens on the first bet, sets `nextDeadline` to `now + bettingWindowMs`, and closes on `timerExpired` or once every seated player has bet or sat out. Closing emits `betsLocked`. A seat that misses its third window in a row is released right after `betsLocked`.
- A `leave` before bets lock refunds the bet and frees the seat.
- Bet limits, whole dollars and balance, with the refusal order from `rules.md` section 13. A bet leaves the balance when placed and comes back on withdraw or a replacement.
- `shuffle` answers `pendingShuffle`. An order that isn't a permutation of the cards the reducer asked for throws, because that's a host bug. A `shuffle` nobody asked for is refused with `wrongPhase`.
- `game/shoe.ts`: `shuffleCards(cards, randomInt)`, a Fisher-Yates shuffle that takes its random source, so both hosts share it and pass their own.
- Unit tests in `game/reducer.betting.test.ts`: one per rule above, plus `seq` numbering and a stale betting timer that changes nothing.
- No scenarios turn on. Every one of them deals.
- Verify: `pnpm verify`.

### Commit 5: Deal, peek, turns, dealer play and settlement

- The deal in seat order, skipping seats without a bet: one card each, dealer up, a second card each, dealer hole.
- The peek on an ace or ten-value upcard. Ace up peeks at once here, and commit 6 puts the insurance window first. A dealer blackjack reveals the hole card and settles the round.
- Turns in seat order with `turnTimeoutMs`. `hit`, `stand`, a hand reaching 21 stands with no intent, a bust moves on, a natural takes no turn, and a turn timeout stands.
- `leave` after bets lock: the seat frees, its hands stand when their turn comes, and they still settle.
- Dealer play under `dealerHitsSoft17`, and the no-live-hands rule from `rules.md` section 8, which still reveals the hole card.
- Settlement per the outcomes table in `rules.md` section 9, then `roundEnded` with the round summary. The table goes back to waiting, so the next bet opens the next window, and a player who joined mid-round can bet in it.
- Turns on 23 scenarios: `bet-above-maximum`, `bet-below-minimum`, `bet-change-and-withdraw`, `bet-over-balance`, `betting-closes-when-all-bet`, `blackjack-against-low-card`, `blackjack-against-ten-peek-clears`, `blackjack-pays-750-on-five`, `both-blackjack-push`, `bust-loses-when-dealer-busts`, `deal-order-skips-empty-seats`, `dealer-blackjack-ten-up`, `dealer-bust-pays-every-live-hand`, `dealer-draws-to-17`, `dealer-multi-card-soft-17`, `hand-at-21-stands`, `join-mid-round-dealt-next-round`, `new-round-after-settlement`, `out-of-turn-intent-refused`, `player-leaves-mid-hand`, `seat-released-after-three-missed-windows`, `seat-without-bet-sits-out`, `turn-timeout-stands`.
- Verify: `pnpm verify`, with those 23 passing.

### Commit 6: Insurance and even money

- On an ace up, one insurance window for every seat at once, before the peek, with `insuranceWindowMs`. Seats with a blackjack are offered even money, the rest insurance if their balance covers half the bet. The window closes when every offered seat has answered or on timeout, and an unanswered seat declines.
- Even money settles that hand at once with `handSettled`. Insurance settles at the end of the round with `insuranceSettled`.
- A seat that left before the window declines without waiting.
- Turns on 6 scenarios: `dealer-blackjack-insurance-declined`, `dealer-blackjack-insurance-even-money`, `dealer-soft-17`, `even-money-taken-no-dealer-blackjack`, `insurance-lost-play-continues`, `insurance-window-timeout`.
- Verify: `pnpm verify`.

### Commit 7: Double and surrender

- `double` on the first two cards under `doubleOn`, for the full bet, then one card. Not on a two-card 21.
- `surrender` under `surrender: "late"`, as the hand's first decision, never on a split hand. It settles at the end of the round for half the bet.
- Turns on 8 scenarios: `double-on-eleven`, `double-on-soft-18`, `double-refused-short-balance`, `double-then-bust`, `late-surrender-against-ten`, `no-live-hands-dealer-draws-nothing`, `surrender-refused-after-hit`, `surrender-unavailable-on-dealer-blackjack`.
- Verify: `pnpm verify`.

### Commit 8: Split

- `split` on two cards of equal value, ten-values included, for a second full bet, up to `maxSplitHands`. A new hand plays right after the hand it came from, and gets its second card when its turn starts.
- Split aces get one card each unless `hitSplitAces`, can't double, and resplit only under `resplitAces`. `doubleAfterSplit` gates doubling a split hand. An ace and a ten-value card after a split is 21, not a blackjack.
- Turns on 9 scenarios: `double-after-split`, `hit-split-aces`, `resplit-aces`, `split-21-is-not-blackjack`, `split-aces-one-card`, `split-refused-short-balance`, `split-to-limit`, `split-unlike-tens`, `surrender-refused-on-split-hand`.
- Verify: `pnpm verify`.

### Commit 9: Cut card and the mid-round shuffle

- The cut card sits at `penetration × 52 × deckCount`, rounded down. Drawing past it emits `cutCardReached` before that card's `cardDealt`, and the round finishes. After `roundEnded`, the reducer asks for a full shuffle, and bets are refused with `wrongPhase` until it arrives.
- A draw from an empty shoe mid-round asks for a shuffle of the cards from earlier rounds of this shoe and pauses until it arrives. After that round, the whole shoe is reshuffled.
- Turns on the last 2: `cut-card-mid-round`, `one-deck-shoe-runs-out`. Delete `PENDING_SCENARIOS`.
- Verify: `pnpm verify` runs all 48 scenarios with none skipped.

### Commit 10: View and redaction

- `game/view.ts`: `viewFor(state, viewer)`, where `viewer` is a seat or `"spectator"`, and `redactEvent(event)`. The hole card is `"hidden"` in the view and in its `cardDealt` until `holeCardRevealed`, which carries the face. `dealerPeeked` carries only whether the dealer has a blackjack. The view has the shoe's remaining count and whether the cut card is out, and never its cards or `pendingShuffle`.
- The view's `you` holds the viewer's seat and its legal actions, from `legalActions(state, seat)` (see Decisions).
- `game/protocol.ts` drops the phase 1 placeholders (`Game`, `Players` with 5 seats, the index-keyed `Hand`) and exports `TableView`, `ClientEvent` and `ClientCard = CardName | "hidden"`.
- Tests: the runner gains a step hook, and a test walks every scenario's steps and checks that the dealer's second card is `"hidden"` in every view and every redacted `cardDealt` before `holeCardRevealed`. A spectator's view has no `you`. A view's actions match what the reducer accepts for a few hand-built states.
- Verify: `pnpm verify`.

### Commit 11: `LocalTable` runs the reducer

- `TableConnection.send` takes a `PlayerAction`, and messages carry `TableView` and `ClientEvent`. The host adds the seat, as the phase 1 plan planned.
- `createLocalTable` takes options for tests: `rules`, `now` (default `Date.now`) and `shuffle` (default `shuffleCards` with a random source built on `crypto.getRandomValues` by rejection sampling, so there's no modulo bias). It creates the table, answers the first shuffle, and joins `LOCAL_SEAT` (3) with `STARTING_BALANCE_CENTS` (100,000, the old 1000 in cents).
- `send` applies the action on a microtask, as today. A rejection changes nothing and sends nothing (see Decisions). After an applied intent, it answers `pendingShuffle` until none is left, emits one `update` with the local seat's view and the redacted events, then clears its timer and sets a new one from `nextDeadline` that sends `timerExpired` with the deadline's id. `close` clears the timer.
- Tests, with `vi.useFakeTimers` and a fixed `shuffle`: the snapshot shows seat 3 with 100,000 cents, a bet deals at once since the one player has bet, an idle turn stands after `turnTimeoutMs` and the round settles, a timer from an earlier turn doesn't stand the next one, a refused action sends nothing, and `close` stops the timer. The existing delivery tests stay.
- Verify: `pnpm verify`.

### Commit 12: Atoms and the HUD

- `app/state/blackjackAtoms.ts`: `tableViewAtom` holds `TableView | null`, with derived atoms for the dealer's cards, each seat's hands, `you`, the legal actions and `balanceCentsAtom`. `sendIntentAtom` takes a `PlayerAction`.
- Delete `app/state/wallet.ts`. The balance lives in the table now, and `Navbar` reads `balanceCentsAtom` and shows dollars.
- `Player.tsx` maps over the seat's hands' cards. Split hands stack in one spot until phase 6. `BlackjackGameManager` keeps rendering seats 1 to 5, the seats with positions.
- `PlayerUI.tsx` becomes `TableHud.tsx`, rendered through `ui.In`: the phase, the dealer's cards and total (`"hidden"` shown as `?`), your hands with totals, bets and results, a bet amount that starts at the minimum and is clamped to the limits and your balance, and one button per legal action. `actions/Hit.tsx` and `actions/Stand.tsx` become one `actions/ActionButtons.tsx`.
- Tests: the derived atoms (balance and actions from `you`, null before the snapshot). No component tests, since Vitest runs in Node (phase 1).
- Verify: `pnpm dev`. Bet $10 and play to settlement, and the badge changes by the result. Leave a turn alone for 20 seconds and the hand stands. Hit, stand, double and split each show only when legal. Reload until an ace comes up to see the insurance buttons.

### Commit 13: Docs

- `AGENTS.md`: the State section describes the reducer, the view, the balance in table state and `LocalTable`'s seat, and drops `wallet.ts` and the index-keyed `Hand` note. The `game/` bullet lists its modules and the test tsconfig.
- `docs/rules.md`: the three stale `src/` paths (sections 4 and 12 and the card names note) point at `app/` or `game/`, the intent and event names lose "provisional", the scenario intents note that the runner fills in a `timerExpired`'s deadline id and turns a `shuffle`'s `top` into the reducer's `order`, and `cutCardAt` goes (no scenario sets it, and the schema doesn't accept it).
- `docs/ROADMAP.md`: check the phase 4 box.
- Verify: `pnpm format:check`.

## Reducer contract

```ts
type ReduceResult =
  | { kind: "applied"; state: TableState; events: readonly TableEvent[] }
  | { kind: "rejected"; reason: RejectReason };

function reduce(
  state: TableState,
  intent: TableIntent,
  now: number,
): ReduceResult;
```

- **Pure.** No `Date.now`, `Math.random` or `crypto` in `game/` outside tests. `now` is an input like the intent. Phase 7's Durable Object passes its own clock.
- **Runs until it needs input.** One call does every automatic step that follows the intent: the deal after bets lock, the peek, the dealer's draws, settlement. It stops at the next point that waits on a player, a timer or a shuffle.
- **One deadline.** `nextDeadline` is `{ id, timer, at } | null`, with `at = now + window`. Betting, insurance and turn timers never overlap, which suits a Durable Object's one alarm. `id` goes up with every new deadline. A `timerExpired` whose `id` isn't the open deadline's is ignored: applied, with the state unchanged and no events.
- **Shuffles on request.** `pendingShuffle` lists the cards to shuffle: the whole shoe between rounds (`DECK` repeated `deckCount` times), or the discards mid-round (in `DECK` order). The host answers `{ type: "shuffle", order }`.
- **Rejections change nothing.** A player error returns `rejected`. A host error (a shuffle order that isn't a permutation, a draw with an empty shoe and no request) throws, since it means the host or the reducer is broken.
- **`seq`.** Each event gets the next number, and the state and view carry the last one. Phase 6's `displayedSeq` counts against it.

State sketch. Commit 3 settles the fields.

```ts
type Hand = readonly CardName[];

type PlayerHand = {
  seat: SeatNumber;
  cards: Hand;
  betCents: number; // a doubled hand holds the doubled amount
  fromSplit: boolean;
  status:
    "waiting" | "acting" | "stood" | "busted" | "surrendered" | "evenMoney";
};

type TableState = {
  rules: TableRules;
  seq: number;
  phase: "waiting" | "betting" | "insurance" | "playing" | "shuffling";
  seats: Readonly<Partial<Record<SeatNumber, Seat>>>; // balance, bet, missed windows
  shoe: { cards: Hand; dealt: number; cutCardAt: number; discards: Hand };
  pendingShuffle: Hand | null;
  round: Round | null; // dealer hand, player hands, turn, insurance answers
  nextDeadline: { id: number; timer: TimerName; at: number } | null;
};
```

## Scope mapping

The roadmap's phase 4 section shrinks to one box when this plan lands. This maps what it listed to commits.

| Roadmap item                                                    | Commit               |
| --------------------------------------------------------------- | -------------------- |
| `TableRules` config with per-table overrides, frozen in state   | 2, 3                 |
| Reducer contract, pure                                          | 3                    |
| Events with a sequence number                                   | 3                    |
| Randomness from the host, passed in as an intent                | 4 (shuffle), 11      |
| Time from the host: `timerExpired` intents and `nextDeadline`   | 4, 11 (`setTimeout`) |
| Redaction: view and event redactor per viewer, hidden hole card | 10                   |
| `CardName` from `SUITS`/`RANKS` `as const`                      | 1                    |
| `Hand` becomes `readonly CardName[]`                            | 3, 10, 12            |
| Join table                                                      | 4                    |
| Create and shuffle the shoe                                     | 4, 9                 |
| Place a wager                                                   | 4                    |
| Deal the round                                                  | 5                    |
| Dealer peek on ace and ten-value upcards                        | 5                    |
| Insurance and even money                                        | 6                    |
| Surrender                                                       | 7                    |
| Hit, stand                                                      | 5                    |
| Split                                                           | 8                    |
| Double                                                          | 7                    |
| Dealer plays out to 17                                          | 5                    |
| Calculate winnings                                              | 5 to 8               |
| Start a new round                                               | 5                    |
| Tests from the phase 3 scenarios                                | 3 to 9               |

## Decisions

- **Keep the phase 3 names.** `rules.md` called intent and event names provisional so phase 4 could rename them. They read well and the scenarios already use them, so a rename would only churn 48 files. Commit 13 drops "provisional".
- **`now` is the third argument.** The roadmap's contract is `(state, intent) => { state, events }`. The betting window starts at the first bet, so the reducer has to know when an intent arrived to set `nextDeadline`. Passing the time keeps `reduce` pure, and the scenario runner passes 0.
- **A rejection is a result, not an event.** The roadmap's two-field result has nowhere to put a refusal, so the result is a union. Refusals emit nothing, matching `rules.md`: they change nothing and don't restart the turn timer.
- **Deadline ids stop stale timers.** `rules.md` section 11 says an expiry for a closed window changes nothing. The timer name alone can't tell one turn from the next, so a late turn timer would stand the following hand. The id can.
- **Shuffles are requested in state, not events.** `pendingShuffle` sits next to `nextDeadline`, so a host reads both from state after every call. The `shuffleNeeded` event stays as a marker, and the cards themselves never go into an event, so redaction has nothing to strip.
- **Legal actions come from the reducer's own checks.** `reduce` starts with `rejection(state, intent)`, which returns a reason or null. `legalActions(state, seat)` runs it for each action, so the HUD can't offer an action the reducer would refuse. `bet` is left out, since it takes an amount, and the view gives the limits and balance instead.
- **The event redactor has no viewer.** No phase 4 event is private to one seat. Insurance offers and every hand are public at a real table. Spectators and seats get the same events, and only the view's `you` depends on the viewer.
- **`LocalTable` drops rejections.** The HUD shows only legal actions, so a refusal means a race, such as a click as a timer fires. Phase 7 needs a rejection message for real clients and decides its shape then, along with whether `TableMessage` grows a third kind.
- **The balance moves into table state.** The phase 1 plan left this to phase 4. Scenarios settle to seat balances, so the reducer holds them. `LocalTable` seats the local player with the old starting amount, and `wallet.ts` goes. A local player who runs out reloads the page, until phase 7's starting-balance policy.
- **zod for rules and scenarios.** zod 3 is already a dependency through the forms. The scenario schema reuses the `TableRules` schema with `.partial()`, so a fixture can't set a rule out of range. Card names validate through `isCardName`, since `DECK` isn't a literal tuple `z.enum` can take (**unchecked** whether a typed `as const` tuple from `flatMap` is possible without a cast).
- **Fisher-Yates lives in `game/`.** Phase 7's dealer shuffles with `crypto.getRandomValues` too. One `shuffleCards(cards, randomInt)` with the random source passed in serves both hosts, and stays pure for tests.
- **Ban the clock and randomness in `game/` by lint.** Add `no-restricted-globals` for `Date` and `crypto` and `no-restricted-properties` for `Math.random` to the `game/**` override, with tests exempt. Both rules exist in the installed oxlint (**checked**, `oxlint --rules`).

## Risks

- **Fixture bugs.** Phase 3 computed 48 scenarios by hand, with a second reader. Some will still be wrong. The Steps section says how to tell and how to fix them.
- **The reducer gets long.** One function over every phase and intent is the shape the roadmap asks for, and the `switch-exhaustiveness-check` lint rule keeps the unions honest. Split it into one file per round stage (betting, deal, play, dealer, settlement, shoe) behind `reducer.ts`, rather than one large switch.
- **`noUncheckedIndexedAccess` on the shoe.** Drawing a card returns `CardName | undefined`. Keep that in one `drawCard` function that throws, rather than non-null assertions in every caller.
- **More re-renders mean more re-dealt cards.** Every intent now produces a new view, so `Player.tsx`'s spring config restarts deals more often than with today's mock. `memo` hides most of it. Phase 6 replaces the pattern, so don't fix it here.
- **The HUD is the only place to see some of the game.** The dealer's cards, split hands and seats 6 and 7 aren't drawn in 3D until phase 6. Commit 12's Verify relies on the HUD text.
- **Bundle size.** The reducer and zod now ship in the client bundle with `LocalTable`. zod was already there for the forms. Check the `cf build` size against phase 1's 320 KB gzipped and note the change in the PR.

## Notes for phase 6

- Events carry `seq`, and the view carries the last `seq` it reflects, so `displayedSeq` compares against both.
- A snapshot carries no events. Cards in it are at rest.
- `roundEnded` carries the round summary, which the HUD's results can read once animation catches up.

## Notes for phase 7

- Seats are the actor in phase 4. Phase 7 maps a user to a seat in the Worker and decides one user in two seats.
- `seatLeft` carries the refund and `handSettled`/`insuranceSettled` carry credits, which is what the dealer writes to D1 for a player who already left. The ledger key (round id, user id, kind) needs a round id. Add one to `Round` then if the summary doesn't already have one.
- The Durable Object's loop is `LocalTable`'s: reduce, answer `pendingShuffle`, broadcast each viewer's view and the redacted events, then `setAlarm` from `nextDeadline`.

## Done when

- `pnpm verify` passes with all 48 scenarios running, every variant included, and none skipped.
- The redaction test walks every scenario step without finding a hole card face before its reveal.
- `grep -rn 'Math.random\|Date.now' game --include='*.ts'` finds nothing outside tests.
- `game/protocol.ts` has no `Players`, `Game` or index-keyed `Hand`, and `app/state/wallet.ts` is gone.
- In `pnpm dev`, the local player bets, plays every action the HUD offers, sees the dealer play out and the balance settle, and starts the next round with another bet.
- The phase 4 box in `docs/ROADMAP.md` is checked, and `AGENTS.md` and `rules.md` describe what was built.
