# Phase 4 plan: the state machine

Plan for roadmap phase 4. It builds the blackjack reducer in `game/blackjack/`, runs every phase 3 scenario against it, adds the view and event redaction both hosts share, and puts `LocalTable` on the reducer so one table plays a full round in the browser.

Codebase claims come from reading the repo at `389a90a`. Claims about library or tool behavior are marked **checked** with what was run, or **unchecked**.

## Goal

`game/blackjack/` exports a pure reducer that plays blackjack as `docs/rules.md` describes, reading every rule decision from a validated `TableRules` that's fixed in table state when the table is created. Every scenario in `docs/scenarios/` passes, once per variant. It also exports the per-viewer view and the event redactor, and neither ever carries the hole card before its reveal or the shoe order. `LocalTable` runs the reducer and shuffles, and a bare HUD lets the local player bet and play rounds.

## Out of scope

- Animation, seat slots for seats 6 and 7, the dealer's cards in the 3D scene, and split hand layout. Phase 6. Cards keep rendering through today's `Player.tsx` springs, re-animation flaw included.
- The HUD's look. Phase 8 redesigns it. Phase 4's HUD is text and buttons, enough to play.
- `RemoteTable`, the Durable Object, player ids, one user in two seats, and how a rejection travels over the wire. Phase 7.
- Choosing a seat or leaving from the UI. The reducer handles `join` and `leave` and the scenarios test them, but `LocalTable` seats its one player when it's created. A seat picker waits until there's someone to share the table with.
- Renaming intents or events. Phase 4 keeps the phase 3 names (see Decisions).
- Provable fairness (backlog).

## Steps

One PR, thirteen commits, each passing `pnpm verify` and its own Verify line. Commits 1 to 3 lay down types, the lint guard and the scenario runner. Commits 4 to 9 build the reducer one round stage at a time, and each turns on the scenarios it covers. Commit 10 adds the view and redaction inside `game/`. Commit 11 swaps the app onto the reducer in one step, so nothing outside `game/` breaks between commits. Commit 12 adds the HUD, and 13 updates the docs.

The scenario test runs from commit 3 on. A `PENDING_SCENARIOS` set in it skips the scenarios the reducer can't play yet. Each commit removes the ids it turns on, and commit 9 deletes the set. The 48 scenarios run as 58 tests, one per variant. The lists below were sorted by the intents, upcards and rules each scenario uses, so a scenario may turn out to need a later commit; move it rather than stub the feature. A scenario that fails once it's on is a reducer bug or a fixture bug, since phase 3 worked out every expectation by hand. Check it against `rules.md` before changing either, and fix a fixture in its own commit that says what was wrong.

Until a commit implements an action, the reducer refuses it with `wrongPhase`.

### Commit 1: `CardName` and hand values

- `game/cards.ts`: `SUITS` and `RANKS` become `as const`, with `Suit`, `Rank` and `` CardName = `${Suit}${Rank}` `` derived from them. `DECK` becomes `readonly CardName[]`. Add `isCardName`. Delete the `Card` type; nothing imports it. These stay in `game/cards.ts`, since any card game uses them (see Decisions).
- `game/blackjack/hand.ts`: `cardValue`, `handValue(cards)` returning `{ total, soft }`, and `isTwoCardTwentyOne(cards)`. Whether a two-card 21 is a blackjack depends on whether the hand came from a split, so that check lives with the hand state in commit 3.
- Tests, in `game/cards.test.ts` and `game/blackjack/hand.test.ts`: A-6 is soft 17, A-6-T is hard 17, A-A-9 is soft 21, A-A is soft 12, every ten-value card counts 10, a three-card 21 isn't a two-card 21, and `isCardName` refuses `"0"`, `"H1"` and `"HA "`.
- Verify: `pnpm verify`.

### Commit 2: `TableRules`

- `game/blackjack/rules.ts`: the `TableRules` type and `DEFAULT_TABLE_RULES` from `rules.md` section 12, every field `readonly`. `tableRulesSchema` is a plain `z.object` with the section 12 ranges per field. `createTableRules(overrides: Partial<TableRules>): TableRules` merges the overrides over the defaults, parses them with the schema, then checks `minBetCents` against `maxBetCents` itself. The cross-field check stays out of the schema because `.refine` turns a zod 3 object into a `ZodEffects`, which has no `.partial()`, and the scenario schema needs `.partial()` (**checked**, zod 3.23.4: `.partial` is `undefined` after `.refine`).
- The fixed rules are named constants in the same file: `SEAT_COUNT` (7), blackjack pays 3 to 2, insurance pays 2 to 1, insurance is half the bet, and 3 missed windows release a seat.
- Tests: the defaults validate, each range's edges pass and one past each edge fails, `minBetCents` over `maxBetCents` fails, and a bet limit that isn't whole credits fails.
- Verify: `pnpm verify`.

