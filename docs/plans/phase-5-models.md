# Phase 5 plan: models and scene

## Goal

The table renders from assets AceFace is licensed to ship, at a fraction of today's GPU memory, and it looks lit. Card faces and the back come from a card build script in `aceface-assets` as standalone KTX2 files, which phase 6's card layer consumes. The Editorial-licensed cards leave the shipped GLB. The table is rebuilt from the original 4096 maps as KTX2 with one single-sided `MeshStandardMaterial`, the bar stool and chips join it, the camera and controls stop fighting drei, and the scene gets image-based lighting and shadows.

Claims are marked **checked** (with what was read or run) or **unchecked**. Checks ran on 2026-12-18 from this machine, against `aceface` at `389a90a` and `aceface-assets` at `3837895`.

## Where things stand

- `public/assets/models/Blackjack.glb` is 13.1 MB with 54 materials and 59 WebP images: 55 at 768x768 (53 card faces, a card normal map and a card roughness map) and 4 table maps at 1080x1080, which isn't a power of two. It uses `KHR_draco_mesh_compression`, `EXT_texture_webp`, `KHR_materials_specular` and `KHR_materials_ior`, and the table material is double-sided (**checked**, parsed the GLB's JSON chunk). The card images alone come to about 173 MB of GPU memory as RGBA8 with mips (**computed** from those sizes), in line with the roadmap's 167 MB.
- The GLB's cards measure 0.79 x 1.10 x 0.002 units (**checked**, accessor bounds), which is why `CardMesh` sets `scale-y={2}`. They come from the Editorial pack, which allows no use in a product.
- drei loads the Draco decoder from `gstatic.com` and the KTX2 transcoder from `jsdelivr.net` unless told otherwise (**checked**, `useGLTF.js` and `useKTX2.js` in drei 9.105.4). three 0.163 ships `basis_transcoder.js` and `.wasm` in `examples/jsm/libs/basis/` (**checked**).
- `KTX2Loader` throws "Missing initialization with `.detectSupport( renderer )`" when it loads without a renderer (**checked**, three-stdlib source), so the module-level `useGLTF.preload` in `InstanceProvider.tsx` can't stay once the GLB holds KTX2 textures.
- `TableControls`' effect already has an empty dependency array, fixed in phase 1 commit `e12ce49` (**checked**, `git log -L`). The rest of the roadmap's list still holds. drei's `CameraControls` calls `controls.update(delta)` in its own `useFrame` and calls `invalidate()` on `update`, `control`, `transitionstart` and `wake` (**checked**, drei source), so `TableControls` repeats both, and its cleanup's `removeAllEventListeners()` strips drei's listeners too. The target is `(0, -1, -4)`, below the felt at 9.5, and `TableCamera` has `near={0.01}` (**checked**).
- The tykryk sheets are 3509x2484 (two are 3508x2483), each with 8 cards in a 4x2 grid: suits in columns, one rank per row. Each card is 740x1035 or 740x1036 px, with columns at x = 140, 943, 1747 and 2559 on every sheet measured. Rows sit at y = 131 and 1286 on `6-A`, 132 and 1280 on `2-3`, 139 and 1289 on `K-Joker` (**checked**, ImageMagick connected components on those three). Columns run diamonds, clubs, hearts, spades on `6-A` and `K-Joker`, the ace is the top row on `6-A`, and the king is on `K-Joker`, whose second row holds only the joker (**checked**, by eye). The other four sheets' row order is **unchecked**. Cards are 0.715 wide to tall, against 0.714 for a real 63.5 x 88.9 mm card.
- `back_1.jpg` is a 2048x2048 tiling pattern, not a card-shaped back (**checked**, by eye).
- The legacy table GLB in `aceface-assets` has the same UV layout as the 4096 maps: its base color is the source downscaled to 1080, with 0.4% RMSE between them (**checked**, `magick compare`). Its table is 3849 vertices.
- The felt print lives only in the base color map. The normal map shows only the felt weave there (**checked**, crops of both). "Dealer must draw to 16, and stand on all 17's" is the one black print on the felt; "Blackjack pays 3 to 2" is red, "Insurance pays 2 to 1" yellow, "Pays 2 to 1" white (**checked** by eye on one half; confirm the other half in commit A4).
- The table pack's metalness maps carry data for the table (max 1, mean 0.019) and the stool (mean 0.38), and none for the chips sheet (all 0) (**checked**, ImageMagick stats).
- `BlackJack_OBJ.obj` has no `mtllib`, and its groups include `BarStool`, `Chips1`, `Chips5`, `Chips10`, `Chips25` and `Chips50` (**checked**, grep). It's in centimeters: the table top is at 94.86 there and 9.63 in the legacy GLB, a factor of 0.1 (**checked**). Maya wrote 29 `g default` groups ahead of the vertex blocks, so how a converter splits objects is **unchecked**.
- gltf-transform 4.5.1 encodes KTX2 through KTX-Software's `ktx` command, not `toktx`, and requires KTX-Software 4.4.0 or later (**checked**, its CLI bundle). KTX-Software deprecated `toktx` in favor of `ktx create` (**checked**, [KTX tools reference](https://github.khronos.org/KTX-Software/ktxtools/)). Its `inspect` reports a `gpuSize` per texture (**checked**, same bundle).
- On this machine: no `ktx`, `toktx`, Blender or gltf-transform, and Fedora's repos have no KTX package (**checked**, `which` and `dnf list`). ImageMagick 7 and Node 26 are installed.
- `aceface-assets` has no `package.json` or scripts yet, and `build/` is already gitignored (**checked**).

