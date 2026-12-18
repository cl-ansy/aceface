# Phase 3 plan: blackjack rules

Plan for roadmap phase 3. Phase 3 is research and writing. It produces `docs/rules.md` and a set of scenario files that phase 4 turns into Vitest tests and uses to review the state machine.

Claims are tagged. **Checked** means I read the source at the linked URL while writing this plan (December 2026). **Unchecked** means it's my understanding or a convention that phase 3 still has to source. Codebase claims cite the file I read.

## Goal

Write down how casino blackjack is played, with sources, then pick the AceFace table rules from it. The output is concrete enough that phase 4 can review `StateDiagram.drawio.xml` against it and write tests without asking a rules question.

The phase is done when these exist:

- `docs/rules.md`: sourced rules, the multiplayer rules a casino rules page leaves out, the defaults, the override list, and the scenario format
- `docs/scenarios/*.json`: one file per scenario, each with a fixed shoe, rules, intents and expected results

## Out of scope

- Any code. The `TableRules` type, the scenario loader and its zod schema, and the reducer are phase 4. This plan sketches the type so phase 4 starts from an agreed shape.
- Side bets, bonus payouts, five-card Charlie, Blackjack Switch and other variant games. The regulator texts are full of these. Leave them out of `rules.md`.
- European no-hole-card play as a supported mode. `rules.md` documents it as a variation and says why AceFace doesn't use it.
- More than one player on a box, and bet-behind.
- One user in two seats. Phase 7 decides that. `rules.md` records how regulators handle it so phase 7 has the facts.
- The felt art and showing rules in the UI (phases 5 and 8).

## Sources and citation

Use three tiers, in this order of authority.

1. **Regulator rule texts.** These are the primary sources. They say what a casino may offer, often as a menu of options.
   - New Jersey, N.J.A.C. 13:69F-2 (Blackjack), sections 2.1 to 2.16. Index: https://www.law.cornell.edu/regulations/new-jersey/title-13/chapter-69F/subchapter-2 (checked)
   - Pennsylvania, 58 Pa. Code ch. 633a (Blackjack). Index: https://www.law.cornell.edu/regulations/pennsylvania/title-58/part-VII/subpart-K/chapter-633a (checked)
   - One more state for a third reading of the contested rules, ideally Nevada or Michigan. Find the official rules-of-play text in step 1 (unchecked that a per-game text exists for Nevada).
2. **Wizard of Odds** (Michael Shackleford) for what's typical and for house-edge effects: https://wizardofodds.com/games/blackjack/basics/ and https://wizardofodds.com/games/blackjack/rule-variations/ (both checked). Its house edge calculator gives one number for the chosen default set.
3. **Everything else** (pagat.com, casino how-to-play pages) only to fill a gap the first two leave, and tagged as such.

Cornell LII and Justia are mirrors. Before relying on a regulator section, confirm the wording against the official publisher (NJ DGE, pacodeandbulletin.gov) and cite the official URL where one exists.

**How to cite.** Every rule statement in `rules.md` gets an inline link to the section that supports it, with the section number in the link text, for example "([N.J.A.C. 13:69F-2.9(b)](url))". A Sources list at the end gives each URL and the date it was read. A statement with no source gets an explicit "(unsourced: house decision)" tag, so a house decision never reads like a casino rule.

**When sources disagree.** Regulators set what's allowed, and Wizard of Odds describes what's common and what each option costs. So:

- Two regulators that differ are both right for their state. Record both as a variation, then pick one in the decisions section with a reason.
- A reference that conflicts with a regulator loses on what's allowed and wins on what's typical and on house edge numbers.
- Anything still unresolved goes in an Open Questions list at the end of `rules.md` instead of being guessed.

