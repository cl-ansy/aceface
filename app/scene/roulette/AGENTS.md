# app/scene/roulette

The roulette table, its wheel and its HUD, on `/?roulette`. `../AGENTS.md` covers the canvas and the models, and `../common/timeline/AGENTS.md` what the motion runs on. The root `AGENTS.md` has the rules that hold everywhere.

- The latest view has the number as the ball starts, so everything here reads `displayedRouletteViewAtom`. A ball is rolling while that view's `round` isn't null. Its phase is already `waiting` by then.
- A spin is a function of time (`timeline/spin.ts`), and ends in the drawn pocket because the ball's angle is counted from that pocket once it's on the wheel. The hops and times can be tuned by eye. `spin.test.ts` holds the ball off the deflectors and the dividers.
- The wheel always stops with the winning pocket at the front (`restAzimuth`), or the turret can hide it. That place comes from the pocket alone, so a reconnect moves nothing.
- The ball lands at `BALL_LANDS_MS`, and the wheel has to stop inside the engine's `SPIN_MS`.
- No test catches a wrong starting angle, since the wheel's mesh is its own mirror image. After changing the model, `pocketAngle` or the spin's angles, spin `/?roulette=17`, `=0`, `=00` and `=8` and check the print beside the ball against the bar.
