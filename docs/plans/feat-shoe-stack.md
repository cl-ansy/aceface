# Backlog plan: the shoe as a stack of cards

Issue #26.

## Goal

The shoe is its cards, with no case, held up the way a dealing shoe holds them: standing on their long edges, leaning back from the mouth, their lower edges along a floor that rises toward the back. Nothing holds them up. The stack's length follows the cards left, each deal draws the front card out of the mouth, and the cut card sticks up out of the stack until it comes out.

Claims are marked **checked** (with what was read or run) or **computed**. Checks ran on 2026-12-19 against `main` at `99409cb`.

## Where things stand

- `cardLayout` puts the `shoe` key, one back-layer card, at a fixed `SHOE_POSE` on the felt whenever `view.shoe.remaining > 0`, and every deal lifts off `SHOE_POSE` (**checked**, `layout.ts` and `choreography.ts`).
- A `Pose` turns a card by yaw and by roll about its long axis, nothing else, so a card standing on its long edge and leaning back is a roll (**checked**, `pose.ts` and `poseMatrix.ts`).
- `cutCardAt` is `cutCardPosition(rules)`, set once in `createTableState`, and no shuffle changes it. A mid-round shuffle keeps `cutCardReached` as it was, and one can only happen once every card is dealt, past the cut. So while the cut card is in the shoe, the shoe is full (**checked**, `game/blackjack/state.ts` and `shoe.ts`).
- Six decks are 312 × 0.003 = 0.936 deep, card face to card face (**computed**).

## Design

- **A flat stack was built first and dropped.** The first build stacked the cards flat, face down, so a deal stayed a lift off the top. In the owner's look it read as a brick and was off-putting, so the shoe stands the cards up as a dealing shoe does.
- **The front card stays at the mouth.** It's the layout's `shoe` key at the fixed `SHOE_POSE`, at the dealer's left, out past the rack's front corner toward the end of the insurance line, where dealer guides and casino photos put it, its mouth pointing into the play area at the middle betting box (dealers turn the mouth to suit their own motion, so the photos vary): standing on its long edge, leaning back `SHOE_LEAN` from upright, its lower edge on the felt, its back toward the play area and up, so the room sees it. The stack shrinks from the back, the way a shoe's wedge pushes its cards forward, so nothing at the mouth moves as cards go.
- **A deal goes as a dealer deals from a shoe.** The card slides out of the mouth and lies down face down at glide height, just over the felt, at `DRAWN_POSE`, speeding up, glides low across the felt to its slot, slowing down, so it never stops between, and turns face up there: it rises clear of the cards under it, turns, and settles, as the hole card does on its reveal. The hole card stays face down. Two earlier builds missed: one tipped the card flat at the mouth, swinging its top edge back through the stack, and paused before the flight; the next flipped the card face up in mid-air. The owner found both jarring. A build with the mouth facing across the table, into the rack, read wrong too: a shoe points into the play area. `shoeFootprint.test.ts` now plays a seven-seat deal and checks every frame against the felt, the shoe's front card and the shoe's footprint.
- **The rest is one mesh.** A block with the card's outline, from behind the front card back, one card deep per card left, sheared so each card's lower edge sits on a floor rising `SHOE_FLOOR_RISE` toward the back. It reads the count from the displayed view, so it shrinks as a deal lands, a card's depth at the back. Its sides take warm paper edges with a seam under each card, from a small texture repeated once per card, whose mipmaps average the seams to a flat tone where they're under a pixel apart. Its back end is plain paper, so it never shows the last card's face. It casts a shadow.
- **The cut card needs no new view field.** While it's in, the shoe is full, so it sits `deckCount × 52 − cutCardPosition(rules)` cards from the back, and the displayed view's `cutCardReached` says when it's gone. It's a thin yellow plastic card sticking up out of the stack's top.

### Commit 1: Deal from a slanted shoe

- `layout.ts`: `SHOE_POSE` stands at the mouth, rolled from face down by a quarter turn less `SHOE_LEAN`, with its centre raised so its lowest corner rests on the felt. `SHOE_FLOOR_RISE` is exported for the stack. The discard keeps its place and yaw.
- `choreography.ts`: a deal goes from `SHOE_POSE` to `DRAWN_POSE` over `DEAL_DRAW_MS` with an ease-in, glides to its slot face down over `DEAL_GLIDE_MS` with an ease-out, and turns face up over `DEAL_TURN_MS` through the hole card's lift, turn and settle. `DEAL_MS` is their sum. A dealt card leaves the shoe with no jitter and takes it on over the glide, since a jittered card would lean back into the cards behind the mouth.
- Tests: the front card's lowest corner on the felt, its back facing up, its mouth pointing at the middle box, a deal starting at the front card, passing `DRAWN_POSE` and reaching its slot face down before it turns, the hole card never turning face up, the shoe card staying at the mouth, and a dealt card leaving the shoe unjittered and having all its jitter once it lands, a hidden tab included.
- Verify: `pnpm verify` passes.

### Commit 2: The stack behind the front card

- `scene/common/meshes/shoeStack.ts` builds the block: a `RoundedBoxFlat` of the card's outline at unit depth, the seam texture on its sides and plain paper on its ends, casting a shadow.
- `shoeStackBody.ts` gives its matrix for a count of cards behind the front one: the front card's pose, sheared along the floor, scaled to the count.
- `TablePlayer` renders it beside the card layer and sizes it from `timeline.displayed()` in the frame callback.
- Tests: the block starts at the front card's face, its depth is a card per card behind the front, its lower edge rises along the floor, and a full shoe stays inside the dealer's edge, clear of the rack, and clear of first base split three ways, doubled and insured, and of an eight-card dealer hand. Every frame of a seven-seat deal, drawn with its jitter, stays out of the felt, out of the shoe while the card leans, and off the shoe's footprint once it lies down.
- Verify: `pnpm verify` passes. In `pnpm dev`, a fresh six-deck shoe stands at the dealer's left, deals come out of its mouth, and it shortens from the back as rounds play. In `/?replay`, a reconnect lands the stack at the same length.

### Commit 3: The cut card

- `shoeCounts(view)` gives the block's count and the cut card's place from the rules, and a thin yellow card a hair longer than the cards stands at that seam, sticking up out of the stack, shown while the displayed view's `cutCardReached` is false and the shoe holds the cards behind it. A table before its first shuffle holds none.
- Tests: the counts for a full shoe at each penetration, the cut card at the front, once it's reached, one card left, before the first shuffle and before the first view; the block's and the cut card's depths to well under a card; how far it sticks up; and its ends standing past the cards'.
- Verify: `pnpm verify` passes. In `/?replay`, a scenario's cut card sits a quarter of the way from the back of a 0.75-penetration shoe and goes when `cutCardReached` lands.

## Out of scope

- A shoe case or a wedge.
- A shuffle animation. A new shoe appears at full length.
- What happens to the cut card once it comes out.
- A discard pile that grows.
