# app/scene/roulette

The roulette table, its wheel and its HUD, at `/t/roulette` and at any table whose code is roulette's. `../AGENTS.md` covers the canvas and the models, and `../common/timeline/AGENTS.md` what the motion runs on. The root `AGENTS.md` has the rules that hold everywhere.

- The latest view has the number as the ball starts, so everything here reads `displayedRouletteViewAtom`. A ball is rolling while that view's `round` isn't null. Its phase is already `waiting` by then.
- A spin is a function of time (`timeline/spin.ts`), and ends in the drawn pocket because the ball's angle is counted from that pocket once it's on the wheel. The hops and times can be tuned by eye. `spin.test.ts` holds the ball to the drawn pocket. After changing the path, watch some spins in the browser at `/t/roulette` for the ball passing through the deflectors or the dividers.
- The wheel always stops with the winning pocket at the front (`restAzimuth`), or the turret can hide it. That place comes from the pocket alone, so a reconnect moves nothing.
- The ball lands at `BALL_LANDS_MS`, and the wheel has to stop inside the engine's `SPIN_MS`.
- A spin's sounds (`timeline/spinSounds.ts`) are the same whatever the number, or they'd give it away before the ball lands. Your result waits for the ball.
- No test catches a wrong starting angle, since the wheel's mesh is its own mirror image. After changing the model, `pocketAngle` or the spin's angles, run `VITE_TABLE_CONNECTION=local pnpm dev`, open `/t/roulette` and spin until four numbers from different quarters of the wheel have landed. Check the print beside the ball against the bar and the newest recent number.
- Whether a chip can go down is `isBettingOpenAtom`, never `caughtUpAtom` or the displayed view alone. A second spin can lock while the wheel still turns, and a tap then would land in the next window.
- The balance a chip is checked against is the displayed one. The latest has the winnings while the ball rolls.
- The layout's views in `camera/views.ts` are fitted between the header and the keys, and `views.test.ts` holds them clear. After changing the HUD's height, change `HEADER_PX` or `BAR_PX`. They leave out `SavePrompt` on purpose, which covers part of the layout on an upright phone and is hidden under 480px high.
- The camera's controls end its turn at any press, and hear it after the canvas does. A press that aims, by a finger, a mouse or a pen, goes through `holdStill`, and any other press through `resumeAfterClick`, or a click leaves the camera between two views.
- A page that reloads or reconnects during a spin doesn't play the rest of the roll, though `ballLandsAt` says it's still on. It shows the ball in its pocket and how the spin ended at once.
- How a spin ended is cleared once it's been held (`../common/timeline/AGENTS.md`), counted from `WATCH_LANDED_MS` after the ball lands, wherever the camera is, or from `ballLandsAt` on joining. The ball and the recent numbers stay. A window that closes with no bets keeps the table's `lastRound`, so `betsLocked` alone never means a new round.
- `LayoutButtons` is the layout for a keyboard and a screen reader, and the line round what's lit is its focus mark. Anything a tap can do has to work there too.
- A chip goes on the spot that's lit, never on one looked up as the pointer lifts. The camera can move under a pointer that doesn't.
- Spot ids come from `SPOTS`, never built.
