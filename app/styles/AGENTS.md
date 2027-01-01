# app/styles and app/components/ui

The design's tokens and the UI wrappers. The root `AGENTS.md` has the rules that hold everywhere.

- Tailwind 4 through `@tailwindcss/vite`. The design's tokens live in `app/styles/globals.css` (see UI components).

`components/ui/` are shadcn-style Radix wrappers (`import * as` allowed here by `oxlint.config.ts`). Forms use react-hook-form + zod. Nothing imports SVGs as components; add `vite-plugin-svgr` when something does.

`DESIGN.md` is the design, and its front matter has the values. Read it before changing how anything in the HUD looks. `globals.css` has the same values as Tailwind tokens in one `@theme`: the colors, a size per role (`text-action`, `text-side`, `text-state` and so on) and the breakpoints `narrow`, `bar` and `wide`, which are the only three, since Tailwind's own are removed (`max-narrow:` is for the narrowest phones, under 360px). A new size also goes in `TEXT_SIZES` (`lib/utils.ts`), or `cn` drops it beside a text color. The sizes the bar's keys share are there too, as `--spacing-*`: `keys` for all of them, `side-key`, `side-key-short` and `lip`. A new one also goes in `SPACING_SIZES`, or `cn` keeps it beside the size it replaces. `caps` is the condensed capitals for nearly everything short, `key` a key's lip, press, focus and hint ring, and `focus-ring` the ring for everything that isn't a key. `slider` is a range input with a square knob, and needs `--slider-fraction`. Fonts are Sofia Sans Extra Condensed and Semi Condensed, from Fontsource.

- `theme.test.ts` reads `globals.css` and checks every pair in `CONTRAST_PAIRS` (`styles/contrast.ts`): 4.5:1 for text on the surfaces and on each fill, and 3:1 for the rings and borders. It holds the wordmark's two colors to 3:1 on `ROOM_COLOR`, the dark behind it. A disabled key's text is under that on purpose and isn't in it. It also holds the front matter's colors and text sizes to the theme's, so change both together. Vitest stubs CSS, `?raw` included, so `vitest.config.ts` lets `globals.css` through.
- The Dev panel's Style guide switch shows `app/dev/StyleGuide.tsx` over the table: every token with its contrast ratio and every wrapper in each state. Restyle a wrapper there before using it in the HUD.
- Amounts go through `formatAmount` (no decimals unless there are cents) and name the currency only where a bare number wouldn't say what it counts. The currency is credits. The wallet shows a rendered brass coin, `credits/coin.webp` in `assets.json`, in place of the name, and keeps the name for a screen reader. `aceface-assets` builds the coin, and it's never redrawn as an SVG. Everywhere else uses the word.
- Logo art is in `brand/`. The app imports an SVG's URL from there and draws it as a CSS mask, so it takes its color from the tokens.