## Out of scope

- The card layer itself: one `InstancedMesh`, the texture array or atlas, the flip. Phase 6. This phase renders the new cards through today's `Merged` path so the game keeps working.
- Seat slots for cards at seats 6 and 7. Phase 6, built from the betting box positions commit 3 records.
- A branded felt and card back. They wait for phase 8's logo and design. This phase only takes the dealer rule off the felt.
- Chip rendering. Nothing places a wager until phase 4, and chip motion is phase 6. The chips go into the GLB and the instance map now.
- The mobile performance budget. Commits 2 and 5 record numbers for it.

## How the work splits

The pipeline lives in `aceface-assets`, a private repo, and this repo gets its output. That makes two branches: commits A1 to A6 in `aceface-assets`, then commits 1 to 6 in this repo's PR, which carries the built files. Commit A1's card build is the piece phase 6 waits on, so it comes first and can land on its own. Nothing here is pushed until the owner asks.

## aceface-assets

### Commit A1: Pipeline tooling and the card build

- `package.json` with `"type": "module"`, Node 26 and pnpm pinned as in `aceface`, and dependencies `sharp`, `@gltf-transform/core`, `@gltf-transform/functions`, `@gltf-transform/extensions` and `@gltf-transform/cli`. Scripts are TypeScript in `scripts/`, run by Node's type stripping, so they use erasable syntax only (no enums or parameter properties). Tests use `node --test`. Output goes to `build/`.
- `scripts/build-cards.ts` cuts 52 faces and the back from the tykryk sheets into `build/cards/png/<name>.png`, named as `aceface`'s `DECK` names them (`HA`, `ST`, ...) plus `Back.png`.
  - Card rectangles come from a table of constants: the four shared column positions and each sheet's two row positions, 740x1035 px. They're measured once, which beats detecting them on every run, and a test checks them.
  - A second table maps (sheet, row, column) to a name. Fill in the four unchecked sheets' row order from previews before trusting it.
  - Each face is resized to 256x360. That's the 0.715 ratio within 0.5%, and both sides are multiples of 4 for block compression. See Decisions for the size.
  - The back is a centre crop of `back_1.jpg` at card ratio, resized to 256x360 and set inside a white margin and outline as wide as the faces', so a card reads the same at its edge face up or down.
- Tests: the name table holds 52 distinct names in `DECK`'s format, every rectangle stays inside its sheet, and the build writes 53 files at 256x360.
- Verify: `pnpm build:cards && pnpm test` passes, and a contact sheet of the 53 PNGs (`magick montage`) shows each card under its own name.

### Commit A2: KTX2 cards

