# Phase 9 plan: the pack's models

Issue #12, and #27 folded in. The table, chips and cards come from Yossh's Casino Collection 3D (CGTrader, Royalty Free, no AI), built in `aceface-assets` into the GLB and KTX2 textures this repo serves. The new table sits behind `?table=old|new` until the owner signs off, with the layout measured again for it. Chips become one reduced model drawn from one instanced mesh and a texture array, with values from 1 to 10,000, each value a layer, its centre left blank. Cards load from a model with loop cuts, so a later bend has rows to work with. This replaces `docs/plans/phase-9-table.md`, the table built in code: every visible table piece comes from a model.

Claims are marked **checked** (with what was read or run), **estimated** (read off a render, good to a few millimetres), or **unchecked**. Checks ran on 2026-12-20 against `main` at `1410d51`, `aceface-assets` at `88dac9c`, the pack's `Casino_Collection_Blender.blend` in Blender 5.2.6, and the spike branch `spike/pack-preview` at `2863740`.

## Decisions for the owner first

- Decided: `RackFloat` keeps standing chips on edge in troughs, the twelve of the pack's tray insert (see Where things stand), and the payout motion out of the rack doesn't change. A2 first modelled dividers into a tray it took for a flat recess; the insert replaced them.
- Decided: the cup holders keep the pack's brass, a purse breaks from twelve of its top denomination (see Values up to 10,000), buttons label 1,000 and up as 1K, 5K and 10K, and `aceface-assets` is pushed once A1 lands.
- Decided: chip colours follow the common US casino convention where there is one, and the owner's picks where there isn't: 1 white, 5 red, 10 blue, 25 green, 50 orange, 100 black, 500 purple, 1,000 yellow, 5,000 brown, 10,000 grey. No law or body fixes them; white 1, red 5, green 25, black 100, purple 500 and yellow 1,000 are the convention, and 10, 50, 5,000 and 10,000 vary by casino. Today's 25 (blue) and 50 (black) change colour.
- Decided: the new table keeps the pack's own print, "INSURNCE" and its fixed dealer rule included, by the owner's choice, rather than lettering drawn from an SVG (see The felt). Its boxes are printed in the felt, so they stay where the pack put them, and neighbouring seats that both split still overlap.
- Decided: chips carry no printed values for now, and their centres stay blank. Colour tells the values apart on the table, and the HUD carries the numbers.
- The rest waits for its commit: sign-off (commit 7).

## Where things stand

### This repo

