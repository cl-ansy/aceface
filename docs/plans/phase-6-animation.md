# Phase 6 plan: table animation

Plan for roadmap phase 6. Motion leaves React: a timeline outside React turns each event into tracks, one `useFrame` plays them, every card draws through one `InstancedMesh` with a texture array, and chips join the table. The HUD and an `aria-live` region follow what's been shown instead of what's been received, and a dev page replays the phase 3 scenarios to tune timing by eye.

Phase 4 merged as `06c0595` ([PR 5](https://github.com/cl-ansy/aceface/pull/5)), and phase 5 hasn't. Codebase claims come from `main` at `06c0595` and from the phase 5 plan, and say which. Library and asset claims are marked **checked** with what was run or read, or **unchecked**. Checks ran on 2026-12-18.

## Starts after

- Phase 4, merged in `06c0595`: the reducer, `viewFor`, `redactEvent`, `LocalTable` on the reducer, `TableHud` and the fuzzer.
- Phase 5, merged: at least the card build (A1, A2), commits 1 and 2 (the shared KTX2 loader, cards out of the GLB, `useTableModel` and `TABLE_MODEL_MESHES`) and commit 3 (`BETTING_BOXES` in `app/lib/table.ts`). Phase 5 dropped its planned `ContactShadows`, and cards cast no shadows yet. A card lying flat on the felt shouldn't show one, but a card in the air may.
- Rebase this branch onto `main` once phase 5 is in, and re-check the "Where things stand" items marked phase 5 plan against what landed.

## Where things stand

- Cards animate through `useSpring` in `CardMesh`, fed by `getCardSpring`, which builds a new config with a new random rotation on every call. `Player.tsx` calls it on every render and memoizes each card to hide the re-deal (**checked**, `main`). Phase 5 keeps this path and swaps the meshes under it for 53 KTX2-textured meshes in drei's `Merged` (phase 5 plan, commit 1).
- `getHandPositionBySeat` has positions for seats 1 to 5, and phase 4's `BlackjackGameManager` renders only those. The dealer's cards aren't drawn, and split hands stack in one spot (**checked**, `main`).
- `TableView` carries `seq`, the last event it reflects, 0 before any event. The scenario walk checks that it matches each step's last event, and `LocalTable`'s tests check the same for its snapshot and updates (**checked**, `main`).
- `cardDealt` carries `faceDown`, and `redactEvent` sets `card: "hidden"` when it's true. The view keeps the last round in `lastRound` until the next bets lock (**checked**, `main`).
- One update can carry a whole deal. The reducer runs every automatic step in one call, so a lone player's bet comes back as `betsLocked`, the deal, the peek and `turnStarted` in one message (**checked**, phase 4 plan's reducer contract and `LocalTable.ts`).
- `LocalTable` sets no timers. The reducer still sets its deadlines, and phase 7's Durable Object runs them for shared tables (**checked**, `main`).
- `TableHud` reads `tableViewAtom` itself for the phase, the round and your rows, and `youAtom`, `dealerCardsAtom` and `balanceCentsAtom` from `app/state/blackjackAtoms.ts`. `ActionButtons` shows one button per entry in `legalActionsAtom`, and `Navbar` reads `balanceCentsAtom`. `seatCardsAtom` feeds `Player.tsx` (**checked**, `main`).
- Versions, installed against latest: react 18 to 19.3.1, `@react-three/fiber` 8.16 to 9.8.2, `@react-three/drei` 9.105 to 10.7.9, three and `@types/three` 0.163 to 0.187.0, maath 0.10.7 (through drei) to 0.10.8. drei 10 peers on react ^19, fiber ^9 and three >=0.159, and depends on `camera-controls` ^3.1.0, where this repo pins ^2.8.3 directly (**checked**, `pnpm view` and `node_modules`).
- React 19 peers: the installed Radix packages (`react-dialog` 1.0.5 and the rest) and `react-hook-form` 7.51.3 peer on react up to ^18. `react-dialog` 1.3.6 adds ^19, and `react-hook-form` 7.93.0 peers on it. `tunnel-rat` 0.1.2 has no React peer and depends on zustand ^4.3.2. jotai 3.1.0 peers on react >=18 (**checked**, installed `package.json` files and `pnpm view`).
- `InstanceProvider` types its instances with the global `JSX.IntrinsicElements` and R3F's `MeshProps` (**checked**). React 19's types drop the global `JSX` namespace and R3F 9 replaces `MeshProps` with `ThreeElements` (**unchecked** against the installed v19 types; the roadmap states the R3F half).
- maath's `easing` exports `damp3`, `dampE` and `dampQ` (**checked**, 0.10.7's `easing.d.ts`).
- three's `KTX2Loader` returns a `CompressedArrayTexture` when the file has more than one layer (**checked**, r163 `KTX2Loader.js:291`; **unchecked** in r187).
- `InstancedMesh` computes its bounding sphere from the instance matrices on first use and caches it, and `Frustum.intersectsObject` reads that cache (**checked**, r163 `InstancedMesh.js` and `Frustum.js`). A layer whose instances start empty or move afterwards would be culled wrongly.
- `map_fragment` samples `texture2D( map, vMapUv )` under `USE_MAP` (**checked**, r163 `map_fragment.glsl.js`).
- The chip sheet `M_CardDiceChips_BaseColor.png` is 1024x1024, and its chips print only 1, 5, 10, 25 and 50, with no `$` or other currency sign (**checked**, the whole sheet by eye).
- `deckCount` is at most 8, `maxSplitHands` at most 3 and `turnTimeoutMs` at least 10,000 (**checked**, `game/blackjack/rules.ts`). Bets are whole credits, but insurance is half the bet and a blackjack pays 3 to 2, so either can end in 50 cents.
- Scenarios are JSON in `docs/scenarios/`. The runner in `game/blackjack/testing/scenarios.ts` imports `node:fs` at its top and takes an `onStep` hook that gets the state and events after each intent. The fuzzer in `testing/fuzz.ts` plays random tables with every seat and checks invariants after each step, with `viewFor` and `redactEvent` already in reach, and imports `deepFreeze` from `scenarios.ts` (**checked**, `main`).

