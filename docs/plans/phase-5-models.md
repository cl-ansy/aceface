# Phase 5 plan: models and scene

## Goal

The table renders from assets AceFace is licensed to ship, at a fraction of today's GPU memory, and it looks lit. Card faces and the back come from a card build script in `aceface-assets` as standalone KTX2 files, which phase 6's card layer consumes. The Editorial-licensed cards leave the shipped GLB. The table is rebuilt from the original maps as KTX2 with one single-sided `MeshStandardMaterial`, the bar stool joins it, the camera and controls stop fighting drei, and the scene gets image-based lighting, shadows and a floor to catch them.

Claims are marked **checked** (with what was read or run) or **unchecked**. Checks ran on 2026-12-18 from this machine, against `aceface` at `389a90a` and `aceface-assets` at `3837895`, and again after a review of the first draft.

## Where things stand

- `public/assets/models/Blackjack.glb` is 13.1 MB with 54 materials and 59 WebP images: 55 at 768x768 (53 card faces, a card normal map and a card roughness map) and 4 table maps at 1080x1080, which isn't a power of two. It uses `KHR_draco_mesh_compression`, `EXT_texture_webp`, `KHR_materials_specular` and `KHR_materials_ior`, and the table material is double-sided (**checked**, parsed the GLB's JSON chunk). The card images alone come to about 173 MB of GPU memory as RGBA8 with mips (**computed** from those sizes), in line with the roadmap's 167 MB.
- The GLB's cards measure 0.79 x 1.10 x 0.002 units (**checked**, accessor bounds), which is why `CardMesh` sets `scale-y={2}`. They come from the Editorial pack, which allows no use in a product.
- drei loads the Draco decoder from `gstatic.com` and the KTX2 transcoder from `jsdelivr.net` unless told otherwise (**checked**, `useGLTF.js` and `useKTX2.js` in drei 9.105.4). drei's loaders come from three-stdlib 2.29.6, not three. three 0.163 ships its own `KTX2Loader` in `examples/jsm/loaders/` and the matching `basis_transcoder.js` and `.wasm` in `examples/jsm/libs/basis/` (**checked**).
- Both `KTX2Loader`s throw "Missing initialization with `.detectSupport( renderer )`" when they load without a renderer, and both warn about "Multiple active KTX2 loaders" when more than one instance runs (**checked**, three-stdlib and three source). R3F's `useLoader` keeps one loader per class in a `WeakMap` (**checked**, R3F source), so it can't hand its instance to `useGLTF`. The module-level `useGLTF.preload` in `InstanceProvider.tsx` can't stay once the GLB holds KTX2 textures.
- drei's `useGLTF` hands its callback three-stdlib's `GLTFLoader`, whose `setKTX2Loader` is typed for three-stdlib's `KTX2Loader`. Passing it three's `KTX2Loader` fails `tsc` with TS2345 ("Type 'void' is not assignable to type 'CompressedTexture'"). R3F's `useLoader` with three's own `GLTFLoader`, given three's `KTX2Loader` and three's `MeshoptDecoder` from `examples/jsm/libs/meshopt_decoder.module.js`, compiles clean (**checked**, both compiled under `tsconfig.app.json` from a scratch file).
- gltf-transform's `meshopt()` runs `quantize()`, which by default (`quantizationVolume: "mesh"`) stores each mesh's dequantization scale and offset on its parent nodes (**checked**, `@gltf-transform/functions` 4.5.1 source). A meshopt GLB's node transforms are part of its geometry, so the scene has to render meshes with them. drei's `Instances` sets each `Instance`'s matrix from its world matrix relative to the `Instances` parent (**checked**, `Instances.js`), so an `Instance` inside a group composes with that group.
- three leaves compressed textures unflipped: `CompressedTexture` sets `flipY = false` (**checked**, `CompressedTexture.js`). `RoundedBoxFlat` maps `v = 0.5 + y / h`, so v = 1 is the top of the card (**checked**, `RoundedBoxFlat.ts:79`). A KTX2 face encoded from an upright image renders mirrored top to bottom. glTF textures already follow three's `flipY = false` convention, so this only affects the standalone card files.
- drei's `Merged` passes the same props to every `Instances` it creates (**checked**, `Instances.js`), so a shadow prop on `Merged` applies to the table, the stool and the cards alike. Today only `InstanceProvider` loads the GLB, and `TableMesh` renders the table through `MeshInstance` from its context (**checked**).
- `TableControls`' effect already has an empty dependency array, fixed in phase 1 commit `e12ce49` (**checked**, `git log -L`). The rest of the roadmap's list still holds. drei's `CameraControls` calls `controls.update(delta)` in its own `useFrame` and calls `invalidate()` on `update`, `control`, `transitionstart` and `wake` (**checked**, drei source), so `TableControls` repeats both, and its cleanup's `removeAllEventListeners()` strips drei's listeners too. The target is `(0, -1, -4)`, below the felt at 9.5, and `TableCamera` has `near={0.01}` (**checked**).
- The tykryk sheets are 3509x2484 (two are 3508x2483), each with 8 cards in a 4x2 grid. Each card is 740x1035 or 740x1036 px, with columns at x = 140, 943, 1747 and 2559 on every sheet measured. Rows sit at y = 131 and 1286 on `6-A`, 132 and 1280 on `2-3`, 139 and 1289 on `K-Joker` (**checked**, ImageMagick connected components on those three). On all seven sheets the columns run diamonds, clubs, hearts, spades, and the top row is the first rank in the file name, except `6-A`, whose ace is on top. `9-10` holds the tens, and the joker is alone on the bottom row of `K-Joker` (**checked**, a contact sheet of all seven). Cards are 0.715 wide to tall, against 0.714 for a real 63.5 x 88.9 mm card. The outline's outer corner radius is 62 px on a card cropped with its outline, 750 px wide: the 740 px interior plus the 5 px outline on each side (**checked** in commit A1, fitted to where the curve meets the straight edges). It replaces a first read of about 30 px, from the first dark pixel along two edges.
- `back_1.jpg` is a 2048x2048 tiling pattern, not a card-shaped back (**checked**, by eye).
- The legacy table GLB in `aceface-assets` has the same UV layout as the 4096 maps: its base color is the source downscaled to 1080, with 0.4% RMSE between them (**checked**, `magick compare`). Its table is 3849 vertices, under a node with no transform, with positions from -10.85 to 10.85 in x, 0 to 9.63 in y and -6.30 to 6.36 in z (**checked**, its JSON chunk).
- The felt print lives only in the base color map. The normal map shows only the felt weave there (**checked**, crops of both). "Dealer must draw to 16, and stand on all 17's" is the one black print on the felt; "Blackjack pays 3 to 2" is red, "Insurance pays 2 to 1" yellow, "Pays 2 to 1" white (**checked** by eye on one half; confirm the other half in commit A4).
- The table pack's metalness maps carry data for the table (max 1, mean 0.019) and the stool (mean 0.38), and none for the chips sheet (all 0) (**checked**, ImageMagick stats).
- `BlackJack_OBJ.obj` has no `mtllib`. Its object groups have two-word names, in no fixed order: `g BarStool`, `g Chips Chips1`, `g Chips Chips5`, `g Chips Chips10`, `g Chips25 Chips` and `g Chips Chips50` (**checked**, grep). It's in centimeters: the table top is at 94.86 there and 9.63 in the legacy GLB, a factor of 0.1 (**checked**). Maya wrote 29 `g default` groups ahead of the vertex blocks, so how a converter splits objects is **unchecked**.
- gltf-transform 4.5.1 encodes KTX2 through KTX-Software's `ktx` command, not `toktx`, and requires KTX-Software 4.4.0 or later (**checked**, its CLI bundle). `@gltf-transform/cli` also exports the encoder as a `toktx({ mode, slots, resize, ... })` transform for scripts, with `slots` a RegExp (**checked**, `cli.d.mts`). KTX-Software deprecated `toktx` in favor of `ktx create` (**checked**, [KTX tools reference](https://github.khronos.org/KTX-Software/ktxtools/)). `gltf-transform inspect` reports a `gpuSize` per texture (**checked**, CLI bundle).
- `docs/rules.md` mentions the felt's print in section 8 (line 118, "The AceFace felt prints the same wording"), in the S17 row of section 12's defaults table (line 222, "what the felt prints") and under "Seat count" (line 246). Lines 49 and 246 cite `src/` paths that phase 1 moved (**checked**, grep).
- On this machine: no `ktx`, `toktx`, Blender or gltf-transform, and Fedora's repos have no KTX package (**checked**, `which` and `dnf list`). ImageMagick 7 and Node 26 are installed. `suspend-react` isn't a direct dependency, so pnpm doesn't expose it (**checked**, `node_modules`).
- `aceface-assets` has no `package.json` or scripts yet, and `build/` is already gitignored (**checked**).

