# Phase 8 plan: frontend refresh

Plan for roadmap phase 8. The neobrutalism theme gives way to one built for a HUD over a lit 3D table, in one of two directions the owner picks from mocks, and every screen phases 4 to 7 left plain gets that design: the top bar, the bet and action bars, the seat and sign-in dialogs, and the connection and rejection lines. Each hand shows its total and result at the table, a placard and a dialog show the table's rules, and every table action has a key. The brand gets a logo, a favicon set, a currency name and symbol, a card back, a logo on the felt and a floor.

Phase 4 has merged, and phases 5 to 7 haven't as this is written. Codebase claims come from `main` at `06c0595`, which has phase 4, and the phase 5, 6 and 7 plans, and say which. Library claims are marked **checked** with what was run or read, or **unchecked**. Checks ran on 2026-12-18.

## Starts after

- Phases 5, 6 and 7, merged. Phase 4 already is. Phase 7 is the last to touch the HUD and adds the seat picker, the account dialogs, the connection line and the rejection line in the existing components, leaving their look to this phase (phase 7 plan, Out of scope).
- Rebase onto `main` once phase 7 is in, and re-check every "Where things stand" item marked as coming from a plan against what landed. File names below that a plan introduced (`TableHud.tsx`, `layout.ts`, `chips.ts`, `session.ts`) are the plans' names.

## Decisions for the owner first

Commit 1 needs none of these. Commit 2 needs the design direction, and commit 4 and everything after it need the rest.

**You:** decide the name and the domain. I'd keep AceFace and `aceface.io`.

- Phase 7 ties the live service to the domain: the Turnstile widget's hostnames, the email sender domain and the session cookie. A move signs everyone out, and a guest without an email loses their account and wallet for good, since Better Auth's cookie is per host and a guest has no way to sign back in (phase 7 plan, commit 4: only an email signs in to an existing account).
- The Worker, the D1 databases, the repo and the package keep the name `aceface` either way. They're ids nobody sees, and the Durable Object namespace and the D1 bindings hang off the Worker's name. Whether a Worker with Durable Objects can be renamed in place is **unchecked**, and nothing here needs it.
- If you rename anyway, the move is its own **You:** list before commit 4, done while there are few users: register the domain on Cloudflare, add it to the Turnstile widget's hostnames and as an Email Service sender domain (phase 7's commit 4 path), and say whether `aceface.io` redirects. Commit 4 then adds the domain to `domains` in `cloudflare.config.ts` and, if it redirects, a 301 in `worker/index.ts` for requests whose host is `aceface.io`, so the redirect deploys through Workers Builds like any other code.

**You:** pick the currency's name and draw or approve its symbol.

- The name reads after an amount, as in `1,250.00 credits`, and in screen reader announcements ("You win 15.00 credits"). Keep it clear of card and chip words, since phase 6's announcements already say "ace", "king" and "chips". "credits" is fine to keep.
- The symbol is a drawn glyph, an SVG, never `$`, `¢` or another real currency's sign (made-up currency rule, roadmap Across phases). It shows before amounts in the UI, and text-only places (announcements, the page title, aria labels) use the name.

**You:** supply the logo, or approve one an agent draws.

- I'd have you make or commission it, since it's the brand. Hand over `logo.svg` (wordmark), `mark.svg` (a square mark that reads at 16 px) and `symbol.svg` (the currency glyph), all single-color paths with no text elements and no embedded rasters, into `aceface-assets/sources/brand/`. Your working files (`.fig`, `.ai`) can sit beside them.
- If an agent draws it: a wordmark set in an OFL-licensed font with the letters converted to paths, and a monogram mark. The agent stops after drawing three options for each and waits for your pick.
- Brand fonts in the UI must be OFL or similar, self-hosted through `@fontsource`, as Inter is today.

**You:** pick the design direction before commit 2, soft brutal or game night (see Design, Direction). Commit 2 builds the tokens for that one, and you approve the result on the style guide page at the end of commit 2. Nothing after commit 2 restyles a screen until you have.

## Where things stand