## Out of scope

- Hover lift and camera follow. Nothing in this phase needs reactive motion, so no `damp3` code lands. The rule for it goes into `AGENTS.md`.
- The HUD's look and showing a table's rules. Phase 8.
- Custom draw animations (backlog), a peek animation beyond a pause, and a cut card model.
- The player's own chips at the rail. Only wagered chips are drawn, and the HUD shows the balance.
- `RemoteTable` and the wire format. Phase 7. The timeline takes `TableMessage`, so `RemoteTable` feeds it the same way `LocalTable` does.
- The mobile performance budget. Commit 7 records frame time during a deal for it.

## Design

### Flow

1. **Messages in.** The binding sends each `TableMessage` to the jotai store, where `tableViewAtom` holds the latest view, and to the timeline.
2. **Events become tracks.** The timeline keeps a displayed view, the public view as of `displayedSeq`. For each event it applies `applyClientEvent` to get the next displayed view, lays the table out from it with `cardLayout` (and `chipLayout` from commit 12), and diffs that against what's on the table. The event's type picks how each change moves: dealt from the shoe, flipped, slid, collected to the discard, chips in from the rail or out to the tray. Each move is a track with a start time, waypoints, a duration and an easing.
3. **In order, staggered.** An event starts at the previous event's start plus a lead: `DEAL_STAGGER_MS` between two `cardDealt`s, the previous event's full duration otherwise, and never before the update arrived. An event ends when its last track ends, or at its start if it has none. `displayedSeq` is the last event that has ended with every event before it.
4. **One `useFrame`.** It calls `timeline.advance(now)`, writes the matrices and card layers of instances that changed, and calls `invalidate()` while a track is active. The timeline calls a wake callback, bound to R3F's `invalidate`, when an update arrives, so the demand frameloop sleeps the rest of the time.
5. **The HUD follows.** When `displayedSeq` moves, the binding writes `displayedViewAtom` and the announcement. The HUD reads the displayed view, and shows actions only once `displayedSeq` reaches the latest view's `seq`.
6. **Snapshots.** A snapshot replaces the displayed view, drops every track and places everything at rest.
7. **Instant mode.** When the tab is hidden, the player prefers reduced motion, or the queue falls too far behind, events apply at once and everything jumps to rest.

The layout is a pure function of a view, so a snapshot and a played-out run of events leave every card in the same place by construction. Tests check the layout once instead of every event's motion.

### Instance keys

- Cards are keyed `dealer:<i>`, `hand:<hand id>:<i>` and `shoe`. A `handSplit` renames `hand:<hand>:1` to `hand:<newHand>:0` before the diff, so the card slides to the new hand instead of being collected and dealt again.
- The last round's cards keep their keys, so `roundEnded` moves nothing. Hand ids restart every round, so `betsLocked` releases the old keys before the first `cardDealt` can reuse them, and the collected cards finish their tracks without a key.
- Chips are keyed `stack:<seat>:<n>:<i>`, where `n` is the hand's place among the seat's hands, and `insurance:<seat>:<i>`. The bet placed while betting is `n = 0`, the same key as the seat's first hand after bets lock, so the stack doesn't move when the round starts. Payout stacks spawned by `handSettled` have no key.
- A card's jitter (a small yaw and offset) comes from a seeded generator, seeded with its `cardDealt`'s `seq` and drawn once when the instance is made. Cards placed from a snapshot have no `seq` and seed from their key.

### Texture array, not an atlas

One layer per card in `DECK` order, then `Back`. A card's layer is its `DECK` index, mips can't bleed between cards, and three's `KTX2Loader` already returns a `CompressedArrayTexture`. An atlas needs padding against mip bleed and a per-instance UV offset, and still needs the shader patch, so it buys nothing.

### Card material

- `RoundedBoxFlat` has three groups (face, back, edge), and an `InstancedMesh` draws one material per group.
- Face and back are `MeshStandardMaterial`s with one `onBeforeCompile` patch. It declares `uniform sampler2DArray cardFaces` and an instanced `cardLayer` float passed to the fragment shader as a varying, and replaces `#include <map_fragment>` with a `texture( cardFaces, vec3( uv, layer ) )` sample. The back material gets a `CARD_BACK` define that uses `BACK_LAYER` instead of the attribute. `customProgramCacheKey` keeps both programs apart from plain standard materials. The edge is a plain white `MeshStandardMaterial`.
- The patch throws if a `replace` leaves the shader unchanged, so a renamed chunk in a later three fails loudly instead of rendering blank cards.
- A hidden card's layer is `BACK_LAYER` and it lies face down. The face isn't on the client before `holeCardRevealed`, so no layer value can leak it.

### Capacity

- Cards: `CARD_CAPACITY = 52 × MAX_DECK_COUNT + 1`, every card of the largest shoe plus the shoe marker. Each card on the table is a physical card from the shoe, through a mid-round reshuffle and while the last round's cards are being collected, so no round needs more. That's 417 instances, about 28 KB of matrices and layers.
- Chips: one `InstancedMesh` per denomination. A table has at most `SEAT_COUNT × 3` bet stacks, as many payout stacks and `SEAT_COUNT` insurance stacks, so `CHIP_CAPACITY = 7 × 7 × MAX_CHIPS_PER_STACK`, computed from the constants.

### Timing

Starting values, tuned on the replay page in commit 8 and later. All of them live in one `timing.ts`.

