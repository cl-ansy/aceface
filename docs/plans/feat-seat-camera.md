# Backlog plan: a camera from your seat

## Goal

The camera opens behind your seat, looking across the felt toward the dealer, the way a player sits at a real table. Dragging swings it along the rail from seat to seat, always facing the dealer, and stops at the rail's ends. Sitting somewhere else brings the camera round to the new seat. A spectator opens on the centre seat's view.

Claims are marked **checked** (with what was read or run), **computed**, or **unchecked**. Checks ran on 2026-12-19 against `main` at `a2961bf` and the `camera-controls` 3.1.2 package from npm, the version `package.json` resolves.

## As built

The build differs from the design below where tuning or review moved it. The owner signed off on the seat view and the orbit on 2026-12-19.

- The start view is 13.5 from the rail centre at 39 degrees, where the plan had 20 at 53, which made the cards much harder to read. For the centre seat that orbit pose is the old overhead camera's position, (0, 20, 4).
- `FOCAL_OFFSET_Y` of 4 moves the camera down its own up axis, about 2.5 down and 3.1 back from the start view, so the table rides above the bottom bar. `cameraPosition` says where the camera ends up.
- `MAX_POLAR` is 62 degrees, not 70. The focal offset lowers the camera more the lower the view, and at 70 degrees and `MIN_DISTANCE` it put the camera below the felt. At 62 it stays about 1 above the rail's top.
- The home azimuth comes from your box, not your cup holder (`seatHomeAzimuth` in `layout.ts`), since the boxes fan out less than the seats and seat 1's hand ran off a portrait phone.
- `FULL_SIZE_DISTANCE` is the dealer's badge's distance from the farthest seat's start view, so your badges and the dealer's open at full size from any seat.
- The dealer's badge uses `text-base`, your badge's text size, since its total is the other one you play by.

## Where things stand