## Out of scope

- The card layer itself: one `InstancedMesh`, the texture array or atlas, the flip. Phase 6. This phase renders the new cards through today's `Merged` path so the game keeps working.
- Seat slots for cards at seats 6 and 7. Phase 6, built from the betting box positions commit 3 records.
- A branded felt, card back and floor. They wait for phase 8's logo and design. This phase only takes the dealer rule off the felt and puts a plain floor under the table.
- Shipping the chips. Nothing places a wager until phase 4, and chip motion is phase 6. The pipeline builds them here, but only models the scene renders get served, so phase 6 adds them to the shipped GLB.
- The mobile performance budget. Commits 2 and 5 record numbers for it.

## How the work splits

The pipeline lives in `aceface-assets`, a private repo, and this repo gets its output. That makes two branches: commits A1 to A6 in `aceface-assets`, then commits 1 to 6 in this repo's PR, which carries the built files. Commit A1's card build is the piece phase 6 waits on, so it comes first and can land on its own. Nothing here is pushed until the owner asks.

Every `aceface-assets` commit's Verify includes `pnpm test`, and every `aceface` commit's includes `pnpm verify`.

## aceface-assets

### Commit A1: Pipeline tooling and the card build

- `package.json` with `"type": "module"`, Node 26 and pnpm pinned as in `aceface`, and dependencies `sharp`, `@gltf-transform/core`, `@gltf-transform/functions`, `@gltf-transform/extensions`, `@gltf-transform/cli` and `meshoptimizer` (`~1.2.0`, the range the CLI depends on; pnpm doesn't hoist the CLI's copy). Scripts are TypeScript in `scripts/`, run by Node's type stripping, so they use erasable syntax only (no enums or parameter properties). Tests use `node --test`. Output goes to `build/`.
- `scripts/build-cards.ts` cuts 52 faces and the back from the tykryk sheets into `build/cards/png/<name>.png`, named as `aceface`'s `DECK` names them (`HA`, `ST`, ...) plus `Back.png`. These upright PNGs are the card build's source of record: phase 6's texture array build (`ktx create` with layers, flag **unchecked**) reads them too.
  - Card rectangles come from a table of constants: the four shared column positions and each sheet's two row positions, 740x1035 px. They're measured once, which beats detecting them on every run, and a test checks them.
  - A second table maps (sheet, row, column) to a name, from the layout above: suits D C H S by column, the file name's first rank on top except `6-A`.
  - Each face is resized to 256x360. That's the 0.715 ratio within 0.5%, and both sides are multiples of 4 for block compression. See Decisions for the size.
  - The back is also 256x360 overall. A centre crop of `back_1.jpg` fills it inside a white margin and an outline as wide as the faces', so a card reads the same at its edge face up or down.
