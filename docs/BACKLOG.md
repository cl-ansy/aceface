# AceFace backlog

Ideas that aren't in an initiative yet. When one is picked up, it moves into [the roadmap](ROADMAP.md), as an initiative of its own or a phase of the current one, and leaves this list. Some items carry design notes from when the idea was talked through: read them before planning one.

An item small enough to land on its own, outside any initiative, gets a plan here instead, named like a branch for the kind of change it is: `feat-<topic>.md`, `fix-<topic>.md`, `refactor-<topic>.md`, `perf-<topic>.md` or `chore-<topic>.md`, such as `feat-seat-camera.md`. `/work` builds it on a branch with the prefix as a folder, `feat/seat-camera`. Its entry shrinks to a brief overview, a link to the plan and its checkbox, and once it lands it moves under Done.

## Ideas

- [ ] Track work in GitHub issues. The roadmap and this backlog become issues under a project board, and two repo skills create issues and initiatives. [Plan](plans/chore-issue-tracking.md)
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

## Stretch: walkable casino floor

- [ ] A Floor Durable Object per floor for avatar presence (about 10 position updates a second, smoothed on the client), pushing a summary of each table
- [ ] The client opens table sockets for the two or three nearest tables and closes them when the player walks away
- [ ] Build the scene on `FloorCamera`/`FloorControls`/`FloorMesh`, with low-detail distant tables drawn from the summaries
- [ ] Split into floor instances if one floor gets past low hundreds of players

## Done

- [x] Camera controls built around your seat. The camera opens from your seat, facing your box and the dealer, and a spectator opens on the centre seat's. The controls orbit round the rail centre instead of the felt centre, so a drag swings the camera along the rail, clamped just past seats 1 and 7. Sitting somewhere else brings the camera round to the new seat. [Plan](plans/feat-seat-camera.md)
