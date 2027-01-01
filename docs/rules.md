# AceFace blackjack rules

How casino blackjack is played, from regulator rule texts, and the rules an AceFace table uses. The reducer in `engine/blackjack/` plays these rules, and `engine/blackjack/scenarios.test.ts` runs every scenario in `docs/scenarios/` against it.

## How to read this

Every rule statement links the section that supports it. Three regulators are the primary sources: New Jersey (N.J.A.C. 13:69F-2), Pennsylvania (58 Pa. Code ch. 633a) and Massachusetts (the Gaming Commission's blackjack rules of play). Wizard of Odds supplies what's typical and what each rule costs in house edge. A statement with no outside source is tagged **(house decision)**, so a choice made for AceFace never reads like a casino rule.

Regulators describe a menu of options, not one game. Where they differ, both readings are recorded and section 12 picks one with a reason. NJ and MA share most of their wording, so where they agree they're cited together.

Nevada and Michigan were the first choices for a third state, but neither publishes a rules text for the base game. Nevada posts rules of play only for approved variants, and Michigan approves each casino's own submitted rules ([Mich. Admin. Code R 432.1806][mi-1806]). Massachusetts publishes a full text, so it's the third reading.

Card names use the code's `${suit}${rank}` form: suits `H S C D`, ranks `2-9 T J Q K A`, such as `HA` or `ST` (`DECK` in `engine/cards.ts`). The old design put the rank first (`KH`). Scenarios follow the code.

## 1. Cards and values

- Cards 2 to 10 count their face value, and jacks, queens and kings count 10 ([NJ 2.2(b)][nj-2.2]; [PA 633a.3(e)][pa-3]; [MA 2(b)][ma]).
- An ace counts 11 unless that would take the hand over 21, in which case it counts 1 ([NJ 2.2(b)(3)][nj-2.2]; [PA 633a.3(e)(3)][pa-3]; [MA 2(b)(3)(i)][ma]).
- A **soft total** counts an ace as 11. A **hard total** has no aces, or counts every ace as 1 ([NJ 2.1][nj-2.1]; [PA 633a.1][pa-1]; [MA 1][ma]). So A-6 is soft 17, and A-6-T is hard 17.
- A **blackjack** is an ace and a ten-value card dealt as the first two cards to a player or the dealer ([NJ 2.1][nj-2.1]; [PA 633a.1][pa-1]; [MA 1][ma]).
- An ace and a ten-value card after a split is **21, not a blackjack**. NJ and MA say so in the definition ([NJ 2.1][nj-2.1]; [MA 1][ma]), and Wizard of Odds agrees ([basics][woo-basics]). PA's definition says "initial two cards" and doesn't mention splits ([PA 633a.1][pa-1]). AceFace follows NJ and MA.
- A blackjack beats a 21 of three or more cards ([NJ 2.3(a)(3)][nj-2.3]; [PA 633a.7(p)][pa-7]; [MA 3(a)(3)][ma]).

## 2. Shoe

- **Decks.** All three require at least one deck and set no maximum for the base game ([NJ 2.2(a)][nj-2.2]; [PA 633a.3(a)][pa-3]; [MA 2(a)][ma]). Wizard's calculator covers 1, 2, 4, 5, 6 and 8 decks ([calculator][woo-calc]).
- **Cut card.** After the shuffle, the cut card goes in "at least approximately one-quarter of the way in from the back of the stack" ([NJ 2.5(d)][nj-2.5]; [MA 5(d)][ma]). PA says "at least 1/4 of the way in from the bottom" ([PA 633a.5(d)][pa-5]). So at most about three quarters of the shoe is dealt. None of the three sets a minimum.
- **When to shuffle.** Before play starts, after each shoe, and after any round the casino chooses ([NJ 2.5(a), (h)][nj-2.5]; [PA 633a.5(a), (f)][pa-5]; [MA 5(a), (h)][ma]).
- **Cut card mid-round.** The dealer finishes the round, then collects and reshuffles ([NJ 2.6(l)][nj-2.6]; [PA 633a.7(e)][pa-7]; [MA 6(k)][ma]).
- **Shoe runs out mid-round.** The discard rack is shuffled and cut, one card is burned, and the dealer completes the round ([NJ 2.15(f)][nj-2.15]; [PA 633a.14(f)][pa-14]; [MA 15(g)][ma]). AceFace does the same: the cards from earlier rounds of this shoe are shuffled and dealing continues. The cards on the table stay where they are. After the round the whole shoe is reshuffled before the next one **(house decision)**.
- **No discards to shuffle.** A small shoe can run out before any round has gone to the discard rack, such as one deck, seven seats and several splits in the first round. Then one fresh deck is shuffled in and the round finishes from it. Its cards can match cards already on the table for the rest of that round, and the whole shoe is reshuffled after it as usual **(house decision)**.
- **Burn card.** A casino burns the first card after each shuffle, and again when a new dealer takes over ([NJ 2.6(c)][nj-2.6]; [MA 6(c)][ma]). AceFace doesn't burn. A burn protects against a top card someone glimpsed during a physical shuffle, and a server shuffle has no exposed card **(house decision)**. This matters for scenarios: the first card in the shoe is the first card dealt.
- **Who shuffles.** The host (`LocalTable` or the table's Durable Object) shuffles and passes the order to the reducer as an intent, so the reducer holds no random source and a test or replay can fix the order. That holds for the mid-round shuffle too **(house decision)**.

## 3. Betting

- Bets are placed before the first card of the round, and "no wager shall be made, increased or withdrawn after the first card of the respective round has been dealt" ([NJ 2.3(a), (c)][nj-2.3]; [PA 633a.6(c)][pa-6]; [MA 3(a), (c)][ma]). Insurance, double and split wagers are the exceptions ([PA 633a.6(c)][pa-6]).
- Table minimums and maximums aren't in any of the three texts ([NJ 2.3][nj-2.3]; [PA 633a.6][pa-6]; [MA 3][ma]). AceFace's limits are in section 12. A casino's maximum caps the house's exposure and stops a player doubling up after each loss. AceFace has no house bank, so a table has no maximum unless it sets one, and the balance caps a bet **(house decision)**.
- A player bets on one box unless the casino allows more ([NJ 2.14][nj-2.14]; [MA 14][ma]). PA has the casino's rules submission set how many adjacent boxes a player may bet ([PA 633a.6(f)][pa-6]).
- NJ and MA allow up to three people to bet on one box, with the seated player making the decisions ([NJ 2.13][nj-2.13]; [MA 13][ma]). AceFace has one player per box and no bet-behind (out of scope for phase 3).
- A casino may bar a player who sat out a round from betting until the next shuffle ([PA 633a.6(b)][pa-6]; [MA 3(i)][ma]). AceFace doesn't use this rule **(house decision)**. It's a guard against card counters joining mid-shoe, and a play-money table has no reason to discourage them.

## 4. The deal

- The dealer deals clockwise from their left: one card face up to each box with a bet, one card face up to the dealer, then a second card face up to each box ([NJ 2.6(e)][nj-2.6]; [PA 633a.7(f)][pa-7]; [MA 6(d)][ma]).
- The dealer's second card is where the states differ:
  - **PA** deals it face down straight away, as the hole card ([PA 633a.7(f)(4)][pa-7]).
  - **NJ and MA** by default deal it face up only after every player has acted ([NJ 2.6(h)][nj-2.6]; [MA 6(g)][ma]). That's the no-hole-card game. Both also allow a face-down hole card dealt before the players act ([NJ 2.6(j)][nj-2.6]; [MA 6(i)][ma]).
  - AceFace deals a face-down hole card, as PA does **(house decision)**. Section 10 says why no-hole-card play isn't used.
- The dealer deals from a shoe on their left, taking cards with the left hand ([MA 6(b)][ma]). In the scene seat 1 sits on the shoe's side (`bettingBoxes` and `shoeMouth` in `TABLE`, `app/lib/table.ts`): first base, at the dealer's left. Seats are numbered in deal order.
- Order of the round, as AceFace runs it, built from sections 5 to 9 **(house decision)**:
  1. Betting window, then bets lock.
  2. Deal: seat 1 to 7 (seats with a bet), dealer up, seats again, dealer hole.
  3. Ace up: the insurance and even money window (section 5).
  4. Ace or ten-value up: the peek (section 6). A dealer blackjack ends the round there.
  5. Players act in seat order, each hand to completion (section 7).
  6. The dealer reveals the hole card and draws (section 8).
  7. Settlement (section 9).
  8. Reshuffle if the cut card came out.

## 5. Insurance and even money

- Insurance is offered only when the dealer's up card is an ace ([NJ 2.9(a)][nj-2.9]; [PA 633a.8(a)][pa-8]; [MA 9(a)][ma]).
- It's a bet of "not more than half" the player's original wager, rounded up to the next chip if half can't be bet ([NJ 2.9(b)][nj-2.9]; [PA 633a.8(b)][pa-8]; [MA 9(b)][ma]). Wizard puts it the same way: "may not exceed half the original wager" ([basics][woo-basics]).
- It wins if the hole card is a ten-value card and pays 2 to 1 ([NJ 2.9(c)][nj-2.9]; [PA 633a.8(a), 633a.13(b)][pa-8]; [MA 9(c)][ma]).
- **Timing.** With a card reader (the peek), every insurance bet is placed before the hole card goes into the reader ([NJ 2.9(b)][nj-2.9]; [PA 633a.8(b)][pa-8]; [MA 9(b)][ma]). So insurance closes for the whole table before the peek. Without a reader, insurance is placed after every player has two cards and before anyone draws ([NJ 2.9(b)][nj-2.9]; [MA 9(b)][ma]).
- Losing insurance is collected once the hole card is checked and before the dealer draws ([NJ 2.9(d)][nj-2.9]; [PA 633a.8(d)][pa-8]; [MA 9(d)][ma]).
- Insurance and the main bet are settled separately ([NJ 2.8(b)][nj-2.8]; [PA 633a.9(b)][pa-9]; [MA 8(b)][ma]).
- **Even money.** A player with a blackjack against a dealer ace can be offered 1 to 1 on the blackjack instead of insurance, before any more cards are dealt ([NJ 2.7(c)][nj-2.7]; [MA 7(c)][ma]). PA makes it a casino option and has the dealer "pay out the Blackjack Wager at odds of 1 to 1 and remove the player's cards" ([PA 633a.8(e)][pa-8]), so even money is paid before the peek. MA voids even money at a 6 to 5 table ([MA 7(d)][ma]).
- Wizard's basics page doesn't mention even money ([basics][woo-basics]).

## 6. The peek

- With a hole card and a card reader, if the dealer's up card is an ace, king, queen, jack or 10, the dealer checks whether the hole card makes a blackjack before dealing any more cards to the players ([NJ 2.6(j)][nj-2.6]; [MA 6(i)][ma]). PA does the same, after offering insurance or even money ([PA 633a.7(h)][pa-7]). Wizard: "If the dealer has a ten or an ace showing, then he will peek at his facedown card" ([basics][woo-basics]).
- If the dealer has a blackjack, no more cards are dealt and the bets are settled ([NJ 2.6(j)(1)][nj-2.6]; [MA 6(i)(1)][ma]).
- A dealer blackjack beats every player hand except a player blackjack, which is a "stand off" ([NJ 2.7(b)][nj-2.7]; [MA 7(b)][ma]). It beats a two-card 21 after a split, which isn't a blackjack ([NJ 2.3(b)][nj-2.3]; [MA 3(b)][ma]). Wizard: "all wagers (except insurance) will lose, unless the player also has a blackjack" ([basics][woo-basics]).
- A player blackjack against an ace or ten-value up card isn't paid until the dealer's hand is known ([NJ 2.7(b)][nj-2.7]; [MA 7(b)][ma]). PA lets the dealer pay it right after the peek clears ([PA 633a.7(i)(1)(ii)][pa-7]). Against a 2 to 9 up card it's paid at once ([NJ 2.7(a)][nj-2.7]; [PA 633a.7(i)(1)][pa-7]; [MA 7(a)][ma]).
- In AceFace the peek runs on the server. Clients learn only "dealer has blackjack" or "no blackjack" **(house decision)**. With an ace up, "no blackjack" tells players the hole card isn't a ten-value card, which is also true at a real table.

## 7. Player decisions

Each player's hand is announced in turn, and the player chooses to surrender, double, split, stand or draw ([NJ 2.6(f)][nj-2.6]; [PA 633a.7(i)][pa-7]; [MA 6(e)][ma]).

### Hit and stand

- A player may draw while under 21. A player with a blackjack, or a hard or soft 21, "may not draw additional cards" ([NJ 2.12(a)(1)][nj-2.12]; [PA 633a.7(k)(1)][pa-7]; [MA 12(a)(1)][ma]).
- None of the three says the hand stands by itself. At a real table the player still signals. In AceFace a hand that reaches 21 stands without an intent, and play moves to the next hand **(house decision)**. 21 has no legal action besides standing, so waiting for one only adds a timeout.
- A hand that goes over 21 busts, and the bust loses (section 9). Play moves to the next hand.

### Double

- A player may double on their first two cards, or the first two cards of any split hand, except on a blackjack or a two-card 21. The extra bet may not exceed the original, and the hand gets exactly one more card ([NJ 2.10(a)][nj-2.10]; [PA 633a.10(a)][pa-10]; [MA 10(a)][ma]).
- None of the three restricts doubling to 9, 10 or 11 in the standard game. NJ allows that restriction when cards are dealt from the hand ([NJ 2.10(a)(1)][nj-2.10]), and MA requires it in the face-up hole card variant ([MA 6(j)(4)][ma]).
- "Not in excess of" the original wager means a casino may let a player double for less. AceFace doesn't (section 12).
- If the dealer has a blackjack after a player doubles, only the original wager is collected ([NJ 2.10(b)][nj-2.10]; [PA 633a.10(b)][pa-10]; [MA 10(b)][ma]). With a peek this can't happen, because play stops on a dealer blackjack before anyone doubles. The rule matters only in no-hole-card play.

### Split

- A player whose first two cards are "identical in value" may split them into two hands, with a second bet equal to the first ([NJ 2.11(a)][nj-2.11]; [PA 633a.11(a)][pa-11]; [MA 11(a)][ma]). Every ten-value card has the value 10, so unlike ten-value cards split. PA gives the example directly: "if a player has two 7s or a king and a 10, the player may elect to split" ([PA 633a.11(a)][pa-11]). Wizard agrees: "If the player has a pair, or any two 10-point cards" ([basics][woo-basics]).
- The dealer completes the first hand, on the dealer's left, before dealing to the next ([NJ 2.11(b)][nj-2.11]; [PA 633a.11(b)][pa-11]; [MA 11(b)][ma]).
- Each split hand starts with one card and gets a second, then the player stands, draws or doubles ([NJ 2.11(c)][nj-2.11]; [MA 11(c)][ma]).
- **Split aces** get one card each and may not draw ([NJ 2.11(c)(2)][nj-2.11]; [MA 11(c)(2)][ma]; [MA 12(a)(3)][ma]). PA is silent. Wizard lists drawing to split aces as a variation worth +0.19% to the player ([rule variations][woo-rules]).
- **Resplitting.** The base rule in NJ and MA bars it ([NJ 2.11(c)(1)][nj-2.11]; [MA 11(c)(1)][ma]). Both then let a casino allow resplits "up to three times (a total of four hands) at a blackjack table with up to six player boxes or twice (a total of three hands) at a blackjack table with seven player boxes" ([NJ 2.11(e)][nj-2.11]; [MA 11(e)][ma]). A casino that allows resplits may still limit aces to one split (two hands). PA leaves the number of resplits, aces included, to the casino's rules submission ([PA 633a.11(c)][pa-11]). Wizard: "Usually the player may keep re-splitting up to a total of four hands", and "Sometimes re-splitting aces is not allowed" ([basics][woo-basics]).
- A split doesn't change the 21 rule: an ace and a ten-value card after a split is 21, not a blackjack (section 1).
- If the dealer has a blackjack after a split, only the original wager is collected ([NJ 2.11(d)][nj-2.11]; [PA 633a.11(d)][pa-11]; [MA 11(d)][ma]). As with doubling, a peek game never reaches this.

### Surrender

- After the first two cards, before choosing to double, split, stand or draw, a player may give up the hand and half the wager ([NJ 2.8(a)][nj-2.8]; [PA 633a.9(a)][pa-9]; [MA 8(a)][ma]). A split hand only exists after the split decision, so read literally the rule doesn't reach it. None of the three says so outright. Wizard lists surrender after a split as a variation worth +0.00% ([rule variations][woo-rules]).
- Against an ace or ten-value up card, the surrendered wager is held until the dealer's hand is known. If the dealer has a blackjack the whole wager is lost, otherwise half comes back ([NJ 2.8(a)(2)][nj-2.8]; [PA 633a.9(a)(2)][pa-9]; [MA 8(a)(2)][ma]). Against any other up card half is returned at once ([NJ 2.8(a)(1)][nj-2.8]; [PA 633a.9(a)(1)][pa-9]; [MA 8(a)(1)][ma]).
- Surrender is a casino option, and NJ and MA bar it with multiple action and progressive wagers ([NJ 2.8(c)][nj-2.8]; [MA 8(c)][ma]).
- **Late and early.** None of the three uses these words. Wizard: "Late surrender means that the player may surrender his hand and lose half his bet only after the dealer checks for blackjack", and early surrender lets the player surrender "before the dealer checks for blackjack" ([surrender][woo-surrender]). In a peek game the player acts after the peek, so the regulators' surrender is late surrender. A surrender against a dealer blackjack never happens, because play stops at the peek.

## 8. Dealer play

- The dealer draws to 17 under one of two options ([NJ 2.12(b)][nj-2.12]; [MA 12(b)][ma]):
  - **S17**: draw until a hard or soft 17 to 21, so the dealer stands on soft 17 ([NJ 2.12(b)(1)][nj-2.12]; [MA 12(b)(1)][ma]).
  - **H17**: draw until a hard 17 to 21 or a soft 18 to 21, so the dealer hits soft 17 ([NJ 2.12(b)(2)][nj-2.12]; [MA 12(b)(2)][ma]).
- PA's chapter allows only S17 ([PA 633a.7(m)][pa-7]; its variations section, [633a.12][pa-12], covers only Blackjack Switch and hand-dealt games), and its layout must read "Dealer shall draw to 16 and stand on all 17s" ([PA 633a.2(b)(3)(iii)][pa-2]). The felt prints "Dealer must stand on 17 and draw to 16", which matches the default table (section 12), and the Rules dialog shows every rule of the table.
- Wizard: hitting soft 17 costs the player 0.22% ([rule variations][woo-rules]).
- **No live hands.** The dealer draws no more cards "if decisions have been made on all players' hands and the point count of the dealer's hand will have no effect on the outcome" ([NJ 2.12(c)][nj-2.12]; [PA 633a.7(n)][pa-7]; [MA 12(c)][ma]). AceFace reads a busted, surrendered, even-money or natural blackjack hand as one whose decision is made, since the dealer's total can't change its result. So when no hand is left that the dealer's total could change, the dealer draws nothing. AceFace still reveals the hole card at that point, so every player sees the dealer's hand **(house decision)**.
- The texts don't spell out the case where every other hand is settled and one standing hand remains. The dealer's total affects that hand, so it isn't covered by the no-draw rule and the dealer draws ([NJ 2.12(c)][nj-2.12]; [PA 633a.7(n)][pa-7]; [MA 12(c)][ma]).

## 9. Settlement and payouts

- A player's wager wins if the player has 21 or less and the dealer busts, if the player beats the dealer without either busting, or if a player blackjack meets a dealer 21 of three or more cards ([NJ 2.3(a)][nj-2.3]; [PA 633a.7(p)][pa-7]; [MA 3(a)][ma]).
- A tie is "void" (NJ, MA) or is "returned to the player" (PA): a push ([NJ 2.3(b)][nj-2.3]; [PA 633a.7(q)][pa-7]; [MA 3(b)][ma]). A player blackjack against a dealer blackjack is a "stand off" ([NJ 2.7(b)][nj-2.7]; [MA 7(b)][ma]).
- **A player who busts loses, even if the dealer busts later.** No text says it in one sentence, but every win condition requires the player to have 21 or less ([NJ 2.3(a)][nj-2.3]; [PA 633a.7(p)][pa-7]; [MA 3(a)][ma]), and a hand that busts takes no further part in the round.
- Winning bets pay 1 to 1, and a blackjack pays 3 to 2 ([NJ 2.3(e)][nj-2.3]; [PA 633a.13(a)][pa-13]; [MA 3(e)][ma]). NJ and MA also allow 6 to 5 ([NJ 2.3(e)][nj-2.3]; [MA 3(e)][ma]).
- Insurance pays 2 to 1, and even money pays 1 to 1 (section 5). Surrender returns half the wager (section 7).
- Settlement order: NJ and MA collect losing wagers and then pay winners ([NJ 2.3(e)][nj-2.3]; [MA 3(e)][ma]). PA lets the casino pick that order or the reverse ([PA 633a.7(r)][pa-7]). AceFace settles every hand at the end of the round, so the order doesn't change any balance. The one exception is even money, which settles the moment the player takes it, before the peek, as in PA ([PA 633a.8(e)][pa-8]). A blackjack, a bust, a surrender and insurance all settle at the end of the round, even where a casino would pay or collect earlier **(house decision)**.

### Outcomes

Net is per hand, as a multiple of that hand's total wager (doubled hands count the doubled amount).

| Player                     | Dealer                 | Result      | Net  |
| -------------------------- | ---------------------- | ----------- | ---- |
| Blackjack                  | Anything but blackjack | `blackjack` | +1.5 |
| Blackjack                  | Blackjack              | `push`      | 0    |
| Blackjack, took even money | Anything               | `evenMoney` | +1   |
| Surrendered                | Not blackjack          | `surrender` | -0.5 |
| Bust                       | Anything               | `bust`      | -1   |
| 21 or less                 | Bust                   | `win`       | +1   |
| Higher total               | Lower total            | `win`       | +1   |
| Same total                 | Same total             | `push`      | 0    |
| Lower total                | Higher total           | `lose`      | -1   |
| Anything but blackjack     | Blackjack              | `lose`      | -1   |

Insurance settles on its own line: +2 times the insurance bet if the dealer has a blackjack, otherwise -1 times it.

## 10. Variations not used

Each costs or gives the player the amount Wizard of Odds lists ([rule variations][woo-rules]), measured against an eight-deck S17 game with doubling on any two cards, double after split and splits to four hands. A minus is the player's loss.

- **No hole card (European).** The dealer takes the second card after the players act. NJ and MA make it their default procedure ([NJ 2.6(h)][nj-2.6]; [MA 6(g)][ma]), and protect players by collecting only the original wager on doubles and splits against a dealer blackjack ([NJ 2.10(b), 2.11(d)][nj-2.10]). The European form, where doubles and splits lose in full, costs 0.11%. AceFace doesn't use either, because phases 4 and 6 already plan around a hidden hole card and a flip on reveal, and a peek stops the round before players act into a dealer blackjack.
- **Face-up hole card.** NJ and MA allow dealing the hole card face up ([NJ 2.6(k)][nj-2.6]; [MA 6(j)][ma]). MA plays it with ties lost, blackjack paid 1 to 1, no surrender or insurance, and doubles only on 9 to 11 ([MA 6(j)(1)-(4)][ma]). It's a different game.
- **Blackjack pays 6 to 5.** Allowed in NJ and MA ([NJ 2.3(e)][nj-2.3]; [MA 3(e)][ma]). Costs 1.39%.
- **Early surrender.** Worth +0.24% against a ten and +0.39% against an ace ([rule variations][woo-rules]), defined in section 7. It only works before the peek, which would add a second surrender window to the round.
- **Double for less.** Allowed by the "not in excess of" wording ([NJ 2.10(a)][nj-2.10]). Wizard's calculator doesn't model it. AceFace requires the full amount (section 12).
- **More than one player on a box, multiple action, side bets, progressive wagers, five-card 21 bonuses.** All exist in the regulator texts ([NJ 2.13][nj-2.13]; [MA 13, 16 to 30][ma]) and are out of scope.

## 11. Multiplayer rules

A casino rules page assumes people sitting at a table. Most of what follows is about an online table, so most of it is a house decision.

### Seats and order

- A table has 7 seats, one per betting box on the felt (section 12). Seat 1 is first base, at the dealer's left (section 4).
- Cards go out and players act in seat order, from the dealer's left clockwise ([NJ 2.6(e)][nj-2.6]; [PA 633a.7(f), (i)][pa-7]; [MA 6(d), (e)][ma]). A seat with no bet is skipped.
- Within a seat, split hands play in the order they were made, each to completion before the next ([NJ 2.11(b)][nj-2.11]; [PA 633a.11(b)][pa-11]; [MA 11(b)][ma]). A hand made by a split, or a resplit, goes right after the hand it came from **(house decision)**.
- A player bets on one box. NJ and MA allow more only when the casino permits ([NJ 2.14][nj-2.14]; [MA 14][ma]), and PA leaves the number to the casino ([PA 633a.6(f)][pa-6]). A player holds one seat at a table (`MAX_SEATS_PER_PLAYER` in `engine/blackjack/host.ts`), which the host checks, since the reducer doesn't know who holds a seat **(house decision)**.

### Joining, sitting out and leaving

- A player may sit down at any time in any empty seat. Their whole balance goes to the seat with them, with no amount to pick, and it comes back to them when they leave. The local table finishes a round as its player leaves it, so what their hands settle for is back before they can sit again and they only ever have one balance there. A player with less than the table's minimum bet can't sit until they take a marker. Once seated, they can bet in the betting window that's open, or the next one to open, and nobody is dealt into a round already in progress **(house decision)**.
- In the betting window a seated player bets, changes their bet, withdraws it, or sits out the round. Sitting out withdraws any bet. Bets lock when the window closes, matching the rule that no wager is made, increased or withdrawn once the first card is dealt ([NJ 2.3(c)][nj-2.3]; [MA 3(c)][ma]).
- A seated player who places no bet in 3 betting windows in a row loses the seat when the third window closes. Sitting out counts as no bet **(house decision)**.
- Only a bet opens a betting window, so a table full of players who walked away would never miss one, and nobody else could sit. When a table with anyone seated waits 10 minutes (`IDLE_TABLE_MS` in `engine/blackjack/rules.ts`) for a first bet, every seat is released and each balance goes back to its player's wallet. They can sit again at once **(house decision)**.
- A player who leaves before bets lock takes their bet back and frees the seat. A player who leaves after bets lock keeps the round in play: their hands stand when their turn comes, any open insurance or even money offer is declined, and the result settles to their wallet. None of that waits for a timer, since the player is gone. The seat frees as they leave **(house decision)**.
- A player who disconnects sends nothing, so the reducer sees no intent. They keep their seat, and their timers run out as usual: turns stand, insurance and even money decline, and betting windows they miss count toward losing the seat. A player who comes back in time picks up where the table is. The host treats a disconnect as a slow player, so nobody waits longer for one **(house decision)**.

### Windows and timeouts

Each window has a timer, and a timer that runs out picks the action that never costs the player more money **(house decision)**.

- **Waiting for a first bet.** The 10 minutes start when a player sits down, a round ends or a betting window closes with no bets, whenever that leaves the table waiting with anyone seated. Another player sitting down starts them again. A player leaving or taking a marker doesn't. The last player leaving ends them, and the first bet replaces them with the betting window's timer, so they never run during a window or a round **(house decision)**.
- **Betting window.** It opens when a seated player places the first bet of the round and runs for `bettingWindowMs`. It closes early once every seated player has bet or sat out. If nobody bets, nothing is dealt and the table waits.
- **Insurance window.** On an ace up card, one window opens for every seat at once, matching the rule that all insurance is placed before the hole card goes into the reader ([NJ 2.9(b)][nj-2.9]; [PA 633a.8(b)][pa-8]; [MA 9(b)][ma]). Each seat with a blackjack is offered even money, and each other seat is offered insurance. A seat that can't cover half its bet isn't offered insurance. The window closes once every offered seat has answered, or after `insuranceWindowMs`, and a seat that hasn't answered declines.
- **Turns.** Each hand gets `turnTimeoutMs` for its next decision, reset after every card. When it runs out the hand stands.
- **Clearing the table.** A finished round's cards and results stay on the table for 6 seconds once they've landed, then the cards go to the discard holder. When the cut card is out, the shuffle comes after that and takes them too. If the next round's bets lock first, the cards go then, and the deal waits for them and the shuffle. A page that reconnects to a round it hasn't shown counts the 6 seconds from when it shows it, and so does a tab that was hidden as the round ended. A page that opens the table counts them from when the round ended, so it never shows an older one. This is only what a player sees, so it changes nothing about when they can bet **(house decision)**.
- **The deal comes first.** The reducer deals every card at once, but a player watches them land, so nobody can act on a round, and neither the insurance window nor a turn starts counting, until the deal has had time to land. That time is the round's `opensAt`. It allows for the last bet going out, the last round's cards clearing, each card dealt, and the peek when it comes straight after the deal (`engine/blackjack/opening.ts`), and a test in the app fails when the scene takes longer for an ordinary deal. It doesn't cover a shoe event mid-deal, a shuffle the deal waits for, a seat released as bets lock, a seat's bets and withdrawals still playing one after another, a bet placed or taken back through the rack for change, or bets queued behind the last result, which can still run a little late. A player can still leave before then. Cards dealt later, by a hit, a double or a split, get no allowance, and neither does the peek after an insurance window, since each is over in a second or two **(house decision)**.
- A timer only counts for the window or turn it was started for. An expiry that arrives after its window has closed changes nothing. The host's timers race the players' intents, so the reducer ignores a stale one instead of applying it to the next window. Each deadline carries the id of the event that opened it, and an expiry with any other id is ignored.
- A player's action only counts for the decision they were looking at. Online, each one carries the `seq` of the player's latest view, and the host refuses it with `tooLate` when what it would answer came up after that view: the turn for a hit, stand, double, split or surrender, the offer for insurance or even money, and for a bet, a withdrawal or sitting out, betting opening again as a round ends or a window closes with no bets. A view that already has the event that opened the decision is in time. Anything sent from before the player last sat down or left is late too, a sit included. A leave is late only then. Nothing other players do makes an action late, so players can bet, change and withdraw at once within a window **(house decision)**.
- Every viewer sees which window is open and when it ends (`deadline` in the view), so a player who reconnects can still see the time left. The wait for a first bet isn't shown **(house decision)**.
- The timers keep one slow player from holding up the others. The local table only ever seats one player, so it runs none. A turn there waits for the player, and they never lose their seat for idling **(house decision)**.

### Money

- Amounts are in credits, the game's play currency. A credit is worth what a dollar would be and has decimals, but the game never calls it dollars or shows `$` **(house decision)**. Money is integer cents, hundredths of a credit. Bets are whole credits **(house decision)**. Insurance is exactly half the bet (section 12), so with whole-credit bets a blackjack payout and an insurance bet are always whole multiples of 50 cents, and no rounding rule is needed. The regulators' round-up to the next chip ([NJ 2.9(b)][nj-2.9]; [MA 9(b)][ma]) never applies.
- A bet leaves the player's balance when it's placed and comes back if it's withdrawn. Double, split and insurance bets leave the balance when they're made. Settlement credits each hand's stake plus winnings. So a balance after settlement is the starting balance plus any credits plus the net of every hand and insurance bet **(house decision)**.
- A bet, double, split or insurance the balance can't cover is refused or isn't offered (section 12, double for less) **(house decision)**.

### Markers

A marker is the house's loan to a player who's run out, so going broke never ends play **(house decision)**.

- A player can take a marker only while broke: with less than the table's minimum bet, no bet in and no hand still to settle. At a seat that's between rounds. A player who isn't seated can take one too, since they'd be too broke to sit. Lending to a player with money left would let them bet bigger on credit.
- Each marker is 1,000 credits (`MARKER_CENTS` in `engine/blackjack/markers.ts`), and a player can take one each time they go broke, with no cap.
- What a player owes is their debt, a number of its own. A marker raises the debt and the balance by the same amount, and the balance never goes below zero.
- The debt is paid back by hand, any part of it, from the wallet while the player isn't seated. Winnings never go to it on their own, and taking another marker never clears it.
- At the table a marker is a host `credit` to the seat between rounds, which emits `seatCredited`. A player who isn't seated gets it in their wallet, and takes it with them when they sit. The local table keeps the wallet and the debt in memory, and a refresh starts both again.
- Bankruptcy clears the debt and gives the 1,000 credits a new player starts with, on top of whatever is left in the wallet. With no fresh credits a player would need a marker at once, and be worse off than a new one. A player can declare it once per UTC day, only while they owe something and are broke with no seat and no hand still to settle **(house decision)**.
- Saving a guest's account clears their debt and brings a balance under 1,000 credits up to that, once per account. A higher balance stays as it is. For a player with a seat or a hand still to settle, the debt goes at once and the balance is brought up when their money leaves the table, if it's under 1,000 credits then. Resetting a password never does either **(house decision)**.

### Net worth

- A player's net worth is their balance minus their debt, with the chips at a table counted in. A round's net, the starting credits, saving an account or a bankruptcy moves it. A bet, a marker and a repayment don't **(house decision)**.
- Their peak is the highest their net worth has been after a round or with nothing at a table. A bankruptcy never lowers it **(house decision)**.

### Chips

- Chips come in ten values, each its own colour: 1 white, 5 red, 10 blue, 25 green, 50 orange, 100 black, 500 purple, 1,000 yellow, 5,000 brown and 10,000 grey **(house decision)**.
- Chips show money; the balance is the truth. Chips stand for whole credits only, so a balance with cents, such as after a 3:2 payout on an odd bet, shows the cents in the HUD and nowhere on the felt. A bet, a double or insurance shows the fewest chips for its amount in up to two stacks of 20 side by side, so an awkward amount such as 4,999 stands taller than most. That's every chip for any amount under 230,000 credits; a bigger amount shows its 40 largest chips, and the HUD carries the rest **(house decision)**.
- When a round ends, each purse holds its balance's whole credits: the half credits of 3:2 payouts and what the starting purse left off come out of the rack then, as the fewest chips, and anything it holds over, such as the half credit of insurance on an odd bet, goes in. Until then no chip moves for a half credit **(house decision)**.
- A player's chips in front of their seat are their purse. A new seat's purse, every purse after a reconnect, and a purse just credited, such as by a marker, break the balance into the largest value it holds at least 12 of, up to three columns of 20, then the three values below it, up to 70 chips in all. Credits below those values show no chip. 1,000 credits starts as 20 fifties **(house decision)**.
- From then on the purse holds the chips it's given, and only the bets, settlements and credits below change them **(house decision)**.
- A credit breaks the new balance afresh, the way a dealer breaks a buy-in: the chips come out of the rack, and any chip the purse held that the fresh break doesn't goes in **(house decision)**.
- A bet stands in the box as the fewest chips for its amount, whatever the purse holds. The purse pays the same amount, and the bet's chips slide from the purse to the box at once: off a chip of their value where the purse holds one, and otherwise off the chips it pays with, which leave the purse as the bet goes out. Doubles, splits and insurance are paid the same way. What the boxes can't draw of a bet, past its two stacks, the purse pays into the rack as the bet goes out **(house decision)**.
- When the purse's chips that fit don't add up to what it owes, it breaks one more chip, the smallest it holds, and keeps the change. The change is the fewest chips if they fit the purse's free columns, and otherwise the fewest columns that fit, then the fewest chips. When no change fits, the purse trades its smallest value as well, then its next smallest, until the change for the lot fits, and those chips change in place. When none fits even then, the trade goes through the rack, the purse keeps as much of the change as its columns hold, and the HUD carries the rest until the round ends. The change shows in the purse once the bet's chips have slid off **(house decision)**.
- A bet changed or taken back sends its chips back to the purse before the new bet is paid, so a chip coming back pays the new bet where it can instead of the purse breaking one. A chip the new bet takes straight back stays in the box as the new bet's chip, and one broken for change goes there too. Every other chip coming back lands on a chip new to the purse, never on one already standing **(house decision)**.
- Chips coming home during a round never change a chip the purse holds. One the purse has no column for goes into the rack and comes back as the fewest chips of values the purse already holds, and what those can't make waits in the rack until the round ends **(house decision)**.
- A purse never stands in more than six columns. During a round, change and chips coming home can take it past 70 chips, and it colours up only when the round ends **(house decision)**.
- A win sends the bet's own chips back to the purse, with the winnings beside them as the fewest chips out of the rack. A push sends the bet's chips back. A loss puts them in the rack, and a surrender gives up chips worth half and gets the rest back **(house decision)**.
- When a round ends with a purse over 70 chips, or needing more than six columns, it colours up at the rack: its smallest value goes in and comes back as the fewest chips worth as much, or, when those need more columns than are free, as the fewest columns that fit and then the fewest chips, within 70 chips in all. Then its two smallest, and so on until it fits. It trades whatever chips it holds, including the ones the round just brought home. It never breaks a chip bigger than the ones it trades, and never loses a credit. 1,998 credits, seven values as its fewest chips, colours up into six columns. A purse past 70 chips even as the fewest, which starts somewhere between 530,000 and 710,000 credits depending on the odd amount, draws a new seat's purse for its balance instead, and the HUD carries the exact balance **(house decision)**.
- Each value in a purse keeps its place. A new value takes the place beside its neighbour; when there's no room, or at a colour up, the columns are laid out again, largest on the player's left. Columns that move slide before any new chip shows or lands where they stood **(house decision)**.
- The reducer never sees chips. Each client works them out from the bet and settlement events, so everyone watching sees the same chips **(house decision)**.
- Example: a player starts with 1,000 credits, which is 20 fifties. They bet 1,000. One 1,000 chip slides from the purse to the box as the 20 fifties leave it. The hand wins: the 1,000 chip comes back with another 1,000 chip beside it, and the purse is two 1,000 chips. Betting 1,000 again slides one of them straight to the box **(house decision)**.

### Rejected intents

An intent the reducer can't apply is refused with a reason and changes nothing **(house decision)**. The reasons, in `engine/blackjack/intents.ts`:

- `wrongPhase`: the action isn't open now, such as a bet after the lock, a hit during insurance, or any action on a round before its `opensAt`.
- `notYourTurn`: another hand is acting.
- `notSeated` and `seatTaken`.
- `notAllowed`: the table's rules forbid it, such as surrender after a hit, doubling on 18 under `nineToEleven`, a fourth split hand when the table allows three, withdrawing a bet that wasn't placed, or sitting out a window the seat is already sitting out.
- `insufficientBalance`.
- `betOutOfRange`: under the minimum, over the table's maximum if it has one, or not whole credits.

The host refuses some sits before the reducer sees them, for what only it knows. The reasons, in `engine/blackjack/host.ts`:

- `seatLimit`: the player already holds as many seats as they can.
- `balanceTooLow`: the player has less than the table's minimum bet.

An online host also refuses what arrives too late, with `tooLate` (Windows and timeouts). That and its other reasons are `HostRefusal` in `engine/tableGame.ts`.

### Hidden information

- The hole card never reaches a client before it's revealed. The peek runs on the server, and clients learn only the result (section 6) **(house decision)**.
- The shoe order never reaches a client.

## 12. Defaults and overrides

### Defaults

Every table starts from these. "Per table" rules can be overridden when the table is created, within the listed range. Fixed rules are constants in `engine/`.

| Rule                              | Default                                                                         | Per table                                                               | Reason                                                                                                                                                                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deck count                        | 6                                                                               | 1, 2, 4, 6 or 8                                                         | A standard shoe game, and it keeps a later card counting trainer meaningful. Wizard puts 6 decks 0.02% better for the player than 8 ([rule variations][woo-rules]). The old design used 2.                                                                             |
| Penetration                       | 0.75                                                                            | 0.5 to 0.75                                                             | The regulators put the cut card at least about a quarter in from the back ([NJ 2.5(d)][nj-2.5]; [PA 633a.5(d)][pa-5]; [MA 5(d)][ma]), so 0.75 is the most a casino deals. The old design used 0.65.                                                                    |
| Dealer on soft 17                 | Stands (S17)                                                                    | Yes                                                                     | The only option in PA's chapter ([PA 633a.7(m)][pa-7]). H17 is the other regulated option ([NJ 2.12(b)(2)][nj-2.12]) and costs the player 0.22% ([rule variations][woo-rules]).                                                                                        |
| Doubling                          | Any first two cards                                                             | Any two, 9 to 11, 10 to 11                                              | All three regulators' standard rule ([NJ 2.10(a)][nj-2.10]; [PA 633a.10(a)][pa-10]; [MA 10(a)][ma]). 9 to 11 costs 0.09% and 10 to 11 costs 0.18% ([rule variations][woo-rules]). "9 to 11" means the hand's total is 9, 10 or 11, which no two-card soft hand can be. |
| Double after split                | Allowed                                                                         | Yes                                                                     | Allowed by all three ([NJ 2.10(a)][nj-2.10]; [PA 633a.10(a)][pa-10]; [MA 10(a)][ma]). Barring it costs 0.14% ([rule variations][woo-rules]).                                                                                                                           |
| Split limit                       | 3 hands                                                                         | 2 or 3                                                                  | NJ and MA allow four hands only at tables of up to six boxes, and three at a seven-box table ([NJ 2.11(e)][nj-2.11]; [MA 11(e)][ma]). AceFace has seven. Four hands instead of three is worth 0.01% ([rule variations][woo-rules]).                                    |
| Resplit aces                      | No                                                                              | Yes                                                                     | A casino may bar it ([NJ 2.11(e)][nj-2.11]; [MA 11(e)][ma]) and often does ([basics][woo-basics]). Allowing it is worth +0.08% ([rule variations][woo-rules]). Only matters when the split limit is 3.                                                                 |
| Hit split aces                    | No                                                                              | Yes                                                                     | NJ and MA forbid it ([NJ 2.11(c)(2)][nj-2.11]; [MA 11(c)(2)][ma]). Worth +0.19% when allowed ([rule variations][woo-rules]). Either way a split ace can't be doubled **(house decision)**.                                                                             |
| Unlike ten-value split (K with Q) | Allowed                                                                         | Fixed                                                                   | "Identical in value" covers it ([NJ 2.11(a)][nj-2.11]; [MA 11(a)][ma]), and PA's example is a king and a 10 ([PA 633a.11(a)][pa-11]). One fewer setting to test.                                                                                                       |
| Surrender                         | Late                                                                            | None or late                                                            | A casino option in all three (section 7). It's a real decision for players to learn, worth +0.07% against a ten ([rule variations][woo-rules]). Early surrender would need a second surrender window before the peek.                                                  |
| Surrender on a split hand         | No                                                                              | Fixed                                                                   | Surrender comes before any other decision (section 7).                                                                                                                                                                                                                 |
| Insurance                         | Ace up, exactly half the bet, pays 2 to 1                                       | Fixed                                                                   | The felt prints 2 to 1, and the regulators allow "not more than half" ([NJ 2.9(b)][nj-2.9]; [PA 633a.8(b)][pa-8]; [MA 9(b)][ma]). A fixed half keeps the UI to one button **(house decision)**.                                                                        |
| Even money                        | Offered on a player blackjack against an ace, paid before the peek              | Fixed                                                                   | A casino option in all three ([NJ 2.7(c)][nj-2.7]; [PA 633a.8(e)][pa-8]; [MA 7(c)][ma]), paid at once as in PA. It's the same bet as insurance on a blackjack.                                                                                                         |
| Peek                              | Face-down hole card, peek on ace and ten-value up cards, after insurance closes | Fixed                                                                   | PA's procedure ([PA 633a.7(f), (h)][pa-7]) and NJ's and MA's card reader option ([NJ 2.6(j)][nj-2.6]; [MA 6(i)][ma]). Phases 4 and 6 already plan around a hidden hole card and a flip on reveal.                                                                      |
| Blackjack pays                    | 3 to 2                                                                          | Fixed                                                                   | The felt says so, and PA's chapter has no other payout ([PA 633a.13(a)][pa-13]). 6 to 5 costs 1.39% ([rule variations][woo-rules]), and play money gives no reason to offer a worse game. Adding it later is one field.                                                |
| Double for less                   | Not offered                                                                     | Fixed                                                                   | Double and split need the full extra amount. If the balance can't cover it, the action isn't offered. This keeps the bet intents to one amount each **(house decision)**.                                                                                              |
| Burn card                         | None                                                                            | Fixed                                                                   | Section 2 **(house decision)**.                                                                                                                                                                                                                                        |
| Bet limits                        | 1.00 min, no max, so a bet can pass 10,000.00, up to the balance                | Within 1.00 to 10,000.00, whole credits, max optional, min not over max | The old starting wallet is 1000, and a 1.00 minimum keeps a nearly empty balance in play. With no house bank, a maximum protects nobody, and the balance already caps a bet (section 3) **(house decision)**.                                                          |
| Betting window                    | 20 s from the first bet, or until every seated player has bet or sat out        | 5 to 60 s                                                               | The old design used 10 s after the first bet. 20 s is a guess at what's comfortable online **(house decision)**.                                                                                                                                                       |
| Insurance window                  | 15 s, then decline                                                              | 5 to 30 s                                                               | The old "yield" countdown was 10 s, which is short for reading the offer **(house decision)**.                                                                                                                                                                         |
| Turn timeout                      | 25 s per decision, then stand                                                   | 10 to 60 s                                                              | Standing never costs the player more money **(house decision)**.                                                                                                                                                                                                       |
| Seats                             | 7                                                                               | Fixed                                                                   | One per betting box on the felt (below). Phase 6 adds slots for seats 6 and 7.                                                                                                                                                                                         |
| Seat release                      | After 3 betting windows in a row without a bet                                  | Fixed                                                                   | Section 11 **(house decision)**.                                                                                                                                                                                                                                       |

### Seat count

The felt is the Casino Collection table's own print, in the table's base color texture (`Table_BaseColor` in `models/Blackjack.glb`, listed in `assets.json`, shown on `TableFelt`). It prints 7 betting boxes on an arc, "Blackjack pays 3 to 2", an insurance line that pays 2 to 1, and "Dealer must stand on 17 and draw to 16". The owner kept that last line as the pack prints it, though the soft-17 rule is set per table. It matches the default table, and the Rules dialog says which rule a table plays. The reducer seats 7 (`SEAT_COUNT` in `engine/blackjack/rules.ts`), and the scene draws a seat at each box (`TABLE.bettingBoxes` in `app/lib/table.ts`).

### House edge

For the default rules, Wizard of Odds' house edge calculator gives **0.3392%** with perfect play and **0.3623%** with basic strategy and a cut card ([calculator][woo-calc]). The calculator's rule set: 6 decks, dealer stands on soft 17, double after split, double on any first two cards, resplit to 3 hands, no resplitting aces, no hitting split aces, player loses only the original bet against a dealer blackjack (the peek), late surrender, blackjack pays 3 to 2.

The calculator is a lookup table in the page's own script, so the numbers are read from it rather than estimated. The perfect-play figure is `edgeTable[4][0][1][0][1][0][0][1][1] = 0.339159`, and the cut card figure adds the script's 6-deck adjustment of 0.0231. For comparison, splitting to 4 hands gives 0.3305% and 0.3536%.

### Basic strategy

`engine/blackjack/strategyCharts.ts` holds Wizard of Odds' published charts for [1 deck][woo-1-deck], [2 decks][woo-2-decks] and [4 to 8 decks][woo-4-decks], one each for a dealer who stands or hits on soft 17. `strategy.ts` looks a hand up in the table's chart for the highlight, the cheat sheet and the stat.

- Double after split picks between the two plays the charts give for some pairs. A double or a surrender that isn't allowed falls back to the play the chart gives in its place.
- A pair that can't split plays as its total, as do fives and tens, which never split.
- The charts don't cover the other table rules: limited doubling, the split limit, and resplitting or hitting split aces. A table with those plays the same chart, so a few close plays could be off.
- Insurance and even money are always declined ("Never take insurance or 'even money'", [1 deck][woo-1-deck]).

### `TableRules`

The type is `TableRules` in `engine/blackjack/rules.ts`, inferred from a zod schema with the ranges below. Fixed rules aren't in it.

```ts
type TableRules = {
  deckCount: 1 | 2 | 4 | 6 | 8;
  penetration: number; // 0.5 to 0.75, share of the shoe dealt before the cut card
  dealerHitsSoft17: boolean;
  doubleOn: "anyTwo" | "nineToEleven" | "tenToEleven";
  doubleAfterSplit: boolean;
  maxSplitHands: 2 | 3;
  resplitAces: boolean;
  hitSplitAces: boolean;
  surrender: "none" | "late";
  minBetCents: number; // whole credits, 100 to 1_000_000
  maxBetCents: number | null; // null for no maximum, or whole credits, at least minBetCents, at most 1_000_000
  bettingWindowMs: number; // 5_000 to 60_000
  insuranceWindowMs: number; // 5_000 to 30_000
  turnTimeoutMs: number; // 10_000 to 60_000
};

const DEFAULT_TABLE_RULES: TableRules = {
  deckCount: 6,
  penetration: 0.75,
  dealerHitsSoft17: false,
  doubleOn: "anyTwo",
  doubleAfterSplit: true,
  maxSplitHands: 3,
  resplitAces: false,
  hitSplitAces: false,
  surrender: "late",
  minBetCents: 100,
  maxBetCents: null,
  bettingWindowMs: 20_000,
  insuranceWindowMs: 15_000,
  turnTimeoutMs: 25_000,
};
```

A table's config is `Partial<TableRules>` merged over `DEFAULT_TABLE_RULES`, validated once by `createTableRules` against the ranges above, then kept in table state for the life of the table. The three time limits are the exception: a table the server has stored takes them from its config each time it loads, and a timer already running keeps its deadline. A table stored before a rule existed gets its config's value for it, which is what the table already did. The other rules never change under a table.

A small shoe with seven seats can run out mid-round. That's allowed: section 2's mid-round shuffle handles it, so no deck count is rejected for running short.

## 13. Scenario format

Scenarios live in `docs/scenarios/`, one JSON file each. A zod schema in `engine/blackjack/testing/scenarioRunner.ts` checks this shape, and `engine/blackjack/scenarios.test.ts` runs every scenario through the reducer, once per variant, with `test.each`. Every expected result was worked out from this file, so when a test fails, check the scenario against these rules before changing the reducer.

### Fields

- `id`: the file name without `.json`.
- `title`: what the scenario shows.
- `rules`: overrides on top of `DEFAULT_TABLE_RULES`, applied to every variant.
- `seats`: seat number to starting balance in cents. These players are seated before the first intent, and the table is waiting for the first bet.
- `shoeTop`: the first cards in the shoe, in draw order. The loader appends the rest of `deckCount` decks in `DECK` order (`H2` to `HA`, then `S2` to `SA`, `C2` to `CA` and `D2` to `DA`), minus one copy of each card already in `shoeTop`. A `shoeTop` with more copies of a card than the decks hold is an invalid scenario. Every scenario gets a full, deterministic shoe. There's no burn card, so `shoeTop[0]` is the first card dealt. An explicit order beats an RNG seed, because a seed ties fixtures to one shuffle implementation and hides which cards come out.
- `intents`: the intents in order. A variant may replace them with its own `intents`.
- `variants`: an optional map from variant name to `{ rules, intents?, expect }`. A variant's `rules` go on top of the scenario's. Without variants, `expect` sits at the top level.

### Intents

The scenario runner sends each intent once the round's `opensAt` has passed, so a scenario never waits for a deal, and it can't show an action refused for coming too early. It plays the host: it supplies a `join`'s balance, fills in a `timerExpired`'s deadline id, and turns a `shuffle`'s `top` into the reducer's `order`. The reducer's own intents are in `engine/blackjack/intents.ts`.

- `{ seat, type: "join", balanceCents }` sits a player down.
- `{ seat, type: "bet", amountCents }` places a bet, or replaces the seat's bet before the lock.
- `{ seat, type: "withdrawBet" }`, `{ seat, type: "sitOut" }` and `{ seat, type: "leave" }`.
- `{ seat, type: "insurance", take }` and `{ seat, type: "evenMoney", take }`.
- `{ seat, type: "hit" | "stand" | "double" | "split" | "surrender" }` act on the seat's current hand.
- `{ seat, type: "credit", amountCents }` comes from the host. It adds money to a seated player's balance between rounds, such as a marker (section 11), and is refused with `wrongPhase` during a round. The host checks that the amount is whole, positive cents before it sends one, and the reducer throws on any other amount, as it does on a join's bad balance.
- `{ type: "timerExpired", timer: "idle" | "betting" | "insurance" | "turn" }` comes from the host. `idle` is the wait for a first bet. One that names a timer that isn't running is ignored: no state change, no event and no reject.
- `{ type: "shuffle", top }` comes from the host when the reducer asks for a shuffle (`shuffleNeeded`). It works like `shoeTop`: `top` comes first, then the rest of the cards being shuffled in `DECK` order. Between rounds those are the full `deckCount` decks. Mid-round they're the cards from earlier rounds of this shoe (section 2).

### Expectations

- `expect.dealer`: the dealer's cards in the last round.
- `expect.hands`: every player hand in the last round, in play order (seat order, split hands in the order they were played), each with `seat`, `cards`, `result` and `netCents`. Results are those in section 9: `blackjack`, `win`, `push`, `lose`, `bust`, `surrender` and `evenMoney`. `netCents` counts the hand's whole stake, including a double. An even money hand is listed too, though it settled before the peek.
- `expect.insurance`: insurance net in cents by seat, in the last round, where insurance was taken. Left out when nobody took insurance.
- `expect.rounds`: used when earlier rounds matter. One `{ dealer, hands, insurance? }` per round, in order, in place of the three fields above.
- `expect.balances`: each listed seat's balance after the last intent. A player who left is still listed, with what their wallet received.
- `expect.seated`: optional, the seats still occupied after the last intent.
- `expect.rejects`: every intent the reducer must refuse, as `{ intent, reason }`, where `intent` is the 0-based index into the intents that ran. An empty or missing list means nothing is refused. Reasons are in section 11.
- `expect.events`: an ordered subsequence of event types. Other events may come in between. Payloads are in `engine/blackjack/events.ts`.

### Events

The event types, used by `expect.events`:

- Seats: `seatJoined`, `seatLeft`, `seatReleased`, `seatCredited`.
- Betting: `betPlaced`, `betWithdrawn`, `satOut`, `betsLocked`.
- Cards: `cardDealt` for every card, player or dealer, face up or face down. `holeCardRevealed` when the hole card turns over.
- Insurance and peek: `insuranceOffered`, `insuranceClosed`, `dealerPeeked`.
- Turns: `turnStarted` each time a hand waits for a decision, then `handSplit`, `handDoubled`, `handSurrendered`, `handStood` or `handBusted`. A hand that reaches 21, or a split ace that can't act, emits `handStood` with no `turnStarted`.
- Settlement: `handSettled` per hand, `insuranceSettled` per insurance bet, then `roundEnded`.
- Shoe: `cutCardReached`, `shuffleNeeded`, `shoeShuffled`.

### Event order

The three second readers each had to guess at some of these, so they're fixed here **(house decision)**.

- Players in `seats` are set up before the scenario starts and emit no `seatJoined`.
- Missing a betting window emits nothing. A seat released on its third missed window emits `seatReleased` right after `betsLocked`.
- A table that waits too long for a first bet emits one `seatReleased` per seat, in seat order, and nothing else.
- A player who leaves before bets lock emits `seatLeft` only. The refund needs no event of its own. A player who leaves during their own turn emits `seatLeft`, then `handStood`.
- `insuranceOffered` and `insuranceClosed` come once per window, not per seat. Taking or declining insurance emits nothing, except that taking even money emits that hand's `handSettled` at once.
- The peek runs on every ace or ten-value up card, even when no hand is left that depends on it.
- A dealer blackjack at the peek emits `dealerPeeked`, then `holeCardRevealed`, then settlement. No player hand gets a turn.
- A natural blackjack takes no turn and emits no `turnStarted` or `handStood`.
- `turnStarted` comes each time a hand waits for a decision, so again after a hit that leaves the hand under 21. A refused intent emits nothing and doesn't restart the turn timer.
- A hit emits `cardDealt`, then `turnStarted`, `handStood` (at 21) or `handBusted`.
- A double emits `handDoubled`, `cardDealt`, then `handStood` or `handBusted`.
- A split emits `handSplit`, then `cardDealt` for the first hand, which carries on with its turn. Each later split hand gets `cardDealt` when its turn starts, then `turnStarted` if it can act. A split ace can still be resplit when the rules allow it and the balance covers the bet, so it waits for a split or a stand. Otherwise it stands by itself, unless the table lets split aces hit.
- `cutCardReached` comes just before the `cardDealt` of the first card behind the cut card.
- `shuffleNeeded` comes when a card is needed from an empty shoe, and after `roundEnded` when the cut card came out. Each is answered by one `shuffle` intent and one `shoeShuffled`. A `shuffle` the reducer didn't ask for is refused with `wrongPhase`.
- Settlement emits `handSettled` per hand in play order (skipping an even money hand, already settled), then `insuranceSettled` per insurance bet, then `roundEnded`.

### Refusal order

When more than one reason applies, the first in this list wins: `wrongPhase`, `notSeated`, `notYourTurn`, `notAllowed`, `seatTaken`, `betOutOfRange`, `insufficientBalance`. A double or split the table allows but the balance can't cover is `insufficientBalance`. An action from a seat whose hands are finished, while another hand is acting, is `notYourTurn`.

Deal order with seats 1 and 2 betting is seat 1, seat 2, dealer up, seat 1, seat 2, dealer hole. Later cards go out in turn order. A split hand gets its second card when its turn starts, so each hand finishes before the next gets its second card.

### Example

The player has 18 and the dealer A-6. The ace offers insurance, the player declines, and the peek finds no blackjack (`dealer-soft-17.json`).

```json
{
  "id": "dealer-soft-17",
  "title": "Dealer A-6 stands under S17 and draws under H17",
  "seats": { "1": 100000 },
  "shoeTop": ["ST", "HA", "C8", "D6", "S4"],
  "intents": [
    { "seat": 1, "type": "bet", "amountCents": 1000 },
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

The only seat bets, so the betting window closes at once and no `timerExpired` is needed. Sending one anyway would land it in the insurance window or on the player's turn.

### Index

| Area               | Scenarios                                                                                                                                                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deal and flow      | `deal-order-skips-empty-seats`, `seat-without-bet-sits-out`, `betting-closes-when-all-bet`, `new-round-after-settlement`, `bet-change-and-withdraw`                                                                                                       |
| Naturals           | `blackjack-against-low-card`, `blackjack-against-ten-peek-clears`, `both-blackjack-push`, `blackjack-pays-750-on-five`                                                                                                                                    |
| Peek and insurance | `dealer-blackjack-ten-up`, `dealer-blackjack-insurance-even-money`, `dealer-blackjack-insurance-declined`, `even-money-taken-no-dealer-blackjack`, `even-money-declined-no-dealer-blackjack`, `insurance-lost-play-continues`, `insurance-window-timeout` |
| Surrender          | `late-surrender-against-ten` [late, none], `surrender-refused-after-hit`, `surrender-unavailable-on-dealer-blackjack`, `surrender-refused-on-split-hand`                                                                                                  |
| Hit and stand      | `bust-loses-when-dealer-busts`, `hand-at-21-stands`, `turn-timeout-stands`                                                                                                                                                                                |
| Double             | `double-on-eleven`, `double-then-bust`, `double-on-soft-18` [anyTwo, nineToEleven, tenToEleven], `double-after-split` [on, off], `double-refused-short-balance`                                                                                           |
| Split              | `split-unlike-tens`, `split-to-limit` [twoHands, threeHands], `resplit-aces` [on, off], `resplit-aces-short-balance`, `hit-split-aces` [on, off], `split-aces-one-card`, `split-21-is-not-blackjack`, `split-refused-short-balance`                       |
| Dealer play        | `dealer-soft-17` [S17, H17], `dealer-multi-card-soft-17` [S17, H17], `dealer-draws-to-17`, `dealer-hard-17-stands-under-h17`, `dealer-soft-18-stands-under-h17`, `dealer-bust-pays-every-live-hand`, `no-live-hands-dealer-draws-nothing`                 |
| Limits             | `bet-below-minimum`, `bet-above-maximum`, `bet-over-balance`                                                                                                                                                                                              |
| Multiplayer        | `player-leaves-mid-hand`, `join-mid-round-dealt-next-round`, `out-of-turn-intent-refused`, `seat-released-after-three-missed-windows`, `missed-windows-not-in-a-row-keep-seat`, `idle-table-releases-every-seat`, `seat-credited-between-rounds`          |
| Shoe               | `cut-card-mid-round` [half, threeQuarters], `one-deck-shoe-runs-out`                                                                                                                                                                                      |

## Open questions

- The official NJ text. The Division of Gaming Enforcement's regulations page returned a "page has been replaced" notice and then a 404, so the NJ citations rest on Cornell LII. As a cross-check, the MA text (read in full) has the same wording as every NJ passage quoted here. Recheck NJ against the official code when a link is found.
- The Massachusetts PDF prints no date. Its file name says April 9, 2026.

## Sources

All read on December 18, 2026, unless a line says otherwise.

- New Jersey, N.J.A.C. 13:69F-2, sections 2.1 to 2.16, via Cornell LII: https://www.law.cornell.edu/regulations/new-jersey/title-13/chapter-69F/subchapter-2. Cornell shows no "current through" date.
- Pennsylvania, 58 Pa. Code ch. 633a, official text at the Pennsylvania Code and Bulletin: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/chap633atoc.html. The site reflects changes through 56 Pa.B. 6640 (October 3, 2026). Last amendments to the cited sections: 633a.1 to 633a.6 effective February 1, 2014; 633a.7 and 633a.9 effective June 13, 2015; 633a.13 effective January 11, 2025. Cornell's copy matches apart from capitalization.
- Massachusetts Gaming Commission, Blackjack rules of play: https://massgaming.com/wp-content/uploads/RULES-Blackjack-4-9-26.pdf. Cited by the section numbers printed in the PDF.
- Michigan, Mich. Admin. Code R 432.1806: https://www.law.cornell.edu/regulations/michigan/Mich-Admin-Code-R-432-1806
- Wizard of Odds, Blackjack basics (updated December 4, 2026): https://wizardofodds.com/games/blackjack/basics/
- Wizard of Odds, Rule variations (updated August 3, 2026): https://wizardofodds.com/games/blackjack/rule-variations/
- Wizard of Odds, Surrender (updated August 3, 2026): https://wizardofodds.com/games/blackjack/surrender/
- Wizard of Odds, House edge calculator (updated August 3, 2026): https://wizardofodds.com/games/blackjack/calculator/
- Wizard of Odds, basic strategy charts for [1 deck][woo-1-deck], [2 decks][woo-2-decks] and [4 to 8 decks][woo-4-decks] (updated November 18, 2026), read on December 22, 2026

[nj-2.1]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-1
[nj-2.2]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-2
[nj-2.3]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-3
[nj-2.5]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-5
[nj-2.6]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-6
[nj-2.7]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-7
[nj-2.8]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-8
[nj-2.9]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-9
[nj-2.10]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-10
[nj-2.11]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-11
[nj-2.12]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-12
[nj-2.13]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-13
[nj-2.14]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-14
[nj-2.15]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-2-15
[pa-1]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.1.html&d=
[pa-2]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.2.html&d=
[pa-3]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.3.html&d=
[pa-5]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.5.html&d=
[pa-6]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.6.html&d=
[pa-7]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.7.html&d=
[pa-8]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.8.html&d=
[pa-9]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.9.html&d=
[pa-10]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.10.html&d=
[pa-11]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.11.html&d=
[pa-12]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.12.html&d=
[pa-13]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.13.html&d=
[pa-14]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter633a/s633a.14.html&d=
[ma]: https://massgaming.com/wp-content/uploads/RULES-Blackjack-4-9-26.pdf
[mi-1806]: https://www.law.cornell.edu/regulations/michigan/Mich-Admin-Code-R-432-1806
[woo-basics]: https://wizardofodds.com/games/blackjack/basics/
[woo-rules]: https://wizardofodds.com/games/blackjack/rule-variations/
[woo-surrender]: https://wizardofodds.com/games/blackjack/surrender/
[woo-calc]: https://wizardofodds.com/games/blackjack/calculator/
[woo-1-deck]: https://wizardofodds.com/games/blackjack/strategy/1-deck/
[woo-2-decks]: https://wizardofodds.com/games/blackjack/strategy/2-decks/
[woo-4-decks]: https://wizardofodds.com/games/blackjack/strategy/4-decks/