- Tests: the name table holds 52 distinct names in `DECK`'s format, every rectangle stays inside its sheet, and the build writes 53 files at 256x360.
- Verify: `pnpm build:cards && pnpm test` passes, and a contact sheet of the 53 PNGs (`magick montage`) shows each card under its own name.

### Commit A2: KTX2 cards

- **You:** install KTX-Software 4.4 or later, which provides `ktx`. Download the Linux x86_64 package from https://github.com/KhronosGroup/KTX-Software/releases and run `! sudo dnf install ./KTX-Software-<version>-Linux-x86_64.rpm` (the asset name is **unchecked**; use the RPM the latest release lists). Then `! ktx --version`.
- `build-cards.ts` flips each PNG top to bottom (sharp's `flip()`) into a temporary file and encodes that with `ktx create`: UASTC with Zstandard supercompression, generated mips and the sRGB transfer function, into `build/cards/ktx2/`. The flip cancels three's `flipY = false` for compressed textures. The PNGs stay upright. Check the flag names against `ktx create --help` on the installed version (**unchecked**).
- Pick the encoding without the app: encode `S7` and `HK` as UASTC and ETC1S, decode each back to PNG (`ktx transcode` then `ktx extract`, flags **unchecked**), shrink to about 92 px wide (the on-screen size, see Decisions) and compare the corner index and pips by eye. Keep UASTC unless ETC1S looks the same, and record both sizes in the commit body.
- Verify: `ktx validate` passes on all 53, `ktx info` shows mips and sRGB, and `S7`'s decoded image is its PNG upside down (the 7's middle pip sits in the lower half).

