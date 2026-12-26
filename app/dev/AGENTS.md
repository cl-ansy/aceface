# app/dev

The replay page, the roulette page's param and the Dev panel. The root `AGENTS.md` has the rules that hold everywhere.

## Replay page

`/?replay`, in any build, mounts `app/dev/ReplayPanel.tsx` over the table. It plays any scenario variant from `docs/scenarios/` through the same connection binding and timeline, viewed from its lowest seat, with play, step, a step interval, reconnect, restart and a reduced-motion switch. The names on it are made up, since a scenario has none. `main.tsx` loads it as a chunk of its own, only on `?replay`. While the Dev panel is open, the Replay panel moves clear of it.

## Roulette page

`/?roulette`, in any build, opens a roulette table on a `LocalTable`, whatever `VITE_TABLE_CONNECTION` says, with credits a refresh starts again. `/?roulette=17` has every spin land on 17, and a value that isn't on the wheel is ignored. It has no menu, so open the Dev panel before following its link if you want it there.

## Dev panel

On every page, production included, Dev in the table's menu opens `app/dev/DevPanel.tsx` under the wordmark, in a root of its own under the same `atomStore`. Its switches take effect in place, and a reload turns them off again. Stats (`statsAtom` in `app/scene/dev/statsAtom.ts`) mounts `app/scene/dev/Stats.tsx`, which renders every frame and shows the frame rate, triangles and draw calls, in a Suspense boundary of its own. Stats and the style guide load through `orLoadFailed`, so if a chunk doesn't load, as after a deploy, a note takes its place and the table stays up. The demand frameloop otherwise renders only when something changes, so measure with it on. The Style guide switch shows the style guide. The panel also links to the replay page and the roulette page, which are query params and reload, since each has to choose its connection before `main.tsx` binds one. Everything in the panel works in every build, and nothing in it is gated on `import.meta.env.DEV`. The panel, Stats and the style guide load as chunks of their own. A new flag is an atom or the panel's own state, with a switch in the panel.