- `app/styles/globals.css` holds the neobrutalism theme: a mint page background (`--color-bg`), purple buttons (`--color-main`), a 4 px radius, a hard 2 px black offset shadow and its hover translate. A `@layer base` block keeps Tailwind 3's gray border default (**checked**, `main`).
- The Navbar's `m400:`, `m500:` and `m700:` classes generate no CSS: nothing defines those breakpoints, and compiling the theme with `@tailwindcss/node` 4.3.5 emits nothing for them while `sm:hidden` and `bg-main` do (**checked**, compiled `globals.css` with those candidates). `index.html` sets `color-main` on `<html>`, which isn't a Tailwind utility.
- Of the thirteen `components/ui/` wrappers, only `Badge` (Navbar), `Button` (the HUD and the action buttons), `Input` (the bet amount) and `Progress` (the loader) are imported outside `components/ui/`, and `forms/JoinRoom.tsx` is imported nowhere (**checked**, grep on `main`). Phase 7 adds dialogs for sign-in and buy-in, which likely use `Dialog`, `Form`, `Input` and `Label` (phase 7 plan, commit 10; which ones is **unchecked** until it lands). `react-icons` is used by `Alert`, `Dialog` and `DropdownMenu` only (**checked**, grep).
- `main.tsx` renders `Navbar` and a `<main className="h-screen">`. The HUD renders through the `ui` tunnel into `<div id="ui">`, above the canvas (**checked**, `main`).
- `TableHud.tsx` shows the phase, the dealer's cards as text, your hands with totals, bets and results from `yourRows`, a bet `Input` clamped by `clampBetCents`, and `ActionButtons`, which maps legal actions to buttons through `buttonsFor` (**checked**, `main`). Phase 6 moves its reads to `displayedViewAtom`, gates actions on `displayedSeq` and adds the `role="status"` region (phase 6 plan, commits 10 and 11). Phase 7 makes it map over `yourSeatsAtom` with a bet control and Leave per seat, labels the action buttons with the seat that has the turn, and adds the rejection and "Reconnecting" lines (phase 7 plan, commit 10).
- `app/lib/currency.ts` has `CURRENCY_NAME = "credits"` and `formatCredits(cents)`, giving `1,000.00 credits` with `en-US` grouping. `game/blackjack/rules.ts` has `CENTS_PER_CREDIT` (**checked**, `main`).
- The view carries the whole `TableRules`: deck count, penetration, soft 17, doubling, double after split, split limit, resplit and hit split aces, surrender, bet limits in cents, and the three windows in ms (**checked**, `rules.ts` and `view.ts` on `main`). It carries no deadline, so a client can't show a countdown (**checked**, no deadline field in `view.ts`).
- The felt prints "Blackjack pays 3 to 2" and "Insurance pays 2 to 1", and phase 5 paints the dealer rule out, leaving it for this phase to show in the UI (phase 5 plan, commit A4 and Decisions). The felt map holds two mirrored halves, so anything drawn into it in UV space shows mirrored on one side (`docs/rules.md` section 12, Seat count).
- The card back is a crop of the tykryk pack's `back_1.jpg` inside a white margin, at 256x360, and phase 6 packs it as layer 52 of `cards.ktx2` (phase 5 plan A1, phase 6 plan A1). The floor is a plain dark plane at y = 0 whose look phase 5 leaves to this phase (phase 5 plan, commit 5).
- `aceface-assets/sources/carpets/` has unknown provenance, and its `AGENTS.md` says nothing built from it ships (**checked**, read). The floor can't use it.
- `public/favicon.ico` is the only icon, and `index.html` has a title, a description and the icon link, with no `theme-color`, Apple touch icon or Open Graph tags (**checked**, `main`).
- Tailwind 4.3.5 has `pointer-coarse` and `pointer-fine` variants (**checked**, grep of `tailwindcss/dist/lib.js`).

## Out of scope

- Countdowns for the betting window, insurance and turns. The view has no deadline. A countdown means adding one to the view in `game/`, plus the clock skew between a client and the Durable Object, and belongs in its own backlog item.
- Widening the `aria-live` announcements to other seats (phase 6 Decisions). The badges this phase adds are visible to everyone; the announcements keep phase 6's scope.
- Sound, settings, a lobby, a router, player names and avatars, and chat.
- The mobile performance budget (roadmap Across phases). Commits 3 and 10 record what they add to it.
- New game rules, rule text on the felt, and a rules editor. The rules are shown, not set.
- Renaming the Worker, the repo, the D1 databases or the package.
- Swapping Radix, cva or react-icons for other libraries. The wrappers stay shadcn-style, restyled.

