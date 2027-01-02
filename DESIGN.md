---
version: alpha
name: Gambaly
description: Browser blackjack and roulette tables with a flat, near-black tote board under it.
colors:
  primary: "{colors.accent}"
  surface: "#111111"
  surface-raised: "#1c1c1c"
  line: "#2b2b2b"
  edge: "#6f6a61"
  text: "#dcd8d0"
  text-muted: "#a09c94"
  accent: "#dcb35c"
  accent-text: "#1a1408"
  hint: "#93c08c"
  error: "#e58a72"
  scrim: "rgba(8,8,8,0.62)"
  key-hit: "#6b5622"
  key-hit-lip: "#43350f"
  key-hit-text: "#f7e3b0"
  key-stand: "#7a382c"
  key-stand-lip: "#4c1f17"
  key-stand-text: "#f9d5ca"
  key-double: "#344a88"
  key-double-lip: "#1e2c57"
  key-double-text: "#d6e0fa"
  key-split: "#6b3c68"
  key-split-lip: "#442442"
  key-split-text: "#f3d6ef"
  key-main: "#7d5e22"
  key-main-lip: "#4e390f"
  key-main-text: "#fff1d6"
  key-side: "#3b3b3b"
  key-side-lip: "#272727"
  key-side-text: "#dcd8d0"
  key-hit-off: "#372e18"
  key-hit-off-lip: "#262010"
  key-hit-off-text: "#847a60"
  key-stand-off: "#3d211c"
  key-stand-off-lip: "#2a1714"
  key-stand-off-text: "#85736e"
  key-double-off: "#202943"
  key-double-off-lip: "#161c2e"
  key-double-off-text: "#747886"
  key-split-off: "#372336"
  key-split-off-lip: "#261926"
  key-split-off-text: "#827480"
  key-main-off: "#3e3118"
  key-main-off-lip: "#2b2210"
  key-main-off-text: "#888174"
  key-side-off: "#232323"
  key-side-off-lip: "#1a1a1a"
  key-side-off-text: "#767470"
  loss: "{colors.key-stand}"
  loss-text: "{colors.key-stand-text}"
  chip-1: "#c9c4b8"
  chip-5: "#a5341a"
  chip-10: "#24457f"
  chip-25: "#1d6a3d"
  chip-50: "#d9691c"
  chip-100: "#232323"
  chip-500: "#70409a"
  chip-1k: "#d9b224"
  chip-5k: "#7a5130"
  chip-10k: "#6b6b69"
  chip-badge: "#ddd7ca"
  chip-ink: "#1b1917"
typography:
  action:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 44px
    fontWeight: 900
    lineHeight: 44px
  action-phone:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 28px
    fontWeight: 900
    lineHeight: 28px
  state:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 28px
    fontWeight: 900
    lineHeight: 28px
  side:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 24px
    fontWeight: 900
    lineHeight: 24px
  side-phone:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 22px
    fontWeight: 900
    lineHeight: 22px
  key-hint:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 18px
    fontWeight: 900
    lineHeight: 18px
  total-yours:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 48px
    fontWeight: 900
    lineHeight: 48px
  total-dealer:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 38px
    fontWeight: 900
    lineHeight: 38px
  total-other:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 26px
    fontWeight: 900
    lineHeight: 26px
  amount:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 21px
    fontWeight: 900
    lineHeight: 21px
  amount-other:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 18px
    fontWeight: 900
    lineHeight: 18px
  spot:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 15px
    fontWeight: 900
    lineHeight: 15px
  spot-phone:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 13px
    fontWeight: 900
    lineHeight: 13px
  title:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 36px
    fontWeight: 900
    lineHeight: 36px
  title-phone:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 32px
    fontWeight: 900
    lineHeight: 32px
  tab:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 28px
    fontWeight: 900
    lineHeight: 28px
  tab-phone:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 24px
    fontWeight: 900
    lineHeight: 24px
  heading:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 20px
    fontWeight: 900
    lineHeight: 24px
  chart:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 17px
    fontWeight: 900
    lineHeight: 17px
  body:
    fontFamily: Sofia Sans Semi Condensed
    fontSize: 17px
    fontWeight: 500
    lineHeight: 22px
  body-large:
    fontFamily: Sofia Sans Semi Condensed
    fontSize: 18px
    fontWeight: 500
    lineHeight: 26px
  help:
    fontFamily: Sofia Sans Semi Condensed
    fontSize: 16px
    fontWeight: 500
    lineHeight: 20px
rounded:
  control: 4px
  panel: 0px
  chip: 30px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 48px
