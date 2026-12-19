# Phase 10 plan: brand and online UI

Plan for roadmap phase 10. The brand gets a logo, a favicon set, a currency name and symbol, a card back, a logo on the felt and a floor. Phase 7's online pieces, which it built plainly on phase 8's components and bars, get their design: Sit buttons at the boxes, an account menu, the connection line and a sentence for every rejection.

This plan was split out of the phase 8 plan on 2026-12-19, when phase 8 moved ahead of phase 7. Phases 4 and 5 have merged, and phases 6 to 8 haven't as this is written. Codebase claims come from `main` at `06c0595`, which has phase 4, or `0d97710`, which adds phase 5, and say which. Claims from the phase 5 to 8 plans say which. Library claims are marked **checked** with what was run or read, or **unchecked**. Checks ran on 2026-12-18.

## Starts after

- Phases 7 and 8, merged. Phase 8 lands the theme and the bars, and phase 7 puts its seat picker, account dialogs, connection line and rejection line in them.
- Rebase onto `main` once both are in, and re-check every "Where things stand" item marked as coming from a plan against what landed. File names below that a plan introduced (`TableCorner.tsx`, `BottomBar.tsx`, `layout.ts`, `chips.ts`, `session.ts`) are the plans' names.

## Decisions for the owner first

Commit 3 needs none of these. Commits 1, 2 and 4 need them.

**You:** decide the name and the domain. I'd keep AceFace and `aceface.io`.

- Phase 7 ties the live service to the domain: the Turnstile widget's hostnames, the email sender domain and the session cookie. A move signs everyone out, and a guest without an email loses their account and wallet for good, since Better Auth's cookie is per host and a guest has no way to sign back in (phase 7 plan, commit 4: only an email signs in to an existing account).
- The Worker, the D1 databases, the repo and the package keep the name `aceface` either way. They're ids nobody sees, and the Durable Object namespace and the D1 bindings hang off the Worker's name. Whether a Worker with Durable Objects can be renamed in place is **unchecked**, and nothing here needs it.
- If you rename anyway, the move is its own **You:** list before commit 1, done while there are few users: register the domain on Cloudflare, add it to the Turnstile widget's hostnames and as an Email Service sender domain (phase 7's commit 4 path), and say whether `aceface.io` redirects. Commit 1 then adds the domain to `domains` in `cloudflare.config.ts` and, if it redirects, a 301 in `worker/index.ts` for requests whose host is `aceface.io`, so the redirect deploys through Workers Builds like any other code.

**You:** pick the currency's name and draw or approve its symbol.

- The name reads after an amount, as in `1,250.00 credits`, and in screen reader announcements ("You win 15.00 credits"). Keep it clear of card and chip words, since phase 6's announcements already say "ace", "king" and "chips". "credits" is fine to keep.
- The symbol is a drawn glyph, an SVG, never `$`, `¢` or another real currency's sign (made-up currency rule, roadmap Across phases). It shows before amounts in the UI, and text-only places (announcements, the page title, aria labels) use the name.

**You:** supply the logo, or approve one an agent draws.

- I'd have you make or commission it, since it's the brand. Hand over `logo.svg` (wordmark), `mark.svg` (a square mark that reads at 16 px) and `symbol.svg` (the currency glyph), all single-color paths with no text elements and no embedded rasters, into `aceface-assets/sources/brand/`. Your working files (`.fig`, `.ai`) can sit beside them.
- If an agent draws it: a wordmark set in an OFL-licensed font with the letters converted to paths, and a monogram mark. The agent stops after drawing three options for each and waits for your pick.
- Brand fonts in the UI must be OFL or similar, self-hosted through `@fontsource`, as phase 8's theme font is.

## Where things stand

- Phase 8 has no header bar. `TableCorner`, a panel in the top-right corner, holds the rules button and the wallet, and phase 7 adds the connection line and the account controls to it. The name shows nowhere on screen, only in the page title. `BottomBar` holds the bet control and the actions, and `HandBadges` puts a badge above every hand and an amount tag by its chips, through `handAnchors` (phase 8 plan, commits 3 to 5).
- Phase 7 adds a Sit button for each empty seat, a buy-in dialog, a bet control and Leave per seat of yours, "Keep your account", "Sign in" and "Sign out" (disabled while seated), a refill button, the last rejection as one line, and "Reconnecting" while disconnected (phase 7 plan, commit 10). Where it puts the Sit buttons and how the account controls open aren't set by its plan.
- Phase 8 deletes the `DropdownMenu` wrapper, since nothing used it then (phase 8 plan, commit 1).
- `app/lib/currency.ts` has `CURRENCY_NAME = "credits"` and `formatCredits(cents)`, giving `1,000.00 credits` with `en-US` grouping. `game/blackjack/rules.ts` has `CENTS_PER_CREDIT` (**checked**, `main`). Phase 8's placard, badges and rules dialog, and phase 7's wallet and buy-in, all write amounts through `formatCredits` (phase 7 and 8 plans).
- The felt map holds two mirrored halves, so anything drawn into it in UV space shows mirrored on one side (`docs/rules.md` section 12, Seat count).
- The card back is a crop of the tykryk pack's `back_1.jpg` inside a white margin, at 256x360, and phase 6 packs it as layer 52 of `cards.ktx2` (phase 5 plan A1, phase 6 plan A1). The floor is a plain dark plane at y = 0 whose look phase 5 left to a later phase (phase 5 plan, commit 5).
- `aceface-assets/sources/carpets/` has unknown provenance, and its `AGENTS.md` says nothing built from it ships (**checked**, read). The floor can't use it.
- `public/favicon.ico` is the only icon, and `index.html` has a title, a description and the icon link, with no `theme-color`, Apple touch icon or Open Graph tags (**checked**, `main`).