There's already a real example of the first case. Pennsylvania deals the dealer a face-down hole card and checks it for blackjack when the upcard is an ace or ten-value card, before players act ([58 Pa. Code 633a.7(f), (h)](https://www.law.cornell.edu/regulations/pennsylvania/58-Pa-Code-SS-633a-7), checked). New Jersey's default procedure deals the dealer's second card face up only after the players have acted ([N.J.A.C. 13:69F-2.6(h)](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-6), checked). It compensates by collecting only the original wager from a doubled hand when the dealer has blackjack ([2.10(b)](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-10), checked) and by holding a surrendered wager until the dealer's card shows ([2.8(a)(2)](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-8), checked). A face-down hole card with a peek is a New Jersey option under 2.6(j) (checked).

## Outline of `docs/rules.md`

Each section has to answer its questions with a source or a "house decision" tag.

1. **Cards and values.** How do aces count, and what makes a hand soft? Is a two-card 21 after a split a blackjack? (Wizard says no, checked on the basics page.) Card names use the code's `${suit}${rank}` form, such as `HA` (`src/lib/constants.ts`). Old `SCHEMA.md` uses `KH`, rank first, so scenarios follow the code.
2. **Shoe.** Deck count, the cut card and penetration, and when the shuffle happens. If the cut card comes out mid-round, does the round finish first? (Unchecked, believed yes.) What happens if the shoe runs out mid-round, which a one-deck shoe with seven seats and splits could do?
3. **Betting.** When do bets open and lock? What are the min and max, and in what units? Can a bet change before the lock?
4. **The deal.** The order of cards across seats and the dealer, and which cards are face up. Pennsylvania deals a card to each seat, then the dealer, then a second round, with the dealer's second card face down (633a.7(f), checked).
5. **Insurance and even money.** Offered only on an ace upcard ([NJ 2.9(a)](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-9), checked), up to half the original wager (2.9(b), checked), paid 2 to 1 (2.9(c), checked). Even money is offered to a player with blackjack against an ace instead of insurance ([NJ 2.7(c)](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-7), checked). When is even money paid, before or after the peek?
6. **The peek.** On which upcards, before or after insurance closes, and what a dealer blackjack settles. Dealer blackjack beats everything except a player blackjack, which pushes (Wizard basics, checked; NJ 2.7(b) calls it a "stand off", checked).
7. **Player decisions.** For each of hit, stand, double, split and surrender, cover when it's allowed, what it costs, and what ends the hand.
   - Doubling is one card only, for up to the original wager (NJ 2.10(a), checked).
   - Split aces get one card each (NJ 2.11(c)(2), checked). Unlike ten-value cards can be split (Wizard basics, checked). NJ allows up to four hands at a table of six or fewer boxes, and lets a casino bar resplitting aces ([2.11(e)](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-11), checked).
   - Surrender is only on the first two cards, before any other decision, for half the wager (NJ 2.8(a), checked). Define late versus early surrender with a source. Wizard lists both but doesn't define them on the basics page (checked).
   - Does a hand at 21 stop automatically?
8. **Dealer play.** Draw to 17, and the S17 and H17 forms (NJ 2.12(b)(1) and (b)(2), checked). Does the dealer draw when every player hand has busted or surrendered? (Unchecked. I believe the hole card is shown but no cards are drawn.)
9. **Settlement and payouts.** The full table of outcomes. A player bust loses even if the dealer busts later. Blackjack pays 3 to 2 (NJ 2.7(a), checked). Surrender returns half. Insurance is settled separately from the main bet (NJ 2.8(b), checked).
10. **Variations not used.** No hole card, 6 to 5, early surrender, double for less, side bets. One line each, with the source and the house edge effect.
11. **Multiplayer rules** (mostly house decisions, so tag them):
    - Order of play is from the dealer's left (first base) to right. Seat 1 sits at x = 4 in `getHandPositionBySeat`, on the shoe's side of the table (`src/lib/animations.ts`, shoe at x = 5.5). That traces to seat 1 as first base if the dealer faces +z, but I haven't confirmed it in the running scene.
    - Does insurance run as one window for all seats, or seat by seat? I'd use one window that closes when every eligible seat has answered or the timer runs out.
    - Bets lock when the betting window closes. Until then a player can change or withdraw their bet.
    - Joining mid-round means sitting down for the next round, never getting dealt into the current one.
    - A player who leaves or disconnects with a bet out keeps the bet in play. Their turns time out to stand, insurance times out to decline, and the result settles to their wallet.
    - Each decision has a timeout, and the timeout picks a default action.
    - A seat that misses N betting windows in a row is released.
    - Rejected intents (out of turn, not allowed by the rules, not enough balance) get a reason.
    - The peek runs on the server, and clients only learn "dealer has blackjack" or "no blackjack". A "no blackjack" result with an ace showing tells players the hole card isn't a ten, which is also true at a real table.
