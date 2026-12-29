# app/dev

The replay page and the Dev panel. The root `AGENTS.md` has the rules that hold everywhere.

## Replay page

`?replay`, in any build and at any table's address, mounts `app/dev/ReplayPanel.tsx` over the table. It plays any scenario variant from `docs/scenarios/` through the same connection binding and timeline, viewed from its lowest seat, with play, step, a step interval, reconnect, restart and a reduced-motion switch. The names on it are made up, since a scenario has none. `main.tsx` loads it as a chunk of its own, only on `?replay`, where it never makes a table opener. `startReplay` makes the timeline that every scenario is bound to. While the Dev panel is open, the Replay panel moves clear of it.

## Lobby page

`?lobby` mounts `app/scene/dev/lobby/LobbyPage.tsx`, the 3D lobby with no table to connect to and no guest, to glide to its tables, swap a low one for the full one and read what each costs. It can show two tables of each game, as many as a lobby can have.

## Lamp page

`?lamp` mounts `app/scene/dev/lamp/LampPage.tsx`, the blackjack table under the lamp designed in Blender for #285, to compare live light with the renders of it. It switches between today's light, one spotlight and four, has the renders' two cameras, slides a card and three chips over the felt, and times a light's frames, waiting for the GPU after each. Only today's light has the cards' and the foil's glow, and only the lamp's have matte cards. The lamp's numbers in `lamp.ts` are copied from the renders' `lamp.json`, and `REFLECTED_SHARE` splits its light between the spotlights and the environment map, so raising one lowers the other.

## Dev panel

On every page, production included, Dev in the table's menu opens `app/dev/DevPanel.tsx` under the wordmark, in a root of its own under the same `atomStore`. Its switches take effect in place, and a reload turns them off again. Stats (`statsAtom` in `app/scene/dev/statsAtom.ts`) mounts `app/scene/dev/Stats.tsx`, which renders every frame and shows the frame rate, triangles and draw calls, in a Suspense boundary of its own. Stats and the style guide load through `orLoadFailed`, so if a chunk doesn't load, as after a deploy, a note takes its place and the table stays up. The demand frameloop otherwise renders only when something changes, so measure with it on. The Style guide switch shows the style guide. The panel also links to the replay page, which is a query param and reloads, since `main.tsx` chooses between a replay and a table once, as it starts. Everything in the panel works in every build, and nothing in it is gated on `import.meta.env.DEV`. The panel, Stats and the style guide load as chunks of their own. A new flag is an atom or the panel's own state, with a switch in the panel.