| Constant            | Start   | What it times                                   |
| ------------------- | ------- | ----------------------------------------------- |
| `DEAL_MS`           | 450 ms  | Shoe to slot, through a lift above the felt     |
| `DEAL_STAGGER_MS`   | 250 ms  | Between two deals, so cards land one at a time  |
| `FLIP_MS`           | 350 ms  | The hole card's flip                            |
| `SLIDE_MS`          | 300 ms  | Any card moving between slots                   |
| `COLLECT_MS`        | 500 ms  | To the discard, 40 ms apart per card            |
| `CHIP_MS`           | 350 ms  | Any chip move                                   |
| `SETTLE_STAGGER_MS` | 300 ms  | Between hands settling                          |
| `PEEK_HOLD_MS`      | 500 ms  | The pause on `dealerPeeked`                     |
| `MAX_BACKLOG_MS`    | 2000 ms | Queued time from earlier updates before a flush |

A seven-seat deal is 16 cards: 15 × 250 + 450 = 4.2 seconds.

### Why the HUD gates actions

The displayed view is rebuilt from events, but legal actions come from the reducer, and only the latest view carries them. Actions computed for an older state would be wrong, and the latest actions shown early would let a player hit before their card lands. The HUD shows `you.actions` only when `displayedSeq` equals the latest view's `seq`.

## Chip follow-up

Commits A3 and 14 to 17 came after commit 13, once the chips were on the table, and land in the same PR. Phase 6's chip layout is spaced in numbers picked for today's models, so these commits derive spacing from each piece's size, with tests that hold the sizes to the shipped assets, then add the rack float and a purse per seat. Claims come from the branch at `7829ca7`, checked on 2026-12-19.

### Where things stood