components:
  key-hit:
    backgroundColor: "{colors.key-hit}"
    textColor: "{colors.key-hit-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-hit-disabled:
    backgroundColor: "{colors.key-hit-off}"
    textColor: "{colors.key-hit-off-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-stand:
    backgroundColor: "{colors.key-stand}"
    textColor: "{colors.key-stand-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-stand-disabled:
    backgroundColor: "{colors.key-stand-off}"
    textColor: "{colors.key-stand-off-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-double:
    backgroundColor: "{colors.key-double}"
    textColor: "{colors.key-double-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-double-disabled:
    backgroundColor: "{colors.key-double-off}"
    textColor: "{colors.key-double-off-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-split:
    backgroundColor: "{colors.key-split}"
    textColor: "{colors.key-split-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-split-disabled:
    backgroundColor: "{colors.key-split-off}"
    textColor: "{colors.key-split-off-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-main:
    backgroundColor: "{colors.key-main}"
    textColor: "{colors.key-main-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-main-disabled:
    backgroundColor: "{colors.key-main-off}"
    textColor: "{colors.key-main-off-text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: 60px
  key-side:
    backgroundColor: "{colors.key-side}"
    textColor: "{colors.key-side-text}"
    typography: "{typography.side}"
    rounded: "{rounded.control}"
    height: 60px
  key-side-disabled:
    backgroundColor: "{colors.key-side-off}"
    textColor: "{colors.key-side-off-text}"
    typography: "{typography.side}"
    rounded: "{rounded.control}"
    height: 60px
  bar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.state}"
    rounded: "{rounded.panel}"
    padding: "{spacing.sm}"
  corner:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.state}"
    rounded: "{rounded.panel}"
    height: 48px
  sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.panel}"
    padding: "{spacing.lg}"
  field:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text}"
    typography: "{typography.state}"
    rounded: "{rounded.control}"
    height: 48px
  badge-yours:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.total-yours}"
    rounded: "{rounded.panel}"
  badge-dealer:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.total-dealer}"
    rounded: "{rounded.panel}"
  badge-other:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.total-other}"
    rounded: "{rounded.panel}"
  badge-live:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-text}"
    rounded: "{rounded.panel}"
  badge-loss:
    backgroundColor: "{colors.loss}"
    textColor: "{colors.loss-text}"
    rounded: "{rounded.panel}"
  amount-yours:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.amount}"
    rounded: "{rounded.panel}"
  amount-other:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.amount-other}"
    rounded: "{rounded.panel}"
  name:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.amount-other}"
    rounded: "{rounded.panel}"
  chip:
    backgroundColor: "{colors.chip-badge}"
    textColor: "{colors.chip-ink}"
    rounded: "{rounded.chip}"
    size: 60px
---

# Gambaly's design

This is the UI's look. `app/styles/globals.css` has its values as tokens, and `app/styles/AGENTS.md` says how they're used, so a change to a value goes in both. The mockups it came from are private, so this file has to stand alone: ask the owner about anything it doesn't settle.

## Overview

The table is the show: real felt, chips and cards, lit from above. The interface is a tote board under it, near-black and flat, with huge condensed capitals and a few deep colors. It has to be quiet enough to look at for an hour.

- **Quiet.** Big areas are dark and words are bone, never white. Nothing in the interface is as bright as a card.
- **Pressable.** Playing is done on keys with a solid lip. Anything that only tells you something is flat. Components says which controls are icons or text instead.
- **Full.** Text is as large as its space allows, and the bar runs edge to edge.
- **Still.** Things keep their places as the round moves on. A key you can't use dims where it stands.

## Colors

- `surface` is the only ground: the bar, the top corner, sheets, panels and badges. `surface-raised` is the inside of a text field.
- `accent` is brass and means live or won. It's for the hand being played, your countdown, a win and a chip's count. It's only a color on a sheet's headings and under its selected tab.
- Each action has a hue of its own: Hit is ochre, Stand brick, Double navy, Split plum. The strategy chart's cells use the same four, and `key-side` for surrender, as its key does.
- `key-main` is for the one key that commits you, such as Bet, Take, Sit or Pay back. `key-side` is for every other key. A screen has one `key-main`, except for the labels in the lobby, whose keys each belong to a table of their own.
- `loss` is Stand's brick. It's for a bust and a lost amount, never for a warning.
- `error` is a lighter brick, for text on `surface` and `surface-raised` when something is wrong: a form's error and Reconnecting. It's for what you owe in the corner too. It's never a fill.
- `hint` is the only green outside the chips and roulette's recent numbers and spin history. It rings basic strategy's play, on its key and on its chart cell.
- An `-off` color is its key's color mixed at 42% over `surface`, the lip too, and the text at 50%. Its text is under 4.5:1 on purpose, since the key is disabled.
- `edge` is a field's border, and the countdown while the table waits for someone else, which drains over `surface`, since `line` is too close to it. `line` only decorates.
- The `chip-*` bodies are a shade quieter than the chips on the table, and are for chips drawn in the bar. The one exception is roulette's recent numbers and spin history, which use `chip-5`, `chip-100` and `chip-25` as the wheel's red, black and green, since players read them by their colors.

## Typography

Everything short is Sofia Sans Extra Condensed at 900, in capitals: keys, totals, amounts, titles and tabs. Every full sentence is Sofia Sans Semi Condensed at 500, in sentence case. A sentence is never in capitals. Facts listed under a name, as in a lobby row, are in the sentences' face and case too, since capitals next to capitals run together. The one exception is the count of rounds on a name plate, in capitals. Numbers are tabular, so an amount doesn't shift as it changes. A chip of 1,000 or more says 1K, 5K or 10K.

Both faces are on Google Fonts under the Open Font License. Under 856px, actions use `action-phone`, side keys are 22px, a sheet's title is 32px and its tabs are 24px. Above the bar on a wider window, side keys are 24px.

## Layout