### Commit 3: State, intents, events, the lint guard and the scenario runner

- `game/blackjack/state.ts`: `TableState` and its parts (sketch under Reducer contract). `Hand` is `readonly CardName[]`. `createTable(rules)` returns a table with no seats and `pendingShuffle` set to the full shoe.
- `game/blackjack/intents.ts`:
  - `PlayerAction`: what a seated player sends, with no seat number. `bet`, `withdrawBet`, `sitOut`, `leave`, `insurance`, `evenMoney`, `hit`, `stand`, `double`, `split` and `surrender`.
  - `TableIntent`, the reducer's input: a `PlayerAction` plus its `seat`, or a host intent. The host intents are `join` (with `seat` and `balanceCents`, which a client must never set), `timerExpired` (with `deadlineId`) and `shuffle` (with `order`).
  - `RejectReason`, with the six reasons from `rules.md` section 11.
- `game/blackjack/events.ts`: `TableEvent`, a union on `type` with the `rules.md` section 13 names and the payloads in the Events section below. Every event carries `seq`.
- `game/blackjack/reducer.ts`: `reduce(state, intent, now)`, refusing everything with `wrongPhase` until commit 4.
- `game/protocol.ts` loses its placeholder `TableIntent` and `TableEvent`, so `game/` never exports two types by either name. `TableConnection.send` and `sendIntentAtom` take a `PlayerAction`, and `TableMessage`'s `update` carries `events: readonly never[]` until commit 11 gives it `ClientEvent`. `LocalTable`'s mock handles `hit` as today and ignores every other action. The phase 1 `TableView` placeholder stays until commit 11.
- Lint guard in `oxlint.config.ts`: the `game/**` override adds `no-restricted-globals` for `Date` and `crypto` and `no-restricted-properties` for `Math.random`. A later override for `game/**/*.test.ts` and `game/**/testing/**` turns both off, since tests may build fixtures with them. Both rules exist in the installed oxlint (**checked**, `oxlint --rules`).
- `game/blackjack/testing/scenarios.ts`: a strict zod schema for the `rules.md` section 13 format, so a typo in a fixture fails at load instead of being ignored. Its `rules` fields are `tableRulesSchema.partial()`. Then the loader and the runner. The runner is the host for each scenario, so it:
  - creates the table with the scenario's rules and the variant's on top, answers the first shuffle with `shoeTop` followed by the rest of the shoe, and sends a `join` for each of the `seats`, dropping the events from that setup
  - runs each intent and records its events and any rejection. A scenario's `join` already carries `balanceCents`, since the runner plays the host. A `timerExpired` gets the open deadline's id when its `timer` names the open window, and an id no deadline has had otherwise, so the reducer ignores it. A `shuffle` becomes a full order: `top`, then the rest of `state.pendingShuffle`.
  - reads `dealer`, `hands`, `insurance` and `rounds` from the `roundEnded` summaries, and `balances` and `seated` from the final state. A seat that left gets its `seatLeft.balanceCents` plus the `creditCents` of its later settlements, which is the same sum a host writes to that player's wallet.
  - checks `events` as an ordered subsequence of event types
- `game/blackjack/scenarios.test.ts`: `describe.each` over the files and `it.each` over the variants, with all 48 ids in `PENDING_SCENARIOS`.
- Typecheck: the runner reads `docs/scenarios/` with `node:fs`, and `tsconfig.game.json` has `types: []`. Exclude `game/**/*.test.ts` and `game/**/testing/` from it, and add a `tsconfig.game-test.json` with `types: ["node"]` that includes them, referenced from `tsconfig.json`. The production files keep their no-Node, no-DOM check, and the oxlint ban on app imports covers both since it matches `game/**`.
- Tests for the runner itself: subsequence matching, the shoe built from `shoeTop` for one and six decks, and a `shoeTop` with too many copies of a card fails to load.
- Verify: `pnpm verify` passes with 58 scenario tests skipped, and a `Math.random()` added to `game/blackjack/reducer.ts` fails `pnpm lint`.

### Commit 4: Seats, betting and the shoe

