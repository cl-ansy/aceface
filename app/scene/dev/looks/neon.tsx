import type { Material, MeshLambertMaterialParameters, Texture } from "three";
import { MeshLambertMaterial } from "three";

import { TABLE } from "@/lib/table";
import { STOOL_MESH } from "@/scene/common/meshes/gltf/tableModel";
import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";
import KeyLight from "@/scene/dev/looks/KeyLight";
import type { Look } from "@/scene/dev/looks/look";
import { baseColorMap, forMesh } from "@/scene/dev/looks/look";
import {
  FELT_PRINT_MASK,
  glslColor,
  STOOL_FRAME_MASK,
} from "@/scene/dev/looks/twoTone";

const CYAN = "#19e0ff";
const MAGENTA = "#ff2bc8";
const GOLD = "#dcb35c";
// The tray faces the camera's way less than the rest, so full cyan would fill it.
const DIM_CYAN = "#0e6f8a";

const ROOM = "#05050b";
const FLOOR = "#0b0b16";
const FELT = "#0b0c18";
const SEAT = "#120a1a";

type Zone = {
  readonly surface: string;
  readonly rim: string;
};
const ZONES: Readonly<Record<string, Zone>> = {
  TableRail: { surface: "#0e0e1a", rim: CYAN },
  TableArmrest: { surface: "#130a1c", rim: MAGENTA },
  TableMetal: { surface: "#1a1622", rim: GOLD },
  TableTray: { surface: "#0a0a12", rim: DIM_CYAN },
  TableBase: { surface: "#0c0a18", rim: MAGENTA },
};

// How fast a rim's glow falls off as the surface turns to face the camera.
const RIM_SHARPNESS = "5.0";
const RIM_STRENGTH = "1.3";

// The felt's own green, in linear light. What's left of its map without it is print.
const FELT_GREEN = "vec3( 0.0, 0.045, 0.022 )";
// The map's blurred levels stand in for bloom round the print.
const NEAR_HALO_BIAS = "2.5";
const FAR_HALO_BIAS = "4.5";
const NEAR_HALO_STRENGTH = "0.7";
const FAR_HALO_STRENGTH = "0.5";

const POOL_RADIUS = "15.0";
const POOL_STRENGTH = "0.1";

// The cards and chips are lit by these too, so they stay well off zero.
const AMBIENT_INTENSITY = 0.2 * Math.PI;
const KEY_INTENSITY = 0.5 * Math.PI;
const KEY_POSITION = [-8, 40, 14] as const;

/** Adds light a surface gives off by itself, a GLSL statement that can read `texel` if the material has a map. */
function addGlow(shader: ShaderSource, glow: string): void {
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "emissivemap_fragment",
    glow,
  );
}

function rimGlow(rim: string): string {
  return `float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
totalEmissiveRadiance += ${rim} * ${RIM_STRENGTH} * pow( 1.0 - facing, ${RIM_SHARPNESS} );`;
}

/** Near-black under the look's lights alone, with a glow of its own. */
function createNeonMaterial(
  parameters: MeshLambertMaterialParameters,
  key: string,
  patch: (shader: ShaderSource) => void,
): Material {
  const material = new MeshLambertMaterial({
    ...parameters,
    toneMapped: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "lights_fragment_maps",
      "",
    );
    patch(shader);
  };
  material.customProgramCacheKey = () => `neon|${key}`;
  return material;
}

function createZoneMaterial({ surface, rim }: Zone): Material {
  return createNeonMaterial({ color: surface }, `rim|${rim}`, (shader) => {
    addGlow(shader, rimGlow(glslColor(rim)));
  });
}

function createStoolMaterial(map: Texture): Material {
  return createNeonMaterial({ color: SEAT, map }, "stool", (shader) => {
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "map_fragment",
      "vec3 texel = texture2D( map, vMapUv ).rgb;",
    );
    addGlow(
      shader,
      rimGlow(
        `mix( ${glslColor(MAGENTA)}, ${glslColor(CYAN)}, ${STOOL_FRAME_MASK} )`,
      ),
    );
  });
}

/** The print as light tubes: its white in cyan, its red in magenta and its yellow in gold. */
function createFeltMaterial(map: Texture): Material {
  return createNeonMaterial({ color: FELT, map }, "felt", (shader) => {
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "common",
      `#include <common>
vec3 tubeLight( const in vec3 texel ) {
  vec3 print = max( texel - ${FELT_GREEN}, vec3( 0.0 ) );
  float share = 1.0 / max( print.r, 0.001 );
  vec3 warm = mix( ${glslColor(MAGENTA)}, ${glslColor(GOLD)}, smoothstep( 0.1, 0.35, print.g * share ) );
  return mix( warm, ${glslColor(CYAN)}, smoothstep( 0.3, 0.6, print.b * share ) );
}`,
    );
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "map_fragment",
      `vec3 texel = texture2D( map, vMapUv ).rgb;
vec3 nearHalo = texture2D( map, vMapUv, ${NEAR_HALO_BIAS} ).rgb;
vec3 farHalo = texture2D( map, vMapUv, ${FAR_HALO_BIAS} ).rgb;`,
    );
    addGlow(
      shader,
      `totalEmissiveRadiance += tubeLight( texel ) * ${FELT_PRINT_MASK};
totalEmissiveRadiance += tubeLight( nearHalo ) * nearHalo.r * ${NEAR_HALO_STRENGTH};
totalEmissiveRadiance += tubeLight( farHalo ) * farHalo.r * ${FAR_HALO_STRENGTH};`,
    );
  });
}

/** Lit from under the table, by where a point is, since a real light for it would cost every material in the scene. */
function createFloorMaterial(): Material {
  const { x, z } = TABLE.railCentre;
  return createNeonMaterial({ color: FLOOR }, "floor", (shader) => {
    addGlow(
      shader,
      `vec3 worldPoint = ( vec4( - vViewPosition - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz;
float reach = length( worldPoint.xz - vec2( ${x.toFixed(3)}, ${z.toFixed(3)} ) ) / ${POOL_RADIUS};
totalEmissiveRadiance += ${glslColor(MAGENTA)} * ${POOL_STRENGTH} * exp( - reach * reach );`,
    );
  });
}

/** A dark room lit by the table's own print and edges. */
export const NEON_LOOK: Look = {
  label: "Neon",
  createMaterial(mesh) {
    if (mesh.name === "TableFelt") {
      return createFeltMaterial(baseColorMap(mesh));
    }
    if (mesh.name === STOOL_MESH) {
      return createStoolMaterial(baseColorMap(mesh));
    }
    return createZoneMaterial(forMesh(ZONES, mesh));
  },
  createFloorMaterial,
  roomColor: ROOM,
  lights: (
    <>
      <ambientLight intensity={AMBIENT_INTENSITY} />
      <KeyLight position={KEY_POSITION} intensity={KEY_INTENSITY} />
    </>
  ),
};