Use `sm` inside a group and `md` between groups. Nothing you tap is under 44px. The one exception is roulette's printed layout, whose spots are as large as the screen lets them be. The numbers a finger is on light before it lifts, sliding changes them, and sliding off the print calls it off. The light is faint, so the numbers stay readable, with a `text` line round what you're aiming at. The line is 2px, or 3px where it's the keyboard's focus, and it goes round the numbers a bet covers, or round an outside bet's own box while its numbers light. A ring of the same line marks where the chip will stand, a little wider than the chip, so it still shows round one that's already there. A key's height includes its lip, so a 60px key has a 54px face.

### The bar

| Window        | Keys                             | State and side actions                 |
| ------------- | -------------------------------- | -------------------------------------- |
| 1440px and up | 60px high, 824px in all          | In the bar, left and right of the keys |
| 856 to 1439px | The same, centered in the bar    | On the table just above it             |
| Under 856px   | 56px high, 8px in from each side | On the table just above it             |

- From 1440px the bar is three columns, `minmax(0, 1fr) 824px minmax(0, 1fr)`, with a `md` gap and `md` at the sides. That leaves 276px a side, which is two 134px side keys and their gap.
- Everything at a side of the screen clears a phone's notch and rounded corners. On its side, a phone can be wide enough for this layout with less than 824px between them, so the keys and chips narrow to fit.
- The keys are centered under your cards: four equal ones on your turn, and two halves otherwise. Each half is as wide as two keys, so nothing moves as the round goes on. Betting under 856px is the exception, where the chips need more than half.
- What the round is waiting for is at the left. It wraps to a second line beside Sit out.
- Side actions are at the right. The first place is Surrender or Clear, an icon that keeps the place a key's width, and the second is always Leave, since Leave comes up as a surrendered hand settles and a double tap would land on it. Leave shows only when you can use it.
- Above the bar, side actions are 44px high and start at the left. When it isn't your move, a plain 36px plate there says what the round is waiting for, or asks insurance's question. On your turn and while you build a bet there's no plate, since the keys say it. The one exception is sitting out: that plate goes at the right end, where Sit out was, so nothing else moves. Roulette keeps its plate while you bet, since its keys don't say what a bet pays or what you have down in all.
- A refused action's reason, such as "Not enough credits for that.", shows in `error`: in place of what the round is waiting for from 1440px, and under that on a plate just above the side actions.

### What goes in it

| When                              | Left half                                  | Right half                                    |
| --------------------------------- | ------------------------------------------ | --------------------------------------------- |
| Betting                           | The chips                                  | Bet                                           |
| Your bet is placed                | Withdraw, a `key-side`                     | YOUR BET and the amount, flat                 |
| Insurance or even money           | Take, a `key-main`                         | Decline, a `key-side`                         |
| Out of chips                      | Take marker, across both                   |                                               |
| Out of chips, as a guest          | What an account does, in a sentence        | Take marker, a `key-side`, and Create account |
| The connection has stopped        | Why, in a sentence                         | One `key-main` that tries again               |
| No table has the link's code      | Why, in a sentence                         | Lobby                                         |
| Your credits are at another table | Which one, in a sentence                   | Go there                                      |
| No seat                           | Nothing, or why you can't sit, across both |                                               |

- **Lobby.** The way back to the lobby is at the bar's left end, a chevron and LOBBY in `state` with no key face, as tall as the keys. It's there while you have an account and no seat, once the connection has stopped, or once the screen says it's connecting. The exception is a table that doesn't exist, where the `key-main` is Lobby. Before the bar has anything else to hold, while the table loads or when it can't be drawn, it's there at its usual height with only Lobby in it. Leave isn't, so there Lobby shows in a seat too, once the table has failed or has been loading for 20 seconds, and it leaves the seat on the way. Leave keeps you at the table. It dims while you can't go. From 1440px what the bar says comes after it. Under that the keys give it room, and under 856px a notice's title is at the right end of its line, level with the keys' right edge, over the sentence and the keys. With no title the sentence and the keys are beside it, except two keys that don't fit there, which go under it.
- **No seat.** The bar is as high as while you bet, so nothing moves as you sit or leave. It says only why you can't sit: your last hand isn't over or your credits are on their way. With every seat taken it says nothing, since the seats show it.
- **Placed bet.** Withdraw is never where Bet was, or a double tap on Bet would take the bet back.
- **Chips.** Five 60px chips stand between two chevrons, 8px apart. A chevron is drawn 30px wide, and its tap area runs 7px past each side into the gaps, which makes 44px.
- **Chips under 856px.** Every value is in one row of 50px chips that swipes, with no chevrons and part of the next chip showing. Bet is 116px wide beside it.
- **Sit out.** It's a 134px side key at the left, right of what the round is waiting for and away from Clear and Leave. Above the bar it's at the right end of the row.
- **Bankruptcy.** It's offered only without a seat. It's a `key-side` in the first side place, and in the bar before the other keys under 856px. Play as a guest goes in the same places when you're signed out, with Sign in as the `key-main`. A guest's sheet also says what saving the account does, with a link to it under the keys.
- **Create account.** It's a guest's `key-main` while they're out of chips, and Take marker is then a `key-side` before it, after Bankruptcy under 856px. The sentence says only what an account does. From 856px the two share the right half, so their words are `action-phone`.
- **Offers and notices under 856px.** The bar grows: the state if it has one, then the sentence, then the keys under them. Out of chips has no state, and a saved player's keys are in one row with Lobby, two of them at `side`'s size. A guest's keys go under Lobby, and so do a saved player's two under 360px. A lost seat says why there, over roulette's Join, unless you're out of chips or your credits are at another table.