## Design

### Direction

The 3D table is the screen, and the UI is a HUD over it. Today's theme, thick black outlines, hard offset shadows and pastel purple fills, sits on top of a lit, shadowed scene and pulls the eye off the felt. The owner picks the replacement before commit 2, from mocks of one moment at the table in each direction ([theme mocks](https://claude.ai/artifact/CNGwLgzJQa23xGF7fpGc9B), private to the owner). Two directions are in the running:

- **Soft brutal** (mock D): neobrutalism reworked for the table. Outlines are 2 px and hard shadows 3 to 4 px, in a dark warm ink (`#2b2622`) instead of pure black, on warm off-white panels, with Space Grotesk and a muted color per action. It keeps today's personality with less glare.
- **Game night** (mock E): solid dark panels, Outfit, a mint accent, and each action's color as its key badge and an underline on its button. It keeps the eye on the table without the cues that read as an online casino: gold on black, frosted glass and spaced-out uppercase labels.

The owner liked mocks A and C, but found A, dark with brass and frosted glass, too much like an online casino, and C, full neobrutalism, hard on the eyes. E and D are the fixes for each. I'd go with game night, since a dark HUD leaves the felt as the brightest thing on screen, and soft brutal if AceFace should look unlike other blackjack sites.

The pick changes the token values, the font, and whether outlines and hard shadows exist. Everything else holds either way, and commit 3 onward builds it the same:

- The layout, the keys and the hand badges below.
- A color per action (hit, stand, double, split, surrender), so the buttons differ by more than their labels. The colors also differ in lightness, not only hue, for players who don't see the hue difference.
- Amounts in tabular figures (`font-variant-numeric: tabular-nums`), so a balance doesn't jitter as it changes.
- Text on panels meets WCAG AA, 4.5:1 for body text and 3:1 for large text and focus rings, and a test holds the token pairs to it.
- Touch targets at least 44 px on coarse pointers. Key hints show only on fine pointers.

### Layout

- **Top bar:** logo, the connection line, the rules button, the wallet with the seats' total while seated (phase 7's figures), and the account menu.
- **Dealer placard:** the rules in three short lines, in the top-left corner over the table's rail, where a real table's sign stands. The mocks showed that one line centred under the top bar covers the dealer's cards and the shoe.
- **Hand badges:** each hand's total, bet and result float above its cards, for every seat and the dealer, so you can read the whole table. Empty seats show phase 7's Sit button at the box.
- **Bottom bar:** the bet controls while betting, the action buttons while playing, and insurance or even money when offered. On a phone in portrait it spans the width at the thumb, and on desktop it's a centred panel.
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

A key does what its button would and nothing else. It fires only when that action is legal by `legalActionsAtom` (phase 6's gate included), and acts for the same seat the buttons act for (phase 7's rule). It's ignored while focus is in a text field or a dialog is open, with Ctrl, Alt or Meta held, and on key repeat, so holding `H` can't hit twice.

## How the work splits

Two repos, as in phases 5 and 6. `aceface-assets` builds the raster brand files from the owner's SVGs: A1 needs the logo decision, and A2 and A3 need A1. This repo's PR has eleven commits, each passing `pnpm verify` and its own Verify line. Commit 1 needs no owner decision, and commits 2 and 3 need only the design direction. Commit 4 brings the brand files over and needs A1, and commit 10 needs A2 and A3. Nothing is pushed until the owner asks.

Every `aceface-assets` commit's Verify includes `pnpm test`.

## aceface-assets

### Commit A1: Brand build

- `sources/brand/` holds the owner's `logo.svg`, `mark.svg` and `symbol.svg` (see Decisions for the owner first). The README's sources table lists them as the owner's own work, with no third-party license.
- `scripts/build-brand.ts`, with sharp, writes `build/web/brand/`:
  - `logo.svg`, `mark.svg` and `symbol.svg` as given.
  - `favicon.ico`: one 32x32 PNG in an ICO container. sharp has no ICO output, so the script writes the 6-byte header and the 16-byte directory entry around the PNG bytes itself. ICO files have held PNG images since Windows Vista, and browsers read them (**unchecked** in this build; Verify opens it).
  - `apple-touch-icon.png`, 180x180, the mark on the brand background with no transparency, since iOS fills transparency with black (**unchecked**).
  - `og.png`, 1200x630: the logo on the brand background, for link previews.