- **You:** install KTX-Software 4.4 or later, which provides `ktx`. Download the Linux x86_64 package from https://github.com/KhronosGroup/KTX-Software/releases and run `! sudo dnf install ./KTX-Software-<version>-Linux-x86_64.rpm` (the asset name is **unchecked**; use the RPM the latest release lists). Then `! ktx --version`.
- `build-cards.ts` encodes each PNG with `ktx create`: UASTC with Zstandard supercompression, generated mips and the sRGB transfer function, into `build/cards/ktx2/`. Check the flag names against `ktx create --help` on the installed version (**unchecked**). Encode one face as ETC1S too, compare the corner index and pips at the default camera distance, and record both sizes in the commit body. Keep UASTC unless ETC1S looks the same.
- Verify: `ktx validate` passes on all 53, and `ktx info` shows mips and sRGB.

### Commit A3: Table build

- `scripts/build-table.ts` with the gltf-transform API:
  - Geometry from `sources/legacy/blackjack-table-scaled-9ae289d.glb`, which already matches the scene's scale and the 4096 maps' UVs. Drop its camera node.
  - One `MeshStandardMaterial`-shaped material: `doubleSided: false`, no `KHR_materials_specular` or `KHR_materials_ior`. If faces vanish with backface culling on, the geometry has flipped winding, and that's the case where the roadmap allows Blender. Stop and report it rather than turning double-sided back on.
  - Base color from the 4096 PNG, which commit A4 runs through the felt edit first. Normal map at 2048. An ORM map at 2048, packed with sharp: R ambient occlusion, G roughness, B metalness, all from the source maps (`Roughness`, not `Glossiness`).
  - Base color: encode at 2048 and 4096, look at the felt print at the default camera in commit 2's dev build, and keep the smaller one that stays legible. Record both `gpuSize` values.
  - Base color and normal map as UASTC, the ORM map as ETC1S, through the CLI's `uastc` and `etc1s` commands with `--slots` (flag **unchecked** against 4.5.1's help). Geometry gets `meshopt`, no Draco.
- Verify: `gltf-transform validate` passes. `gltf-transform inspect` shows one material, KTX2 textures at power-of-two sizes and no specular or IOR extension.

### Commit A4: Felt without the dealer rule

- The table build paints the dealer rule out of the 4096 base color before anything else touches it. The mask is felt pixels (green hue, closed to cover the letters) intersected with dark pixels, dilated 2 to 3 px. Masked pixels take the felt weave from a clean felt patch of the same map.
- "Blackjack pays 3 to 2" and "Insurance pays 2 to 1" stay. Both are fixed rules in `docs/rules.md` section 12, so they're true at every table. The dealer's soft-17 rule is the one a table can override.
- Verify: before and after crops of both felt halves show the line gone with no halo, and nothing else on the felt changed (a `magick compare` diff touches only the mask).

### Commit A5: Stool and chips

- Convert `BlackJack_OBJ.obj` to glTF with `obj2gltf` (dev dependency). First check that it splits the `BarStool` and `Chips*` groups into separate meshes. If the `g default` blocks break that, split by group in the script instead.
- Scale by 0.1, move each object's origin to its base centre, and name them `BarStool`, `Chip1`, `Chip5`, `Chip10`, `Chip25` and `Chip50`. The stacks, dice and table-pack cards stay out.
- Materials, since the OBJ has none:
  - Stool: `M_BarStool_BaseColor` (the plain variant of three), normal, and ORM from its AO, roughness and metalness. 1024 for all three: it's a small object seen from above.
  - Chips: the 1024 `M_CardDiceChips` sheet for base color and normal, `metallicFactor: 0` and no metalness map, since that map is all zero.
- Merge table, stool and chips into `build/web/models/Blackjack.glb`, and copy the card KTX2 files to `build/web/cards/`.
- Verify: `gltf-transform inspect` lists the table, stool and six chip nodes and nothing else. Record the file size and the total `gpuSize` in the commit body.

### Commit A6: Export, and docs

- `scripts/export.ts <path>` copies `build/web/` into `<path>/public/assets/`, after checking that `<path>/package.json` is `aceface`'s. `pnpm build` runs every build script, and `pnpm export ../aceface` installs the output.
- `README.md` gets a Pipeline section: what each script reads and writes, the `ktx` requirement and the commands. `AGENTS.md` replaces "Planned pipeline (nothing built yet)" with what was built, says `ktx` instead of `toktx`, and fixes its stale paths (`src/lib/constants.ts` is `app/lib/constants.ts`, and `RoundedBoxFlat.ts` is under `app/scene/common/geometries/`).
- Verify: from a fresh clone, `pnpm install && pnpm build && pnpm test` passes.