- Cards have no model. `CardLayer` builds their geometry from `CARD_WIDTH` 0.79, `CARD_LENGTH` 1.1 and `CARD_THICKNESS` 0.003 in `scene/common/meshes/cards.ts`, with a corner radius of 0.065 in `cardLayer.ts` (**checked**).
- The card art is 256 by 360 (**checked**, `cards.ktx2`'s header), an aspect of 0.711 against the geometry's 0.718, so faces are stretched about 1% across today.
- Every chip in the GLB measures 0.39 by 0.40 across and 0.03 thick and stands on its origin (**checked**, POSITION accessor bounds dequantized and scaled by each node's transform).
- `layout.ts` spaces things in absolute numbers: `CARD_FAN_X` 0.16, `HAND_SPACING` 1.5, `DEALER_FAN_X` 0.45, `CHIP_THICKNESS` 0.03, `BET_LOCAL_Z` 0.8, `DOUBLE_LOCAL_X` 0.45 and `PAYOUT_LOCAL_X` -0.45 (**checked**). Hand cards centre on the box's frame at local z 0, so 0.8 is half a card's length, a chip's radius and a 0.05 gap.
- Chips come from and go back to a rail point 70% of the way from the box to its cup holder (`RAIL_SHARE`), where they appear and vanish. Lost chips slide to a tray point at (0, -3.9), picked by eye, and vanish there (**checked**).
- `layout.test.ts` checks that cards never overlap. Nothing checks chips against cards or each other (**checked**).
- The game state has no house bank (**checked**, `game/blackjack/state.ts`).

### Out of scope for the follow-up

- A float that tracks money. It needs a house bank in the game state.
- Denominations over 50. Each needs a chip mesh from `aceface-assets`.
- Animating change being made, such as a 50 breaking into two 25s. The purse shows the result.
- Chip shadows, as in commit 12.
- Chips of different shapes. Every denomination shares one size, and a test holds it.

### Chip sizes

Each piece's size is a constant beside its other facts: the card's in `cards.ts`, the chip's (`CHIP_DIAMETER`, `CHIP_THICKNESS`) in `chips.ts`. Layout spacing is written from those, so a new size moves everything with it. Felt marks and table points such as `BETTING_BOXES`, the insurance line and the rack stay measured positions. Tests compare the constants against the shipped assets, so a new model with a new size fails a test naming the constant instead of overlapping on the felt.

### The purse

Each seat with a balance gets a purse at its rail point: a row of columns along the rail, one per denomination present, largest on the left from the player's side. `purseColumns(balanceCents)` breaks the whole credits greedily, as `chipStack` does, caps a column at `MAX_PURSE_COLUMN` chips and starts another column of the same denomination past it, and stops at `MAX_PURSE_CHIPS`. The HUD keeps the exact number.

Keys are `purse:<seat>:<denomination>:<i>`, counted from the bottom of that denomination's chips. When a bet comes off the top, only the top keys change, and the rest of the purse stays still.

The purse becomes where chips come from and go to:

- A bet's chips enter from the purse, and the purse chips that left vanish as the bet's chips set off.
- Chips going back (a push, a win, a withdraw) slide to the purse and vanish there, and the purse chips that the balance gained appear as they land.
- A payout's pass ends at the purse.

### The rack float

The rack's tubes are measured off the table mesh into `CHIP_RACK` in `app/lib/table.ts`, next to `CUP_HOLDERS`. Each tube holds a fixed run of one denomination, lying on edge along the tube. It's decorative: a static instanced mesh per denomination, rendered once, outside the timeline. A lost chip slides to the end of its own denomination's tube and vanishes, and a payout starts from there. Phase 9's built table keeps `CHIP_RACK`, as it keeps `CUP_HOLDERS`.

### Purse capacity

`CHIP_CAPACITY` grows by `SEAT_COUNT × MAX_PURSE_CHIPS`. The float is its own mesh with a fixed count.

## How the work splits

Two repos, as in phase 5. Commits A1 to A3 go to `aceface-assets`, commits 1 to 17 to this repo's PR, which carries the built files. A1 has to land before commit 7, A2 before commit 12 and A3 before commit 14. Nothing is pushed until the owner asks.

Every `aceface-assets` commit's Verify includes `pnpm test`, and every `aceface` commit's includes `pnpm verify`.

## aceface-assets

### Commit A1: Card array texture

- `build-cards.ts` also writes `build/cards/cards.ktx2`: the 53 flipped PNGs as layers, `DECK` order (suits H S C D, ranks 2 to 9, T, J, Q, K, A) then `Back`, with the same UASTC, Zstandard, mips and sRGB settings as the per-card files. `ktx create` takes several inputs with `--layers` (flags **unchecked**; check `ktx create --help`). The layer order comes from one constant list that mirrors `aceface`'s `DECK`.
- It writes `build/cards/cards.json`, the layer names in order.
- `build/web/cards/` holds `cards.ktx2` and `cards.json` in place of the 53 per-card files, so `pnpm export ../aceface cards` copies those two.
- Tests: `cards.json` lists the 52 names in `DECK` order and then `Back`. The KTX2 header's `layerCount`, the uint32 at byte 32 after the 12-byte identifier and five uint32 fields, is 53 (offset **unchecked** against the KTX2 spec).
- Verify: `pnpm build:cards && pnpm test` passes. `ktx info build/cards/cards.ktx2` shows 53 layers, mips and sRGB. Layer 18 (`S7`) extracted to PNG is `S7`'s PNG upside down.

### Commit A2: Chips in the shipped GLB

- The build merges the five chips into `build/web/models/Blackjack.glb` with the table and stool, and `build/models/chips.glb` goes. Origins stay at each chip's base centre, as phase 5's A5 set them.
- Test: `Blackjack.glb`'s mesh nodes are exactly `BlackjackTable`, `BarStool`, `Chip1`, `Chip5`, `Chip10`, `Chip25` and `Chip50`.
- Verify: `pnpm build && pnpm test` passes. The commit body records each chip's diameter and thickness from its bounds, and the GLB's size and total `gpuSize` against phase 5's.

### Commit A3: The replacement contract

- `AGENTS.md` states what a replacement must keep:
  - **Chips:** they stand on their origin, +Y up, in table units, and every denomination shares one shape. A change of size means updating `CHIP_DIAMETER` and `CHIP_THICKNESS` in aceface.
  - **Cards:** the art keeps one aspect for every layer. A change means updating `CARD_LENGTH` in aceface.
- A test that every chip in the built GLB has the same bounds.
- Verify: `pnpm test` passes.

## aceface

### Commit 1: Remove react-spring

- `getCardSpring` goes, and with it `@react-spring/three`, `CardMesh`'s spring and the `a.group` in `MeshInstance`. `CardMesh` takes a position and a yaw.
- `Player.tsx` places each card at rest from `getHandPositionBySeat` and its index, with no jitter. `randomInRange` goes if nothing else uses it.
- Cards appear in place with no motion until commit 7. That's the cost of the roadmap's order, which puts the removal before the upgrade so the upgrade never has to carry react-spring.
- Verify: `pnpm verify` passes, `grep -rn "react-spring\|getCardSpring" app package.json` finds nothing, and in `pnpm dev` a bet deals cards that appear at their seat.

### Commit 2: React 19, R3F 9, drei 10 and three 0.187

- Bump `react`, `react-dom`, `@types/react` and `@types/react-dom` to 19, `@react-three/fiber` to 9, `@react-three/drei` to 10, `three` and `@types/three` to 0.187, `camera-controls` to ^3 to match drei's, the Radix packages to versions that peer on React 19, and `react-hook-form` to 7.93. Drop `three-stdlib` if nothing imports it after phase 5.
- Types: `JSX.IntrinsicElements` becomes `ThreeElements` from R3F, `MeshProps` becomes `ThreeElements["mesh"]`, and every `useRef` gets an initial value.
- Read three's release notes from r164 to r187 for what the scene uses: `KTX2Loader`, `GLTFLoader`, `MeshoptDecoder`'s path, shadows, and color management. Check that `KTX2Loader` still returns a `CompressedArrayTexture` for a layered file, and that phase 5's static copy of `examples/jsm/libs/basis/` still resolves. Record what changed in the commit body.
- Verify: `pnpm install` prints no unmet React peers. `pnpm verify` passes. `pnpm build`'s gzipped JS size goes in the commit body against phase 4's. In `pnpm dev` the table, stools, lighting and cards render as before, the camera controls work, the console has no warnings, and the network panel shows no request to `jsdelivr.net` or `gstatic.com`.

### Commit 3: The displayed view

- `game/blackjack/project.ts`: `PublicView = Omit<TableView, "you">`, `publicView(view)` and `applyClientEvent(view, event): PublicView`. It sits in `game/` because every client needs it, `RemoteTable` included, and because the test below checks it against the reducer.
- The scenario walk, in `game/blackjack/project.test.ts`: for every scenario and variant, start from the public view after setup, fold each step's redacted events onto it, and compare after every step with `toStrictEqual` against `publicView(viewFor(state, "spectator"))`. One exception: `rules.md` section 13 says taking or declining insurance emits nothing, so while `phase` is `insurance` the walk sets every offer's `answer` to `"pending"` on both sides.
- The fuzzer gains a `projection` invariant that runs the same fold over its random tables, so seven seats, splits to the limit and mid-round shuffles get checked too, not only what the scenarios seat.
- Where the walk or the fuzzer finds a view field no event carries, add it to the event in `game/`, as phase 4's notes for phase 6 ask, with a test in the reducer test file it belongs to. Likely ones: `betsLocked` needs the hands it opens (seat, hand id, bet), `insuranceOffered` needs each insurance offer's amount, and a natural's status may need a field.
- Verify: `pnpm verify` passes with the walk over all 58 cases and the fuzzer reporting no `projection` violations.

### Commit 4: Layout for seven seats

- `app/scene/blackjack/layout.ts` builds card slots from phase 5's `BETTING_BOXES`. Constants: the card size phase 5 set (0.79 x 1.10, about 0.003 thick), `CARD_FAN` (the offset per card in a hand, so each earlier card's corner index stays in view), `HAND_SPACING` between split hands, the dealer's row, `SHOE_POSE` (today's `getShoePosition`) and `DISCARD_POSE`, on the dealer's right at x < 0.
- `cardLayout(view: PublicView): ReadonlyMap<CardKey, CardTarget>`, where a target is a pose (position, yaw, face up or down) and a layer. Hands come from `round` or, between rounds, `lastRound`, laid out in the box's frame and turned with it, and a seat's hands are centred on its box. `"hidden"` lies face down with `BACK_LAYER`. The `shoe` marker is there whenever the shoe has cards.
- `getHandPositionBySeat` and `app/lib/animations.ts` go. `Player.tsx` gives way to `StaticCards`, which renders `cardLayout` of the latest view through phase 5's `Merged` until commit 7 replaces it, so the dealer's cards, split hands and seats 6 and 7 show now.
- Tests: the seven seats' slots don't overlap, split hands at one seat don't overlap, each card's corner index stays uncovered by the next, a hidden card is face down with `BACK_LAYER`, and the same hand keeps its keys from `round` to `lastRound`.
- Verify: `pnpm verify` passes. In `pnpm dev`, the dealer's cards show with the hole card face down, and a split lays the hands side by side.

