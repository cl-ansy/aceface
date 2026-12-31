# app/dev

The replay page and the Dev panel. The root `AGENTS.md` has the rules that hold everywhere.

## Replay page

`?replay`, in any build and at any table's address, mounts `app/dev/ReplayPanel.tsx` over the table. It plays any scenario variant from `docs/scenarios/` through the same connection binding and timeline, viewed from its lowest seat, with play, step, a step interval, reconnect, restart and a reduced-motion switch. The names and round counts on it are made up, since a scenario has none. `main.tsx` loads it as a chunk of its own, only on `?replay`, where it never makes a table opener. `startReplay` makes the timeline that every scenario is bound to. While the Dev panel is open, the Replay panel moves clear of it.

## Lobby page

`?lobby` mounts `app/scene/dev/lobby/LobbyPage.tsx`, the 3D lobby with no table to connect to and no guest, to glide to its tables, swap a low one for the full one and read what each costs. It can show two tables of each game, as many as a lobby can have.

## Dev panel

`?dev`, in any build and on every page, `?replay` included, opens `app/dev/DevPanel.tsx` under the wordmark as the page loads, in a root of its own under the same `atomStore`. `?dev` lasts for one page load, since the router rewrites the address without it, so add it again after a refresh. Its switches take effect in place, and a reload turns them off again. Stats (`statsAtom` in `app/scene/dev/statsAtom.ts`) mounts `app/scene/dev/Stats.tsx`, which renders every frame and shows the frame rate, triangles and draw calls, in a Suspense boundary of its own. Stats and the style guide load through `orLoadFailed`, so if a chunk doesn't load, as after a deploy, a note takes its place and the table stays up. The demand frameloop otherwise renders only when something changes, so measure with it on. The Style guide switch shows the style guide. Lamp brightness turns every lamp up or down (`lampBrightnessAtom` in `app/scene/common/lighting/lampLevel.ts`), in the lobby and at a table. The panel also links to the replay page, which is a query param and reloads, and keeps `dev` in the address so the panel is still there, since `main.tsx` chooses between a replay and a table once, as it starts. Everything in the panel works in every build, and nothing in it is gated on `import.meta.env.DEV`. The panel, Stats and the style guide load as chunks of their own, the panel's only on `?dev`. A new flag is an atom or the panel's own state, with a switch in the panel.
