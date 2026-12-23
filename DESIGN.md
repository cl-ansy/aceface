---
version: alpha
name: Gambaly
description: A browser blackjack table with a flat, near-black tote board under it.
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
  key-side-off: "#232323"
  key-side-off-lip: "#1a1a1a"
  key-side-off-text: "#85817a"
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
  title:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 36px
    fontWeight: 900
    lineHeight: 36px
  tab:
    fontFamily: Sofia Sans Extra Condensed
    fontSize: 28px
    fontWeight: 900
    lineHeight: 28px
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
  key-side:
    backgroundColor: "{colors.key-side}"
    textColor: "{colors.key-side-text}"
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
    typography: "{typography.total-yours}"
    rounded: "{rounded.panel}"
  badge-loss:
    backgroundColor: "{colors.loss}"
    textColor: "{colors.loss-text}"
    typography: "{typography.total-other}"
    rounded: "{rounded.panel}"
  chip:
    backgroundColor: "{colors.chip-badge}"
    textColor: "{colors.chip-ink}"
    rounded: "{rounded.chip}"
    size: 60px
---

# Gambaly's design

This is the look the UI is moving to. The app doesn't have it yet: it still runs the two themes in `app/styles/globals.css`, which AGENTS.md describes. The mockups and the brand kit with the logos, the coin and every component live in claude.ai, and the values above match the kit's.

## Overview

The table is the show: real felt, chips and cards, lit from above. The interface is a tote board under it, near-black and flat, with huge condensed capitals and a few deep colors. It has to be quiet enough to look at for an hour.

- **Quiet.** Big areas are dark and words are bone, never white. Nothing in the interface is as bright as a card.
- **Pressable.** Anything that acts is a key with a solid lip. Anything that only tells you something is flat.
- **Full.** Text is as large as its space allows, and the bar runs edge to edge.
- **Still.** Things keep their places as the round moves on. A key you can't use dims where it stands.

## Colors

- `surface` is the only ground: the bar, the top corner, sheets, panels and badges. `surface-raised` is the inside of a text field.
- `accent` is brass and means live or won. It's for the hand being played, your countdown, a win and a chip's count. A sheet's headings are the one place it's only a color.
- Each action has a hue of its own: Hit is ochre, Stand brick, Double navy, Split plum. The strategy chart's cells use the same four.
- `key-main` is for the one key that commits you, such as Bet, Take, Sit or Pay back. `key-side` is for every other key.
- `loss` is Stand's brick. It's for busts and lost amounts, never for a warning.
- `hint` is the only green. It rings basic strategy's best play, on its key and on its chart cell.
- An `-off` color is its key's color mixed at 42% over `surface`, and the text at 50%. Its text is under 4.5:1 on purpose, since the key is disabled.
- `edge` is a field's border, and the countdown while the table waits for someone else. `line` only decorates.
- The `chip-*` bodies are a shade quieter than the chips on the table, and are for chips drawn in the bar.

## Typography

Everything short is Sofia Sans Extra Condensed at 900, in capitals: keys, totals, amounts, titles and tabs. Every full sentence is Sofia Sans Semi Condensed at 500, in sentence case. A sentence is never in capitals. Numbers are tabular, so an amount doesn't shift as it changes.

Both faces are on Google Fonts under the Open Font License. On a phone, actions use `action-phone`, side keys are 22px, a sheet's title is 32px and its tabs are 24px.

## Layout

- Use `sm` inside a group and `md` between groups.
- On a wide screen the bar is three columns, `1fr 824px 1fr`. The middle one is centered under your cards and holds four equal keys. Betting uses the same columns: the chips are as wide as Hit and Stand, and Bet is as wide as Double and Split. Nothing moves as the round goes on.
- What the round is waiting for is at the left. Side actions are at the right. The first place is Surrender or Clear and the second is always Leave, since Leave comes up as a surrendered hand settles and a double tap would land on it. Leave shows only when you can use it.
- On a phone the bar holds only the keys, 56px high and 8px in from each side. Side actions are 44px high and stand on the table just above it, on the left. A plain plate there says what the round is waiting for when it isn't your move.
- The wordmark is at the top left. Your credits, any debt and the menu are in the top right corner, 48px high and flush with both edges. The menu and the strategy chart hang from it.
- A dialog is a sheet that comes up from the bottom edge over the bar, with `scrim` behind it. Its contents line up with the 824px of keys.
- Nothing you tap is under 44px.

## Elevation & Depth

There are no drop shadows, glows or gradients. The lamp over the table makes the only shadows. A key's depth is its lip, a solid 6px border in the `-lip` color. A sheet's edge is a 4px `line` along its top.

## Shapes

Keys and fields have 4px corners. Everything else is square, and chips are round because chips are.

## Motion

- A key goes down at once, with no easing: the lip goes from 6px to 1px and the key moves down 5px, so its foot stays put.
- The countdown is a 4px line along the top of the bar that drains evenly, and the last five seconds show as a number at its right end. With reduced motion the line stays full and the number shows the whole time.
- Nothing else in the interface moves by itself.

## Voice & Content Strategy

- Say Gambaly. The currency is credits: the coin beside a balance, and the word in a sentence.
- Leave out text the screen already makes clear. A title, a field and a key need no paragraph.
- Add a sentence only for what the player can't see or would regret missing, such as why a key is off or what they'd lose. Keep it to one short sentence, two at most.
- Speak to the player as you, and say what to do next.
- A key says what it does, such as BET 150, TAKE 75 or PAY BACK. Never OK or Submit.
- No exclamation marks, no emoji, and no cheering at a win or a loss.

## Components

- **Key.** A flat face, a lip, a label, and the keyboard letter at the right edge on a wide screen with a mouse. Hover is 14% brighter. Focus is a 3px `text` ring 2px out, and the best play is the same ring in `hint`. A key the rules don't allow is dimmed and struck through. One you're only waiting for is dimmed and not struck through.
- **Bare icons.** The menu, the chevrons and close aren't keys. They're plain strokes in `text` with at least a 44px tap area.
- **Chip.** A value you pick from is always a chip, never a tile. How many are in the bet shows in an `accent` square at its top right.
- **Badge.** Yours is 48px and the dealer's 38px, both with a 2px `text` outline, and everyone else's is 26px with none. The hand being played is `accent`. Once it settles, the result goes before the total. A win of yours is `accent`, a bust is `loss`, and a push stays dark. The words and the plus or minus say it too, so color is never the only sign.
- **Coin and sign.** The coin has the plain G and goes beside a balance, at 30px. The sign is the G with two lines through it and is written before an amount, at 34px or more. An amount takes one or the other. Both are rendered brass, like the chips, so they're never flattened to one color or redrawn as SVGs. `aceface-assets` builds them with `build-credits.py`.
- **Sheet.** A title or tabs, then what it asks. It has no description unless there's something to say that the rest doesn't. It ends in one `key-main` and at most one `key-side`, the side one first.
- **Strategy chart.** 360px wide, or a phone's full width. A cell has the move's key and then, in lower case, the one to use if the first isn't allowed.

## Do's and Don'ts

- Do keep a disabled key's shape and place.
- Do put every control on the same center line, measured on the keys' faces and not their lips.
- Don't give the menu, the chevrons or a close button a key's face.
- Don't put chip values in square buttons.
- Don't use `accent` for decoration, or any green but `hint`.
- Don't round a panel, or float a small card in empty space.
