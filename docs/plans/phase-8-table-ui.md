# Phase 8 plan: theme and table UI

Plan for roadmap phase 8. The neobrutalism theme gives way to one built for a HUD over a lit 3D table, in one of two directions the owner picks from mocks, and the single-player table on `LocalTable` gets that design: a corner panel for the rules button and the wallet, the bet and action bars, a badge with every hand's total and result, a placard and a dialog with the table's rules, and a key for every table action. It runs after phase 6 and before phase 7, so the backend's seat picker, sign-in dialogs and connection line are built on the new components. The brand, the currency's name and symbol, and the design of phase 7's online pieces are phase 10.

Phases 4 and 5 have merged, and phase 6 is in progress on its branch, as this is written. Codebase claims come from `main` at `06c0595`, which has phase 4. `main` at `0d97710`, which adds phase 5, changes none of the files they cite. Claims from the phase 6 and 7 plans say which. Library claims are marked **checked** with what was run or read, or **unchecked**. Checks ran on 2026-12-18.

## Starts after

- Phase 6, merged. Phases 4 and 5 already are. Phase 7 starts after this phase merges.
- Rebase onto `main` once phase 6 is in, and re-check every "Where things stand" item marked as coming from the phase 6 plan against what landed. File names below that phase 6's plan introduced (`layout.ts`, `chips.ts`, `announce.ts`) are the plan's names.

## Decision for the owner first

Commit 1 needs none. Commit 2 and everything after it need this one.

**You:** pick the design direction, soft brutal or game night (see Design, Direction). Commit 2 builds the tokens for that one, and you approve the result on the style guide page at the end of commit 2. Nothing after commit 2 restyles a screen until you have.

The name, the logo and the currency's name and symbol wait for phase 10. Until then amounts keep `formatCredits`, and the name shows only in the page title.

**Landed:** the owner asked for both directions, switchable, and soft brutal became the default after review. The sections below say where what landed differs from what was planned.

## Where things stand

- `app/styles/globals.css` holds the neobrutalism theme: a mint page background (`--color-bg`), purple buttons (`--color-main`), a 4 px radius, a hard 2 px black offset shadow and its hover translate. A `@layer base` block keeps Tailwind 3's gray border default (**checked**, `main`).
- The Navbar's `m400:`, `m500:` and `m700:` classes generate no CSS: nothing defines those breakpoints, and compiling the theme with `@tailwindcss/node` 4.3.5 emits nothing for them while `sm:hidden` and `bg-main` do (**checked**, compiled `globals.css` with those candidates). `index.html` sets `color-main` on `<html>`, which isn't a Tailwind utility.
- Of the thirteen `components/ui/` wrappers, only `Badge` (Navbar), `Button` (the HUD, the action buttons and `AssetErrorBoundary`), `Input` (the bet amount) and `Progress` (the loader) are imported outside `components/ui/`, and `forms/JoinRoom.tsx` is imported nowhere (**checked**, grep on `main` at `0d97710`). `react-icons` is used by `Alert`, `Dialog` and `DropdownMenu` only (**checked**, grep).
- Phase 7 adds a sign-in dialog and a buy-in dialog, which likely use `Dialog`, `Form`, `Input` and `Label` (phase 7 plan, commit 10; which ones is **unchecked** until it lands). Since this phase lands first, those four stay and get restyled here.
- `main.tsx` renders `Navbar` and a `<main className="h-screen">`. The HUD renders through the `ui` tunnel into `<div id="ui">`, above the canvas (**checked**, `main`).
- `TableHud.tsx` shows the phase, the dealer's cards as text, your hands with totals, bets and results from `yourRows`, a bet `Input` clamped by `clampBetCents`, and `ActionButtons`, which maps legal actions to buttons through `buttonsFor` (**checked**, `main`). Phase 6 moves its reads to `displayedViewAtom`, gates actions on `displayedSeq` and adds the `role="status"` region (phase 6 plan, commits 10 and 11).
- `LocalTable` seats one player at seat 3 and drops refused actions without a message (**checked**, `app/connection/LocalTable.ts`). More seats and a `rejected` message come with phase 7 (phase 7 plan, commit 5).
- `app/lib/currency.ts` has `CURRENCY_NAME = "credits"` and `formatCredits(cents)`, giving `1,000.00 credits` with `en-US` grouping. `game/blackjack/rules.ts` has `CENTS_PER_CREDIT` (**checked**, `main`).
- The view carries the whole `TableRules`: deck count, penetration, soft 17, doubling, double after split, split limit, resplit and hit split aces, surrender, bet limits in cents, and the three windows in ms (**checked**, `rules.ts` and `view.ts` on `main`). It carries no deadline, so a client can't show a countdown (**checked**, no deadline field in `view.ts`).
- The felt prints "Blackjack pays 3 to 2" and "Insurance pays 2 to 1", and phase 5 painted the dealer rule out, leaving it for this phase to show in the UI (phase 5 plan, commit A4 and Decisions).
- Tailwind 4.3.5 has `pointer-coarse` and `pointer-fine` variants (**checked**, grep of `tailwindcss/dist/lib.js`).