## aceface

### Commit 1: Cards from the card build

- `public/assets/cards/<name>.ktx2`, 53 files from `pnpm export`.
- Self-host the basis transcoder: `vite-plugin-static-copy` copies `basis_transcoder.js` and `.wasm` from `three/examples/jsm/libs/basis/` to `/decoders/basis/`, so the transcoder always matches the installed three, including after phase 6's upgrade. Card textures load with `useKTX2` and that path.
- Card meshes are built in code. One shared `RoundedBoxFlat` geometry, rotated to lie flat, at today's 0.79 x 1.10 so the layout doesn't move (phase 6 owns card size), and about 0.003 thick. Its three groups take a face material with the card's texture, a shared back material and a white edge. Its front UVs already run 0 to 1 across the face, and the back's are mirrored (**checked**, source).
- `InstanceProvider` builds the 52 face meshes and a `Back` mesh (back on both sides) and adds them to the `Merged` map. drei's `Instances` handles a mesh with an array of materials (**checked**, `Instances.js`). The keys come from `DECK`, so the `H1` to `HA` mapping goes. `ShoeMesh` uses `Back` instead of `Joker`, and `CardMesh` drops `scale-y={2}` because the geometry is closed.
- Test: every name in `DECK`, plus `Back`, has a file in `public/assets/cards/`.
- Verify: in `pnpm dev`, Hit deals `S3` with its new face, the shoe shows the back, and the network panel shows no request to `jsdelivr.net`.

### Commit 2: The new GLB

- Replace `Blackjack.glb` with commit A5's output: table, stool and chips, no cards.
- `useGLTF` with Draco off, meshopt on (its decoder ships in three-stdlib, so nothing is fetched) and an `extendLoader` that sets a `KTX2Loader` with the self-hosted transcoder path and `detectSupport(gl)`. That needs the renderer, so the loader is created inside `InstanceProvider` from `useThree`, and the module-level `useGLTF.preload` goes.
- The instance map gains `BarStool` and `Chip1` to `Chip50`. `meshNode` throws on a missing mesh, so loading the scene checks they're there.
- `docs/rules.md`: section 4 says "The AceFace felt prints the same wording", and the "Seat count" section describes the felt's print. Both change to say the felt no longer prints the dealer rule, and phase 8 shows a table's rules in the UI.
- Verify: the table renders textured, the felt has no dealer line, and the network panel shows no `gstatic.com` request. The commit body records the GLB size against 13.1 MB today and the total `gpuSize` against today's, from `gltf-transform inspect`.

### Commit 3: Stools at seven seats

- Read the seven betting box centres off the felt in scene coordinates, with a temporary `onClick` on `TableMesh` that logs the hit point. Remove it before committing.
- `app/lib/table.ts` holds `BETTING_BOXES`, seven positions in seat order: seat 1 is first base, at the dealer's left on the shoe's side (x > 0), per `docs/rules.md` section 4. A stool sits behind each box, set back from the rail along the line from the dealer. Phase 6 builds card slots from the same constant.
- Test: seats run from the dealer's left to right (x falls from seat 1 to seat 7).
- Verify: seven stools line up with the seven boxes from the default camera and from above.

### Commit 4: Camera and controls

- `TableControls` keeps drei's `CameraControls` and drops everything drei already does: its own listeners, its `useFrame` update, and `removeAllEventListeners()`. Mouse buttons go in as a prop. One mount effect calls `setLookAt(0, 20, 4, 0, 9.5, 0, false)`. That's today's view direction with the pivot moved onto the felt: the ray from `(0, 20, 4)` through `(0, -1, -4)` crosses y = 9.5 at z = 0 (**computed**).
- `TableCamera` gets `near={0.5}`. `minDistance` is 15, so nothing gets close enough to clip.
- Verify: dolly and right-drag pan around the felt centre, a re-render doesn't move the camera, and cards stacked 0.01 apart don't z-fight.

### Commit 5: Lighting and shadows