### Commit 5: The timeline

Plain TypeScript in `app/scene/blackjack/timeline/`, with no three or React imports, so its tests run in Node with numbers for time.

- `tracks.ts`: `Pose`, `Track` (instance, segments of target pose, duration and easing, start time, and an optional layer change with its time), `samplePose(track, now)` and the easing functions, written out.
- `choreography.ts`: how an event's changes become tracks. A new card from `cardDealt` deals from `SHOE_POSE` through a lift point to its slot. Cards released by `betsLocked` go to `DISCARD_POSE`, `COLLECT_MS` each, staggered, and free their instance when they land. Any other moved card slides. A layer change applies when its track ends, until commit 9 gives the hole card a flip. `dealerPeeked` holds for `PEEK_HOLD_MS` with no tracks.
- `timeline.ts`: `createTimeline({ onWake })` with `receive(message, now)`, `advance(now)` (true while a track is active), `displayed()`, `displayedSeq()`, the instances that changed since the last advance, and `subscribe` for displayed changes. Instances come from a free list of slots.
- `seededRandom(seed)` for the jitter.
- An update whose first event isn't the next `seq` after the last one received resyncs like a snapshot. `LocalTable` never skips one, and `RemoteTable` might.
- Tests, with time passed in:
  - events start in `seq` order, and a dealt card isn't at its slot before `DEAL_MS`
  - two `cardDealt`s start `DEAL_STAGGER_MS` apart and land one at a time
  - a `handBusted` after a `cardDealt` raises `displayedSeq` only once the card lands
  - an update that arrives after the queue went idle starts at its arrival, not in the past
  - a snapshot drops every track, places every card at its layout target and sets `displayedSeq` to the view's `seq`
  - a split slides the moved card to the new hand without a new instance
  - `betsLocked` sends the last round's cards to the discard and frees their slots after they land
  - `advance` returns false once everything has landed
  - the same `seq` gives the same jitter
  - a `seq` gap resyncs
- Verify: `pnpm verify`.

### Commit 6: Instant mode

- `timeline.setInstant(reason, on)`, with reasons `hidden` and `reducedMotion`. While either is on, `receive` applies every event at once, and turning one on lands everything queued.
- The backlog rule in `receive`: when the events already queued end more than `MAX_BACKLOG_MS` after `now`, they land at once, and the new update's events queue as usual. The newest action still animates.
- `bindMotionPreferences(timeline, win)` listens for `visibilitychange` and `matchMedia("(prefers-reduced-motion: reduce)")` changes and returns its cleanup. It takes the window as an argument so tests can stub it.
- Tests:
  - in instant mode an update lands every event, with `displayedSeq` at the view's `seq` and no active track
  - turning `hidden` on mid-deal lands every card at its slot
  - reduced motion stays instant across updates until it's turned off
  - an update arriving with 2.5 seconds of an earlier deal still queued lands that deal and queues its own events
  - `bindMotionPreferences` reads the stubbed media query at bind and follows its changes
- Verify: `pnpm verify`.

### Commit 7: The card layer

- `pnpm export ../aceface cards` replaces the 53 per-card files with A1's `cards.ktx2` and `cards.json`. Phase 5's shared KTX2 loader loads `cards.ktx2` the way it loaded the per-card files.
- `CardLayer.tsx` mounts once and never re-renders per card. It builds one `RoundedBoxFlat` geometry with phase 5's size and radius, the face, back and edge materials from Design, and one `InstancedMesh` of `CARD_CAPACITY` with an `InstancedBufferAttribute` named `cardLayer`. The matrix and layer buffers use `DynamicDrawUsage`, and `frustumCulled` is false (see Where things stand).
- `TablePlayer.tsx` holds the one `useFrame`. It advances the timeline, writes each changed instance's matrix with `setMatrixAt` and its layer, sets `needsUpdate` on both buffers and `count` to one past the highest slot in use, and calls `invalidate()` while the timeline is active. Chips join this frame in commit 12.
- `poseMatrix(pose, jitter)` in `app/scene/blackjack/poseMatrix.ts` composes a pose into a `Matrix4`, apart from the component so a test can run it.
- `main.tsx` creates the timeline, and `bindTableConnection(store, connection, timeline)` hands every message to both. The wake callback is R3F's exported `invalidate`.
- `InstanceProvider`, `Merged`, `MeshInstance`, `CardMesh`, `ShoeMesh` and `StaticCards` go. The shoe marker is the layout's `shoe` key.
- Tests: `cardLayerIndex` gives `DECK`'s index for a card and `BACK_LAYER` (52) for `Back` and `"hidden"`. `public/assets/cards/cards.json` equals `DECK` plus `Back`, and `cards.ktx2`'s header has 53 layers. `poseMatrix` turns a face-up card's normal to +y and a face-down card's to -y.
- Verify: `pnpm verify` passes. In `pnpm dev`, a bet deals cards from the shoe that land one at a time, and nothing re-deals when the HUD updates. React DevTools shows `CardLayer` rendering once. `S7` reads upright. A performance trace shows no frames while idle and frames during a deal, and the commit body records frame time for a deal. The network panel loads one `cards.ktx2`, and the console has no "Multiple active KTX2 loaders" warning.