- `scripts/export.ts` gains a `brand` part that copies `build/web/brand/` to `<path>/public/brand/`, and `favicon.ico` to `<path>/public/favicon.ico`.
- Tests: the ICO's header reads type 1 and one image, its entry's size and offset match the PNG it carries, and the PNGs have the sizes above. Each source SVG parses and has no `<text>` or `<image>` element.
- Verify: `pnpm build:brand && pnpm test` passes. `favicon.ico` opens in a browser tab and shows the mark.

### Commit A2: Branded card back

- `build-cards.ts` renders `Back.png` from `sources/brand/card-back.svg` instead of the `back_1.jpg` crop, keeping phase 5's white margin and outline so a card's edge reads the same face up or down. The owner draws `card-back.svg` (a pattern built from the mark), or an agent draws it from `mark.svg` and stops for approval.
- The tykryk crop goes, so the back no longer depends on the card pack.
- Tests: the existing ones (53 layers, `Back` last, 256x360) stay green.
- Verify: `pnpm build:cards && pnpm test` passes, and the contact sheet shows the new back next to two faces.

### Commit A3: Felt logo and floor tile

- `build-brand.ts` also writes:
  - `felt-logo.ktx2`: the logo in one light felt-print color with alpha, at 1024 on its long side, UASTC. It's drawn on its own plane in the scene, not into the felt map, since the felt's mirrored halves would flip it on one side.
  - `floor.ktx2`: a 512x512 tile that repeats seamlessly, built from an SVG pattern in brand colors, ETC1S with mips.
- `export.ts`'s `brand` part copies both into `<path>/public/brand/`.
- Tests: both files' KTX2 headers have the expected width and height. The floor tile's left and right edge columns, and its top and bottom rows, match pixel for pixel in the source PNG, so it tiles without a seam.
- Verify: `pnpm build:brand && pnpm test` passes. A 3x3 montage of the floor tile's PNG shows no seam.

## aceface

### Commit 1: Remove dead UI code

- Delete every `components/ui/` wrapper nothing imports once phase 7 has landed, and `forms/JoinRoom.tsx`. Find them with the grep in Verify, not from the list above, since phase 7 adds imports.
- Remove `react-icons` if nothing imports it after that, and the Radix packages whose only importer went.
- `Navbar`'s `m400:`, `m500:` and `m700:` classes and `index.html`'s `color-main` go.
- Verify: `pnpm verify`, then for each file in `app/components/ui/`, `grep -rl "components/ui/<Name>\"" app | grep -v components/ui/` finds an importer. `pnpm dev` looks as it did.

### Commit 2: Theme and style guide

- `app/styles/globals.css`: new `@theme` tokens, replacing the neobrutalism ones: `--color-surface`, `--color-surface-raised`, `--color-text`, `--color-text-muted`, `--color-accent`, `--color-accent-text`, `--color-positive`, `--color-negative`, `--color-focus`, `--radius-panel`, `--radius-control`, `--shadow-panel`, the font stack, and `--color-action-hit`, `-stand`, `-double`, `-split` and `-surrender`. Soft brutal adds `--color-ink` for outlines and `--shadow-hard`; game night has neither. Values start from the chosen mock. Color tokens are hex, so the contrast test can read them. `--color-bg`, `--color-main`, `--color-mainAccent`, `--shadow-base` and the `boxShadow` translates go. The Tailwind 3 border block goes, and any element that relied on it gets an explicit border color.
- Every remaining wrapper in `components/ui/` drops `border-black`, `shadow-base` and the hover translate for the new tokens (soft brutal keeps an outline and a hard shadow, in `--color-ink`), with a visible `focus-visible` ring in `--color-focus`, and `min-h-11` under `pointer-coarse:`.
- `app/dev/StyleGuide.tsx`: every remaining component in each variant, size and state (hover, focus, disabled, open), on a panel over a still of the table, plus the color tokens as swatches with their contrast ratios. `main.tsx` mounts it for `import.meta.env.DEV` with `?styleguide`, through the same dynamic import phase 6 uses for `?replay`, so production builds drop it.
- `app/styles/contrast.ts`: `contrastRatio(a, b)` from the WCAG relative luminance formula, for hex colors.
- Tests: `contrastRatio` gives 21 for black on white and 1 for a color on itself. `theme.test.ts` reads `globals.css`, pulls each `--color-*` hex from the `@theme` block, and checks `CONTRAST_PAIRS` (text on surface, muted text on surface, accent text on accent, positive and negative on surface, and the text drawn on each action color, at 4.5; focus on surface at 3). A token missing from the file fails the test, so renaming one can't skip its check.
- Verify: `pnpm verify`. After `pnpm build`, `grep -r "StyleGuide" .cloudflare/output` finds nothing. In `pnpm dev` with `?styleguide`, each state shows, and Tab moves a visible ring through every control.
- **You:** open `?styleguide` and approve the direction, or say what changes. Stop here until you do.