- `join`, `leave` outside a round, `bet` (placing or replacing), `withdrawBet` and `sitOut`.
- The betting window opens on the first bet with `bettingWindowMs`, and closes on its `timerExpired` or once every seated player has bet or sat out. Closing emits `betsLocked`. A seat that misses its third window in a row is released right after `betsLocked`.
- A `leave` before bets lock refunds the bet and frees the seat.
- Bet limits, whole credits and balance, with the refusal order from `rules.md` section 13. A bet leaves the balance when placed and comes back on withdraw or a replacement.
- `shuffle` answers `pendingShuffle`. An order that isn't a permutation of the cards the reducer asked for throws, because that's a host bug. A `shuffle` nobody asked for is refused with `wrongPhase`.
- `game/shoe.ts`: `shuffleCards(cards, randomInt)`, a Fisher-Yates shuffle that takes its random source, so both hosts share it and pass their own.
- Unit tests:
  - `game/blackjack/reducer.betting.test.ts`: one per rule above, `seq` numbering, the deadline's `at` and `id` when the window opens, and a stale betting timer that changes nothing.
  - `game/shoe.test.ts`: `shuffleCards` returns a permutation of its input (same length and same cards, six decks included), and a fixed `randomInt` gives the order Fisher-Yates predicts.
- No scenarios turn on. Every one of them deals.
- Verify: `pnpm verify`.

### Commit 5: Deal, peek, turns, dealer play and settlement

- The deal in seat order, skipping seats without a bet: one card each, dealer up, a second card each, dealer hole.
- The peek on an ace or ten-value upcard. Ace up peeks at once here, and commit 6 puts the insurance window first. A dealer blackjack reveals the hole card and settles the round.
- Turns in seat order with `turnTimeoutMs`. `hit`, `stand`, a hand reaching 21 stands with no intent, a bust moves on, a natural takes no turn, and a turn timeout stands. Each `turnStarted` opens a new deadline, so the timer resets after every card.
- `leave` after bets lock: the seat frees, its hands stand when their turn comes, and they still settle.
- Dealer play under `dealerHitsSoft17`, and the no-live-hands rule from `rules.md` section 8, which still reveals the hole card.
- Settlement per the outcomes table in `rules.md` section 9, then `roundEnded` with the round summary. The table goes back to waiting, so the next bet opens the next window, and a player who joined mid-round can bet in it.
- Unit tests in `game/blackjack/reducer.play.test.ts`: after a hit, the deadline moves to `now + turnTimeoutMs` with a new id, and the previous turn's id no longer stands the hand.
- Turns on 23 scenarios: `bet-above-maximum`, `bet-below-minimum`, `bet-change-and-withdraw`, `bet-over-balance`, `betting-closes-when-all-bet`, `blackjack-against-low-card`, `blackjack-against-ten-peek-clears`, `blackjack-pays-750-on-five`, `both-blackjack-push`, `bust-loses-when-dealer-busts`, `deal-order-skips-empty-seats`, `dealer-blackjack-ten-up`, `dealer-bust-pays-every-live-hand`, `dealer-draws-to-17`, `dealer-multi-card-soft-17`, `hand-at-21-stands`, `join-mid-round-dealt-next-round`, `new-round-after-settlement`, `out-of-turn-intent-refused`, `player-leaves-mid-hand`, `seat-released-after-three-missed-windows`, `seat-without-bet-sits-out`, `turn-timeout-stands`.
- Verify: `pnpm verify`, with those 23 passing.

### Commit 6: Insurance and even money

- On an ace up, one insurance window for every seat at once, before the peek, with `insuranceWindowMs`. Seats with a blackjack are offered even money, the rest insurance if their balance covers half the bet. The window closes when every offered seat has answered or on timeout, and an unanswered seat declines.
- Even money settles that hand at once with `handSettled`. Insurance settles at the end of the round with `insuranceSettled`.
- A seat that left before the window declines without waiting.
- Answering an offer goes through the same departed-seat check as the turn actions, in one helper, so a player who sits in a departed seat mid-round can't answer the old player's offer. A test re-seats a departed seat during the window. The runner's wallet map in `testing/scenarios.ts` is keyed by seat too, and needs keying by departure if a scenario ever re-seats one.
- Unit tests: `insuranceOffered` sets the deadline to `now + insuranceWindowMs`, and a late insurance timer after the window closed changes nothing.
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

- The cut card sits at `penetration × 52 × deckCount`, rounded down. Drawing past it emits `cutCardReached` before that card's `cardDealt`, and the round finishes. After `roundEnded`, the reducer asks for a full shuffle.
- A draw from an empty shoe mid-round asks for a shuffle of the cards from earlier rounds of this shoe and pauses until it arrives. After that round, the whole shoe is reshuffled.
- The round's end moves its cards into `shoe.discards`, which commit 5 doesn't do yet, and the mid-round request empties `discards` as it hands them over, so a second run-out in the same round can't deal them again.
- Unit tests: while a shuffle is pending, `bet` and `join` are refused with `wrongPhase`, and the first bet after the shuffle opens a window as usual. A one-deck, seven-seat table plays rounds past the cut card and on into a fresh shoe.
- Turns on the last 2: `cut-card-mid-round`, `one-deck-shoe-runs-out`. Delete `PENDING_SCENARIOS`.
- Verify: `pnpm verify` runs all 58 scenario tests with none skipped.