### Roulette's bar

| Part               | 1440px and up                             | Under 1440px                                                       |
| ------------------ | ----------------------------------------- | ------------------------------------------------------------------ |
| Chips, Spin        | The 824px of keys                         | In the bar. Under 856px the chips swipe beside a 116px Spin        |
| Undo, Clear, Leave | At the far right, Leave 104px             | On the table above the bar, at the left                            |
| Join               | The 824px of keys, while you have no seat | The bar, right of Lobby                                            |
| Repeat             | Left of the keys, 104px                   | At the right end of that row                                       |
| What it says       | At the far left                           | After Leave, or on a line of its own over Undo on an upright phone |

- Undo and Clear are icons. Every one of these keeps its place and dims while it's off. The words change as you aim, so nothing else is placed by how long they are, and the bar keeps its height.
- Every chip the table takes is in one row, 54px or 50px under 856px, in your seat's color with the value on the badge. The color is mixed 75% over `surface`, which quiets it for the bar and stays well clear of one you can't afford. The picked one has a 4px `accent` line under it. One you can't afford is at 40%, and it's never swapped for a smaller one.
- It says the first of these that holds: why your chips weren't taken, that there are no more bets, how the spin ended until 4 seconds after the ball lands or you go to the layout, that the connection has stopped, what the spot you're aiming at pays, that others are still betting, your bet in all, or how the last spin ended. With none of those it isn't there, and nothing else moves for it. A spin that nets nothing says NET 0 after the number, since a bare 0 there reads as part of it. A reason a chip can't go down or wasn't taken is in `error`. Under 856px it's a sentence in `help`, not caps. On an upright phone at least 700px high it breaks into two lines, which stops it short of the first 2:1. A shorter phone keeps it in one line, over the 2:1 boxes, so that it's clear of 19 to 36.
- Join takes the first empty seat, since a seat is only a color here. With no seat, Undo, Clear, Leave and Repeat aren't shown, and it says only that there are no more bets and how the spin ended. With every seat taken Join is off. While your credits are on their way, that's in the left half of Join's place, and Join is in the right half, off. A lost seat's reason takes that half from 856px, and goes above Join under that.
- Leave gives back the chips on the layout, and is off from no more bets until the ball lands.
- The line on the bar's top edge counts down the betting time as blackjack's does. It's `accent` until you press Spin and `edge` after that or while you've no seat. A window someone opens while the wheel still turns starts to drain once it stops. From 1440px the last seconds are at `state`'s size and stand over the line, on the table.
- Lobby, a marker, bankruptcy, a lost seat and credits at another table look as they do in blackjack's bar.

### The rest of the screen