- drei `Environment` with `Lightformer`s, no HDR file: nothing to download or license. A key `directionalLight` with `castShadow`, its shadow camera fitted to the table (about ±11 in x and ±6.5 in z). `<Canvas shadows>`, with the table receiving and the stools casting through `Merged`'s props.
- `ContactShadows` on a plane just above `TABLE_HEIGHT`, sized to the felt, for the cards, which are too thin for the shadow map to show.
- Remove `Ground` and the `Grid` import from `Canvas.tsx`, and the old straight-down light.
- Verify: the scene is lit on first load with no interaction. A performance trace shows no frames while idle, so the demand frameloop still sleeps. The commit body records frame time during a deal, before and after.

### Commit 6: Docs sweep

- `AGENTS.md` "Models and card instancing": the GLB holds the table, stool and chips, the cards are KTX2 files from the card build, the instance keys come from `DECK` plus `Back`, decoders are self-hosted, and `CardMesh` no longer scales. Phase 6's note about `scale-y` goes from the roadmap.
- Check off phase 5 in `docs/ROADMAP.md`.

## Decisions

- **Cards leave the GLB now, as one KTX2 file per card.** Phase 6 picks a texture array or an atlas, and both build from per-card cells. Rendering them through `Merged` in the meantime keeps `MeshInstance` and `CardMesh` unchanged, and phase 6 replaces that path without touching the GLB again. The cost is 53 card materials until then, each with a small texture.
- **256x360 per card.** At the closest zoom (`minDistance` 15, 50 degree field of view) the view is about 14 units tall. A 1080 px window at `dpr` 1.5 gives about 116 device pixels per unit, so a 0.79-unit card is at most about 92 px wide (**computed**). 256 leaves headroom, and the 53 cards take about 6.5 MB of GPU memory as UASTC (1 byte per pixel with mips) against about 170 MB today. The size is one constant in the build script if phase 6 wants more.
- **`ktx`, not `toktx`.** gltf-transform 4.5.1 calls `ktx` and needs 4.4.0 or later, and `toktx` is deprecated. The roadmap's mention of `toktx` predates that.
- **No Draco.** The geometry is small, Draco's decoder comes from `gstatic.com` by default, and meshopt's decoder is already bundled.
- **Self-hosted decoders**, copied from the installed three at build time so they can't drift from it.
- **Paint out the dealer rule instead of drawing it from config.** Drawing it means curved text across the felt's two mirrored UV halves, for one line that phase 8 shows in the UI anyway. A branded felt waits for phase 8's logo.
- **Lightformers over an HDR.** No download, no license to track, and they're tunable in code.
- **Table geometry from the legacy GLB, not the OBJ.** It's already scaled, its UVs match the 4096 maps, and it skips a conversion.
- **Node's test runner and type stripping in `aceface-assets`.** It's a few build scripts, so no Vitest or build step.

## Open questions

- The Editorial cards stay in this public repo's history: `public/assets/models/cards/Cards.glb` from `20fa507` and both versions of `Blackjack.glb` (`a27602b`, `9ae289d`) hold them (**checked** the commits; that `Cards.glb` is the same pack is **unchecked**). Removing them means rewriting published history. This plan doesn't, and it's the owner's call.
- `public/assets/models/carpets/` (3.9 MB of carpet textures) isn't referenced anywhere (**checked**, grep) and has no license record, and it ships in every build. Delete it, or record where it came from.

## Scope mapping

The roadmap now has one box for phase 5. This maps the scope it summarizes to commits.

| Scope item                                                       | Commit            |
| ---------------------------------------------------------------- | ----------------- |
| Card build script, PNG then KTX2                                 | A1, A2            |
| Replace the Editorial cards in the shipped GLB                   | 1, 2              |
| Table from the 4096 maps, power of two, KTX2, single-sided       | A3, 2             |
| Decide on the felt, keep rule text off it or draw it from config | A4, 2 (Decisions) |
| Bar stool and chips                                              | A5, 2, 3          |
| Pipeline scripted with gltf-transform and KTX-Software           | A1 to A6          |
| `TableControls` fixes and `near`                                 | 4                 |
| Image-based lighting, key light with shadows, contact shadows    | 5                 |
| Remove the debug `Ground` grid                                   | 5                 |