- The old table's measures live in `app/lib/table.ts` (`BETTING_BOXES`, `RAIL_CENTRE` (0, -4.45), `CUP_HOLDERS`, `RAIL_TOP_Y` 9.6, `CHIP_RACK` with 12 troughs at a 0.4808 pitch, floor 9.062, ends -6.19 and -3.71, `STOOL_DISTANCE` 14.68) and `app/lib/constants.ts` (`TABLE_HEIGHT` 9.5, its only constant). `ORBIT_TARGET` is the rail centre at `TABLE_HEIGHT` (**checked**).
- Measures of the old table that live in tests: the rail's front radius 10.82 and the dealer's edge at z -6.296 in `orbit.test.ts` and `shoeFootprint.test.ts`, measured off the old GLB by the code-built plan this one replaces. `table.test.ts` and `orbit.test.ts` repeat cup holder and box coordinates as literals (**checked**).
- `layout.ts` holds more table-bound places: `DEALER_ROW` (0, -2.95) in front of the rack, `SHOE_MOUTH` (4.5, -3.8), `DISCARD_POSE` at (-5.5, -4.5), `INSURANCE_LOCAL_Z` -1.15, `PURSE_SHARE` 0.7 of the way from box to cup holder, and `RACK_FLOAT`, 12 runs of 38 to 58 chips (**checked**).
- Cards: `createCardGeometry` builds a `RoundedBoxFlat` at `CARD_WIDTH` 0.79 by `CARD_LENGTH` 1.1109 (the art's 256 by 360) with a 0.0648 corner radius, the art's printed corner, and 6 corner segments, in three groups (face, back, edge). `createCardInstances` draws every card through one `InstancedMesh`, and `ShoeStack` builds the shoe's block and the cut card from the same function at other thicknesses (**checked**).
- Chips: `Blackjack.glb` holds `Chip1` to `Chip50`, one mesh each. `ChipLayer` makes one `InstancedMesh` per denomination, `TablePlayer.drawChip` writes each chip slot into all five and hides it in four, and `RackFloat` makes five more. That's ten draw calls for chips (**checked**).
- `CHIP_DENOMINATIONS` is `[50, 25, 10, 5, 1]`. `chipStack` and `purseRuns` break amounts largest first, capped at `MAX_CHIPS_PER_STACK` 15 and `MAX_PURSE_CHIPS` 40. `PURSE_COLUMNS` gives each denomination fixed slots, `[50, 50, 25, 10, 5, 1]`, six columns. `BetControls` shows one button per denomination in a row. `choreography.ts`'s `purseSpot` makes change from the smallest larger denomination a purse holds. `trayPose` throws for a denomination the rack has no trough for. `CHIP_FACES` gives each denomination a HUD fill and text, and `chipFace.test.ts` holds them to 4.5:1 (**checked**).
- The largest table maximum the rules allow is 1,000,000 cents, 10,000 credits (`MAX_BET_LIMIT_CENTS` in `game/blackjack/rules.ts`), so a 10,000 chip covers any bet in one (**checked**).
- The dealer's rule varies by table (`dealerHitsSoft17`), and the placard shows it, so it stays off the felt. Blackjack paying 3 to 2 and insurance paying 2 to 1 are fixed (**checked**, `rules.ts`, `rulesText.ts`).
- Dev flags are `DEV_TOGGLES` in `app/dev/devParams.ts`: a param with an optional value, and a switch reloads the page (**checked**).

### The pack

Measured in Blender, Z up, metres. The dealer's side is +Y, which is -Z in glTF and the scene.

- `BlackJack_Green_01`: 14,841 triangles, one material, UV map `UVMap`, 2.184 by 1.370 by 0.959 m, origin at the floor (**checked**). `BlackJack_Red_01` is the same mesh in red.
- The felt: 1.16 m² of up-facing faces at z 0.940. A band at 0.936 and a large hidden surface at 0.908 sit under or beside it. The felt's faces keep the UV map's orientation, so its print isn't mirrored (**checked**, signed areas of 200 faces: 192 agree, and the 8 that don't are small faces at the same height, likely the cup holders' rims). The felt holds 13% of the atlas's UV area, about 6 pixels per centimetre at the 2048 cap (**checked**).
- The rail's top is at 0.959, its outer front edge at y -0.685, and the dealer's straight edge at y 0.685 (**checked**).
- The print, from a top-down render at 1 mm per pixel (**estimated**): seven card-sized boxes on an arc, the centre box near (0, -0.204); an insurance band reading "INSURANCE • PAYS 2 TO 1 • INSURNCE"; "BLACK JACK PAYS 3 TO 2"; and "Dealer must stand on 17 and draw to 16". It reads the right way round from the players' side.
- Seven brass cup holders in the wood band, on a circle of radius about 0.918 centred near (0, 0.441), the outer two at about (±0.905, 0.287) (**estimated**). In scene units that's a rail centre near (0, -4.41) against the old table's (0, -4.45), and the boxes on a radius near 6.4 against the old 5.5. Commit 2 measured the print's boxes at radii 6.35 to 6.49 round a rail centre of (-0.007, -4.429), with neighbouring boxes 2.0 apart against the old 1.9 (**checked**, outline centres in a top-down render).
- The tray: about x ±0.28 and y 0.19 to 0.41, holding an insert of twelve rounded troughs 45 mm apart, centred x ±0.0225 to ±0.2475, between y 0.198 and 0.399. Their floors rise toward the players, from 0.8899 at the dealer's end to 0.906 at the players', about 4.6 degrees, with ridges about 18 mm over them (**checked**, `measure-table.py`). A flat floor at 0.885 lies under the insert, which a first measure took for the tray's floor. The tray sits where `DEALER_ROW` is today, so the dealer's cards move in front of it.
- The dealer stands in a notch in the dealer's edge, about x ±0.46 (**estimated**).
- `Poker_Chips_{Red,Green,Blue,white,Black}`: 1,280 triangles each, one shared material, 32 sides, 39 mm across and 3.5 mm thick (vertices at z ±0.00175), centred on the origin. Each face has a centre inlay of radius 11.8 mm inside a recessed groove ring, and the rim is bevelled from 19.1 to 19.5 mm (**checked**, vertex rings). Red, green and blue's UVs are the same layout moved along v by 0.334; white's and black's are laid out differently (**checked**, UV deltas). The inlays are blank. The pack names white and black the other way round: `Poker_Chips_white` is textured black and `Poker_Chips_Black` white (**checked**, A4's bakes). The chip metalness map is zero everywhere (**checked**).
- Cards (`R_Cards_*`, `B_Cards_*`): 92 triangles, 63.5 by 89.0 mm, 0.24 mm thick with side faces, corners of radius 2.7 mm in 4 segments, one material on a shared atlas (**checked**). Scaled to `CARD_WIDTH` the thickness is 0.0030, `CARD_THICKNESS` exactly, and the corner radius 0.034, half the art's printed 0.0648.
- `Shuffler_01`: 6,934 triangles at (0.707, 0.399), near where the shoe stands. It stays out (#26).
- No plaque or other chip shape in the pack (**checked**, every mesh's name).
- Maps are 4096 TIFFs, about 221 MB for the ones this phase reads. The largest, `Poker_Chips_Normal.tif`, is 96.8 MB, under GitHub's 100 MB limit and over its 50 MB warning (**checked**). Whether the normal maps use OpenGL's or DirectX's green is **unchecked**.

### The spike

`spike/pack-preview` loads the pack at scale 10 with `PACK_OFFSET_Z` -0.5, which moves the pack's front rail onto the old table's, and `PACK_FELT_HEIGHT` 9.37. The felt is at 9.40, so the spike needed `CARD_LIFT` to keep cards above it. With about 1,000 chips the pack's chip ran 70 fps at 1.33M triangles and 34 draw calls on the owner's desktop, and a 192-triangle stand-in ran 144 fps at 243k. Collapse decimation cut the outline from 32 points to 24 and smeared the top's UVs (owner's browser test). The spike isn't merged.

## Design

### Two repos

`aceface-assets` builds everything; this repo serves the builds. A commit here that brings a new `Blackjack.glb` lands the code that matches its node list, since `tableModel.test.ts` fails otherwise. Each aceface commit names the assets commit whose `pnpm export` it takes.

The asset build gains Blender. Its Python scripts under `scripts/blender/` run headless (`blender -b --factory-startup --disable-autoexec <blend> --python <script>`) from a Node wrapper that checks Blender's version first, as `requireKtx` does for KTX-Software. Blender does what needs geometry or baking: exporting the table, splitting the felt, measuring the tray's insert, the reduced chip and its bakes, and the card. The Node build does the rest as today: map sizes, KTX2, meshopt and the export.

### Placing the new table

The build exports the pack's table at scale 10 with its own origin, so its feet stand on the floor and every measure is the pack's times ten, with no offset to remember. The felt lands at 9.40 and the rail centre near (0, -4.41). `TABLE_HEIGHT` and `ORBIT_TARGET` become measures of the table, not one constant.

### The toggle and the measures

`app/lib/table.ts` gets a `TableMeasures` type holding everything measured off a table: felt height, rail centre, rail top, rail front radius, dealer's edge, betting boxes, cup holders, stool distance, chip rack, dealer row, shoe mouth, discard spot, insurance offset, purse share and rack float. `OLD_TABLE` and `NEW_TABLE` are values of it. `tableChoice(search)` reads `?table=old|new`, falling back to `DEFAULT_TABLE`, and `TABLE` is the active table's measures, picked once when the module loads, since the page reloads to switch. Call sites read `TABLE.bettingBoxes` and the like, and `constants.ts` goes.

`TableMesh` renders `BlackjackTable` or the pair `Table` and `TableFelt`. Stools, cards, chips, badges, the shoe and the camera follow `TABLE`. Chips and cards change for both tables at once, since neither depends on the table, and two chip paths would double `ChipLayer`.

`DEV_TOGGLES` gets `{ label: "New table", param: "table", value: "new", devOnly: false }`, so a PR's Preview URL can show it.

Vitest runs in Node, where there's no `location`, so tests see the default table. A second Vitest project, `new-table`, runs the table-bound tests (`app/lib/table.test.ts` and `app/scene/**/*.test.ts`) with a setup file that stubs `location` with `?table=new`, so the camera limits, the layout's overlap tests and the shoe's footprint test hold for both tables. Vitest 5's `test.projects` with `extends: true` is **unchecked**; if it doesn't take a per-project setup file, a second config file does the same.

### The felt

The new table keeps the pack's print as it is, by the owner's choice: "INSURNCE" and "Dealer must stand on 17 and draw to 16" included, though the dealer rule varies by table here and the placard says which applies. It's part of the table's 2048 maps, about 6 pixels per centimetre, so it softens at the closest zoom. A2 still splits the felt's top faces into `TableFelt`, which keeps the pack's maps and atlas UVs and carries a planar map (`TEXCOORD_1`) nothing reads. The web build ships it, since `build-models.ts` prunes with `keepAttributes` so the card's UVs, which no material names, survive. An earlier A3 drew our own print from an SVG; the owner turned it down as flat, pasted-on lettering, and `aceface-assets` reverted it (80d45a0).

`NEW_TABLE.bettingBoxes` stays as measured off the pack's print in a top-down render. The boxes can't move, since they're printed in the felt.

### Chips

One model and one texture array, as #12 sets out, with two changes from it.

- **Baked, not cropped.** White's and black's UV islands aren't laid out like red's, so crops of the shared texture don't line up on one set of UVs. The build makes the reduced chip in Blender with UVs of its own (a disc for each face and a strip for the rim) and bakes each pack chip onto it, selected to active: base colour per chip, and the normal once, which picks up the groove, the inner rings and the rounded rim from the full chip's geometry and its normal map. Roughness bakes once too, after checking the five agree. Metalness is zero everywhere, so the chip is non-metal and needs no bake.
- **128 triangles.** 32 sides, each face a fan of 32 round a centre vertex, and the rim 64. The fan avoids the slivers a 32-gon's triangulation makes. The build fails a chip over 200.

Every chip's base colour is a layer of `chips.ktx2` at 1024, in `CHIP_DENOMINATIONS` order, with `chips.json` listing the layers. The pack's five colours bake straight to 1 (white), 5 (red), 10 (blue), 25 (green) and 100 (black). The other five, 50 (orange), 500 (purple), 1,000 (yellow), 5,000 (brown) and 10,000 (grey), are the pack's chip with its body colour swapped and its rim inserts and shading kept, a recolour of the baked texture with nothing drawn on it, which the license allows (modification) and which stays at 1024. Normal and ORM maps are one each, 1024, in the GLB's `Chip` material.

`CHIP_DIAMETER` becomes 0.39 and `CHIP_THICKNESS` 0.035. `ChipLayer` and `RackFloat` each draw from one `InstancedMesh` with a `chipLayer` attribute. The card shader patch generalises to sample any array texture by an instance attribute, and both use it.

### Performance

The pack's models cost more than the old ones in every part, so the phase measures as it goes. Each commit that changes what's drawn (2, 4, 5, 6) records `?stats` in its commit body at the default view with a full purse, on `?table=old` and `?table=new`, beside the commit before. Commit 7 compares the totals. Phones have no budget yet (#14), so this phase holds the owner's desktop at its refresh rate and writes down what it costs, for #14 to judge.

Where the cost goes, from the counts above (**estimated** for memory, 1 byte per pixel after transcoding, plus a third for mips):

| Piece                              | Old                      | New                          |
| ---------------------------------- | ------------------------ | ---------------------------- |
| Table triangles                    | 4,706                    | 14,841                       |
| Chip triangles, 1,000 on the table | about 56k                | about 128k                   |
| Chip draw calls                    | 10                       | 3                            |
| Chip maps                          | per-chip maps in the GLB | about 13 MB, ten 1024 layers |
| Table maps                         | 2048                     | 2048, about 11 MB            |

Every size is a build constant in `aceface-assets`, so each lever is one line and a rebuild. If the table lags, pull them in this order, cheapest look first:

1. The chip layers, `CHIP_LAYER_SIZE` 1024 to 512. About 3 MB, and a chip is small on screen.
2. The table's maps, 2048 to 1024. The felt's print is in them, so it softens too.
3. A thinner float, fewer chips in `RACK_FLOAT`'s runs. Its hidden faces are already gone (commit 5a).
4. The chip's sides, 32 to 24 (96 triangles), where the outline starts to show.

### Values up to 10,000

`CHIP_DENOMINATIONS` becomes `[10000, 5000, 1000, 500, 100, 50, 25, 10, 5, 1]`, the owner's choice of chips for every value, no plaques. With ten values a purse broken largest first would show a few huge chips, and one broken smallest first would flood the felt, so the purse breaks this way:

- Its top denomination is the largest it holds at least `PURSE_TOP_MIN` (12) of, then the rest goes greedily below it.
- It draws at most `PURSE_DENOMINATIONS` (4) denominations, the top and the three values just below it, leaving the rest off. The HUD shows the exact balance, as it does today past `MAX_PURSE_CHIPS`. The top takes at most three columns.
- `MAX_PURSE_CHIPS` goes from 40 to 70. Below the 10,000 chip's own cap the most a purse draws is 65 chips (59,950 credits: 59 thousands, a 500, 4 hundreds and a 50) in 6 columns of up to `MAX_PURSE_COLUMN` (20), the width a purse has today (**checked**, `chips.test.ts`, every balance to 200,000 credits).
- Why twelve. The whole purse re-breaks when the balance crosses twelve of a value (12, 60, 120, 300, 600, 1,200, 6,000 and so on). The layout comes from the view alone, so it can't hold the last purse to damp that. Ten would put the starting 1,000 on a boundary (ten hundreds), and the first 5-credit bet would flip the purse from 10 hundreds to 19 fifties and change. Twelve puts the start between 600 and 1,200. More than twelve breaks the budget: the top's count runs to five times `PURSE_TOP_MIN` less one where the next value is five times larger, 74 thousands at fifteen, past three columns of 20 (**computed**).
- A test holds `STARTING_BALANCE_CENTS` off a boundary: the starting balance and the balance after its smallest bet give the same top denomination.
- Columns take their slots by value below the purse's top: the top denomination up to three, then one slot for each of the three values below it, held whether or not the purse has any. They move only when the top changes, when the whole purse re-breaks anyway. Slots by rank among the values present, as first planned, slid a column whenever a value above it came or went, which is most wins and losses (**checked**, `timeline/chips.test.ts`), so the purse draws the three values below its top rather than the three largest it holds.
- The 1,000-credit starting balance shows 20 fifties, as it does today, now orange.

Bets keep `chipStack`, largest first and capped at 15: a 10,000 bet is one chip. Payouts come from the rack, so `RACK_FLOAT` gives every denomination a trough, with the high values' runs short. `CHIP_CAPACITY` follows the larger purse.

`BetControls` shows ten chip buttons. They wrap to two rows of five below `lg`, since ten 56 px chips and Bet need about 850 px. Commit 5d replaces them with five in one row. A chip button labels 1,000 and up as 1K, 5K and 10K through `chipLabel`, since "10,000" doesn't fit a 48 px chip.

#27's other rule, no chip larger than a twentieth of the balance, would draw up to 107 chips at some balances (**computed**); twelve of the top denomination keeps it to 69.

### Cards

The card is modelled in Blender by a script in `aceface-assets`. The pack's card can't be used as it is: scaled to `CARD_WIDTH`, its corners have half the art's printed radius, so the sheet's white would show outside the printed curve. The script makes the card at `CARD_WIDTH` by `CARD_LENGTH` by `CARD_THICKNESS` with the art's corner radius in 6 segments and 8 rows along its length for a later bend, in three materials (`CardFace`, `CardBack`, `CardEdge`). The face's and back's UVs span 0 to 1 the way `RoundedBoxFlat`'s do, so `cards.ktx2`'s upside-down layers render upright, and the edge's v runs 0 to 1 across the thickness, so the shoe block's seam texture still repeats once per card.

glTF splits the three materials into three primitives, and `GLTFLoader` returns a group of three meshes for them. `cardGeometry(model)` merges them in face, back, edge order with `mergeGeometries(…, true)`, which makes the groups `createCardInstances` expects, and applies the node's transform, which holds meshopt's dequantization. The shoe's block and the cut card scale the same geometry to their thicknesses, and `RoundedBoxFlat` goes.

### Not in this phase

- The shuffler, which stays a question for #26 and `feat-shoe-stack.md`.
- The chairs. The old stool stays until they replace it.
- Plaques.
- The floor, still a plane in code, which phase 10 dresses.

## Commits

Order: A1, A2, 1, 2, A4, 4, A5, 5, A5b, 5b, A5a, 5a, 5c, A6, 6, 7, 9, A7, 10. The numbers stay as first planned, so 3, 8 and A3 are gone: the felt keeps the pack's print and its boxes. Lettered commits came after the plan: 5b fixes the tray, 5a cuts the float's hidden faces and 5c keeps chips from recolouring, which the owner decided after trying commit 5. Assets commits run in `~/Code/aceface-assets`, on its `main` as earlier phases did, and every other commit in this repo on `phase-9-pack-models`. This repo pushes only when the owner asks. `aceface-assets` pushes each of its commits as it lands, starting with A1's 240 MB of sources, as the owner approved. Each commit here updates the `AGENTS.md` paragraphs it changes, and each assets commit its `README.md` and `AGENTS.md`.

### Commit A1 (aceface-assets): Add the Casino Collection pack's sources

- Commit only what the build reads: `Casino_Collection_Blender.blend` and the 4K `Blackjack_BaseClolor_Green`, `Blackjack_Normal`, `Blackjack_Roughness`, `Blackjack_Metallic`, `Poker_Chips_BaseClolor`, `Poker_Chips_Normal`, `Poker_Chips_Roughness` and `Poker_Chips_Metallic`, about 240 MB. Stage them by name. The `.claude/` folder in the pack's folder is a sandbox artifact, not the pack's.
- The README's Sources table gets a row for `sources/casino-collection-yossh/`: Yossh's Casino Collection 3D, CGTrader Royalty Free (no AI), purchase date from the owner's CGTrader account. "Left out on purpose" lists the `.blend1`, the 2K maps, the height maps, the other tables, the chairs, the shuffler and the pack's card textures, all in the original download.
- The `.blend` links maps that aren't committed. Blender reports them missing and exports the rest.
- Push `aceface-assets` once this commit lands. GitHub warns on the two normal maps over 50 MB and accepts them.
- Verify: `git show --stat HEAD` lists the `.blend`, the eight maps and the README. `find sources/casino-collection-yossh -size +100M` prints nothing.

### Commit A2 (aceface-assets): Build the new table into the GLB

- `scripts/blender.ts`: `requireBlender` (5.2 or later) and `runBlender(script, args)`. The README's requirements add Blender.
- `scripts/blender/export-table.py` writes `build/pack/table.glb`: `BlackJack_Green_01` as `Table`, scale 10, Y up, origin kept. Its felt's top faces at z 0.940 inside the wood trim go to `TableFelt`, with a planar UV map over the felt's bounds. `measure-table.py` measures the tray's insert: its twelve troughs' centres and the floor line they share, sloping up toward the players, out to the insert's ends. Commit 5 has a trough for each of the ten values and two to spare. A2 first added dividers over the flat floor under the insert; an assets follow-up measures the insert instead, and the AceFace commit that takes it tips the rack's chips to the floor.
- `scripts/build-pack-table.ts` brings `Table` and `TableFelt` into `Blackjack.glb` beside `BlackjackTable`: the pack's maps resized to 2048, base colour and normal as UASTC, roughness and metalness packed as ETC1S with occlusion at full. Check the normal map's green against a render of a known bump and invert it only if it's DirectX. `TableFelt` keeps the pack's felt maps and print.
- `scripts/blender/measure-table.py` writes `build/pack/table-measures.json` in scene units: felt height, rail top, the rail centre and front radius fitted to the cup holders and the rail, the dealer's edge, the cup holders' centres (from the metalness map's islands), the tray's inner box and floor, and the trough centres.
- Tests (`node --test`): the build's node list, and the measures file's shape. The Blender scripts are checked through what they write.
- Verify: `pnpm test` passes. `pnpm build` writes `Blackjack.glb` with `BlackjackTable`, `Table`, `TableFelt`, `BarStool` and the five chips, and `pnpm exec gltf-transform validate build/web/models/Blackjack.glb` reports no errors.

### Commit 1: Gather the table's measures in one place

- `TableMeasures` and `OLD_TABLE` in `app/lib/table.ts`, holding today's values, including `TABLE_HEIGHT`, the rail front radius and dealer's edge from the tests, and the places in `layout.ts` listed in Where things stand. `TABLE` is `OLD_TABLE` for now. Call sites and tests read `TABLE`, and the literal coordinates in `table.test.ts` and `orbit.test.ts` become reads of it. `constants.ts` goes. The two comments citing the replaced plan cite this one.
- No behaviour changes.
- Verify: `pnpm verify` passes, and `pnpm dev` looks as it did.

### Commit 2: The new table behind ?table=new

Takes A2's `pnpm export ../aceface models`.

- `NEW_TABLE` from `table-measures.json`. The boxes come from the pack's print, read off a top-down render through the felt's UVs. The stool distance keeps the old gap from the rail's outer edge, 3.86. The dealer row moves in front of the tray, the shoe's mouth out past the tray's front corner, the discard spot to the felt beside the dealer's notch, and the purse share so every purse stands on the felt. `RACK_FLOAT` per table, fitted to its troughs.
- `tableChoice`, `DEFAULT_TABLE = "old"`, `TABLE` picked from `location`, and the `DEV_TOGGLES` entry. `TableMesh` renders the chosen table. `TABLE_MODEL_MESHES` adds `Table` and `TableFelt`.
- The `new-table` Vitest project. The camera's `MAX_POLAR` test passes on the new table as it is (**checked**): its rail's top is 9.59 against the old 9.6.
- The dealer's badge moves past the far end of the dealer's cards, toward the dealer, on both tables. Past their near end, as before, it left a 390 px phone's screen from seats 1, 2, 6 and 7's start views on the new table, whose dealer's row sits 1.9 nearer the players (**checked**, `badgePlacement.test.ts`).
- Tests: `tableChoice` reads `old` and `new` and falls back to the default. A purse column stands inside the felt's edge (`feltEdgeRadius`), on the new table only: the old table's purses stand on its wood band, level with its felt. Every existing layout, camera and shoe test passes in both projects.
- Verify: `pnpm verify` passes. `?table=new` shows the pack's table with the stools behind its cup holders, cards on the felt with nothing sunk into it, the rack's float in the tray, and the camera opening on your seat. With `?stats`, record both tables' fps, triangles and draw calls in the commit body.

### Commit A4 (aceface-assets): One chip and its texture array

- `scripts/blender/build-chip.py`: the 128-triangle chip with its own UVs, standing on its origin at scale 10, and its bakes from the five pack chips at 1024.
- `scripts/build-chips.ts`: writes `build/web/chips/chips.ktx2` (UASTC, mips, sRGB, `CHIP_LAYER_SIZE` (1024) square, a layer per value in `CHIP_DENOMINATIONS` order, stored top row first like the GLB's own maps, since the chip's UVs come from glTF, where the cards' are three's) and `chips.json`, and puts `Chip` with its normal and ORM maps into `Blackjack.glb` in place of `Chip1` to `Chip50`. `export.ts` gains a `chips` part.
- Tests: the layer order and the triangle budget.
- Verify: `pnpm test` passes. `pnpm build` writes `chips.ktx2` with five layers, and the GLB's `Chip` is 0.39 across and 0.035 thick.

### Commit 4: Chips from one instanced mesh

Takes A4's export of `models` and `chips`.

- `CHIP_DIAMETER` 0.39 and `CHIP_THICKNESS` 0.035. `CHIP_MESH` replaces `CHIP_MESHES`, and `chipMeshes.ts` goes.
- The card shader patch becomes `patchArrayMapShader`, sampling a texture array by an instance attribute, with the cards' tests kept. `ChipLayer` loads `chips.ktx2` like `CardLayer` loads the cards and draws every chip from one `InstancedMesh` with a `chipLayer` attribute. `TablePlayer.drawChip` writes one matrix and one layer. `RackFloat` is one instanced mesh.
- `CHIP_FACES` takes the baked body colours, which all clear 4.5:1 with their text as they are. 10 turns blue and 25 green; 50 keeps the black layer until commit 5 gives black to 100. `RACK_FLOAT`'s runs shorten where the thicker chip leaves no room for a stack coming in: on the new table, the first 25 and 10 runs go to 46 and 48.
- Tests: `chips.json` lists the layers in `CHIP_DENOMINATIONS` order, `chips.ktx2` has a layer per value, the GLB's chip matches the size constants, and `chipLayer` reaches the shader.
- Verify: `pnpm verify` passes. On both tables every value shows its colour, the float stands in the rack, and with `?stats` chip draw calls drop from ten to two and triangles rise by about 72 per chip drawn, from today's 56-triangle chips (**checked**, `Blackjack.glb`) to 128, about 72k more with 1,000 chips on the table. Record the numbers in the commit body.

### Commit A5 (aceface-assets): Chips up to 10,000

- `build-chips.ts` adds 100, 500, 1,000, 5,000 and 10,000, and 50 moves off black: 100 takes the black bake, and 50, 500, 1,000, 5,000 and 10,000 are a baked pack layer with its body colour swapped for orange, purple, yellow, brown and grey, its rim inserts and shading kept, and nothing drawn on it. The layers keep `CHIP_DENOMINATIONS` order, now ten.
- Tests: ten layers in order, and each recoloured layer's body colour within a tolerance of its target.
- Verify: `pnpm test` passes, and `build/chips/png/` shows ten chips in their colours.

### Commit 5: Values up to 10,000

Takes A5's `chips` export. Closes #27.

- `CHIP_DENOMINATIONS` gets the five values. `purseRuns` takes the purse rule from Design, with `PURSE_TOP_MIN` and `PURSE_DENOMINATIONS`, and `MAX_PURSE_CHIPS` becomes 70. `addPurse` gives columns their slots by rank below the top. `RACK_FLOAT` has a trough for every value on both tables. `CHIP_FACES` and `chipLabel` cover the new values. `BetControls` wraps to two rows of five below `lg`.
- Tests: the purse's top denomination for balances either side of twelve of a value; the starting balance off a boundary; no more than four denominations and 70 chips at any balance to 200,000 credits; no more than six columns; a 10,000 bet as one chip; every value has a trough with room for a stack coming in; `chipLabel` for 1,000 and up; contrast for every `CHIP_FACES` pair. The overlap tests run on a purse at its widest under the new rule.
- Verify: `pnpm verify` passes. In `pnpm dev`, the starting purse shows 20 fifties, a bet of 5 makes change from a fifty and the rest stay put, a 1,500 payout comes out of the rack as a 1,000 and a 500, and on a 390 px wide screen the bet chips sit in two rows with nothing cut off.

### Commit A5b (aceface-assets): Measure the tray's insert instead of adding dividers

- `measure-table.py` finds the insert's troughs between its ridges and fits a line along each trough's floor out to the insert's ends; `table-measures.json` gives the trough centres, the ends and the floor's height at each. The dividers go.
- Tests: the floor below the felt and rising toward the players, the insert's ends inside the tray.
- Verify: `pnpm test` passes, and `measure-table.py` fails if a trough isn't straight or runs unlike the others.

### Commit 5b: Stand rack chips on the tray's sloped troughs

- `ChipRack` takes `dealerEndFloorY` and `playerEndFloorY`. `troughPose` stands a chip on the floor line at its place along the trough, tipped by the slope through `Pose.pitch`. The old table's floor is level.
- Tests: no float chip's rim below its trough's floor and every one touching it, chips a thickness apart along the floor, room for a stack coming in, and a pose's pitch tips it about x.
- Verify: `pnpm verify` passes, and the float stands in the insert's troughs on the new table with nothing sunk into it.

### Commit A5a (aceface-assets): A rim-only float chip

- `build-chip.py` also writes `FloatChip`: the chip's rim with no faces, 64 triangles, with the chip's rim UVs, so it reads the same layers and the same normal and ORM maps without a bake of its own. It fails if its rim UVs or triangle count differ from `Chip`'s. `Blackjack.glb` holds it beside `Chip`, sharing its material.
- Tests: the float chip's 64 triangles and its material.
- Verify: `pnpm test` and `pnpm build` pass.

### Commit 5a: Rim-only chips inside the rack's runs

Takes A5a's `models` export.

- A float run's chips stand face to face, so only its first and last show a face. `RackFloat` draws those with `Chip` and the rest with `FloatChip`, two instanced meshes, one more draw call. The inner chips take the troughs' tilt as the ends do.
- Tests: the GLB's `FloatChip` is 64 triangles, every run's first and last chip are run ends and the rest aren't, and each mesh's instances carry their value's layer.
- Verify: `pnpm verify` passes. Up close and at the default view, no gap between inner chips shows into a rim. With `?stats`, triangles drop by 64 per inner chip.

### Commit 5c: Chips stay put

An owner decision, matching #12's "Chips stay put" section. Today the purse and every bet stack are re-broken from a number on each change, so chips recolour in place: start with 20 fifties and bet 1,000, and the stack shows one 1,000 chip; win, and the purse of 2,000 turns into 20 hundreds. Your chips should stay the chips you hold.

- **Bets.** A bet stands as the fewest chips for its amount, the greedy break `chipStack` makes today, whatever the purse holds. The purse gives up the same amount, and the bet's chips slide from the purse to the box in one move, as bets did before, while the purse's own chips change in place. When the purse can't pay exactly, it breaks one bigger chip and keeps the change: the fewest chips if they fit its free columns, and otherwise the fewest columns, then the fewest chips. The owner tried a version that traded the purse's chips at the rack for every bet and found it too much, since a player trades chips with the dealer between rounds. A bet goes through the rack only for what its boxes can't draw, which the purse pays into the rack as the bet goes out, and for change that fits nowhere in the purse's columns, when the purse's smallest value goes in too and the change for the lot comes out.
- **Wins.** A win returns those same bet chips to the purse, with the winnings in the fewest chips. A push returns the bet chips. The purse keeps what it gets, so it grows into big chips through play.
- **Coming back before paying.** A bet changed or withdrawn sends its chips back before the purse pays the new one, so a returning chip pays it without breaking another. Each chip coming home lands on a purse chip new to the layout, never on one standing; one the purse pays straight back out stays in the box as the new bet's chip. Columns that move slide before a new chip shows or lands in their place, and change shows once the bet has slid off. Chips coming home never change a chip the purse holds: one with no column comes home through the rack as the fewest chips of values the purse holds, and what those can't make waits for the round's end. A half credit, from 3:2 or from insurance on an odd bet, waits for the round's end; nothing is trimmed mid-round.
- **Colour up.** When a round ends with the purse past `MAX_PURSE_CHIPS`, or needing more than `PURSE_SLOTS` columns, it trades up: chips slide into the rack and bigger ones come out, and the columns are laid out again. It trades its smallest value for the fewest chips worth as much, or for the fewest columns that fit and then the fewest chips, within `MAX_PURSE_CHIPS`, when those don't fit, then its two smallest, until it fits, so the big chips a player has won stay. Trading the whole purse for the fewest chips, as first planned, could break it into all ten values, more columns than the purse has. It never breaks a chip bigger than the ones it trades or loses a credit. The round's end also makes the purse up to the balance's whole credits from the rack, since 3:2 payouts leave half credits and the starting purse leaves small values off. A bet, a double or insurance draws the fewest chips of its amount in up to `WAGER_STACKS` (2) stacks of `MAX_CHIPS_PER_STACK` (20), which covers every amount under 230,000 credits, so the purse's chips match what the box held; `RACK_PLACES` (15) takes over the trough places the old cap set. A purse past `MAX_PURSE_CHIPS` even as its fewest chips falls back to the starting purse for its balance, and a purse needing more than six values as its fewest chips colours up into six columns (1,998 credits takes seven). A purse never stands in more than `PURSE_SLOTS` columns, mid-round included. There's no button, key or reducer intent for it.
- **The same purse for everyone.** Every client has to see the same purse, so the timeline derives the chips from the bet and settlement events, and the reducer never sees a chip.
- **Snapshots.** Commit 5's purse rule still sets the starting purse and the purse after a reconnect, since a snapshot carries no chip history.
- **Known issue.** Neighbouring seats that both double a stake over 20 chips (about 200,000 credits and up) touch on the new table.
- The timeline keeps each seat's purse as chips, applying bets, settlements and colouring up to it, and the layout reads them in place of `purseRuns` once a seat has played. Each value keeps its column place; a new value takes the place beside its neighbour, and only when that doesn't fit, or at a colour up, are the columns laid out again. Commit 5's slots by value below the top would slide every column when the top value changes, which a purse that keeps its chips does often.
- Docs, landing with the code:
  - `docs/rules.md` gets a "### Chips" subsection in section 11, right after "### Money", in that file's style, each statement tagged **(house decision)**. It covers the denominations and their colours; that chips show money and the balance stays the truth (whole credits only, the HUD keeps exact amounts); how the starting purse is broken; a bet standing as the fewest chips, sliding from the purse; change breaking one chip; a win returning the bet's chips plus the winnings in the fewest chips; colouring up between rounds past `MAX_PURSE_CHIPS`; and that the reducer never sees chips, since the timeline derives them from events. It works through the example: 20 fifties, bet 1,000, win.
  - `AGENTS.md`, where it describes "each seat's balance as a purse" and "Purse chips are keyed by denomination, so a bet takes chips off the top and the rest stay still", says how purses follow from events now, pointing at that rules.md section.
- Tests:
  - A purse of 20 fifties bets 1,000 and wins: the box shows one 1,000 chip, and the purse ends with two 1,000 chips.
  - No chip changes value in place as chips come home, across every scenario in `docs/scenarios/`. Bet events are skipped, since a bet changes the purse's chips in place.
  - Change breaks exactly one chip.
  - A purse never exceeds `MAX_PURSE_CHIPS` after a round.
  - `purse.sim.test.ts` (`pnpm test:sim`): 70 seeded sessions of one to seven seats, players sometimes leaving mid-hand, balances from 1.5 to 999,999 credits plus a 40 million credit one, table max 10,000 or none, with withdrawals and bets changed up and down. After every round each purse holds its whole credits, gives up its largest value only for credits it loses, and stays within 70 chips unless its credits are too big to draw; no purse stands in more than six columns after any event; chips coming home mid-round never take away a chip a purse holds; every chip coming home lands on a new purse chip of its value; no chip shows up inside another of its seat's or in a taken rack place; a bet its purse pays exactly sends no chip into the rack; and the session, played through a timeline a step apart, never needs more chip slots than the meshes hold.
  - A push returns the bet's own chips.
  - Two clients fed the same events show the same purse, and a reconnect falls back to commit 5's rule.
- Verify: `pnpm verify` passes. In `pnpm dev`, from 20 fifties a 1,000 bet slides one 1,000 chip from the purse to the box as the fifties leave it, with nothing going through the rack, and a win brings that chip back with another, which the purse keeps.

### Commit 5d: Five chips in the bet panel

An owner decision, matching #12's "Denominations" section: ten chip buttons are too many, and a player dropping 10,000 bets doesn't need the 1.

- `BetControls` shows five chip buttons in one row at every width, in place of commit 5's two rows of five, with an arrow button at each end ("Smaller chips", "Larger chips") that slides them one value and is disabled at the end of the table's values.
- `chipWindow` (`chipWindow.ts`) picks the five. When you sit down it starts from the largest value the bet ceiling covers (`ceilingCents`: the whole balance, capped by the table maximum) and the four below it: 1K down to 25 at 1,000 credits, 10K down to 100 at 50,000, and the five smallest at 30. Values under `minBetCents` or over `maxBetCents` never show, and fewer than five show when the table allows fewer.
- After that the five move only by the arrows, and hold across rounds whatever the balance does, so they never shift under the pointer. A chip the balance can't cover shows disabled, as at the limit today. The one exception: when none of the five fits the balance, they drop to the highest five that has one, so the panel never strands the player. `BottomBar` holds the window with the seat, as it holds the bet's chips, since `BetControls` unmounts during a round.
- Chips in the bet keep their counts and come off by right-click or wheel while the five show them. The bet's chips outside the five show as small chips with their counts beside Clear and Bet, so "Bet N" always adds up on screen. The B key and Clear are unchanged.
- Tests: the starting five at 1,000, 50,000 and 30 credits; min and max trimming; fewer than five; holding across a win and a loss; sliding, and holding after a slide; dropping when stranded; the bet's chips outside the five.
- Verify: `pnpm verify` passes. In `pnpm dev`, at 1,000 credits the panel shows 25 to 1K; the arrows slide it, it stays put after a win, and a chip slid out of view still counts in "Bet N" beside the button. A 390 px phone and desktop are the owner's visual check.

### Commit A6 (aceface-assets): The card

- `scripts/blender/build-card.py`: the card as Design describes, written as `Card` into `Blackjack.glb`. The build reads `CARD_WIDTH`, the art's aspect and corner radius from constants beside `card-layout.ts`, and fails if the art's size changes without them.
- Tests: the card's three materials in order, its size, and its rows.
- Verify: `pnpm test` passes, and `gltf-transform inspect` shows `Card` with three primitives.

### Commit 6: Cards from the model

Takes A6's `models` export.

- `useTableModel` returns the card, and `cardGeometry` merges its primitives as Design describes. `createCardInstances` and `createShoeStack` take that geometry; the tests pass a three-group stand-in. `CardLayer` and `ShoeStack` read the model, so they suspend with it. `RoundedBoxFlat` goes.
- `tableModel.test.ts` sizes a mesh across all its primitives and checks the card against `CARD_WIDTH`, `CARD_LENGTH` and `CARD_THICKNESS`.
- Verify: `pnpm verify` passes. Faces read upright and backs aren't mirrored, corners show no white outside the print, the shoe's sides show a seam per card, and `shoeFootprint.test.ts` passes in both projects.

### Commit 7: Look and sign-off

- The cup holders keep the pack's brass on the new table, so nothing recolours them.
- Tune by eye with the toggle: the chip colours under the table's light, and the bet buttons.
- **You:** sign off on the new table, chips and cards, or list what's off.
- Verify: `pnpm verify` passes. The commit body records `?stats` for both tables at the default view and with a full purse.

### Commit 9: The new table by default

- `DEFAULT_TABLE = "new"`. The toggle becomes `{ label: "Old table", value: "old" }`, and the second Vitest project runs `?table=old`.
- Verify: `pnpm verify` passes, and the page opens on the new table.

### Commit A7 (aceface-assets): Drop the old table

- `Blackjack.glb` loses `BlackjackTable` and its maps. `build-table.ts`, `felt.ts`, `cup-holders.ts` (unless commit 7 used it) and the legacy GLB's use go, with their tests. The README and `AGENTS.md` describe the pack's table.
- Verify: `pnpm test` passes, and the GLB's nodes are `Table`, `TableFelt`, `BarStool`, `Chip` and `Card`.

### Commit 10: Drop the old table and the toggle

Takes A7's export.

- `OLD_TABLE`, `tableChoice`, the toggle and the second Vitest project go. `TABLE` stays as the table's measures. `AGENTS.md`'s models section describes the pack's table, the chip array and the card model.
- Verify: `pnpm verify` passes. The GLB is smaller than in commit 9 by the old table; the commit body says by how much.

## Decisions

- **Ship the pack at scale 10 with its own origin.** Every measure is the pack's times ten. The spike's offset only lined the front rail up with the old table for a side-by-side look.
- **Chips and cards change for both tables at once.** Neither depends on the table, and the toggle compares tables.
- **The pack's print, as it is.** The owner prefers it, typo and dealer rule included, to lettering drawn from an SVG. Its boxes stay where it prints them, so neighbouring seats that both split still overlap.
- **Bake the chip, don't crop it.** Two of the five chips' UVs don't line up with the others.
- **Model the card in Blender.** The pack's card needs new corners, rows and UVs, which leaves nothing of it.
- **Chips for every value, no plaques.** The owner's call. Plaques would need their own model, array, instanced mesh, stacking and choreography.
- **Twelve of the top denomination.** It keeps the starting balance off a boundary, so the first bet doesn't re-break the purse, and the purse to 69 chips in six columns at any balance under the 10,000 chip's cap, where #27's twentieth rule reaches 107.
- **One PR.** It closes #12 and #27. If sign-off runs long, commits 9 and 10 with A7 can follow as their own PR.

## Risks

- **The bake.** Selected-to-active baking in Cycles on the CPU is slow at 1024 and may need a cage for the groove. If the groove smears, bake from a copy of the full chip with its inlay ring kept as geometry.
- **Two Vitest projects.** The `new-table` project doubles the table-bound tests' run time. They run in seconds today.
- **The GLB's size during the toggle.** It holds both tables until A7.
- **Phones.** The new table and the ten chip layers add about 22 MB of GPU memory and more triangles, and nobody has measured a phone (#14). Performance lists the levers.
- **meshopt and the card's three primitives.** Whether gltf-transform's quantize keeps one transform for a mesh's primitives is **unchecked**. If it doesn't, the card's primitives each carry their own and `cardGeometry` applies each.

## Done when

- `?table=new` shows the pack's table with its own print, the layout measured for it, and the tests passing for both tables, then the new table becomes the only one after sign-off.
- Every chip on the table, values 1 to 10,000, draws from one instanced mesh and one texture array, in its value's colour.
- Cards come from the model, and nothing on the table is a mesh built in code.
- Commit 7's body records `?stats` for both tables, and the desktop holds its refresh rate with a full table.