### Commit 3: Layout

- `main.tsx` and `Blackjack.tsx`: the page is `h-dvh`. The UI layer is a full-screen grid over the canvas with `pointer-events-none`, and only the bars and their controls take pointer events, so dragging the camera works everywhere else.
- `TopBar.tsx` replaces `Navbar.tsx`, with slots for the logo (text until commit 4), the connection line, the rules button (commit 8), the wallet and the account menu. Phase 7's account dialog moves behind the account menu, and its "Keep your account", "Sign in" and "Sign out" become menu items, still disabled while seated as phase 7 set them.
- `TableHud.tsx` splits into `BottomBar.tsx`, which holds whatever phase 7 put in the HUD (bet controls, actions, rejection line) restyled with the new components, and the status region, which stays where phase 6 put it. The dealer's and your cards as text stay until commit 7's badges replace them, so totals stay on screen through every commit.
- `index.html`: `viewport-fit=cover`. The bars pad by `env(safe-area-inset-*)`.
- `LoadingProgress` becomes a centred panel with the progress bar, in the new style.
- Tests: none new. Layout has no logic to test in Node.
- Verify: `pnpm verify`. In `pnpm dev`, with Chrome's device toolbar at 390x844 portrait, 844x390 landscape and a 1440x900 window: the bars don't cover the betting boxes at the default camera, nothing scrolls, and a camera drag that starts between the bars moves the camera. `pnpm build` and the gzipped JS size against phase 7's, in the commit body.

### Commit 4: Brand in the app

- `pnpm export ../aceface brand` brings A1's files.
- `app/lib/brand.ts`: `BRAND_NAME` ("AceFace" unless the owner renamed). `TopBar` shows `/brand/logo.svg` as an `<img alt={BRAND_NAME}>`, and `/brand/mark.svg` under the `sm` breakpoint.
- `index.html`: the title, a description that says what the game is and that it's play money, `theme-color` set to `--color-surface`'s hex, `<link rel="icon" href="/favicon.ico" sizes="32x32">`, `<link rel="icon" href="/brand/mark.svg" type="image/svg+xml">`, `<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">`, and `og:title`, `og:description`, `og:image` (an absolute URL on the production domain) and `twitter:card`.
- If the owner renamed: `cloudflare.config.ts` adds the new domain, and `worker/index.ts` redirects `aceface.io` as the owner decided, with a Worker test for the 301 and its `Location`.
- Tests: `brand.test.ts` reads `index.html` and checks that its `<title>` is `BRAND_NAME`, and that every local `href` and `content` path under `/` exists in `public/`.
- Verify: `pnpm verify`. In `pnpm dev`, the tab shows the mark, and the top bar shows the logo at 1440 wide and the mark at 390.

### Commit 5: Currency name and symbol

- `app/lib/currency.ts`: `CURRENCY_NAME` takes the owner's name. `formatCredits` becomes `formatAmount(cents)`, the number and the name for text, and `formatNumber(cents)`, the number alone. Every caller moves, phase 6's `announce.ts` included.
- `app/components/Amount.tsx`: the symbol and the number, for every amount on screen. The symbol is a `<span aria-hidden>` colored by `currentColor` through a CSS mask of `/brand/symbol.svg`, so it takes the text color with no SVG import. A visually hidden span carries the name, so a screen reader reads "1,250.00 credits". Negative nets show a minus sign before the symbol.
- If the name isn't "credits", rename every identifier and doc line that says credit: `CENTS_PER_CREDIT` in `game/`, phase 6's chip denominations comments, the tests' descriptions and `docs/rules.md`'s bet limits row.
- The rules dialog (commit 8) and the account menu say the currency is play money with no cash value and can't be bought, as the roadmap's Across phases item asks.
- Tests: `formatAmount` and `formatNumber` for 750, 100,000, 0 and a negative net, as phase 4's tests had for `formatCredits`.
- Verify: `pnpm verify`. `grep -rn '\$[0-9]' app` and `grep -rniw 'dollars\?' app game` find nothing. `docs/rules.md` section 11 says "dollar" on purpose, to define the currency's worth. `grep -rni 'credit' app game` finds nothing if the name changed. In `pnpm dev`, every amount shows the symbol, and VoiceOver or Orca reads the wallet with the name.