### Commit 10: View and redaction

Stays inside `game/blackjack/`. Nothing in `app/` imports these until commit 11.

- `game/blackjack/view.ts`: `viewFor(state, viewer)`, where `viewer` is a seat or `"spectator"`, and `redactEvent(event)`, with their types `TableView`, `ClientEvent` and `ClientCard = CardName | "hidden"`. The view carries the whole `TableRules`, since none of it is secret and phases 7 and 8 show it. The hole card is `"hidden"` in the view and in its `cardDealt` until `holeCardRevealed`, which carries the face. `dealerPeeked` carries only whether the dealer has a blackjack. The view has the shoe's remaining count and whether the cut card is out, and never its cards or `pendingShuffle`.
- `game/blackjack/reducer.ts` gains `legalActions(state, seat)` (see Decisions), and the view's `you` holds the viewer's seat and those actions.
- Tests:
  - The runner gains a step hook, and a test walks every scenario's steps and checks that the dealer's second card is `"hidden"` in every view and every redacted `cardDealt` before `holeCardRevealed`.
  - The same walk checks with `toStrictEqual` that every state survives a JSON round trip unchanged, since `toEqual` passes a property whose value is `undefined`, and that `state.rules` never changes after `createTable`.
  - A spectator's view has no `you`. A view's actions match what the reducer accepts for a few hand-built states.
- Verify: `pnpm verify`.

### Commit 11: The app moves onto the reducer

One commit, so `pnpm verify` passes before and after it.

- Delete `game/protocol.ts`. The app imports `TableView`, `ClientEvent` and `ClientCard` from `@game/blackjack/view` and `PlayerAction` from `@game/blackjack/intents`.
- `TableConnection`'s messages carry `TableView` and `ClientEvent`. The host adds the seat, as the phase 1 plan planned.
- `LocalTable` runs the reducer. `createLocalTable` takes options for tests: `rules`, `now` (default `Date.now`) and `shuffle` (default `shuffleCards` with `createRandomInt((array) => crypto.getRandomValues(array))`). The wrapper keeps `crypto` as `this`: Chromium throws "Illegal invocation" on an unbound `getRandomValues`, and Node 26 doesn't (**checked** in Node, not run in a browser), so no test catches it and commit 12's `pnpm dev` is the first place it would show. It creates the table, answers the first shuffle, and joins `LOCAL_SEAT` (3) with `STARTING_BALANCE_CENTS` (100,000, the old 1000 in cents). `INITIAL_VIEW` goes.
- `send` applies the action on a microtask, as today. A rejection changes nothing and sends nothing (see Decisions). After an applied intent, it answers `pendingShuffle` until none is left, emits one `update` with the local seat's view and the redacted events. It sets no timers (see Decisions).
- `app/connection/randomInt.ts`: `createRandomInt(getRandomValues)` returns a `randomInt(n)` that draws a 32-bit value and redraws any value at or above the largest multiple of `n`, so there's no modulo bias.
- `app/state/blackjackAtoms.ts`: `tableViewAtom` holds `TableView | null`, with derived atoms for the dealer's cards, each seat's hands, `you`, the legal actions and `balanceCentsAtom`. The five `player*Atom`s give way to one atom per seat number.
- `Player.tsx` maps over the seat's hands' cards. Split hands stack in one spot until phase 6. `BlackjackGameManager` keeps rendering seats 1 to 5, the seats with positions.
- Tests:
  - `LocalTable.test.ts`, with `vi.useFakeTimers` and a fixed `shuffle`: the snapshot shows seat 3 with 100,000 cents, a bet deals at once since the one player has bet, no timer is set and an idle turn waits for the player, a refused action sends nothing, and `subscribe` after `close` sends no snapshot. The delivery tests stay.
  - `randomInt.test.ts`: a stubbed `getRandomValues` that returns a value in the biased tail first gets redrawn, and the second value is used. Results stay below `n`.
  - `blackjackAtoms.test.ts` and `createTableConnection.test.ts` compare against the local table's first snapshot instead of `INITIAL_VIEW`. The derived atoms are null before the snapshot, and `balanceCentsAtom` and the actions come from `you`.
- The H and S buttons still send `hit` and `stand`. A round can't start until commit 12 adds a bet control, so `pnpm dev` shows an empty table for this one commit.
- Verify: `pnpm verify`, and `pnpm build` with the gzipped JS size compared against phase 1's 320 KB. Note the difference in the PR.

