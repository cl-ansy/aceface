# Phase 9 plan: a table built in code

## Goal

The table top is built in code from the measured shape of the pack's table, with a padded rail, wood trim in planks, round cup holders, a recessed chip tray and a felt whose print is vector text and lines. Every curve is smooth at any zoom, each part has its own material with a visible seam to the next, and the print stays sharp up close. A toggle switches between this table and the pack's, so the two can be compared and the new one can land before it's finished.

The built table keeps the pack's outline, felt height and cup holders exactly, and keeps `BETTING_BOXES` until the switch, after which commit 6 spreads them so neighbouring seats can split. Phase 6 lays cards out from those, so it doesn't wait on this phase, and a modelled table made later in Blender can match the same constants and take a third place in the toggle.

Claims are marked **checked** (with what was read or run) or **unchecked**. Checks ran on 2026-12-18 against PR 6's branch (`phase-5-models`) and `aceface-assets` at `326d4d4`.

## Where things stand

- The pack's table is one mesh of about 4,700 triangles with one material and 2048 maps, the cap the pack's license sets for this public repo (phase 5 plan, Decisions). The rail's arc is straight segments, the cup holders are octagons, the rail is wood all the way out with its grain mapped as one strip around the arc, and wood, cup holders and felt share one continuous surface (**checked**, the owner's review and renders of phase 5).
- One level of Loop subdivision at runtime tore the felt print along its UV seams and warped the chip tray and cup holders, with and without UV smoothing and preserved edges (**checked**, headless renders). The pack's OBJ, FBX and Maya files carry the same mesh (**checked**, face counts).
- The felt print has 55 texels per world unit, and the default view draws about 80 screen pixels per unit (**checked**, the GLB's UVs and a render).
- Measured from the GLB in scene units (**checked**, a gltf-transform script over `Blackjack.glb`):
  - The felt is flat at y = 9.487 and reaches radius 8.58 from the rail's centre, `(0, -4.45)`.
  - At the front centre line, going outward from the rail's centre:
    - a wood step at 8.73 to 8.89, y 9.38 to 9.46
    - the cup-holder band at 8.89 to 9.69, y 9.38, with holders 0.4 deep
    - the rail top at 9.85 to 10.58, y 9.6
    - the outer edge at 10.8, y 9.34, with the underside at y 8.52
  - The outer radius runs 10.82 at the front to 11.09 at 60 degrees, so the pack's rail isn't quite a circle. The dealer's edge is straight at z = -6.296.
  - The chip tray is recessed into the felt: x ±3.09, z -6.22 to -3.52, floor at y 9.06.
  - Two pedestals stand at x ±5.86, centred near z = -1, under an apron that ends at y 8.5.
- `app/lib/table.ts` holds `BETTING_BOXES`, `CUP_HOLDERS` and the private rail centre, and `Stools` places a stool behind each cup holder (PR 6). `TableMesh` renders the pack's table from `useTableModel()`, and the stools come from the same GLB (PR 6).
- drei 9.105.4's `Text` renders SDF text through troika-three-text 0.49.1, already installed (**checked**, `node_modules`). Troika's `curveRadius` bends text around a vertical axis, out of the text's plane, so it can't lay text along an arc on a flat felt (**unchecked**, troika docs from memory).
- Phase 6 starts by moving to three 0.187, R3F 9 and drei 10 (phase 6 plan). Phase 8 keeps rule text off the felt and shows the rules on a placard (phase 8 plan). Phase 10 puts a logo decal on a plane above the felt and dresses the floor (phase 10 plan). The built table keeps the felt's height, so the decal sits on either table, and this phase can land before or after phase 10. If it lands after, the print takes phase 10's colours.

## Design

### The toggle

`?table=pack` or `?table=built` picks the table when the page loads, and the default is `pack` until the owner signs off on the built table. A pure `tableChoice(search)` parses it, falling back to the default for anything else. `TableMesh` renders `PackTable` or `BuiltTable`. Both sit at the same place with the same felt height, so cards, stools and the camera don't change.

The GLB still loads for the stools either way. Once the pack's table retires, the asset build drops its mesh and maps from the GLB, a separate change after this phase.

### Shape constants

`app/lib/table.ts` gains the measured shape: the rail's centre (made public), the felt's radius and height, the radii and heights of the wood step, cup-holder band, rail top and outer edge, the dealer's edge, the chip tray's box and the pedestals' places. The built table uses a true circle at the pack's front radius, 10.82, where the pack bulges to 11.09 at the sides. The cup holders and stools don't move.

### Parts

Each part is a pure function from the constants and a segment count to a `BufferGeometry`, in `app/scene/common/table/`, tested without a renderer.

- **Felt:** a flat shape at the felt height, the circle cut by the dealer's edge, with the chip tray's opening cut out. A green colour, plus a tiling fabric normal and roughness map for the nap.
- **Felt print:** the seven box outlines and the insurance band's two arcs as thin flat meshes a hair above the felt, from `BETTING_BOXES` and the measured arc radii. "BLACKJACK PAYS 3 TO 2" and "INSURANCE PAYS 2 TO 1" in drei `Text`, each glyph bent onto its arc by a small vertex patch on troika's material that maps x to angle and y to radius. The font is an OFL serif, self-hosted. Colours match the pack's print until phase 10 restyles it.
- **Rail cushion:** a padded profile, flat on top with rounded edges and a slight crown, swept along the arc from one end of the dealer's edge to the other, with closed ends. It gets a leather material with UVs in world units along the arc, so the grain doesn't stretch.
- **Wood trim:** the band from the felt's edge to the cushion, as a flat ring with seven round holes for the cup holders, a raised bead where it meets the felt, and a short wall down to the felt. The grain runs along each of a fixed number of planks, each with its own UV offset and a hairline gap between them.
- **Cup holders:** lathed cups set into the holes, black rubber as in phase 5.
- **Chip tray:** a recessed box with dividers, in the measured place, dark wood.
- **Base:** an apron under the rail, two lathed pedestals at the measured places, a beam between them and feet.

Seams come from geometry: the cushion sits above the trim with a small groove, the trim's bead stands proud of the felt, and each part has its own material. The key light's shadows and the Lightformers pick out the edges.

### Materials

Leather, wood and fabric come from CC0 sets on Poly Haven or ambientCG, kept in `aceface-assets` under `sources/cc0/` with their source URLs. The asset build makes 1024 tiling KTX2 sets in the same split as the table's maps: base color and normal as UASTC, and AO, roughness and metalness packed as ETC1S. Its export brings them to `public/assets/materials/`. CC0 has no resolution cap, but tiling keeps 1024 enough.

### Budget

The built table at its default segment counts stays under 15,000 triangles and six materials, and a test holds that. The segment counts are parameters, so a low-detail table for a lobby is the same functions with smaller numbers; nothing switches detail in this phase.

## Commits

### Commit A1 (aceface-assets): CC0 materials

- **You:** pick leather, wood and fabric from a shortlist of CC0 sets with previews, or name others.
- `scripts/build-materials.ts` reads the picked sets from `sources/cc0/` and writes a KTX2 base color, normal and packed ORM for each, at 1024, made tileable where the source isn't. The README and `AGENTS.md` list the sets with their URLs and CC0.
- Tests: each set has its three maps at 1024, and the ORM's metalness channel is zero for leather and wood.
- Verify: `node --test` passes and `pnpm export` writes `public/assets/materials/`.

### Commit 1: Shape constants and the toggle

- Shape constants in `app/lib/table.ts` as in Design, and `tableChoice` with its default.
- `TableMesh` picks the table, `PackTable` is today's `TableMesh`, and `BuiltTable` renders the felt and a plain rail sweep in flat colours.
- Tests: `tableChoice` reads both values and falls back to the default. The felt's outline lies inside the rail's inner radius and along the dealer's edge. The rail sweep's ends meet the dealer's edge. Every cup holder sits inside the cup-holder band.
- Verify: `pnpm verify` passes. `?table=built` shows the felt and the rail in place: stools behind it, cards on the felt at the same height, and the camera unchanged.

### Commit 2: Rail, trim and cup holders

- The cushion profile and sweep, the wood trim with its holes, bead, wall and planks, and the cup holders, with the A1 materials through the shared KTX2 loader and `setAnisotropy`.
- Tests: the trim has seven holes at the cup holders, planks tile the arc with no overlap, and the cushion's normals point out of the profile.
- Verify: `pnpm verify` passes. With `?table=built`, the rail reads as leather, the trim's grain runs along each plank, the cup holders are round, and the seams show from the default view.

### Commit 3: Felt print

- Box outlines and arcs from the constants, the two lines of text on their arcs through the vertex patch, and the self-hosted font.
- Tests: the boxes are centred on `BETTING_BOXES` and face the dealer. The text's glyph positions lie on their arcs.
- Verify: `pnpm verify` passes. With `?table=built`, the print reads sharp at the closest zoom and from the default view, and matches the pack's layout when toggled.

### Commit 4: Chip tray and base

- The tray with dividers, the apron, the pedestals, the beam and the feet. The tray keeps `CHIP_RACK`'s troughs, which phase 6 measured off the pack's rack and stands its float and incoming chips in.
- Test: the built table at default detail stays under 15,000 triangles and six materials.
- Verify: `pnpm verify` passes. With `?table=built`, the tray sits where the pack's was, the base casts onto the floor, and a frame trace during a deal stays near phase 5's numbers.

### Commit 5: Tune and switch

- Tune materials, profile and colours by eye against the pack with the toggle.
- **You:** sign off on the built table, or list what's still off.
- The default becomes `built`. `?table=pack` stays until the pack's table leaves the GLB.
- Verify: `pnpm verify` passes, and the page opens on the built table.

### Commit 6: Spread the boxes

Split hands go sideways, and the pack's boxes sit too close for neighbours to split: they stand about 1.9 apart on an arc of radius about 5.5 around the rail's centre, 20 degrees apart, and a seat split to three hands of five cards spans about 4.4. Phase 6 measured cards from neighbouring split seats overlapping, and parked the test that shows it. The felt is built in code by now, so its boxes can move.

- Move `BETTING_BOXES`, and the felt print with them, so that every seat split to the table's limit, with five-card hands, doubled and insured, overlaps no other seat's cards or chips. The room is in the spread of the arc and in its radius: the arc widens toward the rail, and the cup holders sit at radius about 9.3. Seven seats each 4.4 wide don't fit side by side on any arc the felt has, so find out how far spreading the boxes gets, and say what's left over, such as split hands overlapping a little like a crowded real table, for the owner to accept.
- The insurance band and the text arcs follow if the boxes' radius changes. The cup holders and stools stay.
- `?table=pack` keeps the pack's printed boxes, so its cards no longer land in them. Say so in the toggle's docs, or drop the toggle here if the pack's table is leaving the GLB.
- Tests: `layout.test.ts` gains the fullest table: every seat split to the limit with five-card hands, doubled and insured, and nothing from one seat touches another's. If the owner accepts some overlap, the test states that bound instead.
- **You:** look at a full table of split hands with `?replay` and sign off on the spacing.
- Verify: `pnpm verify` passes.

### Commit 7: Docs

- `AGENTS.md`'s models section covers the built table, the toggle, the shape constants and the spread boxes, and the roadmap checks off phase 9.
- Verify: `pnpm verify` passes.

## Decisions

- **Code-built now, a modelled table later if wanted.** The parts are simple solids, so code makes the curves smooth, puts shape, print and card slots on one set of constants, and needs no license. A Blender model can replace it if the clean look falls short, by matching the same constants.
- **Vector print, not a texture.** Text and lines as geometry stay sharp at any zoom for almost no memory. A felt texture sharp at the closest zoom needs about 4096 for the felt alone.
- **Keep the pack's layout exactly until the switch.** The toggle compares like with like, and phase 6's card layout doesn't wait. Commit 6 then spreads the boxes, since the felt is code by then.
- **Split hands go sideways.** The owner's call over stacking them toward the player. It's why the boxes spread.
- **A true circle for the rail.** The pack's rail bulges by up to 0.27 at the sides. A circle keeps the sweep, the planks and the cup-holder band simple, and nothing on the table depends on the bulge.
- **The stools stay the pack's.**

## Out of scope

- The pack's table leaving the GLB, and a lighter GLB with only the stool.
- Rule text on the felt, which phase 8 keeps off.
- Switching detail by distance, for a lobby.
- A Blender model.

## Open questions

- The look: leather colour, wood tone, and whether the felt stays the pack's green until phase 10.
- The font, until phase 10's brand picks one.

## Risks

- **The text patch.** Bending troika's glyphs needs a vertex patch on its derived material (**unchecked**). If that fights troika, the fallback is one `Text` per glyph placed and turned along the arc, about 40 draw calls, or the print as a 4096 felt texture built from SVG, whose `textPath` lays text on arcs.
- **Phase 6's upgrade.** Phase 6 moves to three 0.187, R3F 9 and drei 10. This phase keeps its code in new files, so whichever lands second rebases, and drei 10's `Text` keeps the same props (**unchecked**). Phase 8 restyles the HUD and phase 10 adds the felt logo alongside, with the same rebase.