### Commit 6: Bet and action bars

- Bet controls, one per seat of yours as phase 7 built them: the amount as an `Amount`, chip buttons for phase 6's `CHIP_DENOMINATIONS` that add to it, Clear, and Place bet. The amount still goes through `clampBetCents`, so a chip button that would pass the limit or the balance stops at it. Withdraw shows once a bet is placed.
- Action buttons in a fixed order (Hit, Stand, Double, Split, Surrender), each with its key as a hint (commit 9 wires the keys) and the seat label phase 7 added. Insurance and even money show as one prompt with Take and Decline.
- Phase 7's Sit dialog (buy-in through the same clamp), Leave, the refill button, the rejection line and "Reconnecting" move onto the new components. The rejection line maps each `RejectReason` to a sentence, such as `insufficientBalance` to "Not enough on this seat for that", instead of the raw reason.
- `app/scene/blackjack/actionOrder.ts`: `orderedButtons(actions)` sorts `buttonsFor`'s result into the fixed order, so buttons don't jump around between hands.
- Tests: chip additions clamp at the max bet and at the balance. `orderedButtons` puts Hit first and Surrender last whatever order the actions come in. Every `RejectReason` has a sentence.
- Verify: `pnpm verify`. In `pnpm dev`, at 390x844, bet with chip buttons, play a hand, and take insurance when the dealer shows an ace (reload until one does). Every button is at least 44 px tall in touch emulation.

### Commit 7: Hand badges

- `layout.ts` gains `handAnchors(view: PublicView)`: one anchor per hand, keyed as phase 6 keys hands, above the hand's first card in the box's frame, plus one for the dealer. It's built from the same slots as `cardLayout`, so an anchor follows a split hand to its new place.
- `HandBadges.tsx` renders a drei `<Html>` per anchor with the total, the bet as an `Amount`, and the result once settled (Blackjack, Win, Push, Lose, Bust, Surrendered) in `--color-positive` or `--color-negative`. It reads `displayedViewAtom`, so a total changes when its card lands, as phase 6 set up. Totals use phase 4's `totalLabel`. The bottom bar's text rows from commit 3 go.
- `<Html>` positions its element in its own `useFrame`, which runs only on frames the demand frameloop renders. Camera moves and tracks invalidate, so the badges follow (**unchecked** against drei 10; Verify checks it). If they lag a frame behind the camera, project the anchors in `TablePlayer`'s frame instead.
- Tests: one anchor per hand and one for the dealer, anchors of split hands at one seat don't overlap, and an anchor's key stays the same from `round` to `lastRound`.
- Verify: `pnpm verify`. On `?replay` with `split-to-limit`, each split hand has its own badge that moves with it. Dragging and dollying the camera keeps badges on their hands, and an idle table still renders no frames in a performance trace.

### Commit 8: Table rules

- `app/scene/blackjack/rulesText.ts`:
  - `rulesPlacard(rules)`: one short line in the style of a table sign, such as "Dealer stands on soft 17 · Blackjack pays 3 to 2 · 6 decks · Bets 1.00 to 500.00 credits".
  - `rulesSummary(rules)`: label and value rows for every `TableRules` field, grouped as the dealer, doubling, splitting, surrender and insurance, bets and timing. Fixed rules from `rules.md` section 12 (blackjack 3 to 2, insurance at half the bet pays 2 to 1, the peek, no double for less) appear as their own rows, since they're what a player asks about. Windows show in seconds. Penetration shows as "Cut card about three quarters in".