## Out of scope

- The theme, the layout, the hand badges, the rules placard and dialog, and the keys. Phase 8.
- Countdowns for the betting window, insurance and turns. The view has no deadline, and a countdown belongs in its own backlog item.
- Sound, settings, a lobby, a router, player names and avatars, and chat.
- New game rules and rule text on the felt.
- Renaming the Worker, the repo, the D1 databases or the package.

## How the work splits

Two repos, as in phases 5 and 6. `aceface-assets` builds the raster brand files from the owner's SVGs: A1 needs the logo decision, and A2 and A3 need A1. This repo's PR has five commits, each passing `pnpm verify` and its own Verify line. Commit 3 needs no owner decision. Commit 1 brings the brand files over and needs A1, commit 2 needs the currency decision, and commit 4 needs A2 and A3. Nothing is pushed until the owner asks.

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

### Commit 1: Brand in the app

- `pnpm export ../aceface brand` brings A1's files.
- `app/lib/brand.ts`: `BRAND_NAME` ("AceFace" unless the owner renamed). `TableCorner` starts with `/brand/logo.svg` as an `<img alt={BRAND_NAME}>`, putting the name back on screen, and `/brand/mark.svg` under the `sm` breakpoint.
- `index.html`: the title, a description that says what the game is and that it's play money, `theme-color` set to `--color-surface`'s hex, `<link rel="icon" href="/favicon.ico" sizes="32x32">`, `<link rel="icon" href="/brand/mark.svg" type="image/svg+xml">`, `<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">`, and `og:title`, `og:description`, `og:image` (an absolute URL on the production domain) and `twitter:card`.
- If the owner renamed: `cloudflare.config.ts` adds the new domain, and `worker/index.ts` redirects `aceface.io` as the owner decided, with a Worker test for the 301 and its `Location`.
- Tests: `brand.test.ts` reads `index.html` and checks that its `<title>` is `BRAND_NAME`, and that every local `href` and `content` path under `/` exists in `public/`.
- Verify: `pnpm verify`. In `pnpm dev`, the tab shows the mark, and the corner panel shows the logo at 1440 wide and the mark at 390.

### Commit 2: Currency name and symbol

- `app/lib/currency.ts`: `CURRENCY_NAME` takes the owner's name. `formatCredits` becomes `formatAmount(cents)`, the number and the name for text, and `formatNumber(cents)`, the number alone. Every caller moves: phase 6's `announce.ts`, phase 7's wallet and buy-in, and phase 8's placard, badges and rules dialog.
- `app/components/Amount.tsx`: the symbol and the number, for every amount on screen. The symbol is a `<span aria-hidden>` colored by `currentColor` through a CSS mask of `/brand/symbol.svg`, so it takes the text color with no SVG import. A visually hidden span carries the name, so a screen reader reads "1,250.00 credits". Negative nets show a minus sign before the symbol.
- If the name isn't "credits", rename every identifier and doc line that says credit: `CENTS_PER_CREDIT` in `game/`, phase 6's chip denominations comments, phase 7's `clampBuyInCents` doc, the tests' descriptions and `docs/rules.md`'s bet limits row.
- Tests: `formatAmount` and `formatNumber` for 750, 100,000, 0 and a negative net, as phase 4's tests had for `formatCredits`.
- Verify: `pnpm verify`. `grep -rn '\$[0-9]' app` and `grep -rniw 'dollars\?' app game` find nothing. `docs/rules.md` section 11 says "dollar" on purpose, to define the currency's worth. `grep -rni 'credit' app game` finds nothing if the name changed. In `pnpm dev`, every amount shows the symbol, and VoiceOver or Orca reads the wallet with the name.

### Commit 3: Online UI

