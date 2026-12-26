# Gambaly roulette rules

How double-zero roulette is played, from regulator rule texts, and the rules a Gambaly table uses. The reducer in `engine/roulette/` plays these rules, and `engine/roulette/scenarios.test.ts` runs every scenario in `docs/scenarios/roulette/` against it.

Every rule links the section that supports it. The sources are New Jersey (N.J.A.C. 13:69F-5) and Pennsylvania (58 Pa. Code ch. 617a), with Wizard of Odds for the house edge. A statement with no outside source is tagged **(house decision)**.

## 1. The wheel

- The wheel has 38 pockets: 1 to 36, half of them red and half black, and a green 0 and 00 ([PA 617a.1(d)][pa]).
- Their order round the wheel is in [PA 617a.1(d)][pa] too. It changes no odds, so the engine doesn't have it. The wheel's model does.

## 2. Bets

| Bet        | Covers                                                  | Pays    | Spots |
| ---------- | ------------------------------------------------------- | ------- | ----- |
| Straight   | One number, 0 and 00 included                           | 35 to 1 | 38    |
| Split      | Two numbers side by side                                | 17 to 1 | 62    |
| Street     | A row of three, or 0-1-2, 0-00-2 or 00-2-3              | 11 to 1 | 15    |
| Corner     | Four numbers that meet                                  | 8 to 1  | 22    |
| Six line   | Two rows next to each other                             | 5 to 1  | 11    |
| Dozen      | 1 to 12, 13 to 24 or 25 to 36                           | 2 to 1  | 3     |
| Column     | One of the three columns of twelve                      | 2 to 1  | 3     |
| Even money | Red, black, odd, even, low (1 to 18) or high (19 to 36) | 1 to 1  | 6     |

- The bets are those of [NJ 5.1(e)][nj-5.1] and [PA 617a.3(e)][pa], and the odds those of [NJ 5.2(a)][nj-5.2] and [PA 617a.4(a)][pa]. The three streets with a zero are named in both. The splits with a zero are 0-00, 0-1, 0-2, 00-2 and 00-3, the pairs that share a line on the layout.
- A 0 or 00 loses every outside bet in full, as in Pennsylvania ([PA 617a.4(b)][pa]). New Jersey lets a casino give half of an even-money bet back ([NJ 5.2(b)][nj-5.2]). Gambaly doesn't, so every bet costs the same **(house decision)**.
- The house edge is 5.26% on every one of these ([Wizard of Odds][woo]).
- The five-number bet, 0-00-1-2-3, is in both texts and pays 6 to 1. It's left out because its edge is 7.89% ([Wizard of Odds][woo]), so it's only ever the worse choice **(house decision)**.

## 3. A round

A round is a betting window, one draw and the payout.

- **The first bet opens the window**, and it runs for `bettingWindowMs`. Until then the table waits. If a table with anyone seated waits 10 minutes, every seat is released and each balance goes back to its wallet **(house decision)**.
- **Until the window closes**, a player can place, change, take back and clear bets. A dealer calls "no more bets" while the ball is still rolling ([NJ 5.3(b)][nj-5.3]; [PA 617a.5(b)][pa]). Here bets lock before there's a number at all **(house decision)**.
- **Ready.** A player who's done says so, and once every seated player has, the window closes early. A player with no bet can say it to skip the spin, as long as someone has bet. Changing a bet takes the player's ready back **(house decision)**.
- **The draw.** The number is drawn as the bets lock, each pocket as likely as any other, and everyone is sent it in the same update. Before that it doesn't exist, so nothing can leak it **(house decision)**.
- **The payout** comes in that update too. Losing bets go to the house and winning ones pay their odds with the stake back. The ball takes up to 10 seconds to land on screen (`SPIN_MS`). A player can bet again before it does, and the new window then counts from the landing, so skipping the animation takes no time from the others **(house decision)**.
- **A window that closes with no bets** spins nothing, and the table waits for a first bet again **(house decision)**.
- **Past numbers.** The table keeps the last 100 numbers the ball landed on and shows them to everyone, seated or not **(house decision)**.
- Bets and a ready sent from a view older than the last lock are refused with `tooLate`, since they were meant for the spin that's over **(house decision)**.