- `RulesDialog.tsx`, behind the top bar's Rules button: `Tabs` for Rules and Shortcuts (commit 9 fills the second). The play money line from commit 5 sits at the bottom of Rules.
- The placard sits in the top-left corner under the top bar, and collapses to the dealer rule alone under `sm`.
- Tests: the placard for S17 and H17, and the summary's values for each `doubleOn`, surrender none and late, a split limit of 2 with resplit aces, and bet limits through `formatAmount`. Every `TableRules` key appears in the summary, so a field added later fails the test until it's shown.
- Verify: `pnpm verify`. In `pnpm dev`, the placard matches `DEFAULT_TABLE_RULES`. With a temporary edit, not committed, that creates the local table with `createTableRules({ dealerHitsSoft17: true, surrender: "none" })`, the placard and dialog change to match.

### Commit 9: Keyboard shortcuts

- `app/scene/blackjack/shortcuts.ts`:
  - `SHORTCUTS`: the Keys table as data, each key with its button's label.
  - `shortcutAction(key, actions)`: the `PlayerAction` for a key when that action is in `actions`, and null otherwise. `I` and `N` take or decline whichever of insurance and even money is offered.
  - `isTextEntry(target)`: true for `input` (other than buttons, checkboxes and radios), `textarea`, `select` and `contentEditable`. It takes the fields it reads as a plain object, so it runs in Node.
- `useTableShortcuts()` in `BottomBar`: one `keydown` listener on `window`. It skips `event.repeat`, Ctrl, Alt and Meta, `isTextEntry(event.target)`, and any open Radix dialog. It sends through the same function the buttons call, with the same seat. `B` places the bet for the first of your seats that's open for a bet and has none placed, through the clamp, and `?` opens the rules dialog on Shortcuts.
- Buttons get `aria-keyshortcuts`, and the key hint shows under `pointer-fine:` only.
- The Shortcuts tab lists `SHORTCUTS`.
- Tests: no key appears twice in `SHORTCUTS`. Each key returns its action when legal and null when not. `I` and `N` pick even money when that's what's offered. `isTextEntry` is true for a text input and false for a button. `B` picks your lowest seat with no bet, and nothing when every seat has bet.
- Verify: `pnpm verify`. In `pnpm dev`, play a round from the keyboard alone: Tab into the bet amount, type it, Escape or click out, `B`, then `H` and `S`. Typing "h" into the bet field doesn't hit. Holding `H` hits once. With an account dialog open, `S` does nothing.

### Commit 10: Brand in the scene

- `pnpm export ../aceface cards brand` brings A2's `cards.ktx2` and A3's `felt-logo.ktx2` and `floor.ktx2`.
- `FeltLogo.tsx`: a plane just above the felt at the table's centre line, between the dealer's row and the insurance line, with `felt-logo.ktx2` through phase 5's shared KTX2 loader, `transparent`, `depthWrite: false`, a polygon offset so it doesn't z-fight the felt, and `receiveShadow`. Its size and place are constants in `app/lib/table.ts`, tuned by eye.
- The floor plane from phase 5 takes `floor.ktx2` with `RepeatWrapping` and a repeat from `FLOOR_TILE_SIZE`.
- Tests: none new. Phase 5's and 6's GLB and card tests cover the card file.
- Verify: `pnpm verify`. In `pnpm dev`, a face-down hole card shows the new back, the logo reads the right way round from the player's side, the logo sits under the cards and the `ContactShadows`, and the floor shows no seams. The network panel shows each texture loaded once. The commit body records the added bytes and GPU memory against phase 6's numbers.

### Commit 11: Docs

- `AGENTS.md`:
  - "UI components" describes the new theme and its tokens, the contrast test, `?styleguide`, `Amount`, and where brand files come from. The neobrutalism link goes.
  - The rendering pipeline section describes the top bar, the bottom bar, the hand badges and the placard.
  - The keys, and the rule that a new action gets a key in `SHORTCUTS` and a row in the Keys table.
  - The project line uses `BRAND_NAME`'s name, and the domain if it changed.
- `README.md`: the name, and the domain if it changed.
- `docs/rules.md`: section 11's Money line drops "called credits until it has a name" for the name, section 12's bet limits row names the currency, and section 8's felt note says the rule shows on the placard.
- `aceface-assets` `README.md` and `AGENTS.md`: the brand build, its sources and the `brand` export part.
- `docs/ROADMAP.md`: check the phase 8 box. In Across phases, check "Play money only" if commit 5 covered all of it.
- Verify: `pnpm verify`, and `grep -rn "neobrutalism-components\|formatCredits\|Navbar\|JoinRoom" AGENTS.md README.md docs app` finds nothing.