- The menu and then the wordmark are at the top left, straight on the scene. Any debt, your credits and Stats are in the top right corner, 48px high and flush with both edges, with 12px between them and at each side. The strategy chart hangs from it, and the menu's list from its icon.
- The menu is one short list, with no headings and no lines between its rows. At blackjack it's Basic strategy, Rules, Invite, Account and Settings, and at roulette Rules, Invite, Account and Settings, with Players and Spin history first on a window that doesn't show them itself. Shortcuts and About are tabs behind Rules. Invite is there only at a lobby's tables, and the lobby's menu has only Account. With no account Invite and Account are left out, so the lobby has no menu. Settings is last and always there, and the lobby has none.
- A menu row is for something you rarely need and that isn't about what's on screen. Anything else goes where you'd use it.
- The save prompt hangs from the corner too, 360px wide, or across the full width under 856px. It shows a guest with 1,500 credits or more after any debt, between rounds with no bet of theirs out, and names the balance. What else hangs from the top goes below it and shrinks to stay above the bar: the chart, or roulette's recent numbers and lists. At roulette it waits until the spin leaves the screen, and on an upright phone it covers the zeros' end of the layout until it's dismissed. A window under 480px high never has it there.
- **The lobby.** The menu and the wordmark are where a table has them, with nothing in the top right corner but Reconnecting and your credits, which are 48px high with 12px at each side and aren't there while a table has them, and the lobby's board is on `surface` along the bottom edge, as a table's bar is, with the 3D lobby behind. The board's contents are 824px wide and centered, or fill the width under 856px. From the top they are why you're here and not where you asked to go, where your credits are with Go back as a `key-main`, then the lobby's panel. Each part shows only when it has something to say. Everything about the lobby is in the panel. Folded, it's one line 48px high, and all of it is one button: LOBBY in 28px capitals, how many people are here in `text-muted`, and a chevron at the right. It starts folded, or open when the lobby can't be drawn. Open, the line is at the top with its chevron turned down and the people's names after their number, on two lines at most. Under 856px, names that don't fit on one line beside the number start on a line of their own under it, at its left edge. Under it are the tables, then two rows, Invite friends and Other lobbies, side by side, or stacked under 856px on a window at least 480px high, with 2px of `line` over each. Invite friends has the lobby's code in `side` capitals and a copy icon. It copies the link at once, says Link copied in place of the code for 2 seconds, and opens the Invite sheet only when the browser won't copy. Other lobbies has a chevron and opens that sheet. With no account neither row is there. The tables are in two columns, or one under 856px, with 2px of `line` over each. A row has the game in 28px capitals, with a number from a game's second table on. The rest is `body`. First are the minimum bet and the free seats, in the label's words and weight, then what the table is doing, all in `text-muted`. Then come the names of who's seated in `text-muted`, each on one line with their bet after it in `text`. A row's words start at its top, so the games line up side by side, and its key is centered. A full table's name is `text-muted`. The 44px key is a `key-side`: Join, Watch at a full table, or Go back at yours. A table that's closing says Closing in its place. Only the tables scroll, with the scroll bar in the panel's margin. The open panel can cover the scene, which doesn't move for it. When the lobby can't be reached, why goes in place of all but the way back to your credits, as it does in a table's bar, and the way back is under it, with Go back as a `key-side`. A lobby's table can't open before you're in the lobby, so until then a sentence says that in place of Go back. A lobby you asked for that's full or gone never sends you to another. With no lobby to stay in, the board says which it is, with Join any lobby as the `key-main`, for any with room, and Other lobbies as a `key-side`. With credits elsewhere, Go back is the `key-main` and those two are both `key-side`, all three in type of one size. If you were in a lobby you're still there, and the first line says why, its reason in `error`.
- **The 3D lobby.** A dark room with no walls and no ceiling. Past the floor it's black. Nothing stands in it but the tables, up to four in two rows, close together and with no gap in the middle. A black rectangular lamp as large as a bay hangs over each one, its tubes up inside it, so what shows is a warm glow on its lining and a thin frosted edge. The lamps are the only light, and nothing else glows but the line under the rail of the table you point at, which is the accent gold. It's a cue and not a light, so it stays as bright however bright the lamps are. Each table stands on a bay of slate wool with a thin line carved in as a border. A walkway of the same wool in black joins the bays, with the card backs' crossed lines woven in a quiet gold, so the floor reads as one plan. Strips of brushed brass edge both, flush with the floor, and are never the brightest thing on it. Around that are large near-black tiles of cool stone, each a slightly different shade, with thin black joints. The brass mirrors the lamps wide and soft in its own color, and the tiles faintly and sharply. Both move as you do. No furniture, moulding or signs. The tables are the first thing you see. The lamps are about twice as bright in the lobby as at a seat and dim as you come to a table, so its felt stays the brightest large thing on the screen. A table outside the lobby has the same room with one bay and one lamp. The room is modelled in `aceface-assets`. The wordmark is as it is at a table, and no lamp is ever behind it.
- **A table's label.** While the panel is folded and the camera is still, each table in the 3D lobby has a label on `surface`, square and with no shadow, with a small notch toward its table. A 1px line of `edge` goes round both, or the notch is lost against the dark floor. It has the game in `state` capitals, with its number as in the list, then in `text-muted` the minimum bet and the free seats, their count in `text` at 700, then the row's key at 44px. Join and Go back are `key-main` and Watch is a `key-side`. A table that's closing says Closing in its place. It has two shapes. The wide one has the key at the right, and an upright phone has the tall one, with the key under the words. A label stands centered over its table, clear of its felt. Where it would cover another table or a stool there, it stands 16px off the table's right end, its notch at half the table's height, so there's floor between it and the table behind. An upright screen has no room for that, so when more of them fit in a column 8px from the right edge, each at its own table's height, they go there, as in a public lobby. Labels never touch, cover a table or a stool, or point at another table. The nearer table's keeps its place and the other goes up. One with no room isn't shown, and its table is in the list. A phone has room for two.
- Connecting, loading and a table that failed to load are flat bands across the screen.
- Reconnecting is a 36px plate that hangs from the corner, in `error`. The keys go to their waiting state and stay where they are.
- An empty box has a 44px Sit key in it, a `key-main`. With no seat the view starts at the empty box nearest the middle, picked as you arrive and as you leave a seat, so a phone always starts with one on screen while there's a seat.
- A dialog is a sheet that comes up from the bottom edge over the bar, with `scrim` behind it. Its contents line up with the 824px of keys, or fill the width under 856px.

## Elevation & Depth

There are no drop shadows, glows or gradients in the HUD. The lamp over the table makes the only shadows. A key's depth is its lip, a solid 6px border in the `-lip` color. A sheet's edge is a 4px `line` along its top.

## Shapes

Keys and fields have 4px corners. Everything else is square, and chips are round because chips are.

## Motion

- A key goes down at once, with no easing: the lip goes from 6px to 1px and the key moves down 5px, so its foot stays put.
- The countdown is a 4px line along the top of the bar that drains evenly, and the last five seconds show as a number on its right end, between the side actions above it and the keys below, so it never covers either. With reduced motion the line stays full and the number shows the whole time.
- Roulette's view switch follows the table as the camera moves. Nothing else in the interface moves by itself.

## Voice & Content Strategy

- Say Gambaly. The currency is credits: the coin beside a balance, and the word in a sentence.
- Add a sentence only for what the player can't see or would regret missing, such as why a key is off or what they'd lose. Keep it to one short sentence, two at most.
- Speak to the player as you, and say what to do next.
- A key says what it does, such as BET 150, TAKE 75 or PAY BACK. Never OK or Submit.
- No exclamation marks, no emoji, and no cheering at a win or a loss.

## Components

### Key, icon or text