### Commit 8: The replay page

- Split `game/blackjack/testing/scenarios.ts`: parsing and running move to `testing/scenarioRunner.ts`, which imports nothing from Node, and `scenarios.ts` keeps `loadScenarios` and its `node:fs`. Callers, `testing/fuzz.ts` and its `deepFreeze` import included, import from where each function now lives.
- `app/dev/replay.ts`: `buildReplay(scenario, variant)` runs a scenario with `onStep` and returns the snapshot after setup and one `{ view, events }` per step, viewed by the scenario's lowest seat and redacted. `createReplayTable(replay)` is a `TableConnection` that sends the snapshot on subscribe, ignores `send`, and has `step()`, `play(stepMs)`, `pause()` and `reconnect()`, which sends the current step's view as a snapshot, as a fresh subscriber would get it.
- `app/dev/ReplayPanel.tsx`: a scenario picker over `import.meta.glob("/docs/scenarios/*.json")` (root-relative glob under `cf dev` **unchecked**), play, pause, step, the step interval, reconnect, and a reduced-motion switch that sets the timeline's instant mode.
- `main.tsx`: with `import.meta.env.DEV` and `?replay` in the URL, it imports `app/dev/` dynamically and binds the replay table instead of `createTableConnection()`. Production builds drop the branch.
- Tests: `buildReplay` on `split-unlike-tens` gives a last view whose `seq` is its last event's. The replay table sends the snapshot first and then each step in order, and `reconnect` sends the current step's view as a snapshot.
- Verify: `pnpm verify` passes. After `pnpm build`, `grep -r "split-unlike-tens" .cloudflare/output` finds nothing. In `pnpm dev` with `?replay`, play a full round with several seats (`dealer-bust-pays-every-live-hand`), a split (`split-to-limit`) and a dealer blackjack (`dealer-blackjack-ten-up`), and press reconnect mid-deal: the cards jump to the same places the deal would have left them.

### Commit 9: The hole card flip

- `holeCardRevealed` gets its own choreography: a lift, a half turn about the card's long axis over `FLIP_MS` and a settle. The layer changes from `BACK_LAYER` to the face at the half turn's midpoint, while the card is edge-on.
- Tests: the layer is `BACK_LAYER` before the midpoint and the face after it, the card is edge-on at the midpoint, and `displayedSeq` passes `holeCardRevealed` only once the flip ends, so the dealer's total changes then too.
- Verify: `pnpm verify` passes. On the replay page, `dealer-draws-to-17` flips the hole card and then deals the dealer's draws.

### Commit 10: The HUD reads the displayed view

- `app/state/blackjackAtoms.ts`: `tableViewAtom` stays the latest view. `displayedViewAtom` holds the timeline's displayed view, written by the binding when it changes. `dealerCardsAtom`, `seatCardsAtom` and `balanceCentsAtom` read it, and `TableHud`'s own reads of the phase, the round and your rows move from `tableViewAtom` to it. `legalActionsAtom` returns the latest view's `you.actions` when `displayedSeq` equals the latest `seq`, and an empty list otherwise. `youAtom` reads the latest view.
- `Navbar`'s balance follows the displayed view, so it moves when a result lands.
- Tests, each with a fresh store and a timeline given a fixed clock: actions are empty while the timeline is behind the latest view and match the latest view once it catches up, and the balance comes from the displayed view.
- Verify: `pnpm verify` passes. In `pnpm dev`, a hand's total never shows before its card lands, Hit and Stand appear after the second card lands, and the balance changes when the result lands, not when bets lock.

### Commit 11: The `aria-live` region

- `app/scene/blackjack/announce.ts`: `announce(event, viewAfter, seat): string | null`, with amounts through `formatCredits`. It speaks your cards with your total ("You're dealt the king of spades. 15."), the dealer's upcard, the hole card's reveal and the dealer's draws with the dealer's total, your turn, your bust, your insurance offer and your results with the net. Other seats' events say nothing. `spokenCard(name)` turns `ST` into "ten of spades".
- The binding joins the lines from events that land in one `advance` into one message in `announcementAtom`, so an instant update is one message.
- `TableHud` renders it in a `<div role="status" aria-live="polite" className="sr-only">`.
- Tests: one per event kind that speaks, `spokenCard` on a ten and an ace, another seat's card returns null, and a batch joins into one message.
- Verify: `pnpm verify` passes. In `pnpm dev`, Chrome's accessibility tree shows the status text change after each card lands, in order.

### Commit 12: Chips

- `pnpm export ../aceface models` brings A2's GLB. `TABLE_MODEL_MESHES` gains the five chips, and phase 5's GLB test covers them.
- `app/scene/blackjack/chips.ts`: `CHIP_DENOMINATIONS` (50, 25, 10, 5 and 1 credits) and `chipStack(amountCents)`, which breaks the whole credits greedily, largest at the bottom, up to `MAX_CHIPS_PER_STACK`. A 50-cent remainder draws no chip, and the HUD shows the exact amount.
- `chipLayout(view)` in `layout.ts`: the bet stack in each box while betting, a stack per hand in the round at that hand's position, and insurance stacks on the insurance line in front of the box, keyed as in Design.
- Choreography: new chips come in from the seat's rail point. Removed chips go back to the rail on a withdraw, a leave, a push or a win, and to the dealer's tray on a loss or a bust. A surrender sends half to each. A win first spawns a payout stack worth `netCents` at the tray, slides it beside the bet and holds, then both go to the rail. Settlements run `SETTLE_STAGGER_MS` apart in play order.
- `ChipLayer.tsx`: one `InstancedMesh` per denomination from `useTableModel()`'s geometry and material, with each chip node's transform applied for meshopt's dequantization (phase 5), `CHIP_CAPACITY` instances and `frustumCulled` false. `TablePlayer`'s frame drives it. Chips cast no shadow for now.
- Tests: `chipStack(1250)` is 10, 1 and 1, a 50-cent remainder adds nothing and the cap holds. The seat's stack keeps its keys across `betsLocked`. A lost hand's chips end at the tray and free their slots. A won hand spawns a payout stack worth `netCents`. Taken insurance stacks appear on `insuranceClosed`.
- Verify: `pnpm verify` passes. In `pnpm dev`, a bet slides chips into the box, a double adds a stack, a win pays out beside the bet and both come back, and a loss goes to the tray. On the replay page, `split-to-limit` shows a stack for each hand.