## 4. Seats

- A table has 8 seats. They're places for a player's chips and balance, and nobody picks a chair **(house decision)**.
- A player's whole balance goes to the seat with them and comes back when they leave. A player with less than the table's minimum bet can't sit until they take a marker, which is `docs/rules.md` section 11's **(house decision)**.
- **Leaving** takes any bets back, since bets that are down haven't locked. Once they have, the round is already paid, so a player who leaves while the ball rolls takes their winnings along **(house decision)**.
- **A player who disconnects** keeps their seat and their bets, and is paid for them. A seat with no bet in 3 windows in a row is released at the third, a spin skipped with ready included **(house decision)**.
- Everyone sees everyone's bets, as at a real table.

## 5. Money and limits

- Bets are whole credits, and money is integer cents. Every payout is a whole multiple of the stake, so nothing rounds.
- The minimum and maximum hold for each spot, and the balance caps the total. A layout with one amount out of range, or over the balance, is refused whole **(house decision)**.
- There's no maximum unless a table sets one, as in blackjack **(house decision)**.
- The default minimum is the same as blackjack's, since a wallet with less than that is broke and can take a marker, whatever the player wants to play **(house decision)**.

| `TableRules`      | Default          | Range                                                  |
| ----------------- | ---------------- | ------------------------------------------------------ |
| `minBetCents`     | 100, or 1 credit | Whole credits, 100 to 1,000,000                        |
| `maxBetCents`     | null, no maximum | null, or whole credits from `minBetCents` to 1,000,000 |
| `bettingWindowMs` | 30,000           | 5,000 to 60,000                                        |

A refused action changes nothing. When more than one reason applies, the first of these wins: `notSeated`, `notAllowed`, `seatTaken`, `betOutOfRange`, `insufficientBalance`. `notAllowed` is clearing with nothing down, a ready with no bets on the table, or a second ready.

## 6. Scenario format

Each scenario is a JSON file in `docs/scenarios/roulette/`, checked by the schema in `engine/roulette/testing/scenarioRunner.ts`. Its results were worked out from this file, so when one fails, check it against these rules before changing the reducer.

- `id` is the file name without `.json`, and `title` says what it shows.
- `rules` overrides the defaults above.
- `seats` maps each seat to its starting balance in cents. They're seated before the first intent.
- `draws` lists the pockets the ball lands in, one for each spin. A scenario fails if it spins more or fewer times.
- `intents` are the reducer's, with two filled in by the runner. `{ type: "timerExpired", timer: "idle" | "betting" }` ends that timer if it's the one running, and is stale otherwise. `{ type: "repeatBets", seat }` sets the seat's `lastBets` from its view, as a client would. A spot's id is its pockets joined in the order of the layout, such as `17-18` or `0-00-2`, or `dozen1`, `column1`, `red`, `black`, `odd`, `even`, `low` or `high`.
- `expect.rounds` has the pocket and each betting seat's net in cents, for every spin.
- `expect.balances` has what every player has at the table, or left it with.
- `expect.seated`, `expect.rejects` and `expect.events` are the seats still taken, the refused intents by their index, and the type of every event in order. `seated` and `events` are checked only when given, and no `rejects` means nothing is refused.

## Sources

All read on December 25, 2026.

- New Jersey, N.J.A.C. 13:69F-5.1 to 5.3, via Cornell LII: https://www.law.cornell.edu/regulations/new-jersey/title-13/chapter-69F/subchapter-5
- Pennsylvania, 58 Pa. Code ch. 617a, official text at the Pennsylvania Code and Bulletin. The cited sections were last amended effective August 31, 2019, except 617a.5, which shows no amendment.
- Wizard of Odds, Roulette rules, payout chart and house edge (updated December 4, 2026)

[nj-5.1]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-5-1
[nj-5.2]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-5-2
[nj-5.3]: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-5-3
[pa]: https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter617a/chap617atoc.html
[woo]: https://wizardofodds.com/games/roulette/basics/