- A key is for playing, such as betting, acting on a hand, sitting down or joining, and for the one main thing to do in a sheet or a notice, such as Create account, Copy link or Go there. A screen has as few as it can.
- Taking something back or tidying up, such as Undo, Clear, Refresh or Copy, is a bare icon with a name for screen readers. Use one only where its shape is well known.
- Going somewhere, such as Lobby or Other lobbies, is plain text with a chevron.
- Controls with one purpose go in one place. Before adding a button, look for the one that already does its job, or a panel it belongs in.
- Never show two ways out at once. Lobby is there only once you've left your seat, when the connection has stopped or takes too long, or in a seat at a table that can't be drawn, which has no Leave.
- A label is the fewest words that work: Lobby, not Back to lobby.
- Don't explain the screen with text. If how to do something isn't clear from the controls, fix the controls.

### Each part

- **Key.** A flat face, a lip, a label, and the keyboard letter at the right edge on a wide screen with a mouse. Hover is 14% brighter. A hint is a 3px `hint` ring 2px outside the key. Focus on a key is a 3px `text` ring just inside its face, so both show at once. A key the rules don't allow is dimmed and struck through. One you're only waiting for, or with nothing to act on, is dimmed and not struck through.
- **Controls that aren't keys.** All of them have at least a 44px tap area, and their focus is a 3px `text` ring 2px outside, or just inside for the ones flush with the screen's edge.
  - The menu, Stats, the chevrons and close are plain strokes in `text`. Stats is a bar chart after your credits.
  - Undo, an arrow turning back, and Clear, an X, are the same strokes in the bar, at 40% while they're off. Above the bar they're on `surface`, 44px square. There's no room on them for a letter, so only the Shortcuts list has roulette's. Blackjack's Clear has no key.
  - Lobby is a chevron and a word in `text`, on `surface`.
  - Roulette's plate is a button while it opens your bets. Its tap area is taller than it is, and on an upright phone under about 700px high it takes the foot of 19 to 36, never of Undo.
  - A chip in the bar is the chip itself.
  - A tab is a word in `text-muted`. The selected one is `text` with a 4px `accent` line under it.
  - A row that's one button, such as Invite friends, is 56px high, with its words in `body` at the left and what it has at the right.
  - A menu item is a full-width 48px row with a 24px word in `text`.
  - Your debt is its amount alone, in `error` at `side-phone`'s size, before your credits in the corner with 2px of `line` between them. It opens the sheet that pays it back.
- **Chip.** A value you pick from is always a chip, never a tile. The value is in `chip-ink` on a `chip-badge` disc at the chip's center, and the body color is the ring around it. How many are in the bet shows in an `accent` square at its top right.
- **Badge.** A hand's total, over its cards. Its size says whose it is and never changes: yours is 48px and the dealer's 38px, both with a 2px `text` outline, and everyone else's is 26px with none. Only its color changes. The hand being played is `accent`, outline included. When the dealer busts, their badge says BUST, dark with its usual outline.
- **Amount.** A plate beside each hand's chips with its bet, 21px for yours and 18px for everyone else's, with no outline. Once the hand settles it shows what the hand came to, with a plus or minus.
- **Name.** A flat plate on the near edge of a taken seat's purse, in capitals, the same as everyone else's amount and the same size for every seat, yours included. Under it is how many rounds of the game a player with an account has played, once they have any, as in 312 ROUNDS, at `spot`'s size in `text-muted`. It shows with or without a hand in the round. Badges, amounts and Sit keys go over it. While the middle of a seat's betting box is on screen, its name is held `sm` from the screen's edge even when the purse is past it. It stops at any cards or bet tag it can't clear by moving up or down by `sm`, and the edge cuts it off, since there it would cover a card or read as another hand's. Yours is always held at the sides, and with the box off screen anyone else's goes with it.
- **Results.** The word goes before the total in the badge, except where it says it all. The words and the plus or minus say it too, so color is never the only sign. On hands from a split the word goes over the total, since side by side they'd cover each other.

  | Result     | Badge                              | Amount   |
  | ---------- | ---------------------------------- | -------- |
  | Win        | WIN 20, `accent` if it's yours     | `accent` |
  | Blackjack  | BLACKJACK, `accent` if it's yours  | `accent` |
  | Push       | PUSH 19, dark                      | 0, dark  |
  | Lose       | LOSE 16, dark                      | `loss`   |
  | Bust       | BUST, `loss`                       | `loss`   |
  | Even money | EVEN MONEY, `accent` if it's yours | `accent` |
  | Surrender  | SURRENDERED 16, dark               | `loss`   |

