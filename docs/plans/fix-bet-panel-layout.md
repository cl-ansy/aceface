# Fix plan: a bet panel that holds still

Issue #52.

## Goal

The bet panel holds one width and one height while betting is open, so nothing moves under the pointer as a bet is built or placed, and the slide arrows read as part of the chip row.

Claims are marked **checked** (with what was read), **computed** or **measured** (in `pnpm dev` with headless Firefox). Checks ran on 2026-12-21 against `main` at `7fb84d5`.

## Where things stand

- `BottomBar` gives the controls `sm:w-140 lg:w-180` only when `!placesBet`, so `BetControls` sizes to its contents and `PlacedBet` takes the fixed width (**checked**, `BottomBar.tsx`).
- `BetControls` mounts the "Also in the bet" list only when the bet holds chips outside the five, and the list wraps (`flex-wrap`). The Bet button has `sm:min-w-36` and grows with its label past that (**checked**, `BetControls.tsx`).
- From `sm`, with no chips outside the five, the row is 392 px of chips and arrows, then the clear chip and a 144 px Bet: 608 px, wider than the actions' 560 px, and 634 px with the panel's padding and border on a 640 px screen. Any chip outside the five pushes it past the edge (**computed**).
- The arrows are `neutral` buttons 28 by 44 px, 32 by 56 from `sm` (`SLIDE_BUTTON`), `aria-disabled` at the ends so a slide keeps focus, which `BetControls.test.tsx` holds (**checked**).

## Design

- **One width.** The controls take `sm:w-140 lg:w-180` in every state. Bet is `flex-1 min-w-0` and fills what the chips and the clear chip leave, so its label can't move them. From `sm` to `lg` the chips, the clear chip and the arrows drop to 48 px with `gap-1.5`, which leaves Bet about 156 px; from `lg` they're 56 px and Bet about 256 px (**measured**). Bet is 56 px tall from `sm`, as the actions are, so placing the bet keeps the panel's height. "Bet 123,456.50" fits either.
- **The outside chips go in the title row.** It is always `h-6` and nothing stands to the right of it, so a list there keeps its space when it's empty and moves nothing as it grows. A slot in the controls row that can hold five values leaves Bet under 100 px at `sm` and at 320 px, or needs a third row. The list doesn't wrap, and an extreme bet at 320 px clips at the panel's edge.
- **Below `sm`** the panel stays two rows, the chips and then the clear chip with Bet. With nothing wrapping, `min-h-26` holds `BetControls` and `PlacedBet` at one height.
- **Arrows as chevrons.** A `ghost` button variant, no fill or border, makes each arrow a chevron beside the chips, full chip height and as wide as now, round on hover and focus.

### Commit 1: Hold the bet panel to the actions' width

- `BottomBar.tsx`: the controls take `sm:w-140 lg:w-180` whatever they hold. While you're placing a bet, the title row shows `OutsideChips` on its right.
- `BetControls.tsx`: the row is the arrows and five chips, the clear chip and Bet, at 48 px from `sm` and 56 px from `lg`, with Bet `flex-1 min-w-0` and as tall as the actions. `OutsideChips`, exported, renders the bet's chips the five don't show as `h-6` pills in one row that clips, and nothing when there are none.
- Tests: `OutsideChips` lists the bet's chips outside the five, and renders nothing when there are none.
- Verify: `pnpm verify` passes. In `pnpm dev` at 320, 640 and 1280 px, the chips and Bet keep their places as chips outside the five come and go and as the amount grows, and placing the bet keeps the panel's width.

### Commit 2: Draw the slide arrows as chevrons

- `Button.tsx`: a `ghost` variant, `text-text` with `hover:bg-surface-raised`, no fill or border, in the style guide's `BUTTON_VARIANTS`.
- `BetControls.tsx`: the arrows are `ghost` and `rounded-full`, as wide and tall as now, with a larger chevron, still `aria-disabled` at the ends.
- Verify: `pnpm verify` passes, and the arrows read as chevrons in both themes in `/?styleguide` and at the table.

## Out of scope

- New ways to build a bet, which #53 explores from this panel.