### Commit 13: Docs

- `AGENTS.md`:
  - "Animation and the demand frameloop" describes the timeline, layout and choreography, the one `useFrame`, `displayedSeq`, instant mode, timed tweens for choreographed moves, maath's `damp3` for reactive motion, and seeded jitter. The react-spring flaw note goes.
  - "Models and card instancing" describes the card layer, the texture array and its layer order, `CARD_CAPACITY`, the chips in the GLB and their layer. `Merged` and the instance map go.
  - The State section describes `tableViewAtom` as the latest view, `displayedViewAtom`, the actions gate and the announcement.
  - The replay page and `?replay`.
- `docs/rules.md` section 13: any event fields commit 3 added.
- `docs/ROADMAP.md`: check the phase 6 box.
- Verify: `pnpm verify` passes, and `grep -rn "react-spring\|getCardSpring\|getHandPositionBySeat\|Merged\|MeshInstance\|InstanceProvider" AGENTS.md README.md docs/ROADMAP.md app` finds nothing.

### Commit 14: Sizes from one place

- `chips.ts`:
  - `CHIP_DIAMETER` (0.4) and `CHIP_THICKNESS` (0.03), the latter moved from `layout.ts`.
  - `CHIP_GAP` (0.05), the space between neighbouring stacks.
- `cards.ts`: `CARD_LENGTH` becomes `CARD_WIDTH × 360 / 256`, about 1.111, so the art stops stretching.
- `layout.ts` derives its spacing:
  - `CARD_FAN_X`, `HAND_SPACING` and `DEALER_FAN_X` become shares of `CARD_WIDTH`, keeping today's values at today's width.
  - `BET_LOCAL_Z` is `CARD_LENGTH / 2 + CHIP_DIAMETER / 2 + CHIP_GAP`.
  - `DOUBLE_LOCAL_X` and `PAYOUT_LOCAL_X` are one `CHIP_DIAMETER + CHIP_GAP` either side.
- `cardLayer.ts`: the corner radius becomes a share of `CARD_WIDTH`.
- Tests:
  - The GLB test measures every chip from its accessor bounds and node transform and checks them against `CHIP_DIAMETER` and `CHIP_THICKNESS`, to the millimetre.
  - The cards test checks `CARD_LENGTH / CARD_WIDTH` against `cards.ktx2`'s pixel aspect.
  - `layout.test.ts` checks that no chip stack overlaps another stack or a card, over every scenario step.
- Verify: `pnpm verify` passes. Scale `CARD_WIDTH` and `CHIP_DIAMETER` up by 20% in a scratch edit, and the overlap tests still pass, or fail on a named layout. Revert it.

### Commit 15: The rack float

- Measure the rack's tubes off the table mesh: count, centres, axis and length. Record them as `CHIP_RACK` in `app/lib/table.ts`, with how they were measured, as `CUP_HOLDERS` does.
- `rackFloat()` in `chips.ts` returns each float chip's pose and denomination.
- `RackFloat.tsx` draws them, one `InstancedMesh` per denomination, using the chip meshes from `useTableModel()`.
- `trayPose` takes a denomination and returns the end of that denomination's tube, and the choreography uses it for lost chips and payouts.
- Tests:
  - Every float chip sits inside its tube.
  - Neighbouring chips in a tube are at least `CHIP_THICKNESS` apart.
  - A lost hand's chips end at their own denominations' tubes.
- Verify: `pnpm verify` passes. In `pnpm dev`, the rack is full, and a loss slides each chip to its colour's tube.

### Commit 16: The purse

- `chips.ts`:
  - `purseColumns(balanceCents)`.
  - `MAX_PURSE_COLUMN` and `MAX_PURSE_CHIPS`.
- `layout.ts`:
  - `purseChipKey`.
  - `chipLayout` lays out each seat's purse from `seats[seat].balanceCents`, at the rail point.
  - `railPose` becomes `pursePose`.
- Choreography:
  - A purse chip that leaves vanishes at once.
  - One that enters appears when the chips arriving at its seat land.
  - Bet chips enter from the purse.
  - Chips going back end at the purse.
- `CHIP_CAPACITY` adds the purses.
- Tests:
  - `purseColumns` breaks greedily, caps a column, and stops at `MAX_PURSE_CHIPS`.
  - A bet changes only the purse's top keys.
  - A bet's chips start at the purse.
  - A win's purse chips appear only once the payout lands.
  - A seat with no balance has no purse.
- Verify: `pnpm verify` passes. In `pnpm dev`, the purse shrinks as a bet slides out of it, and grows as a win comes back. On the replay page, every seated player has a purse.

### Commit 17: Docs

- `AGENTS.md`:
  - The sizes rule: spacing derives from piece sizes, and the asset tests hold them.
  - `CHIP_RACK` and the float.
  - The purse.
  - The phase 6 note that only wagered chips are drawn goes.
- `docs/plans/phase-9-table.md`: the built table keeps `CHIP_RACK`.
- `docs/ROADMAP.md`: the phase 6 overview covers the follow-up, and its box is checked again.
- Verify: `pnpm verify` passes.