### Commit 12: The HUD and the wallet

- Delete `app/state/wallet.ts`. The balance lives in the table now, and `Navbar` reads `balanceCentsAtom` and shows it through `formatCredits`.
- `app/lib/currency.ts`: `CURRENCY_NAME` (`"credits"`, a placeholder until phase 8 names the currency) and `formatCredits(cents)`, which gives `1,000.00 credits`: always two decimals, with `en-US` grouping so the output doesn't depend on the browser's locale. The HUD writes every amount through it, and nothing in the UI shows `$` or says dollars (see Decisions).
- `PlayerUI.tsx` becomes `TableHud.tsx`, rendered through `ui.In`: the phase, the dealer's cards and total (`"hidden"` shown as `?`), your hands with totals, bets and results, a bet amount that starts at the minimum and is clamped to the limits and your balance, and one button per legal action except `leave`, since `LocalTable` has no way to seat the player again until phase 7's lobby. Between rounds it shows the last round's results from `lastRound`. `actions/Hit.tsx` and `actions/Stand.tsx` become one `actions/ActionButtons.tsx`.
- Tests: the bet amount's clamping, as a pure function next to the HUD, and `formatCredits` for 750 (`7.50 credits`), 100,000 (`1,000.00 credits`), 0 and a negative net. No component tests, since Vitest runs in Node (phase 1).
- Verify: `pnpm verify`, then `pnpm dev`. Bet 10 credits and play to settlement, and the badge changes by the result. Leave a turn alone past 20 seconds and it still waits. Hit, stand, double and split each show only when legal. Reload until an ace comes up to see the insurance buttons.

### Commit 13: Docs

- `AGENTS.md`: the State section describes the reducer, the view, the balance in table state and `LocalTable`'s seat, and drops `wallet.ts` and the index-keyed `Hand` note. The `game/` bullet lists its modules, with the shared card and shuffle code at `game/` and blackjack under `game/blackjack/`, the lint guard and the test tsconfig.
- `docs/rules.md`:
  - The `src/` paths in the card names note (line 13) and section 4 (line 49) point at `app/` or `game/`. Section 12's seat count note (line 246) cites `Players` and `getHandPositionBySeat` in `src/`, or `game/protocol.ts` if phase 5's docs commit lands first, since its plan repoints the same lines. Point it at `SEAT_COUNT` in `game/blackjack/rules.ts` and `app/lib/animations.ts`.
  - The `TableRules` merge note (line 294) says the rules are validated once and kept in table state, not "frozen", since they're `readonly` in the type only (see Reducer contract).
  - Lines that describe phase 4 as future work become present tense: the rejected intents lead-in (line 198), the `TableRules` lead-in (line 256) and the scenario format lead-in (line 300). The `TableRules` block either matches `game/blackjack/rules.ts` or gives way to a pointer to it.
  - The intent and event names lose "provisional". The scenario intents note that the runner plays the host, so it supplies a `join`'s balance, fills in a `timerExpired`'s deadline id, and turns a `shuffle`'s `top` into the reducer's `order`. `cutCardAt` goes: no scenario sets it, and the schema doesn't accept it.
  - Section 12's citations of `SCHEMA.md`, `StateDiagram.drawio.xml` and `aceface.firebase/functions/src/triggers.ts` stay pointed at the archived Firebase repo, as phase 2 left them. Only the diagram ever lived in this repo's history (deleted in `6fed866`). `SCHEMA.md` and `triggers.ts` never did (**checked**, `git log --all`), so moving one citation of three would split the sources across two places.
- `docs/ROADMAP.md`: check the phase 4 box.
- Verify: `pnpm verify`, and `grep -n 'src/lib\|src/game\|blackjackTypes\|protocol\.ts\|[Pp]rovisional\|[Ff]rozen' docs/rules.md` finds nothing. The pattern skips `src/` alone, because the kept `aceface.firebase/functions/src/triggers.ts` citation (line 237) matches it, and `Players` alone, because lines 55 and 352 use the word in prose.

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