12. **Defaults and overrides.** The decisions below, with the `TableRules` shape and allowed ranges.
13. **Scenario format.** The format below, so the JSON files have a written contract.
14. **Open questions and Sources.**

## Ordered steps

1. **Collect sources** (roadmap 2, item 1). Read NJ 13:69F-2.1 to 2.16 and PA 633a in full from the official publishers, find the third state, and save the Wizard pages. Record the read date for each.
2. **Write `rules.md` sections 1 to 10** (item 1). These are the casino rules, cited as described above.
3. **Write section 11, the multiplayer rules** (item 1). These are mostly house decisions.
4. **Seats: 7** (item 2, decided). The felt has 7 betting boxes (phase 0's headless screenshot), so the default is 7, one per box. It can drop later if the table feels cramped. The code has seats 1 to 5 today (`Players` in `blackjackTypes.ts` and `BlackjackGameManager.tsx`, checked), and phase 6 adds the slots. Confirm which side seat 1 is on.
5. **Settle the defaults** (item 2). Use the table below. Run the Wizard of Odds calculator on the default set and record the house edge in `rules.md`.
6. **Write the override list and the `TableRules` shape** (item 3) into section 12.
7. **Write the scenario format** into section 13, then the scenario files in `docs/scenarios/` (item 4). Rule-sensitive scenarios get one variant per setting.
8. **Hand-check every scenario.** There's no code to run them, so a second reader (a person or a fresh agent given only `rules.md`) re-derives each expected result from the shoe and intents. Any mismatch is fixed in the scenario or in `rules.md` before the phase closes.
9. **Check off** the four phase 3 boxes in `docs/ROADMAP.md`.

## Decisions

Money is integer cents, so a 3 to 2 payout on a $5 bet (750 cents) needs no rounding. Bets are whole dollars. Then blackjack payouts and insurance are always whole multiples of 50 cents (house decision).

| Rule                              | Recommended default                                                            | Per table?                      | Reason                                                                                                                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------ | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deck count                        | 6                                                                              | Yes: 1, 2, 4, 6 or 8            | A standard shoe game, and it keeps a trainer for counting cards (a later roadmap item) meaningful. Old `SCHEMA.md` used 2. Wizard puts 6 decks within 0.02% of 8 (rule-variations page, checked).                                   |
| Penetration                       | 0.75                                                                           | Yes: 0.5 to 0.85                | A common shoe game cut (unchecked). The old design used 0.65 (`SCHEMA.md`).                                                                                                                                                         |
| Dealer on soft 17                 | Stands (S17)                                                                   | Yes                             | The felt says so (per the roadmap). H17 costs the player 0.22% (Wizard, checked) and is common, so tables should be able to use it.                                                                                                 |
| Doubling                          | Any first two cards                                                            | Yes: any two, 9 to 11, 10 to 11 | Wizard's baseline. NJ lets a casino restrict it to 9, 10 and 11 (2.10(a)(1), checked).                                                                                                                                              |
| Double after split                | Allowed                                                                        | Yes                             | Wizard's baseline. Barring it costs 0.14% (checked).                                                                                                                                                                                |
| Split limit                       | 4 hands                                                                        | Yes: 2 to 4                     | NJ caps a six-box table at four hands (2.11(e), checked). Wizard calls four the usual limit (checked).                                                                                                                              |
| Resplit aces                      | No                                                                             | Yes                             | NJ allows barring it (2.11(e), checked), and it's commonly barred (Wizard basics, checked).                                                                                                                                         |
| Hit split aces                    | No                                                                             | Yes                             | One card per split ace is the NJ rule (2.11(c)(2), checked). Allowing draws is worth +0.19% (Wizard, checked).                                                                                                                      |
| Unlike ten-value split (K with Q) | Allowed                                                                        | Fixed                           | Wizard basics, checked. It's one fewer setting to test.                                                                                                                                                                             |
| Surrender                         | Late                                                                           | Yes: none or late               | It's a real decision for players to learn, worth +0.07% against a ten (Wizard, checked). Early surrender isn't offered. It only makes sense before the peek, and it would add a second surrender window to the state machine.       |
| Insurance                         | Offered on ace, exactly half the bet, pays 2 to 1                              | Fixed                           | The felt prints 2 to 1. The rules allow "not more than half" (NJ 2.9(b), checked). A fixed half keeps the UI to one button, which I believe is how most online tables work (unchecked).                                             |
| Even money                        | Offered to a player blackjack against an ace                                   | Fixed                           | NJ 2.7(c), checked. It's the same bet as insurance on a blackjack.                                                                                                                                                                  |
| Peek                              | Face-down hole card, peek on ace and ten-value upcards, after insurance closes | Fixed                           | The PA procedure (633a.7(h), checked) and Wizard's description (checked). Phases 4 and 6 already plan around a hidden hole card and a flip on reveal. No-hole-card play would change double and split settlement for one rare case. |
| Blackjack pays                    | 3 to 2                                                                         | Fixed                           | The felt says so. 6 to 5 costs 1.39% (Wizard, checked), and play money gives no reason to offer a worse game. Adding it later is one field.                                                                                         |
| Double for less                   | Not offered                                                                    | Fixed                           | Double and split need the full extra amount. If the balance can't cover it, the action isn't offered. This is a house decision that keeps the bet intents simple.                                                                   |
| Bet limits                        | $1 min, $500 max                                                               | Yes, within $1 to $10,000       | The old starting wallet is 1000 (`aceface.firebase/functions/src/triggers.ts`, checked), and `Ideas.md` wants play down to a $1 balance (per `AGENTS.md`). Chip denominations run 1 to 50 (roadmap phase 5).                        |
| Betting window                    | 15 s from the first bet, or until every seated player has bet or sat out       | Yes                             | The old design used 10 s after the first bet (`SCHEMA.md`). 15 s is my read of what's comfortable online.                                                                                                                           |
| Insurance window                  | 10 s, then decline                                                             | Yes                             | The old "yield" countdown was 10 s (`StateDiagram.drawio.xml`).                                                                                                                                                                     |
| Turn timeout                      | 20 s per hand, then stand                                                      | Yes                             | The roadmap already says auto-stand. Standing is the only action that never costs the player more money.                                                                                                                            |
| Seats                             | 7                                                                              | Fixed                           | One per betting box on the felt. Code has 5 today, and phase 6 adds the slots. Can drop later if it feels cramped.                                                                                                                  |

### `TableRules` sketch

Phase 4 owns the real type. This is the shape phase 3 hands over. Fixed rules aren't in it. They're constants in `game/`.

```ts
type TableRules = {
  deckCount: 1 | 2 | 4 | 6 | 8;
  penetration: number; // 0.5 to 0.85, share of the shoe dealt before the cut card
  dealerHitsSoft17: boolean;
  doubleOn: "anyTwo" | "nineToEleven" | "tenToEleven";
  doubleAfterSplit: boolean;
  maxSplitHands: 2 | 3 | 4;
  resplitAces: boolean;
  hitSplitAces: boolean;
  surrender: "none" | "late";
  minBetCents: number; // whole dollars, 100 to 1_000_000
  maxBetCents: number; // at least minBetCents
  bettingWindowMs: number;
  insuranceWindowMs: number;
  turnTimeoutMs: number;
};
```

A table's config is `Partial<TableRules>` merged over `DEFAULT_TABLE_RULES`, validated once when the table is created (ranges above, min not over max), then frozen in table state for the life of the table. That matches the phase 4 item that rules never change mid-round.

## Scenario format

One JSON file per scenario in `docs/scenarios/`. JSON keeps phase 3 free of code and lets the files sit next to the spec they come from. Phase 4 writes a zod schema for the shape and a Vitest file that runs every scenario through the reducer, once per variant, with `test.each`.

- `rules`: overrides on top of the defaults, applied to every variant.
- `seats`: seat number to starting balance in cents.
- `shoeTop`: the first cards dealt, in draw order. The loader appends the rest of `deckCount` decks in `DECK` order, minus one copy of each card already used, so every scenario has a full, deterministic shoe. An explicit order beats an RNG seed, because a seed ties fixtures to one shuffle implementation and hides which cards come out.
- `cutCardAt`: optional, for penetration scenarios. Otherwise it comes from `penetration`.
- `intents`: in order. Intent names are provisional (`bet`, `insurance`, `evenMoney`, `hit`, `stand`, `double`, `split`, `surrender`, `leave`, `timerExpired`). Phase 4 renames them in one pass if it settles on others.
- `variants`: an optional map from variant name to `{ rules, intents?, expect }`. Without variants, `expect` sits at the top level.
- `expect.hands`: each player hand in play order, with its cards, result (`blackjack`, `win`, `push`, `lose`, `bust`, `surrender`, `evenMoney`) and net in cents.
- `expect.insurance`: the net in cents per seat, where insurance was taken.
- `expect.dealer`: the dealer's cards.
- `expect.balances`: each seat's balance after settlement.
- `expect.events`: an ordered subsequence of event types. Other events may appear in between, so phase 4 is free to design payloads.
- `expect.rejects`: optional, `{ intent: index, reason }` for intents the reducer must refuse.

Deal order with seats 1 and 2 betting is seat 1, seat 2, dealer up, seat 1, seat 2, dealer hole. Later cards go out in turn order. With split hands, each hand finishes before the next gets its second card.

### Example 1: soft 17 under S17 and H17

The player has 18 and the dealer has A-6. The ace offers insurance, the player declines, and the peek finds no blackjack.

```json
{
  "id": "dealer-soft-17",
  "title": "Dealer A-6 stands under S17 and draws under H17",
  "seats": { "1": 100000 },
  "shoeTop": ["ST", "HA", "C8", "D6", "S4"],
  "intents": [
    { "seat": 1, "type": "bet", "amountCents": 1000 },
    { "type": "timerExpired" },
    { "seat": 1, "type": "insurance", "take": false },
    { "seat": 1, "type": "stand" }
  ],
  "variants": {
    "S17": {
      "rules": { "dealerHitsSoft17": false },
      "expect": {
        "dealer": ["HA", "D6"],
        "hands": [
          {
            "seat": 1,
            "cards": ["ST", "C8"],
            "result": "win",
            "netCents": 1000
          }
        ],
        "balances": { "1": 101000 },
        "events": [
          "cardDealt",
          "insuranceOffered",
          "dealerPeeked",
          "holeCardRevealed",
          "handSettled"
        ]
      }
    },
    "H17": {
      "rules": { "dealerHitsSoft17": true },
      "expect": {
        "dealer": ["HA", "D6", "S4"],
        "hands": [
          {
            "seat": 1,
            "cards": ["ST", "C8"],
            "result": "lose",
            "netCents": -1000
          }
        ],
        "balances": { "1": 99000 },
        "events": [
          "cardDealt",
          "insuranceOffered",
          "dealerPeeked",
          "holeCardRevealed",
          "cardDealt",
          "handSettled"
        ]
      }
    }
  }
}
```

### Example 2: split aces

Each ace gets one card. Ace-ten after a split is 21, not a blackjack, so it pays 1 to 1. The second ace draws another ace, and under the defaults the hand can't be resplit or hit, so A-A stands on soft 12. The dealer has 6-9, draws a 2 and stands on hard 17.

```json
{
  "id": "split-aces-one-card",
  "title": "Split aces get one card each, and A-T after a split pays 1 to 1",
  "seats": { "1": 100000 },
  "shoeTop": ["SA", "H6", "DA", "C9", "ST", "HA", "S2"],
  "intents": [
    { "seat": 1, "type": "bet", "amountCents": 1000 },
    { "type": "timerExpired" },
    { "seat": 1, "type": "split" }
  ],
  "expect": {
    "dealer": ["H6", "C9", "S2"],
    "hands": [
      { "seat": 1, "cards": ["SA", "ST"], "result": "win", "netCents": 1000 },
      { "seat": 1, "cards": ["DA", "HA"], "result": "lose", "netCents": -1000 }
    ],
    "balances": { "1": 100000 },
    "events": [
      "cardDealt",
      "handSplit",
      "cardDealt",
      "cardDealt",
      "holeCardRevealed",
      "cardDealt",
      "handSettled"
    ]
  }
}
```

### Example 3: dealer blackjack with insurance and even money

Seat 1 has 19 and takes insurance. Seat 2 has a blackjack and takes even money. The dealer peeks and has blackjack.

```json
{
  "id": "dealer-blackjack-insurance-even-money",
  "title": "Insurance pays 2 to 1 and even money pays 1 to 1 on a dealer blackjack",
  "seats": { "1": 100000, "2": 100000 },
  "shoeTop": ["ST", "SA", "HA", "D9", "CK", "HK"],
  "intents": [
    { "seat": 1, "type": "bet", "amountCents": 1000 },
    { "seat": 2, "type": "bet", "amountCents": 1000 },
    { "type": "timerExpired" },
    { "seat": 1, "type": "insurance", "take": true },
    { "seat": 2, "type": "evenMoney", "take": true }
  ],
  "expect": {
    "dealer": ["HA", "HK"],
    "hands": [
      { "seat": 1, "cards": ["ST", "D9"], "result": "lose", "netCents": -1000 },
      {
        "seat": 2,
        "cards": ["SA", "CK"],
        "result": "evenMoney",
        "netCents": 1000
      }
    ],
    "insurance": { "1": 1000 },
    "balances": { "1": 100000, "2": 101000 },
    "events": [
      "insuranceOffered",
      "dealerPeeked",
      "holeCardRevealed",
      "handSettled"
    ]
  }
}
```

A companion scenario has seat 2 decline even money, which pushes and leaves the balance at 100000.

### Scenarios to write

Rule-sensitive scenarios list their variants in brackets.

- **Deal and flow:** deal order with seats 1, 3 and 5 betting (gaps skipped); a seat that doesn't bet sits out; the betting window closes early when every seat has bet; a new round starts after settlement.
- **Naturals:** player blackjack against a 2 to 9 upcard (no peek, pays 3 to 2); player blackjack against a ten that the peek clears; both have blackjack (push); 3 to 2 on a $5 bet pays 750 cents.
- **Peek and insurance:** dealer blackjack on a ten upcard with no insurance offered; dealer blackjack on an ace with insurance taken; insurance lost and play continues; even money taken and declined; insurance window timeout declines.
- **Surrender:** late surrender against a ten returns half [`none`, `late`]; surrender refused after a hit; surrender never offered when the peek finds blackjack; surrender refused on a split hand.
- **Hit and stand:** bust loses even when the dealer busts later; a hand reaching 21 stops; turn timeout stands.
- **Double:** double on 11 gets one card; bust after a double loses twice the bet; double on soft 18 [`anyTwo`, `nineToEleven`, `tenToEleven`]; double after split [on, off]; double refused when the balance is short.
- **Split:** unlike tens (K-Q); split to the limit [2, 3, 4 hands]; resplit aces [on, off]; hit split aces [on, off]; split 21 isn't blackjack; split refused when the balance is short.
- **Dealer play:** soft 17 [S17, H17]; multi-card soft 17 such as A-2-4 [S17, H17]; dealer draws to 17; dealer bust pays every live hand; every player hand busts or surrenders, so the hole card is shown and no cards are drawn.
- **Limits:** bet below the minimum refused; bet above the maximum refused; bet over the balance refused.
- **Multiplayer:** a player leaves mid-hand and their hand auto-stands and settles; a player joins mid-round and is dealt in next round; out-of-turn intent refused; a seat released after missing N rounds.
- **Shoe:** the cut card comes out mid-round, the round finishes and the shoe reshuffles before the next [penetration 0.5, 0.75]; a one-deck shoe runs out mid-round.

## How phase 4 uses this

The phase 4 review walks the state diagram with `rules.md` open. Every decision point in sections 4 to 9 and 11 has to map to a state or transition, and anything without one is a gap to fix. The three known gaps map to rules and scenarios.

- **"Yield" is the insurance window.** Section 5 places insurance on an ace before the peek, and section 7 places late surrender after it. The diagram needs both windows, in that order. The insurance, even money and surrender scenarios pin the order through `expect.events`.
- **No peek on a ten.** Section 6 and the ten-upcard dealer blackjack scenario.
- **No dealer draw step.** Section 8 and the dealer play scenarios, which expect `cardDealt` events after `holeCardRevealed`.

Each scenario is also a path through the machine. If phase 4 can't trace a scenario's intents through the diagram, the diagram has a gap. Once the reducer exists, the same files become its tests. When a test fails, check the scenario against `rules.md` before changing the reducer, since phase 3 computed the expected results by hand.

## Risks

- **Hand-computed expectations can be wrong.** Step 8's second reader is the guard. Phase 4 should treat a failing scenario as possibly a fixture bug.
- **Provisional intent and event names.** Phase 4 will rename some. The events assertion is an ordered list of types only, so a rename is a mechanical find-and-replace.
- **Too many overrides.** Every overridable rule multiplies the test matrix. The list above keeps the ones real tables vary on. Anything else stays fixed until a table needs it.
- **Mirror text drifts from the official code.** LII and Justia lag behind amendments. Step 1 checks the official publishers.
- **Regulators describe options, not one game.** It's tempting to copy one state's defaults wholesale. NJ's default no-hole-card procedure is the example. Each default needs its own reason.
- **Shoe exhaustion.** One deck with seven seats and splits can run out. `rules.md` has to pick a behavior, either reshuffling the discards mid-round or rejecting configs that allow it, and the one-deck scenario tests it.
- **Seat count.** Seven seats may feel cramped once cards and chips are on the table. The count is one constant, so phase 5 or 6 can lower it.

## Verifying the phase is done

Each roadmap checkbox closes when its check passes.

| Roadmap item                                           | Done when                                                                                                                                                                              |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Research the rules into `docs/rules.md` with sources   | Sections 1 to 11 answer every question in the outline. Every rule statement has a citation or a "house decision" tag, and the Sources list has read dates.                             |
| Pick the default table rules, and check the seat count | Section 12 lists every rule in the decisions table with a default and a reason, the house edge for the default set is recorded, and the felt's seat count is confirmed.                |
| Decide which rules a table can override                | Section 12 marks each rule as per-table or fixed, with ranges, and includes the `TableRules` shape.                                                                                    |
| Turn the rules into test scenarios                     | Every scenario in the list exists in `docs/scenarios/` and parses as JSON, rule-sensitive ones have one variant per setting, and a second reader has re-derived every expected result. |