## Out of scope

- The brand: the name and domain, the logo, the favicon set, the currency's name and symbol, the card back, a felt logo and the floor. Phase 10.
- Phase 7's online pieces and their design: the seat picker, several seats per player, the account controls, the connection line and the rejection line. Phase 7 builds them on this phase's components and bars, and phase 10 designs them.
- Countdowns for the betting window, insurance and turns. The view has no deadline. A countdown means adding one to the view in `game/`, plus the clock skew between a client and the Durable Object, and belongs in its own backlog item.
- Widening the `aria-live` announcements to other seats (phase 6 Decisions). The badges this phase adds are visible to everyone; the announcements keep phase 6's scope.
- Sound, settings, a lobby, a router, player names and avatars, and chat.
- The mobile performance budget (roadmap Across phases). Commit 3 records what it adds to it.
- New game rules, rule text on the felt, and a rules editor. The rules are shown, not set.
- Swapping Radix, cva or react-icons for other libraries. The wrappers stay shadcn-style, restyled.

## Design

### Direction

The 3D table is the screen, and the UI is a HUD over it. Today's theme, thick black outlines, hard offset shadows and pastel purple fills, sits on top of a lit, shadowed scene and pulls the eye off the felt. The owner picks the replacement before commit 2, from mocks of one moment at the table in each direction ([theme mocks](https://claude.ai/artifact/CNGwLgzJQa23xGF7fpGc9B), private to the owner). Two directions are in the running:

- **Soft brutal** (mock D): neobrutalism reworked for the table. Outlines are 2 px and hard shadows 3 to 4 px, in a dark warm ink (`#2b2622`) instead of pure black, on warm off-white panels, with Space Grotesk and a muted color per action. It keeps today's personality with less glare.
- **Game night** (mock E): solid dark panels, Outfit, a mint accent, and each action's color as its key badge and an underline on its button. It keeps the eye on the table without the cues that read as an online casino: gold on black, frosted glass and spaced-out uppercase labels.

The owner liked mocks A and C, but found A, dark with brass and frosted glass, too much like an online casino, and C, full neobrutalism, hard on the eyes. E and D are the fixes for each. I'd go with game night, since a dark HUD leaves the felt as the brightest thing on screen, and soft brutal if AceFace should look unlike other blackjack sites.

**Landed:** both directions ship, each a set of `--theme-*` values under `[data-theme]` that `@theme inline` maps to the tokens, so `data-theme` switches them (`?theme=game-night` in dev). Soft brutal is the default, with dark brown outlines (`#4d453e`) and, after the owner found even faded ones heavy, no offset shadows.

The pick changes the token values, the font, and whether outlines and hard shadows exist. Everything else holds either way, and commit 3 onward builds it the same:

- The layout, the keys and the hand badges below.
- A color per action (hit, stand, double, split, surrender), so the buttons differ by more than their labels. The colors also differ in lightness, not only hue, for players who don't see the hue difference.
- Amounts in tabular figures (`font-variant-numeric: tabular-nums`), so a balance doesn't jitter as it changes.
- Text on panels meets WCAG AA, 4.5:1 for body text and 3:1 for large text and focus rings, and a test holds the token pairs to it.
- Touch targets at least 44 px on coarse pointers. Key hints show only on fine pointers.
- Fonts are OFL or similar, self-hosted through `@fontsource`, as Inter is today.

### Layout