- **Player's chip.** Roulette's chips have no value on them. Each player's are a solid face in their seat's color, one to a spot however much is on it, at two thirds of a chip's size. Yours is in the middle and on top, and everyone else's is at its seat's own side of the spot. The seats are cyan `#00ffff`, pink `#ff4d99`, lemon `#e6ff00`, violet `#8066ff`, peach `#ffccb3`, olive `#999900`, teal `#00b3b3` and plum `#4d3366`, picked to stay apart from each other, the felt and its print. Pink and teal are hard to tell apart with protanopia and deuteranopia. Plum has an `edge` outline in the bar.
- **Spot's amount.** What you have on a spot, over your chip at `spot`'s size, or `spot-phone`'s under 856px and for a win at any width, since wins next to each other are too wide for `spot`. It's `chip-ink` on a round `chip-badge` plate with a 2px edge in your seat's color. From 1,000 it's shortened and rounded down, as in 1.2K. A winning one says what it won on `accent`. Nobody else's chips have one.
- **Recent numbers.** Where roulette's ball has landed, in one column under the wordmark and flush with the left edge, newest at the top. A cell is 36px wide and 28px high, with the number in `text` at `side-phone`'s size on `chip-5` for red, `chip-100` for black and `chip-25` for 0 and 00. The last ten show, or eight under 856px, and nothing before the first spin. A screen too short for those, such as any phone on its side, shows as many whole ones as fit above the bar and its side keys. The column clears the printed layout, and the wheel's numbers while the camera is on them, except in a squarish window, where the layout reaches the left edge. There it isn't shown, since it would take presses from the bets under it, and the menu still opens the history. That's a window at least as wide as it's high, up to 6:5, or up to 7:4 under 480px high. All of it is one button that opens the spin history, at least 44px each way.
- **View switch.** Roulette's button that takes the camera to the wheel, or back to the layout. It's only a chevron and a word in `text`, in `side` capitals, floating over the table and facing the player, with nothing behind it. A chevron left and WHEEL show while the layout is in view, or a chevron up on an upright screen, where the wheel is at the top. TABLE and a chevron right show while the wheel is. Its tap area is 44px high, with the focus ring just inside. V does the same, and only the Shortcuts list says so.
  - **Its place.** Each word has one place over bare felt, and stays over it as the camera moves. WHEEL is in the empty corner beside the zeros and the dozens, or above the zeros on a landscape window under 3:2 or under 480px high, where that corner is too narrow. TABLE is behind the wheel. In the views the camera starts from, neither covers a bet or the wheel's numbers. When its place is off the screen or under the bar, the recent numbers or the lists' space, it's held at the nearest edge, where it can be over a bet once you've turned or zoomed the table.
  - **What it does.** It works while you bet, during a spin and with no seat, and changes nothing you have down. A new spin always goes to the wheel. The camera leaves it 4 seconds after the ball lands, unless you've gone to the layout. A wheel you go to between spins stays until you switch back or the next spin ends. With reduced motion the camera goes there at once, and only when you ask.
- **Spin history.** The table's last 100 numbers, from before you arrived too, in a sheet that the recent numbers open, or the menu's Spin history row on a squarish window, which has none. There's neither before the first spin, and no key for it. It's a board with a 36px row for each spin, newest at the top, and 1px of `line` under each. Red is at the left, black at the right and 0 and 00 in a lane half as wide between them, each number in a cell that fills its lane in the recent numbers' colors. The order has to read from that alone, so there's no caption or label for it. The board is at most 360px wide and ten and a half rows high, so the cut through the eleventh says there are more, and only it scrolls. An upright phone too short for that shows fewer, with the last cut the same way. Beside it, or under it on an upright phone, are how many spins they are, how often red, black, Number 0 and Number 00 came up, and the numbers that came up most and least often. When some never did, the last row is Never, in place of Least often. Numbers that tie are all named up to six, and more than that are counted, as in 28 numbers. It has only results, nothing of bets or winnings, and says that past spins don't change the next one. A number shows once its ball has landed.
- **Stats.** How you've done, in a sheet the corner's Stats icon opens in both games. All time is first, once your wallet is known: your net worth and its peak, then your rounds of this game, their net and your biggest win in it. Under it a guest is told that these are only in this browser and that an account keeps them. The rest is at this table since you opened it, so the titles of what's yours there say this visit. Blackjack has your hands, your bets, your basic strategy and the table's rounds, with yours left out while you have no seat and none to show. Roulette has only your spins, at 0 before the first. A spin counts once its ball has landed. Only the facts scroll, so the title stays put.
- **Players.** Who's seated at roulette, in seat order: a dot in the seat's color, then the name in `side-phone` capitals, or You, and at the right how many spins a player with an account has played, once they have any, in `text-muted`. Over them is a small SPINS at `spot`'s size, except in the corner on a window under 621px high. From 856px it hangs from the corner, in rows 28px apart. Under that, and on a screen under 480px high, it's a sheet the menu's Players row opens. On a window under 600px high it gives its place to your bets while they're beside the wheel. A table that names nobody has neither.
- **Your bets.** What you have down at roulette, 232px wide at the right edge under the player list. YOUR BETS in `text-muted` and the total in `text` stay put at the top, and only the rows scroll. A row has the bet's name and its amount in `side-phone` capitals, a single number as NUMBER 5 so it doesn't read as an amount, with what it pays under the name in `text-muted`. The largest amount is first. It only reads, so no row takes a bet back. Once the ball lands the winning rows go first, each with what it won on `accent` under its amount, and the losing ones are all `text-muted`. That stays for 10 seconds after the ball lands, or until the next bets open or you place a chip if that's sooner, and with nothing down the list isn't there. It shows from 1280px wide on a window at least 600px high and at least 8:5, which leaves room for it right of the print and under eight players, and it stops above the bar and its side actions. Any other window has the same list in a sheet the bar's plate opens while you have bets down and it says YOUR BET or OTHERS BETTING, with a small chevron after the words. Its title is in `text`, as every sheet's is, and its rows scroll down to the screen's edge.
  - **During a spin.** From the moment bets lock until 4 seconds after the ball lands, the list shows by itself on every window. It stays if you look at the layout while the ball rolls, and goes as the ball lands, or at once if it already has. The sheet closes as bets lock and stays closed, and the plate says something else until the spin is over. With reduced motion there's no roll to watch, so none of this happens: the sheet stays as it is and shows how the bets came out. A window at least 3:2, a phone on its side included, has the 232px column at the right of the wheel, clear of the notch. Where the list is beside the layout anyway, names, amounts, winnings and the total grow to `state` for the spin, and a long name wraps. Any other window has it in a panel above the bar and its side actions, as wide as the keys at most and centered. Its rows are one line and 34px high: the name, what it pays `sm` after it in `text-muted`, and the amount at the right edge, with what the bet won on `accent` `sm` to its left, so the amounts stay in one column. A long name wraps. The panel is 160px high at most, which is three and a half bets, so the cut through the last name says there are more. It leaves `md` of table under it, or the plate there would read as one more bet. On a window under 640px high it's 126px at most, two and a half bets, and the gap is `sm`. It takes no focus, dims nothing and has no close button. When a list goes with the keyboard's focus on it, the bar gets the focus. The wheel sits higher on those windows to stay clear of it, whether or not you have a bet down.