### Commit A3: Table build

- `scripts/build-table.ts`, all through the gltf-transform API:
  - `NodeIO` registers `ALL_EXTENSIONS`, since the legacy GLB lists `EXT_texture_webp` as required (**checked**, its JSON chunk). Its WebP textures are dropped once the new maps replace them.
  - Geometry from `sources/legacy/blackjack-table-scaled-9ae289d.glb`, which already matches the scene's scale and the 4096 maps' UVs. Drop its camera node.
  - One `MeshStandardMaterial`-shaped material: `doubleSided: false`, no `KHR_materials_specular` or `KHR_materials_ior`. If faces vanish with backface culling on, the geometry has flipped winding, and that's the case where the roadmap allows Blender. Stop and report it rather than turning double-sided back on.
  - Every map at 2048: base color (from the 4096 PNG after commit A4's felt edit), normal, and an ORM map packed with sharp: R ambient occlusion, G roughness, B metalness, from the source maps (`Roughness`, not `Glossiness`). The cap is a license call, see Decisions.
  - KTX2 through the CLI package's `toktx` transform: `mode: "uastc"` with `slots: /baseColor|normal/`, then `mode: "etc1s"` for the ORM map. No geometry compression here: A5 runs `meshopt()` last, on the merged file.
- Preview the felt without the app: decode the base color KTX2 back to PNG and look at the felt print at about the size the default camera shows it. If the print isn't legible at 2048, stop and report it. Going to 4096 is the owner's license call.
- Verify: `gltf-transform validate` passes. `gltf-transform inspect` shows one material, KTX2 textures at 2048 and no specular or IOR extension.
- As built: a later commit makes the seven cup holders, the table's only metal, matte black rubber (`scripts/cup-holders.ts`), blending each texel toward rubber by its metalness so the edges meet the wood. As chrome they rendered black with no environment to reflect and showed the ETC1S map's blocks. Removing them would have left seven holes through the rail.

### Commit A4: Felt without the dealer rule

- The table build paints the dealer rule out of the 4096 base color before anything else touches it. The mask is felt pixels (green hue, closed to cover the letters) intersected with dark pixels, dilated 2 to 3 px. Masked pixels take the felt weave from a clean felt patch of the same map.
- "Blackjack pays 3 to 2" and "Insurance pays 2 to 1" stay. Both are fixed rules in `docs/rules.md` section 12, so they're true at every table. The dealer's soft-17 rule is the one a table can override.
- Verify: before and after crops of both felt halves show the line gone with no halo, and nothing else on the felt changed (a `magick compare` diff touches only the mask).

### Commit A5: Stool and chips

- Convert `BlackJack_OBJ.obj` to glTF with `obj2gltf` (dev dependency). First check that it splits the six object groups into separate meshes. If the `g default` blocks break that, split by group in the script instead.
- Name them by an explicit table from the group lines, since the converter's names follow the two-word lines: `BarStool` → `BarStool`, `Chips Chips1` → `Chip1`, `Chips Chips5` → `Chip5`, `Chips Chips10` → `Chip10`, `Chips25 Chips` → `Chip25`, `Chips Chips50` → `Chip50`. The script fails on any group the table doesn't name. Scale by 0.1 and move each object's origin to its base centre. The stacks, dice and table-pack cards stay out.
- Materials, since the OBJ has none:
  - Stool: `M_BarStool_BaseColor` (the plain variant of three), normal, and ORM from its AO, roughness and metalness. 1024 for all three: it's a small object seen from above.
  - Chips: the 1024 `M_CardDiceChips` sheet for base color and normal, `metallicFactor: 0` and no metalness map, since that map is all zero.
- Merge table and stool into `build/web/models/Blackjack.glb`, and copy the card KTX2 files to `build/web/cards/`. The chips go to `build/models/chips.glb`, outside `build/web/`, so they aren't exported until phase 6 renders them.
- Compression runs last on each output file. First `clearNodeTransform` (**checked**, exported by `@gltf-transform/functions` 4.5.1) bakes every node's transform into its mesh, so the only node transforms left are the ones `meshopt()` writes next for dequantization. Then `meshopt({ encoder: MeshoptEncoder })`, no Draco: it throws without an encoder (**checked**, source). `NodeIO` registers `meshopt.encoder` to write the file, and the test's `NodeIO` registers `meshopt.decoder` to read it back (**checked**, the dependency names in `@gltf-transform/extensions` 4.5.1). Both come from `meshoptimizer`, each awaiting its `ready` promise first.
- Test: the build's output node names are exactly `BlackjackTable` and `BarStool` in `Blackjack.glb`, and the five chips in `chips.glb`. The table's bounds, read from a dequantized copy (`dequantize()`, then `getBounds()`), match the legacy GLB's to 0.01: x from -10.85 to 10.85, y from 0 to 9.63.
- Verify: `pnpm build && pnpm test` passes. Record the file size and the total `gpuSize` in the commit body.

### Commit A6: Export, and docs

- `scripts/export.ts <path> <part>...` copies named parts of `build/web/` into `<path>/public/assets/`: `cards` copies `cards/`, `models` copies `models/Blackjack.glb`. It checks that `<path>/package.json` is `aceface`'s first. `pnpm build` runs every build script.
- `README.md` gets a Pipeline section: what each script reads and writes, the `ktx` requirement, the card flip and the commands. `AGENTS.md` replaces "Planned pipeline (nothing built yet)" with what was built, says `ktx` instead of `toktx`, and fixes its stale paths (`src/lib/constants.ts` is `app/lib/constants.ts`, and `RoundedBoxFlat.ts` is under `app/scene/common/geometries/`).
- Verify: from a fresh clone, `pnpm install && pnpm build && pnpm test` passes.

## aceface

### Commit 1: Cards from the card build

- `public/assets/cards/<name>.ktx2`, 53 files from `pnpm export ../aceface cards`. The GLB stays as it is until commit 2, since this commit's loader can't read A5's GLB yet.
- One shared KTX2 loader, in `app/scene/common/loaders/ktx2Loader.ts`: three's own `KTX2Loader` from `three/examples/jsm/loaders/KTX2Loader.js`, with its transcoder from the same package. `vite-plugin-static-copy` copies `basis_transcoder.js` and `.wasm` from `three/examples/jsm/libs/basis/` to `/decoders/basis/`, so loader and transcoder come from one three version, including after phase 6's upgrade. `detectSupport(gl)` runs once, from the renderer.
- Card textures load through that instance's `loadAsync`, suspended with `suspend-react` (added as a direct dependency; R3F already depends on it). `useLoader` and drei's `useKTX2` would each make their own instance.
- Card meshes are built in code. One shared `RoundedBoxFlat` geometry, rotated to lie flat, at today's 0.79 x 1.10 so the layout doesn't move (phase 6 owns card size), about 0.003 thick, with a corner radius of 0.032 to match the art's 4%. Its three groups take a face material with the card's texture, a shared back material and a white edge. Its front UVs already run 0 to 1 across the face, and the back's are mirrored (**checked**, source).
- `InstanceProvider` builds the 52 face meshes and a `Back` mesh (back on both sides) and adds them to the `Merged` map. drei's `Instances` handles a mesh with an array of materials (**checked**, `Instances.js`). The keys come from `DECK`, so the `H1` to `HA` mapping goes. `ShoeMesh` uses `Back` instead of `Joker`, and `CardMesh` drops `scale-y={2}` because the geometry is closed.
- Test: every name in `DECK`, plus `Back`, has a file in `public/assets/cards/`.
- Verify: `pnpm verify` passes. In `pnpm dev`, Hit deals `S3` with its new face, and a dealt `S7` reads upright, with the 7's middle pip in the upper half, as in its PNG. The shoe shows the back, the network panel shows no request to `jsdelivr.net`, and the console has no "Multiple active KTX2 loaders" warning.
- As built: the corner radius is 0.065, not 0.032. The card build fits the outline's outer corner at 62 px on the 750 px crop (`CORNER_RADIUS_PX` in `scripts/card-layout.ts`), and 62/750 of the card's 0.79 width is 0.065.

### Commit 2: The new GLB

- Replace `Blackjack.glb` with `pnpm export ../aceface models`: table and stool, no cards.
- `app/scene/common/meshes/gltf/tableModel.ts` holds `TABLE_MODEL_PATH` and `TABLE_MODEL_MESHES` (`BlackjackTable` and `BarStool`). It imports nothing from three, drei or React, so the test below runs in Node without loading them.
- `useTableModel()` in `useTableModel.ts` beside it loads the GLB with R3F's `useLoader` and three's own `GLTFLoader`, not drei's `useGLTF` (see Where things stand for the type error). The loader callback hands it the shared KTX2 loader from commit 1 and three's `MeshoptDecoder`, and sets no Draco loader. It returns the two meshes through `meshNode`, which moves here and still throws on a missing name. Each comes with its node's position, quaternion and scale, which hold meshopt's dequantization. `useLoader` caches by URL, so every caller shares one load. The KTX2 loader needs the renderer, so the module-level `useGLTF.preload` goes and the GLB loads when the scene mounts.
- `TableMesh` renders the table from `useTableModel()` as its own `<mesh>` with the GLB's geometry, material and node transform. There's only one table, so it gains nothing from instancing, and outside `Merged` it can take its own shadow props in commit 5.
- `InstanceProvider` stops loading the GLB. `Merged` holds only commit 1's 53 card meshes, and `MeshInstance` serves cards only.
- Test: a Vitest test reads `Blackjack.glb`'s JSON chunk and checks that its mesh nodes are exactly `TABLE_MODEL_MESHES`, so a missing mesh or an unused one fails CI instead of the page.
- `docs/rules.md`: section 8's "The AceFace felt prints the same wording", the S17 row's "what the felt prints" and the "Seat count" description change to say the felt no longer prints the dealer rule, and phase 8 shows a table's rules in the UI. Lines 49 and 246 point at today's paths (`app/lib/animations.ts`, `game/protocol.ts`).
- Verify: `pnpm verify` passes. The table renders textured, the felt has no dealer line, and the network panel shows no `gstatic.com` request. A temporary `new Box3().setFromObject()` log on the table, removed before committing, shows x from -10.85 to 10.85 and y from 0 to 9.63, as in the legacy GLB. The commit body records the GLB size against 13.1 MB today and the total `gpuSize` against today's, from `gltf-transform inspect`.

### Commit 3: Stools at seven seats

- Read the seven betting box centres off the felt in scene coordinates, with a temporary `onClick` on `TableMesh` that logs the hit point. Remove it before committing.
- `app/lib/table.ts` holds `BETTING_BOXES`, seven positions in seat order: seat 1 is first base, at the dealer's left on the shoe's side (x > 0), per `docs/rules.md` section 4. A stool sits behind each box, set back from the rail along the line from the dealer. Phase 6 builds card slots from the same constant.
- `Stools` renders the `BarStool` mesh from `useTableModel()` as one drei `Instances` with an `Instance` per box: one draw call for seven, outside `Merged`. Each `Instance` sits in a group placed and turned for its box, and takes the stool node's position, quaternion and scale itself, so the dequantization applies inside the box's placement.
- Test: seats run from the dealer's left to right (x falls from seat 1 to seat 7).
- Verify: `pnpm verify` passes, and seven stools line up with the seven boxes from the default camera and from above.
- As built: the stools sit behind the seven cup holders instead. The boxes sit within 48 degrees either side of the dealer, and seven stools 5.1 wide behind them overlapped. Each stool sits out from the rail's centre, `(0, -4.45)`, through its seat's cup holder, at the distance the pack's own scene puts its stool (14.68), facing the table. The box centres came from sampling the felt's base color through the mesh's UVs, not from an `onClick`.

### Commit 4: Camera and controls

- `TableControls` keeps drei's `CameraControls` and drops everything drei already does: its own listeners, its `useFrame` update, and `removeAllEventListeners()`. Mouse buttons go in as a prop. One mount effect calls `setLookAt(0, 20, 4, 0, 9.5, 0, false)`. That's today's view direction with the pivot moved onto the felt: the ray from `(0, 20, 4)` through `(0, -1, -4)` crosses y = 9.5 at z = 0 (**computed**).
- `TableCamera` gets `near={0.5}`. `minDistance` is 15, so nothing gets close enough to clip.
- Verify: `pnpm verify` passes. Dolly and right-drag pan around the felt centre, a re-render doesn't move the camera, and cards stacked 0.01 apart don't z-fight.
- As built: a mount effect alone opened the page on the old view until the first wheel event. drei's `CameraControls` builds a new controls instance once `TableCamera` becomes the default camera, after a mount effect has run, so the effect is keyed on `camera`. It also calls `invalidate()`, since `setLookAt` dispatches no event for the demand frameloop. `minDistance` is 10 and `maxDistance` 50.

### Commit 5: Lighting, shadows and a floor

- drei `Environment` with `Lightformer`s, no HDR file: nothing to download or license. A key `directionalLight` with `castShadow`, its shadow camera fitted to the table and stools (about ±13 in x and ±9 in z). `<Canvas shadows>`.
- `TableMesh` gets `receiveShadow` and the stools' `Instances` get `castShadow`. `Merged` gets no shadow props, since it would pass them to every card: at 0.003 thick and 0.01 apart, cards in the shadow map risk acne. `ContactShadows` covers them instead.
- A floor: a plain plane at y = 0 under the table with a dark `MeshStandardMaterial` and `receiveShadow`, so the stools and the table have something to cast onto. Its look is phase 8's.
- `ContactShadows` on a plane just above `TABLE_HEIGHT`, sized to the felt, for the cards, which are too thin for the shadow map to show.
- Remove `Ground` and the `Grid` import from `Canvas.tsx`, and the old straight-down light.
- Verify: `pnpm verify` passes. The scene is lit on first load with no interaction, the table shows the stools' and rail's shadows where they fall, the floor shows the stools', and dealt cards have no dark speckles. A performance trace shows no frames while idle, so the demand frameloop still sleeps. The commit body records frame time during a deal, before and after.
- As built: the shadow camera is a square ±22, not ±13 by ±9. The stools sit 14.68 out from the rail's centre, so their shadows fall past ±13.
- As built, no contact shadows. drei's `ContactShadows` (9.105.4) blurs with a plane at y = 0, which sits behind its shadow camera at table height, so it draws nothing there. A felt-height version worked, but the owner judged a shadow under a card lying flat on the felt wrong for a casino's overhead light, so cards cast none for now. A card in the air may still cast one in a later phase.
- Also as built:
  - Khronos PBR Neutral tone mapping replaces ACES Filmic, which lifted the cards' red pips above the paper's brightness.
  - Cards are matte, at roughness 0.85.
  - Every texture gets the GPU's full anisotropic filtering, and `dpr` goes up to 2.
  - Frustum culling is off on the card `Merged`. three computes an instanced mesh's bounding sphere once, before any card is dealt, so cards vanished when the origin left the view.
  - The scene background matches the floor.

### Commit 6: Docs sweep

- `AGENTS.md` "Models and card instancing": the GLB holds the table and stool, loaded by three's `GLTFLoader` in `useTableModel` and rendered outside `Merged`. Served models are only ones the scene renders, and `TABLE_MODEL_MESHES` and its test guard that. `Merged` holds only the cards, which are KTX2 files from the card build stored upside down for three, keyed by `DECK` plus `Back`. One KTX2 loader is shared and its transcoder is self-hosted, and `CardMesh` no longer scales. Phase 6's note about `scale-y` goes from the roadmap.
- Check off phase 5 in `docs/ROADMAP.md`.
- Verify: `pnpm verify` passes, and `grep -rn "Joker\|scale-y\|toktx\|useGLTF" AGENTS.md docs/ROADMAP.md app` finds nothing stale.

## Decisions

- **Cards leave the GLB now, as one KTX2 file per card.** Phase 6 picks a texture array or an atlas, and both build from the upright per-card PNGs. Rendering the KTX2 files through `Merged` in the meantime keeps `MeshInstance` and `CardMesh` unchanged, and phase 6 replaces that path without touching the GLB again. The cost is 53 card materials until then, each with a small texture.
- **256x360 per card.** At the closest zoom (`minDistance` 10, 50 degree field of view) the view is about 9.3 units tall. A 1000 px window at `dpr` 2 gives about 215 device pixels per unit, so a 1.1-unit card is at most about 240 px tall (**computed**). 360 leaves headroom, and the 53 cards take about 6.5 MB of GPU memory as UASTC (1 byte per pixel with mips) against about 170 MB today. The size is one constant in the build script if phase 6 wants more.
- **Flip the card images before encoding, not the UVs.** `RoundedBoxFlat`'s UVs are what phase 6's card layer uses too, and every KTX2 path in three has `flipY = false`, so storing the files bottom-up fixes it once for both phases.
- **Table maps at 2048, not 4096.** This repo is public, and a 4096 map is close to the purchased original, whose Royalty Free license forbids re-uploading the files. 2048 is a quarter of the pixels in a compressed format. If the felt print isn't legible at 2048, that goes to the owner.
- **`ktx`, not `toktx`.** gltf-transform 4.5.1 calls `ktx` and needs 4.4.0 or later, and `toktx` is deprecated. The roadmap's mention of `toktx` predates that.
- **No Draco.** The geometry is small, Draco's decoder comes from `gstatic.com` by default, and meshopt's decoder ships with three.
- **Bake transforms, compress last, render with the node.** meshopt keeps its dequantization in node transforms, so the build bakes everything else into the meshes first, and the scene applies each node's transform. Applying a node's transform costs the scene nothing, and a dequantized GLB would give up most of meshopt's savings.
- **One KTX2 loader, three's own, with three's transcoder and three's `GLTFLoader`.** Loader and transcoder ship in the same package, so they can't drift, and one instance avoids the multiple-loaders warning and a second worker pool. drei's `useGLTF` would mix in three-stdlib's `GLTFLoader`, whose types reject three's `KTX2Loader`, so the GLB goes through `useLoader` instead of a cast.
- **The Editorial cards stay in git history.** Commits before this phase's commit 2 ship them in `Blackjack.glb`. The owner decided not to rewrite history to remove them: the license rule governs what this repo serves, and from commit 2 on, the served GLB has no cards.
- **Paint out the dealer rule instead of drawing it from config.** Drawing it means curved text across the felt's two mirrored UV halves, for one line that phase 8 shows in the UI anyway. A branded felt waits for phase 8's logo.
- **Lightformers over an HDR.** No download, no license to track, and they're tunable in code.
- **A plain floor now.** Without `Ground`, the stools' shadows have nowhere to land, and the stools stand in a void. A flat dark plane fixes both, and phase 8 dresses it.
- **Table geometry from the legacy GLB, not the OBJ.** It's already scaled, its UVs match the 4096 maps, and it skips a conversion.
- **Node's test runner and type stripping in `aceface-assets`.** It's a few build scripts, so no Vitest or build step.

## Scope mapping

The roadmap now has one box for phase 5. This maps the scope it summarizes to commits.

| Scope item                                                       | Commit                           |
| ---------------------------------------------------------------- | -------------------------------- |
| Card build script, PNG then KTX2                                 | A1, A2                           |
| Replace the Editorial cards in the shipped GLB                   | 1, 2                             |
| Table from the 4096 maps, power of two, KTX2, single-sided       | A3, 2 (capped at 2048)           |
| Decide on the felt, keep rule text off it or draw it from config | A4, 2 (Decisions)                |
| Bar stool and chips                                              | A5, 2, 3 (chips ship in phase 6) |
| Pipeline scripted with gltf-transform and KTX-Software           | A1 to A6                         |
| `TableControls` fixes and `near`                                 | 4                                |
| Image-based lighting, key light with shadows, contact shadows    | 5 (no contact shadows)           |
| Remove the debug `Ground` grid                                   | 5                                |