- **Corner panel:** the rules button and the wallet, in a small panel in the top-right corner across from the placard. **Landed** in place of the planned top bar, which ran the screen's width for a name, a button and the wallet and covered the dealer's rack. The name waits for phase 10's logo, phase 7 adds its connection line and account controls to the panel, and on a phone the panel stacks above the placard.
- **Dealer placard:** the rules in three short lines, in the top-left corner over the table's rail, where a real table's sign stands. The mocks showed that one line centred along the top covers the dealer's cards and the shoe.
- **Hand badges:** each hand's total and result float above its cards, for every seat and the dealer, so you can read the whole table. **Landed** with the amount split out: a tag past each hand's chips shows its bet, then what it came to in the result's color, so the hand and the money read apart, and the hand being played gets the accent fill, a ring and an arrow. On `LocalTable` that's your seat and the dealer, and phase 7's other players get badges with no more work.
- **Bottom bar:** the bet controls while betting, the action buttons while playing, and insurance or even money when offered, under a title on its own line. On a phone in portrait it spans the width at the thumb, and on desktop it's a centred panel.
- The page uses `h-dvh`, and the bars pad by `env(safe-area-inset-*)` with `viewport-fit=cover`, so the bars clear the browser's toolbars and a phone's notch.

### Keys

One key per action, a letter people already use for it at online tables, no modifiers:

| Key       | Action                                  |
| --------- | --------------------------------------- |
| `H`       | Hit                                     |
| `S`       | Stand                                   |
| `D`       | Double                                  |
| `P`       | Split                                   |
| `R`       | Surrender                               |
| `I` / `N` | Take or decline insurance or even money |
| `B`       | Place the bet at the current amount     |
| `W`       | Withdraw the bet                        |
| `?`       | Open the shortcuts list                 |