- `TableControls` wraps drei's `CameraControls`. A mount effect keyed on the camera calls `setLookAt` from `START_POSITION` `(0, 20, 4)` to `START_TARGET`, the felt centre `(0, TABLE_HEIGHT, 0)`, without a transition, then `invalidate()`. That's 11.24 from the target, 20.9 degrees from straight down. Distance runs 10 to 50, and polar and azimuth have no limits (**checked**, `app/scene/common/controls/TableControls.tsx`, and **computed**).
- Mouse buttons: left does nothing, right trucks, the wheel and the middle button dolly. Touches keep `camera-controls`' defaults: one finger rotates, two dolly and truck, three truck (**checked**, `TableControls.tsx` and the 3.1.2 constructor). So a phone can already orbit freely around the felt centre, and a mouse can't orbit at all.
- `camera-controls` measures azimuth with three's `Spherical`, as `atan2(dx, dz)` from the target, and polar from +y. `minAzimuthAngle`, `maxAzimuthAngle`, `minPolarAngle` and `maxPolarAngle` clamp every move, `setLookAt` and `rotateTo` take an `enableTransition` flag, and `dollyToCursor` is off by default (**checked**, 3.1.2's `index.d.ts` and `camera-controls.module.js`).
- `app/lib/table.ts` has `CUP_HOLDERS` in seat order and a private `RAIL_CENTRE` at `(0, -4.45)`, which `boxPlacement` and `stoolPlacement` already measure angles from with the same `atan2(dx, dz)`. Stools stand 14.68 out from it (**checked**).
- Each seat's angle round the rail centre, through its cup holder: seat 1 88.4 degrees, seat 2 58.5, seat 3 29.2, seat 4 0, and seats 5 to 7 the mirror. The rail's ends, where a circle of the rail's front radius 10.82 meets the dealer's edge at z = -6.296, sit at ±99.8 degrees (**computed**, from `CUP_HOLDERS` and phase 9's measurements).
- `youAtom` in `app/state/blackjackAtoms.ts` is `tableViewAtom`'s `you`, a new object with every view since it carries the actions. `TableView.you` is `{ seat, actions }` or null for a spectator (**checked**). `LocalTable` seats the player at `LOCAL_SEAT`, 3, and the replay page views from a scenario's lowest seat (**checked**).
- `badgePlacement.ts` draws a badge at full size from `FULL_SIZE_DISTANCE`, 11.2, today's start distance, and shrinks it past that (**checked**). A camera pulled back to a seat's view shrinks every badge unless that constant follows.
- `bindMotionPreferences` reads `(prefers-reduced-motion: reduce)` from a constant private to `scene/blackjack/timeline/motionPreferences.ts` (**checked**). `scene/common/` imports nothing from `scene/blackjack/` (**checked**, grep).
- Phase 7 turns `you` into `{ seats: [...] }` and `youAtom` into `yourSeatsAtom` (phase 7 plan, commit 5). Phase 9 commit 1 makes `RAIL_CENTRE` public. Neither has landed.

## Design

### Orbit round the rail centre

The controls' target moves from the felt centre to `ORBIT_TARGET`, the rail centre at felt height, `(0, TABLE_HEIGHT, -4.45)`. The rail, the stools and the boxes all curve round that point, so orbiting the camera's azimuth round it carries the camera along the rail, and from every stop it looks through that spot's box toward the dealer. That's the arc: no truck, which would slide the target off the centre and break it.

A seat's azimuth is the angle of its cup holder round the rail centre, `seatAzimuth(cupHolder)`, the same `atan2` the stools use. Azimuth is clamped to `AZIMUTH_LIMIT`, seat 1's azimuth plus `AZIMUTH_MARGIN`, both ways. A margin of 10 degrees gives ±98.4, inside the rail's ends at ±99.8, so the camera stops just past the outer seats and never swings behind the dealer.

### The pose

A seat's view sits behind and above its stool. The start values, tuned by eye in commit 4:

- `START_DISTANCE` 20 from the target, horizontal 16, above the stool's 14.68, and 12 above the felt (**computed**).
- `START_POLAR` 53 degrees from straight down (**computed**, `atan2(16, 12)`).

Polar runs from `MIN_POLAR`, about today's overhead 20 degrees, to `MAX_POLAR`, low enough to look along the felt but above the rail, about 70. Distance keeps 10 to 50 unless tuning moves it. A vertical drag tilts within those, and the wheel or a pinch dollies toward the rail centre.

`orbitPose(azimuth)` returns the position and target for an azimuth at the start distance and polar, for `setLookAt`. A spectator, with no seat, gets azimuth 0, the centre seat's view.

### Input

| Input       | Today           | This plan       |
| ----------- | --------------- | --------------- |
| Left drag   | nothing         | orbit           |
| Right drag  | truck           | orbit           |
| Wheel       | dolly           | dolly           |
| Middle drag | dolly           | dolly           |
| One finger  | orbit (free)    | orbit (clamped) |
| Two fingers | dolly and truck | dolly           |
| Three       | truck           | nothing         |

Left drag orbits because it's the drag people try first, and nothing in the scene takes a click: the HUD's panels take the pointer, and the canvas has no click handlers (**checked**, grep). Right drag orbits too, so nobody trained by today's right-drag pan loses it.

### Following your seat

`yourSeatAtom` in `blackjackAtoms.ts` is `youAtom`'s seat or null. It's a number, so Jotai only notifies when the seat changes, not on every view. `Blackjack.tsx` reads it and passes `homeAzimuth` down through `TableScene` to `TableControls`: `seatAzimuth` of that seat's cup holder, or 0 for a spectator. `scene/common/` stays free of blackjack: the controls know an azimuth, not a seat.

`TableControls` moves the camera home when the camera or `homeAzimuth` changes:

- The first move after the controls mount lands at once, as today's does, so the page never opens on one view and swings to another when the first snapshot comes in.
- A later change, such as sitting down, transitions there, unless reduced motion is on, when it lands at once.
- Nothing else moves the camera. A re-render with the same seat leaves wherever the player dragged it.

A pure `homeMove(previousAzimuth, nextAzimuth, reducedMotion)` decides this: `null` for no move, or whether to transition. The reduced-motion query moves to `app/lib/motion.ts`, so both `motionPreferences.ts` and `TableControls` read one constant.

With phase 7's several seats, the camera follows the first of `you.seats`, so sitting in a second seat leaves the camera at the first. Whichever of the two phases lands second rewrites `yourSeatAtom` over the other's atoms.

## Commits

### Commit 1: Orbit poses

- `RAIL_CENTRE` becomes public in `app/lib/table.ts`.
- `app/scene/common/cameras/orbit.ts`: `ORBIT_TARGET`, `START_DISTANCE`, `START_POLAR`, the polar and distance limits, `seatAzimuth(cupHolder)`, `AZIMUTH_MARGIN`, `AZIMUTH_LIMIT` and `orbitPose(azimuth)`.
- Tests in `orbit.test.ts`:
  - The centre seat's cup holder has azimuth 0.
  - Seat 3's pose lies on the line from the rail centre through its cup holder, past its stool.
  - Every seat's azimuth lies inside `AZIMUTH_LIMIT`.
  - `AZIMUTH_LIMIT` stays inside the rail's ends at ±99.8 degrees.
  - Every seat's pose is inside the polar and distance limits, so `camera-controls` never clamps the start view.
- Verify: `pnpm verify` passes.

### Commit 2: Orbit controls

- `TableControls` targets `ORBIT_TARGET`, takes `homeAzimuth`, orbits on left and right drag and one finger, dollies on two, does nothing on three, and sets the azimuth, polar and distance limits from `orbit.ts`. Its effect is keyed on the camera and `homeAzimuth` and uses `homeMove`. `TableScene` passes `homeAzimuth` through, 0 by default.
- `homeMove` in `orbit.ts`, and the reduced-motion query in `app/lib/motion.ts`, with `motionPreferences.ts` reading it from there.
- `FULL_SIZE_DISTANCE` in `badgePlacement.ts` becomes the distance from the start pose to the player's own box, so your badges open at full size and the far seats' shrink a little.
- Tests in `orbit.test.ts`:
  - `homeMove`'s first move lands at once.
  - A changed azimuth transitions.
  - A changed azimuth under reduced motion lands at once.
  - An unchanged azimuth doesn't move.
- Verify: `pnpm verify` passes. In `pnpm dev`, the page opens on the centre seat's view. Left and right drags swing the camera along the rail facing the dealer, and stop just past seats 1 and 7. A vertical drag tilts between overhead and low, and the wheel dollies toward the rail centre. With Chrome's device toolbar, one finger orbits and a pinch dollies without sliding the view.

### Commit 3: Follow your seat

- `yourSeatAtom` in `blackjackAtoms.ts`, and `Blackjack.tsx` passes its `homeAzimuth` to `TableScene`.
- Tests in `blackjackAtoms.test.ts`:
  - `yourSeatAtom` gives the seat from a snapshot.
  - `yourSeatAtom` is null for a spectator's view.
- Verify: `pnpm verify` passes. In `pnpm dev`, the page opens behind seat 3 with no swing on load. On `/?replay`, a scenario whose lowest seat isn't 3 opens behind that seat, and switching to a scenario with another lowest seat swings the camera there. With the OS set to reduce motion, it lands without a swing. The replay panel's reduced-motion switch only sets the timeline's instant mode, so it doesn't reach the camera.

### Commit 4: Tune

- Tune `START_DISTANCE`, `START_POLAR`, the polar and distance limits and `AZIMUTH_MARGIN` by eye.
- At 390x844 portrait, 844x390 landscape and 1440x900, your box, its badges and the dealer's cards stay clear of the bottom bar and the corner panels in the start view, with a split to the limit on `?replay`.
- **You:** sign off on the seat view and the orbit, or list what's off.
- Verify: `pnpm verify` passes, and the commit body lists the final values.

### Commit 5: Docs

- `AGENTS.md`'s rendering pipeline covers the orbit round the rail centre, the controls' inputs, `yourSeatAtom` feeding `homeAzimuth`, and `homeMove`'s rules. The backlog checks the item off and moves it under Done.
- Verify: `pnpm verify` passes.

## Decisions

- **Orbit the rail centre, not the felt centre.** The rail and the seats curve round the rail centre, so only there does an azimuth drag follow the rail. The felt centre sits 4.45 toward the players, and orbiting it would cut across the outer seats.
- **No truck.** A truck moves the target, and every later drag would orbit somewhere off the rail's curve.
- **Clamp just past the outer seats.** First base's and third base's views stay reachable, with a margin, and the dealer's side stays off limits.
- **Spectators get the centre seat's view.** It's the view the table is laid out to face, and it's the azimuth any seat clamps toward.
- **Sitting moves the camera, nothing else does.** Taking a seat is a choice to look from there. A move on every view would fight the player's drag.
- **The first move lands at once.** The snapshot comes in a microtask after mount, behind the loading bar, so the start view is already the seat's.

## Out of scope

- A key or button back to your seat's view after dragging away. Sitting down again does it, and `homeMove` is where it would hook in.
- Arrow keys to orbit.
- Following the hand being played, or the camera moving during a round.
- `damp3` camera follow. `camera-controls`' own transition carries the one move this phase makes.

## Risks

- **Portrait phones.** At 390x844 the 50 degree vertical field of view is about 24 degrees across (**computed**), so the seat view shows a narrow strip from your box to the dealer. That suits a seat view, but if your neighbours' hands matter more than tuning can fit, the start distance can grow with a narrow aspect. Commit 4 decides.
- **The badges' scale.** Badges at the far seats shrink with distance. If they get unreadable at the seat view, `badgePlacement` gets a minimum scale in commit 4.
- **Phases 7 and 9.** Phase 7 rewrites `youAtom` and phase 9 makes `RAIL_CENTRE` public. Whichever lands second rebases: `yourSeatAtom` reads the first of `you.seats`, and `RAIL_CENTRE` is exported once.