## Decisions

- **Two directions, picked from mocks.** Taste decides this one, so the owner picks after seeing both on the table, and the plan builds either. See Design. Keeping the Radix wrappers keeps their keyboard and screen reader behavior, so either is a restyle of thirteen or fewer files, not a new component library.
- **A color per action.** Both directions color each action. Players learn where Hit and Stand are by color as well as by label, and the key hint takes the same color.
- **Keep the name and domain unless the owner wants a change.** See Decisions for the owner first. Internal names stay `aceface` either way.
- **The symbol is a drawn glyph, the name is text.** A Unicode sign would either be a real currency's or a lookalike of one. A mask in `currentColor` keeps it in the text's color without adding `vite-plugin-svgr`.
- **Brand files flow through `aceface-assets`.** The rasters (ICO, PNGs, KTX2) need a build, and the pipeline already has sharp and `ktx`. The SVGs ride along so one export brings a consistent set.
- **The felt logo is a decal, not a felt edit.** The felt map's halves are mirrored, so a logo painted into it reads backwards on one side. A plane above the felt also lets the logo change without rebuilding the table.
- **Rules show on a placard and in a dialog.** The placard replaces the dealer rule phase 5 took off the felt and is always in view. The dialog has everything, including fixed rules people ask about.
- **Badges for every seat.** Seven seats share one table, and reading another player's 20 is part of watching a round. Announcements stay scoped to your seat, as phase 6 decided.
- **Single-letter keys with no modifiers.** They're what blackjack trainers and online tables use, and Ctrl or Alt combinations collide with the browser. Ignoring text fields, dialogs and repeats keeps a stray key from costing money.
- **A style guide page instead of component tests.** Vitest runs in Node (phase 1). The page shows every state for the owner's sign-off and for checking a change by eye, and pure functions carry the tests.

## Risks

- **Brand decisions stall the PR.** Commits 4 to 10 wait on the owner's logo, name and symbol. Commit 1 can land on the branch first, and 2 and 3 once the direction is picked; if the wait runs long, split them into their own PR.
- **`<Html>` and the demand frameloop.** If the badges lag behind the camera, they move into `TablePlayer`'s frame (commit 7). That's the fallback, not a redesign.
- **Phase 7's HUD shape.** Commits 3 and 6 restyle what phase 7 built. If its components differ from its plan, follow what landed.
- **Soft brutal on a phone.** Outlines and shadow offsets take width a 390 px screen doesn't have. If the bottom bar doesn't fit there, commit 3 drops the hard shadow under `pointer-coarse:` before shrinking the buttons.
- **The felt logo against the cards.** A logo too bright or too large competes with the cards. Commit 10 tunes it by eye; the opacity is a constant.

## Scope mapping

The roadmap's phase 8 section shrinks to one box when this plan lands. This maps what it listed to commits.

| Roadmap item                                               | Commit             |
| ---------------------------------------------------------- | ------------------ |
| Overhaul the design and UI, rework or replace neobrutalism | 1, 2, 3, 6, 7      |
| Show the table's rules in the UI                           | 8                  |
| Keyboard shortcuts for the table actions                   | 9                  |
| Branding: name, logo, favicon, domain                      | Owner first, A1, 4 |
| The currency's name and symbol, replacing `CURRENCY_NAME`  | Owner first, 5     |
| The felt texture and card back as branding surfaces        | A2, A3, 10         |
| Across phases: state that play money has no cash value     | 5                  |

## Done when

- `pnpm verify` passes with the contrast, brand, currency, rules text, shortcut and anchor tests.
- The old theme's tokens (`--color-bg`, `--color-main`, `--color-mainAccent`, `--shadow-base`) and its hover translate are gone, every `components/ui/` file has an importer, and `?styleguide` shows every component state in dev builds only.
- In `pnpm dev`, at 390x844 and 1440x900, a round plays with the new bars and badges, every amount shows the symbol, the placard matches the table's rules, and a whole round plays from the keyboard.
- The tab shows the new favicon, the top bar the logo, a face-down card the new back, and the felt the logo, the right way round.
- The phase 8 box in `docs/ROADMAP.md` is checked, and `AGENTS.md` describes the theme, the layout and the keys.