A key does what its button would and nothing else. It fires only when that action is legal by `legalActionsAtom` (phase 6's gate included), or for `B` when `canBetAtom` says the scene has caught up, and acts for the seat the buttons act for: your one seat here, and whichever of yours has the turn once phase 7 seats you twice. It's ignored while focus is in a text field or a dialog is open, with Ctrl, Alt or Meta held, and on key repeat, so holding `H` can't hit twice.

## How the work splits

One PR in eight commits, each passing `pnpm verify` and its own Verify line. Commit 1 needs no owner decision, and every commit after it needs the design direction. Nothing in `aceface-assets` changes. Nothing is pushed until the owner asks.

## Steps

### Commit 1: Remove dead UI code

- Delete `Alert`, `Avatar`, `Card`, `DropdownMenu` and `Switch` from `components/ui/`, and `forms/JoinRoom.tsx`. Nothing imports them, and neither this phase nor phase 7's plan uses them. Re-run the grep in Verify after the rebase onto phase 6, since phase 6 may add imports.
- `Dialog` and `Tabs` stay for the rules dialog (commit 6), and `Form` and `Label` for phase 7's dialogs. The style guide in commit 2 imports every wrapper, so each has an importer from then on.
- Remove the Radix packages whose only importer went, and `react-icons` if nothing imports it after that (`Dialog` still does today).
- `Navbar`'s `m400:`, `m500:` and `m700:` classes and `index.html`'s `color-main` go.
- Verify: `pnpm verify`, then for each file in `app/components/ui/` but `Form` and `Label`, `grep -rl "components/ui/<Name>\"" app | grep -v components/ui/` finds an importer. `pnpm dev` looks as it did.

### Commit 2: Theme and style guide

- `app/styles/globals.css`: new `@theme` tokens, replacing the neobrutalism ones: `--color-surface`, `--color-surface-raised`, `--color-text`, `--color-text-muted`, `--color-accent`, `--color-accent-text`, `--color-positive`, `--color-negative`, `--color-focus`, `--radius-panel`, `--radius-control`, `--shadow-panel`, the font stack, and `--color-action-hit`, `-stand`, `-double`, `-split` and `-surrender`. Soft brutal adds `--color-ink` for outlines and `--shadow-hard`; game night has neither. Values start from the chosen mock. Color tokens are hex, so the contrast test can read them. `--color-bg`, `--color-main`, `--color-mainAccent`, `--shadow-base` and the `boxShadow` translates go. The Tailwind 3 border block goes, and any element that relied on it gets an explicit border color.
- Every remaining wrapper in `components/ui/` drops `border-black`, `shadow-base` and the hover translate for the new tokens (soft brutal keeps an outline and a hard shadow, in `--color-ink`), with a visible `focus-visible` ring in `--color-focus`, and `min-h-11` under `pointer-coarse:`.
- `app/dev/StyleGuide.tsx`: every remaining component in each variant, size and state (hover, focus, disabled, open), on a panel over a still of the table, plus the color tokens as swatches with their contrast ratios. `Form`, `Input` and `Label` show as a two-field form, so phase 7 has the pattern for its dialogs. `main.tsx` mounts it for `import.meta.env.DEV` with `?styleguide`, through the same dynamic import phase 6 uses for `?replay`, so production builds drop it.
- `app/styles/contrast.ts`: `contrastRatio(a, b)` from the WCAG relative luminance formula, for hex colors.
- Tests: `contrastRatio` gives 21 for black on white and 1 for a color on itself. `theme.test.ts` reads `globals.css`, pulls each `--color-*` hex from the `@theme` block, and checks `CONTRAST_PAIRS` (text on surface, muted text on surface, accent text on accent, positive and negative on surface, and the text drawn on each action color, at 4.5; focus on surface at 3). A token missing from the file fails the test, so renaming one can't skip its check.
- Verify: `pnpm verify`. After `pnpm build`, `grep -r "StyleGuide" .cloudflare/output` finds nothing. In `pnpm dev` with `?styleguide`, each state shows, and Tab moves a visible ring through every control.
- **You:** open `?styleguide` and approve the direction, or say what changes. Stop here until you do.

### Commit 3: Layout

- `main.tsx` and `Blackjack.tsx`: the page is `h-dvh`. The UI layer is a full-screen grid over the canvas with `pointer-events-none`, and only the bars and their controls take pointer events, so dragging the camera works everywhere else.
- `TopBar.tsx` replaces `Navbar.tsx`, with the name as text, the rules button (commit 6) and the wallet: `balanceCentsAtom` through `formatCredits`, in tabular figures. **Landed**, then replaced after review by `TableCorner.tsx`, the corner panel in Layout, with no name.
- `TableHud.tsx` splits into `BottomBar.tsx`, which holds the bet control and the actions restyled with the new components, and the status region, which stays where phase 6 put it. The dealer's and your cards as text stay until commit 5's badges replace them, so totals stay on screen through every commit.
- `index.html`: `viewport-fit=cover`. The bars pad by `env(safe-area-inset-*)`.
- `LoadingProgress` becomes a centred panel with the progress bar, and `AssetErrorBoundary`'s retry a panel with a button, in the new style.
- Tests: none new. Layout has no logic to test in Node.
- Verify: `pnpm verify`. In `pnpm dev`, with Chrome's device toolbar at 390x844 portrait, 844x390 landscape and a 1440x900 window: the bars don't cover the betting boxes at the default camera, nothing scrolls, and a camera drag that starts between the bars moves the camera. `pnpm build` and the gzipped JS size against phase 6's, in the commit body.

### Commit 4: Bet and action bars

- The bet control: the amount in tabular figures, chip buttons for phase 6's `CHIP_DENOMINATIONS` that add to it, Clear, and Place bet. The amount still goes through `clampBetCents`, so a chip button that would pass the limit or the balance stops at it. Withdraw shows once a bet is placed.
- **Landed** differently after review: the bet is the list of chips you added (`betChips.ts`), with no typed amount. Each chip is filled with its table chip's color and counts how many of it are in the bet, a click or wheel up adds one, a right-click or wheel down takes the last one back, and a chip with an x clears them. A chip that would pass the limit or the balance is marked disabled but still takes the wheel. Bet says the total and waits on `canBetAtom`, so it can't go in again while the last one is still landing.
- Action buttons in a fixed order (Hit, Stand, Double, Split, Surrender), each with its key as a hint (commit 7 wires the keys) in its action's color. Insurance and even money show as one prompt with Take and Decline.
- `app/scene/blackjack/actionOrder.ts`: `orderedButtons(actions)` sorts `buttonsFor`'s result into the fixed order, so buttons don't jump around between hands.
- Tests: chip additions stop at the max bet and at the balance, and a carried-over bet drops its latest chips to fit a smaller balance. `orderedButtons` puts Hit first and Surrender last whatever order the actions come in.
- Verify: `pnpm verify`. In `pnpm dev`, at 390x844, bet with chip buttons, play a hand, and take insurance when the dealer shows an ace (reload until one does). Every button is at least 44 px tall in touch emulation.

### Commit 5: Hand badges

- `layout.ts` gains `handAnchors(view: PublicView)`: one anchor per hand, keyed as phase 6 keys hands, above the hand's first card in the box's frame, plus one for the dealer. It's built from the same slots as `cardLayout`, so an anchor follows a split hand to its new place, and it covers all seven seats, not only yours.
- `HandBadges.tsx` renders a drei `<Html>` per anchor with the total, the bet through `formatCredits`, and the result once settled (Blackjack, Win, Push, Lose, Bust, Surrendered) in `--color-positive` or `--color-negative`. It reads `displayedViewAtom`, so a total changes when its card lands, as phase 6 set up. Totals use phase 4's `totalLabel`. The bottom bar's text rows from commit 3 go.
- `<Html>` positions its element in its own `useFrame`, which runs only on frames the demand frameloop renders. Camera moves and tracks invalidate, so the badges follow (**unchecked** against drei 10; Verify checks it). If they lag a frame behind the camera, project the anchors in `TablePlayer`'s frame instead.
- **Landed** without `<Html>`, which mounts a React root per badge that throws under React 19 when it unmounts during a commit (AGENTS.md). The badges are plain DOM through the `ui` tunnel, and `HandBadges`' own `useFrame` projects each anchor (`badgePlacement.ts`) on the frames the demand frameloop already renders. `handAnchors` also gives each hand an amount anchor past its chips, for the tag in Layout.
- Tests: one anchor per hand and one for the dealer, anchors of split hands at one seat don't overlap, and an anchor's key stays the same from `round` to `lastRound`.
- Verify: `pnpm verify`. On `?replay` with `split-to-limit`, each split hand has its own badge that moves with it, and a scenario with several seats shows a badge at each. Dragging and dollying the camera keeps badges on their hands, and an idle table still renders no frames in a performance trace.

### Commit 6: Table rules

- `app/scene/blackjack/rulesText.ts`:
  - `rulesPlacard(rules)`: one short line in the style of a table sign, such as "Dealer stands on soft 17 · Blackjack pays 3 to 2 · 6 decks · Bets 1.00 to 500.00 credits".
  - `rulesSummary(rules)`: label and value rows for every `TableRules` field, grouped as the dealer, doubling, splitting, surrender and insurance, bets and timing. Fixed rules from `rules.md` section 12 (blackjack 3 to 2, insurance at half the bet pays 2 to 1, the peek, no double for less) appear as their own rows, since they're what a player asks about. Windows show in seconds. Penetration shows as "Cut card about three quarters in".
- `RulesDialog.tsx`, behind the Rules button: `Tabs` for Rules and Shortcuts (commit 7 fills the second). The bottom of Rules says the currency is play money with no cash value and can't be bought, as the roadmap's Across phases item asks. **Landed**, then the owner dropped the line and the roadmap's requirement to state it.
- The placard sits in the top-left corner, and collapses to the dealer rule alone under `sm`.
- Tests: the placard for S17 and H17, and the summary's values for each `doubleOn`, surrender none and late, a split limit of 2 with resplit aces, and bet limits through `formatCredits`. Every `TableRules` key appears in the summary, so a field added later fails the test until it's shown.
- Verify: `pnpm verify`. In `pnpm dev`, the placard matches `DEFAULT_TABLE_RULES`. With a temporary edit, not committed, that creates the local table with `createTableRules({ dealerHitsSoft17: true, surrender: "none" })`, the placard and dialog change to match.

### Commit 7: Keyboard shortcuts

- `app/scene/blackjack/shortcuts.ts`:
  - `SHORTCUTS`: the Keys table as data, each key with its button's label.
  - `shortcutAction(key, actions)`: the `PlayerAction` for a key when that action is in `actions`, and null otherwise. `I` and `N` take or decline whichever of insurance and even money is offered.
  - `isTextEntry(target)`: true for `input` (other than buttons, checkboxes and radios), `textarea`, `select` and `contentEditable`. It takes the fields it reads as a plain object, so it runs in Node.
- `useTableShortcuts()` in `BottomBar`: one `keydown` listener on `window`. It skips `event.repeat`, Ctrl, Alt and Meta, `isTextEntry(event.target)`, and any open Radix dialog. It sends through the same function the buttons call. `B` places the bet at the bet control's amount, through the clamp, and `?` opens the rules dialog on Shortcuts.
- Buttons get `aria-keyshortcuts`, and the key hint shows under `pointer-fine:` only.
- The Shortcuts tab lists `SHORTCUTS`.
- Tests: no key appears twice in `SHORTCUTS`. Each key returns its action when legal and null when not. `I` and `N` pick even money when that's what's offered. `isTextEntry` is true for a text input and false for a button.
- Verify: `pnpm verify`. In `pnpm dev`, play a round from the keyboard alone: Tab to a chip, Enter to add it, `B`, then `H` and `S`. (As planned, the bet amount was a field, and typing "h" into it didn't hit; the chip-count bet that landed after review has no field.) Holding `H` hits once. With the rules dialog open, `S` does nothing.

### Commit 8: Docs

- `AGENTS.md`:
  - "UI components" describes the new theme and its tokens, the contrast test and `?styleguide`. The neobrutalism link goes.
  - The rendering pipeline section describes the corner panel, the bottom bar, the hand badges and the placard.
  - The keys, and the rule that a new action gets a key in `SHORTCUTS` and a row in the Keys table.
- `docs/rules.md`: section 8's felt note says the rule shows on the placard.
- `docs/ROADMAP.md`: check the phase 8 box.
- Verify: `pnpm verify`, and `grep -rn "neobrutalism-components\|Navbar\|JoinRoom\|TableHud" AGENTS.md README.md docs/rules.md app` finds nothing.

## Decisions

- **Before the backend.** The theme and the single-player table need only phase 6 and `LocalTable`. Landing first means phase 7 builds its dialogs and lines once, on the new components and in the new bars, instead of in neobrutalism for a later phase to redo.
- **The brand waits for phase 10.** The name, logo and currency symbol are the owner's to make or approve, and they shouldn't hold up the theme. The name as text and "credits" stand in until then.
- **Two directions, picked from mocks.** Taste decides this one, so the owner picks after seeing both on the table, and the plan builds either. The owner kept both, switchable, with soft brutal the default. See Design. Keeping the Radix wrappers keeps their keyboard and screen reader behavior, so either is a restyle of eight files, not a new component library.
- **A color per action.** Both directions color each action. Players learn where Hit and Stand are by color as well as by label, and the key hint takes the same color.
- **Rules show on a placard and in a dialog.** The placard replaces the dealer rule phase 5 took off the felt and is always in view. The dialog has everything, including fixed rules people ask about.
- **Badges for every seat.** Seven seats share one table, and reading another player's 20 is part of watching a round. Building them for all seven now means phase 7's other players get them for free. Announcements stay scoped to your seat, as phase 6 decided.
- **Single-letter keys with no modifiers.** They're what blackjack trainers and online tables use, and Ctrl or Alt combinations collide with the browser. Ignoring text fields, dialogs and repeats keeps a stray key from costing money.
- **A style guide page instead of component tests.** Vitest runs in Node (phase 1). The page shows every state for the owner's sign-off and for checking a change by eye, and pure functions carry the tests.

## Risks

- **Phase 6's HUD shape.** Commits 3 to 5 restyle what phase 6 built. If its components, `layout.ts` or chips differ from its plan, follow what landed.
- **`<Html>` and the demand frameloop.** If the badges lag behind the camera, they move into `TablePlayer`'s frame (commit 5). That's the fallback, not a redesign. (Moot: the badges landed as DOM placed in `HandBadges`' own frame.)
- **Soft brutal on a phone.** Outlines and shadow offsets take width a 390 px screen doesn't have. If the bottom bar doesn't fit there, commit 3 drops the hard shadow under `pointer-coarse:` before shrinking the buttons.
- **Phase 7 needs a wrapper this phase deleted.** Commit 1 keeps what phase 7's plan names. If phase 7 needs another, it comes back from git history and gets the new tokens and a place in the style guide.

## Scope mapping

The roadmap's phase 8 section shrinks to one box when this plan lands. This maps what it listed to commits.

| Roadmap item                                               | Commit        |
| ---------------------------------------------------------- | ------------- |
| Overhaul the design and UI, rework or replace neobrutalism | 1, 2, 3, 4, 5 |
| Show the table's rules in the UI                           | 6             |
| Keyboard shortcuts for the table actions                   | 7             |
| Across phases: state that play money has no cash value     | Dropped       |

## Done when

- `pnpm verify` passes with the contrast, action order, anchor, rules text and shortcut tests.
- The old theme's tokens (`--color-bg`, `--color-main`, `--color-mainAccent`, `--shadow-base`) and its hover translate are gone, every `components/ui/` file has an importer, and `?styleguide` shows every component state in dev builds only.
- In `pnpm dev` on `LocalTable`, at 390x844 and 1440x900, a round plays with the corner panel, the bottom bar and the badges, the placard matches the table's rules, and a whole round plays from the keyboard.
- The phase 8 box in `docs/ROADMAP.md` is checked, and `AGENTS.md` describes the theme, the layout and the keys.