- **Roulette's bets.** In the rules, a bet's name is in `text-muted` with what it pays right after it in `text`. What it covers is on the right.
- **Coin and sign.** The coin has the plain G and goes beside a balance, at 30px. The sign is the G with two lines through it and is written before an amount, at 34px or more. An amount takes one or the other. No screen uses the sign yet: an amount on a badge, a key or a plate is a bare number. Both are rendered brass, like the chips, so they're never flattened to one color or redrawn as SVGs. `build-credits.py` in `aceface-assets` renders them. The coin is `credits/coin.webp` in `assets.json`. The sign isn't there until a screen uses it.
- **Sheet.** A title or tabs, then what it asks. It has no description unless there's something to say that the rest doesn't. It ends in one `key-main` and at most one `key-side`, the side one first.
- **Other lobbies.** A sheet with a row for each open lobby but the one you're in, and a 2px `line` between them. A row has the lobby's name in 28px capitals, the one heavy thing in it besides the key. The rest is `body`. Under the name are how many seats are free, how many people are in it and its games, as in Blackjack, 2 roulette, all in `text-muted`. The free seats' count is in `text` at 700 and comes first, so it starts at the same place in every row, since that's what a player picks by. The code is in `text-muted`: from 856px in a column of its own, 24px left of the key, and under that right after the name. A lobby with no name has its code in the name's place. The 44px Join key is a `key-side`, since no one lobby is the main choice. A full lobby says Full in place of its seats, its name is `text-muted` too and its key is off, so the whole row drops back. Only the rows scroll, so the title, Refresh and the code stay on screen. Refresh is an icon right after the title, at 40% while the list loads. The rows' keys line up with Join, and the scroll bar is in the sheet's margin. With no rows it says no other lobbies are open. A row whose lobby filled or closed since the list came says so under the rows, and you stay where you are. Under them is a field for any lobby's code, with Join as the sheet's `key-main`, off until there's a code. On a phone Join stays beside the field, 116px wide, and an error goes under both. It takes no focus as the sheet opens, or a phone's keyboard would cover the list. The last row, Host your own, opens Host a lobby in this sheet's place.
- **Host a lobby.** A sheet with a name, which is optional, and how many tables of each game, from 0 to 4. It opens with the focus on the sheet and not the name, as Other lobbies does, so a phone's keyboard doesn't cover the form. It says under the name that the lobby is listed and open to anyone, and under the last game that up to 4 tables fit, both as help text. A number that would make more is off, and so is Make lobby with none. It says Making… while it's sent and stays on, so a request that fails leaves the focus on it and a phone's keyboard stays closed. A refused name keeps what was typed and says why right under the field, in place of the help. From 856px the left column keeps 16px free at its right. Once it's made the sheet is titled Lobby made and has the code, the link and Go to lobby, or Go to table when it has only one. Neither the code nor the link is selected until it's pressed, so the link shows from its start. Copy link says Copied once it has. A guest gets a line that asks for an account in place of the form, with Create account as its `key-main`, and the form opens by itself once they have one.
- **Choice.** Native radios side by side under a label, each with its word or number in `body` in a row 44px high, and the picked one in `accent`. One that's off is `text-muted`. Host a lobby's table counts are the only ones.
- **Settings.** A sheet the menu's Settings row opens, the same in both games and at every size. It's one list, in rows at least 48px high, each with its label in a column at the left and its control after it. Sound is a switch, with Q after it on a wide screen with a mouse. Effects volume is a slider that fills the row, in `accent` with a 20px square knob, with its number from 0 to 100 at the right. Muting leaves the slider on and its number as it was, and moving it doesn't unmute. Q turns the sound on or off at the table too, and shows nothing there.
- **Strategy chart.** 360px wide, or the full width under 856px. A cell has the move's key and then, in lower case, the one to use if the first isn't allowed.

## Do's and Don'ts

- Do keep a disabled key's shape and place.
- Do put every control on the same center line, measured on the keys' faces and not their lips.
- Don't give an icon, the menu or a tab a key's face, or a way to somewhere else unless it's the main thing to do in a sheet or a notice.
- Don't put chip values in square buttons.
- Don't use `accent` for decoration, or any green but `hint` outside a chip and roulette's recent numbers and spin history.
- Don't round a panel, or float a small card in empty space. A table's label in the lobby is the one exception.