- Sit buttons: each empty seat's Sit button sits at its betting box, anchored through phase 8's `handAnchors` like a badge, and opens phase 7's buy-in dialog.
- Account menu: phase 7's account controls move behind one menu at the corner panel's end. `DropdownMenu` comes back from git history with phase 8's tokens and a place in the style guide. "Keep your account", "Sign in" and "Sign out" become menu items, still disabled while seated as phase 7 set them.
- Connection line: "Reconnecting" in the corner panel, in `--color-negative`, with `role="status"` so a screen reader hears it once.
- Rejections: `rejectionText(reason)` maps each `RejectReason` to a sentence, such as `insufficientBalance` to "Not enough on this seat for that", instead of the raw reason.
- Several seats: the bottom bar stacks one bet row per seat of yours, up to `MAX_SEATS_PER_PLAYER`, each labeled with its seat, and fits at 390 wide.
- Tests: every `RejectReason` has a sentence, and no two share one.
- Verify: `pnpm verify`. In `pnpm dev` against the local Worker, at 390x844 and 1440x900: sit from a box in two seats, bet both from the bottom bar, open the account menu while seated and see its items disabled, and stop the Worker to see "Reconnecting" until it's back.

### Commit 4: Brand in the scene

- `pnpm export ../aceface cards brand` brings A2's `cards.ktx2` and A3's `felt-logo.ktx2` and `floor.ktx2`.
- `FeltLogo.tsx`: a plane just above the felt at the table's centre line, between the dealer's row and the insurance line, with `felt-logo.ktx2` through phase 5's shared KTX2 loader, `transparent`, `depthWrite: false`, a polygon offset so it doesn't z-fight the felt, and `receiveShadow`. Its size and place are constants in `app/lib/table.ts`, tuned by eye.
- The floor plane from phase 5 takes `floor.ktx2` with `RepeatWrapping` and a repeat from `FLOOR_TILE_SIZE`.
- Tests: none new. Phase 5's and 6's GLB and card tests cover the card file.
- Verify: `pnpm verify`. In `pnpm dev`, a face-down hole card shows the new back, the logo reads the right way round from the player's side, the logo sits under the cards, and the floor shows no seams. The network panel shows each texture loaded once. The commit body records the added bytes and GPU memory against phase 6's numbers.

### Commit 5: Docs

- `AGENTS.md`:
  - "UI components" adds `Amount`, the account menu, and where brand files come from.
  - The project line uses `BRAND_NAME`'s name, and the domain if it changed.
- `README.md`: the name, and the domain if it changed.
- `docs/rules.md`: section 11's Money line drops "called credits until it has a name" for the name, and section 12's bet limits row names the currency.
- `aceface-assets` `README.md` and `AGENTS.md`: the brand build, its sources and the `brand` export part.
- `docs/ROADMAP.md`: check the phase 10 box. In Across phases, check "Play money only" if commit 2 covered all of it.
- Verify: `pnpm verify`, and `grep -rn "formatCredits" AGENTS.md README.md docs/rules.md app` finds nothing.

## Decisions

- **After phases 7 and 8.** The online pieces need phase 7 to exist and phase 8's bars to sit in. The domain decision touches what phase 7 ties to the domain, so it's made once the live service is known.
- **Keep the name and domain unless the owner wants a change.** See Decisions for the owner first. Internal names stay `aceface` either way.
- **The symbol is a drawn glyph, the name is text.** A Unicode sign would either be a real currency's or a lookalike of one. A mask in `currentColor` keeps it in the text's color without adding `vite-plugin-svgr`.
- **Brand files flow through `aceface-assets`.** The rasters (ICO, PNGs, KTX2) need a build, and the pipeline already has sharp and `ktx`. The SVGs ride along so one export brings a consistent set.
- **The felt logo is a decal, not a felt edit.** The felt map's halves are mirrored, so a logo painted into it reads backwards on one side. A plane above the felt also lets the logo change without rebuilding the table.
- **Sit at the box.** A real table's open seat is its empty box, and the badge anchors already place things there.

## Risks

- **Brand decisions stall the PR.** Commits 1, 2 and 4 wait on the owner's logo, name and symbol. Commit 3 can land on the branch first; if the wait runs long, split it into its own PR.
- **Phase 7's UI shape.** Commit 3 reworks what phase 7 built. If its components differ from its plan, follow what landed.
- **The felt logo against the cards.** A logo too bright or too large competes with the cards. Commit 4 tunes it by eye; the opacity is a constant.

## Scope mapping

The roadmap's phase 10 section shrinks to one box when this plan lands. This maps what it listed to commits.

| Roadmap item                                              | Commit             |
| --------------------------------------------------------- | ------------------ |
| Branding: name, logo, favicon, domain                     | Owner first, A1, 1 |
| The currency's name and symbol, replacing `CURRENCY_NAME` | Owner first, 2     |
| The felt texture and card back as branding surfaces       | A2, A3, 4          |
| The design of phase 7's online pieces                     | 3                  |
| Across phases: no `$`, a made-up symbol                   | 2                  |

## Done when

- `pnpm verify` passes with the brand, currency and rejection text tests.
- In `pnpm dev`, every amount shows the symbol, empty seats show Sit at their boxes, and the account menu and connection line work at 390x844 and 1440x900.
- The tab shows the new favicon, the corner panel the logo, a face-down card the new back, and the felt the logo, the right way round.
- The phase 10 box in `docs/ROADMAP.md` is checked, and `AGENTS.md` names the brand and describes `Amount`.