- **Pure.** No `Date.now`, `Math.random` or `crypto` in `game/` outside tests, which the commit 3 lint guard enforces. `now` is an input like the intent. Phase 7's Durable Object passes its own clock.
- **Plain data.** `TableState` is JSON: no `Map`, `Set`, `Date`, class instances or `undefined` fields, with `null` for absent values. Phase 7 stores it in Durable Object storage, and a state read back after a restart has to reduce the same way. The rules are `readonly` in the type and not frozen at runtime, so a stored state comes back identical. The reducer never writes `state.rules`, and commit 10's walk checks it.
- **Runs until it needs input.** One call does every automatic step that follows the intent: the deal after bets lock, the peek, the dealer's draws, settlement. It stops at the next point that waits on a player, a timer or a shuffle.
- **One deadline.** `nextDeadline` is `{ id, timer, at } | null`, with `at = now + window`. Betting, insurance and turn timers never overlap, which suits a Durable Object's one alarm. `id` is the `seq` of the event that opened the window: the round's first `betPlaced`, `insuranceOffered` or `turnStarted`. Seqs never repeat, so ids don't either, and the state needs no separate counter. A `timerExpired` whose `deadlineId` isn't the open deadline's is ignored: applied, with the state unchanged and no events.
- **Shuffles on request.** `pendingShuffle` lists the cards to shuffle: the whole shoe between rounds (`DECK` repeated `deckCount` times), or the discards mid-round (in `DECK` order). The host answers `{ type: "shuffle", order }`.
- **Rejections change nothing.** A player error returns `rejected`. A host error (a shuffle order that isn't a permutation, a draw with an empty shoe and no request) throws, since it means the host or the reducer is broken.
- **`seq`.** Each event gets the next number, and the state and view carry the last one. Phase 6's `displayedSeq` counts against it.

State sketch. Commit 3 settles the fields.

```ts
type Hand = readonly CardName[];

type PlayerHand = {
  id: number; // stable within the round; a split adds a new id after its source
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
  round: Round | null; // dealer hand, player hands in play order, turn, insurance answers
  nextDeadline: { id: number; timer: TimerName; at: number } | null;
};
```

## Events

Every event carries `seq` and the fields below. A client rebuilds what it shows from the snapshot plus events alone: card placement from `cardDealt`, totals from the cards, bets and balances from the money fields, and results from `handSettled`. Phase 6's `displayedSeq` HUD depends on that. Money events carry the seat's balance after the event, so a client never recomputes one. For a seat that has left, `balanceCents` is `null` and only `creditCents` matters. `hand` is the stable `PlayerHand.id`.

| Event              | Fields                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seatJoined`       | `seat`, `balanceCents`                                                                                                                                            |
| `seatLeft`         | `seat`, `balanceCents`: the whole balance returned to the player's wallet as they leave                                                                           |
| `seatReleased`     | `seat`, `balanceCents`: as for `seatLeft`                                                                                                                         |
| `betPlaced`        | `seat`, `amountCents`, `balanceCents`, `deadlineAt` (set when this bet opened the window)                                                                         |
| `betWithdrawn`     | `seat`, `balanceCents`                                                                                                                                            |
| `satOut`           | `seat`, `balanceCents`                                                                                                                                            |
| `betsLocked`       | none                                                                                                                                                              |
| `cardDealt`        | `to` (`{ seat, hand }` or `"dealer"`), `card` (`"hidden"` for the hole card after redaction), `faceDown` (true for the hole card, so the redactor needs no state) |
| `holeCardRevealed` | `card`                                                                                                                                                            |
| `insuranceOffered` | `offers` (each `{ seat, kind: "insurance" \| "evenMoney" }`), `deadlineAt`                                                                                        |
| `insuranceClosed`  | `taken` (each `{ seat, amountCents, balanceCents }`)                                                                                                              |
| `dealerPeeked`     | `blackjack`                                                                                                                                                       |
| `turnStarted`      | `seat`, `hand`, `deadlineAt`                                                                                                                                      |
| `handSplit`        | `seat`, `hand`, `newHand`, `betCents`, `balanceCents`                                                                                                             |
| `handDoubled`      | `seat`, `hand`, `betCents` (the doubled total), `balanceCents`                                                                                                    |
| `handSurrendered`  | `seat`, `hand`                                                                                                                                                    |
| `handStood`        | `seat`, `hand`                                                                                                                                                    |
| `handBusted`       | `seat`, `hand`                                                                                                                                                    |
| `handSettled`      | `seat`, `hand`, `result`, `netCents`, `creditCents` (stake plus winnings), `balanceCents`                                                                         |
| `insuranceSettled` | `seat`, `netCents`, `creditCents`, `balanceCents`                                                                                                                 |
| `roundEnded`       | `summary`: dealer cards; each hand's seat, cards, result, net and whether it was a natural; insurance by seat; and the seats whose player left mid-round          |
| `cutCardReached`   | none                                                                                                                                                              |
| `shuffleNeeded`    | none                                                                                                                                                              |
| `shoeShuffled`     | `cardCount`                                                                                                                                                       |

`insuranceClosed` carries the insurance bets so balances stay rebuildable while `rules.md` section 13's "taking or declining insurance emits nothing" still holds.

## Scope mapping

The roadmap's phase 4 section shrinks to one box when this plan lands. This maps what it listed to commits.

| Roadmap item                                                    | Commit          |
| --------------------------------------------------------------- | --------------- |
| `TableRules` config with per-table overrides, fixed in state    | 2, 3            |
| Reducer contract, pure                                          | 3               |
| Events with a sequence number                                   | 3               |
| Randomness from the host, passed in as an intent                | 4 (shuffle), 11 |
| Time from the host: `timerExpired` intents and `nextDeadline`   | 4               |
| Redaction: view and event redactor per viewer, hidden hole card | 10              |
| `CardName` from `SUITS`/`RANKS` `as const`                      | 1               |
| `Hand` becomes `readonly CardName[]`                            | 3, 11           |
| Join table                                                      | 4               |
| Create and shuffle the shoe                                     | 4, 9            |
| Place a wager                                                   | 4               |
| Deal the round                                                  | 5               |
| Dealer peek on ace and ten-value upcards                        | 5               |
| Insurance and even money                                        | 6               |
| Surrender                                                       | 7               |
| Hit, stand                                                      | 5               |
| Split                                                           | 8               |
| Double                                                          | 7               |
| Dealer plays out to 17                                          | 5               |
| Calculate winnings                                              | 5 to 8          |
| Start a new round                                               | 5               |
| Tests from the phase 3 scenarios                                | 3 to 9          |

## Decisions

- **Keep the phase 3 names.** `rules.md` called intent and event names provisional so phase 4 could rename them. They read well and the scenarios already use them, so a rename would only churn 48 files. Commit 13 drops "provisional".
- **`now` is the third argument.** The roadmap's contract is `(state, intent) => { state, events }`. The betting window starts at the first bet, so the reducer has to know when an intent arrived to set `nextDeadline`. Passing the time keeps `reduce` pure, and the scenario runner passes 0.
- **A rejection is a result, not an event.** The roadmap's two-field result has nowhere to put a refusal, so the result is a union. Refusals emit nothing, matching `rules.md`: they change nothing and don't restart the turn timer.
- **`join` is a host intent.** A client picks nothing that the host can't check, and a balance must come from the host's wallet, never the client. In phase 4 `LocalTable` sends the one `join` at creation. In phase 7 a client asks to sit at a seat, and the Worker turns that into a `join` with the user's seat and their balance from D1. A client never sends `join` itself, so `PlayerAction` leaves it out.
- **Deadline ids are the opening event's `seq`.** `rules.md` section 11 says an expiry for a closed window changes nothing, and the timer name alone can't tell one turn from the next. A seq is already unique and already in state, so no counter has to survive `nextDeadline` going null.
- **Shuffles are requested in state, not events.** `pendingShuffle` sits next to `nextDeadline`, so a host reads both from state after every call. The `shuffleNeeded` event stays as a marker, and the cards themselves never go into an event, so redaction has nothing to strip.
- **Legal actions come from the reducer's own checks.** `reduce` starts with `rejection(state, intent)`, which returns a reason or null. `legalActions(state, seat)` runs it for each action, so the HUD can't offer an action the reducer would refuse. `bet` is left out, since it takes an amount, and the view gives the limits and balance instead.
- **The last round stays in state until the next bets lock.** The call that settles a round also ends it, so without this the update that settles has `round: null` and a client never sees the result, or even the cards of a dealt blackjack. `lastRound` holds the `roundEnded` summary, the view carries it, and a snapshot alone can draw the results, so a reload or a phase 7 player who joins between rounds sees them too.
- **The event redactor has no viewer.** No phase 4 event is private to one seat. Insurance offers and every hand are public at a real table. Spectators and seats get the same events, and only the view's `you` depends on the viewer.
- **`game/protocol.ts` goes.** Its placeholder intent and event types go in commit 3, and its view types in commit 11. The view types live in `game/blackjack/view.ts` next to the functions that build them, and the actions in `game/blackjack/intents.ts`. Phase 7's wire messages can add a file when they exist.
- **`LocalTable` sets no timers.** Timers keep one slow player from holding up the rest of the table, and the local table only ever has one player, so a timeout there is only a penalty. The reducer still sets `nextDeadline`, and phase 7's Durable Object runs it for shared tables. When it does, the view gains the open deadline and the HUD a countdown. The view carries it, not only the events, so a player who joins mid-turn sees the clock.
- **`LocalTable` drops rejections.** The HUD shows only legal actions, so a refusal means a click that landed after the state moved on, such as a second click on Stand after the first ended the turn. A double click on Hit isn't one: each hit leaves the hand open, so the second is legal and draws a second card. Phase 7 needs a rejection message for real clients and decides its shape then, along with whether `TableMessage` grows a third kind and whether an intent carries the hand id or seq it was made against, so a repeat is refused.
- **The balance moves into table state.** The phase 1 plan left this to phase 4. Scenarios settle to seat balances, so the reducer holds them. `LocalTable` seats the local player with the old starting amount, and `wallet.ts` goes. A local player who runs out reloads the page, until phase 7's starting-balance policy.
- **zod for rules and scenarios.** zod 3 is already a dependency through the forms. The scenario schema reuses the plain rules object with `.partial()`, so a fixture can't set a rule out of range. Card names validate through `isCardName`, since `DECK` isn't a literal tuple `z.enum` can take (**unchecked** whether a typed `as const` tuple from `flatMap` is possible without a cast).
- **Blackjack lives in `game/blackjack/`.** AceFace may add other games later. Cards, `isCardName` and `shuffleCards` work for any card game, so they stay at `game/`, and everything that knows blackjack's rules goes under `game/blackjack/`. There's no shared game interface: a second game decides what's common once it exists. Doing the split now is a path in this plan, and later it's a move across `game/`, `app/` and the tests.
- **A made-up currency.** Amounts are worth what dollars would be, decimals included, but the game never calls them dollars or shows `$`. The name is a placeholder, credits, kept in `CURRENCY_NAME` so phase 8 can rename it in one place. Code keeps the `Cents` suffix for integer hundredths, since cents aren't specific to dollars and the suffix stops a 5 from being read as 500.
- **Fisher-Yates lives in `game/`.** Phase 7's dealer shuffles with `crypto.getRandomValues` too. One `shuffleCards(cards, randomInt)` with the random source passed in serves both hosts, and stays pure for tests. `createRandomInt` takes `getRandomValues` as an argument, so its redraw can be tested with a stub.

## Risks

- **Fixture bugs.** Phase 3 computed 48 scenarios by hand, with a second reader. Some will still be wrong. The Steps section says how to tell and how to fix them.
- **The reducer gets long.** One function over every phase and intent is the shape the roadmap asks for, and the `switch-exhaustiveness-check` lint rule keeps the unions honest. Split it into one file per round stage (betting, deal, play, dealer, settlement, shoe) behind `reducer.ts`, rather than one large switch.
- **`noUncheckedIndexedAccess` on the shoe.** Drawing a card returns `CardName | undefined`. Keep that in one `drawCard` function that throws, rather than non-null assertions in every caller.
- **More re-renders mean more re-dealt cards.** Every intent now produces a new view, so `Player.tsx`'s spring config restarts deals more often than with today's mock. `memo` hides most of it. Phase 6 replaces the pattern, so don't fix it here.
- **The HUD is the only place to see some of the game.** The dealer's cards, split hands and seats 6 and 7 aren't drawn in 3D until phase 6. Commit 12's Verify relies on the HUD text.
- **Bundle size.** The reducer and zod now ship in the client bundle with `LocalTable`. zod was already there for the forms. Commit 11's Verify measures the change.

## Notes for phase 6

- Events carry `seq`, and the view carries the last `seq` it reflects, so `displayedSeq` compares against both.
- A snapshot carries no events. Cards in it are at rest.
- The Events table is the contract for rebuilding the HUD from events. A field phase 6 finds missing gets added to the event in `game/`, not derived on the client.

## Notes for phase 7

- Seats are the actor in phase 4. Phase 7 maps a user to a seat in the Worker, turns a sit request into a `join`, and decides one user in two seats.
- `seatLeft.balanceCents` and the `creditCents` of later settlements are what the dealer writes to D1 for a player who already left. The ledger key (table id, round id, user id, kind) needs a round id. Add one to `Round` then if the summary doesn't already have one. The table id keeps the ledger working for games other than blackjack.
- `TableState` is plain JSON, so the Durable Object stores it as is.
- The Durable Object's loop is `LocalTable`'s plus the timers it leaves out: reduce, answer `pendingShuffle`, `setAlarm` from `nextDeadline`, then broadcast each viewer's view and the redacted events. The alarm goes before the broadcast, so a broadcast that throws can't leave the table with nothing to move it on.

## Done when

- `pnpm verify` passes with all 58 scenario tests running and none skipped.
- The redaction walk finds no hole card face before its reveal, and every state survives a JSON round trip with its rules unchanged.
- `pnpm lint` fails on a `Math.random`, `Date` or `crypto` in `game/` outside tests.
- `game/protocol.ts` and `app/state/wallet.ts` are gone, and nothing in `app/` or `game/` uses an index-keyed hand.
- In `pnpm dev`, the local player bets, plays every action the HUD offers, sees the dealer play out and the balance settle, and starts the next round with another bet.
- The phase 4 box in `docs/ROADMAP.md` is checked, and `AGENTS.md` and `rules.md` describe what was built.