## Decisions

- **The projection lives in `game/`.** `LocalTable` and `RemoteTable` clients both need it, and the scenario walk can only check it against the reducer from there. Phase 4's notes already said a missing field goes on the event, not into client-side guessing.
- **Motion comes from diffing layouts.** Snapshot placement and played-out motion share one layout, so they can't disagree. Events choose how things move, never where they end up.
- **A texture array.** See Design.
- **Actions wait for the table to catch up.** See Design.
- **The replay page plays the phase 3 scenarios.** They're real reducer output, and the 48 of them cover every sequence the roadmap lists except the reconnect, which is a button. Hand-written scripts would drift from the reducer.
- **Removal, then the upgrade.** As the roadmap orders it. Cards sit still for six commits, which is the price of never porting react-spring to React 19.
- **No reactive motion yet.** The roadmap names hover lift and camera follow as examples of where `damp3` goes. Nothing in the checklist needs either, so the rule goes in `AGENTS.md` and the code waits for a feature that uses it.
- **Only wagered chips, whole credits.** The balance is a number in the HUD. Drawing it as chips at the rail adds a second source of truth for the same amount. Commit 16 reverses this with the purse.
- **Announcements cover your seat and the dealer.** Seven seats announcing every card floods a polite region. Phase 8 can widen it once there's a design for it.
- **Capacity from the shoe.** A fixed capacity tied to the largest shoe can't be exceeded, so the layers never reallocate.
- **The purse draws the displayed balance.** Commit 12 left the balance out, since chips at the rail looked like a second source of truth for the same amount. Laid out from the view's `balanceCents` like any other chip, it's a picture of one number. It also gives chips somewhere to come from and go back to.
- **Purse keys by denomination.** Keyed by position, one bet would renumber and slide the whole purse.
- **The float is decorative.** There's no house bank to draw. A live float would be its own phase.
- **Card length follows the art.** The fix is about 1%, and it lets the test hold the art and the geometry together from here on.
- **Split hands go sideways, and neighbours overlap until phase 9.** The pack's boxes sit about 1.9 apart, and a seat split to three hands of five cards spans about 4.4, so cards from neighbouring split seats overlap. The owner kept sideways splits over stacking them toward the player, and phase 9 spreads the boxes once the felt is built in code. Commit 14's chip overlap tests cover one hand per seat until then.
- **Sizes stay constants checked by tests.** Measuring the meshes at load would make the layout wait on the GLB, and it runs in tests without one.

## Scope mapping

| Roadmap item                                                        | Commit  |
| ------------------------------------------------------------------- | ------- |
| Remove react-spring and `getCardSpring` first                       | 1       |
| Upgrade React 19, R3F v9, drei v10 and three                        | 2       |
| Animation queue: event-to-track mapping, staggering, `displayedSeq` | 3, 5    |
| Single `useFrame` player that invalidates only while active         | 7       |
| Snapshot placement with no animation                                | 5       |
| Instant mode, including `prefers-reduced-motion`                    | 6       |
| HUD reads from `displayedSeq`                                       | 10      |
| `aria-live` region                                                  | 11      |
| Chips in the shipped GLB, art checked for `$`                       | A2, 12  |
| Seat slots for 7 seats                                              | 4       |
| Card layer: one `InstancedMesh`, per-instance index, texture array  | A1, 7   |
| Hole card flip with the face swap at the midpoint                   | 9       |
| Unit tests for the queue with a fake clock                          | 5, 6, 9 |
| Dev page that replays scripted sequences                            | 8       |

## Risks

- **Animation eats turn time on shared tables.** `LocalTable` runs no timers, so this phase can't hit it. On phase 7's tables the first turn's deadline starts when the reducer deals, and a seven-seat deal plays for about 4.2 seconds of a turn timeout that can be 10. Phase 4's default gives 20. If players run short, the fix is a host input, such as adding the deal's play time to the first turn's deadline, not a client change. See Notes for phase 7.
- **The shader patch and three's chunks.** Chunk names change between releases. The patch throws when a `replace` misses, so an upgrade fails on the first render.
- **Projection gaps.** The walk will find events missing fields, and each addition touches the reducer, its tests and possibly a scenario's event list. Commit 3 is the likeliest to grow.
- **The upgrade lands on phase 5's new loaders.** Commit 2 re-checks them, and the release notes read there decide whether anything else moves.
- **Replay coverage.** The scenarios seat few players. If none deals seven seats, commit 8 adds one to `docs/scenarios/` with its expectations worked out by hand, in its own commit.

## Notes for phase 7

- `RemoteTable` feeds the same timeline. A `seq` gap resyncs like a snapshot, so a dropped message costs one jump, not a wrong table. The socket can also ask for a fresh snapshot then.
- If turn time runs short in play, the dealer can add an animation allowance to the first turn's deadline from the number of cards dealt.
- Spectators use `publicView` and the same projection.

## Done when

- `pnpm verify` passes with the projection walk over all 58 scenario cases, the fuzzer's `projection` invariant, and the timeline, instant mode, flip, announcement and chip tests.
- `@react-spring/three` is gone, and React 19, R3F 9, drei 10 and three 0.187 are installed with no unmet peers.
- Cards and chips draw through instanced layers driven by one `useFrame`, the canvas renders no frames while idle, and `CardLayer` renders once.
- In `pnpm dev`, a round plays with cards dealt one at a time from the shoe to seven seat positions, the hole card flips, chips move in and out, and the HUD and the status region change only as things land.
- On the replay page, a reconnect mid-deal ends with the same table as the finished deal, and reduced motion lands every update at once.
- The phase 6 box in `docs/ROADMAP.md` is checked, and `AGENTS.md` describes the animation flow.
- A size change to the cards or chips is one constant, and the tests say which one when an asset disagrees.
- The rack shows a float, and lost chips go to their own tube.
- Each seat's balance sits on the table as a purse that bets come out of and winnings go back into.
