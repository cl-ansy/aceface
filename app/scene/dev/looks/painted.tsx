import type { Material, MeshLambertMaterialParameters } from "three";
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshLambertMaterial,
  RedFormat,
  RepeatWrapping,
  Vector3,
} from "three";

import { TABLE } from "@/lib/table";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";
import KeyLight from "@/scene/dev/looks/KeyLight";
import type { Look } from "@/scene/dev/looks/look";
import { baseColorMap, forMesh } from "@/scene/dev/looks/look";
import { paintStrokes } from "@/scene/dev/looks/paintStrokes";
import type { TwoTone } from "@/scene/dev/looks/twoTone";
import {
  FELT_PRINT_MASK,
  glslColor,
  patchTwoToneShader,
  STOOL_FRAME_MASK,
  twoToneKey,
} from "@/scene/dev/looks/twoTone";

const TRAY = "#4a4540";
const FLOOR = "#8a6f55";
const ROOM = "#5d4a3d";

/** The wood's grain and worn edges, blurred to patches of light and dark paint. */
const WOOD_PATCHES = "smoothstep( 0.2, 0.6, texture2D( map, vMapUv, 2.5 ).r )";

const TWO_TONES: Readonly<Record<string, TwoTone>> = {
  TableFelt: {
    base: glslColor("#3f7f5c"),
    // The print's own colours, brightened and muted toward cream.
    ink: "mix( vec3( 0.75, 0.68, 0.5 ) * texel.r, texel, 0.7 ) * 2.3",
    mask: FELT_PRINT_MASK,
  },
  TableRail: {
    base: glslColor("#5f3a28"),
    ink: glslColor("#94623f"),
    mask: WOOD_PATCHES,
  },
  TableBase: {
    base: glslColor("#5a3322"),
    ink: glslColor("#8f5836"),
    mask: WOOD_PATCHES,
  },
  TableArmrest: {
    base: glslColor("#5b3038"),
    ink: glslColor("#7d4648"),
    mask: "smoothstep( 0.005, 0.03, texture2D( map, vMapUv, 2.5 ).r )",
  },
  TableMetal: {
    base: glslColor("#a07c3e"),
    ink: glslColor("#d9b566"),
    mask: "smoothstep( 0.5, 1.0, texture2D( map, vMapUv, 2.5 ).r )",
  },
  BarStool: {
    base: glslColor("#a34a36"),
    ink: glslColor("#b9b09c"),
    mask: STOOL_FRAME_MASK,
  },
};

const KEY_POSITION = [-14, 34, 16] as const;
// For the cards and chips. The painted surfaces take only its shadows.
const AMBIENT_INTENSITY = 0.4 * Math.PI;
const KEY_INTENSITY = 0.6 * Math.PI;

const WARM_LIGHT = "vec3( 1.18, 1.04, 0.82 )";
const COOL_SHADE = "vec3( 0.2, 0.24, 0.4 )";
const LIGHT_BANDS = "4.0";
const BAND_SOFTNESS = "0.12";
// The light left where the key light's shadow falls.
const SHADOW_LIGHT = "0.45";
// How far a stroke's tone moves the light, which frays the bands' edges, and the paint.
const STROKE_LIGHT = "0.28";
const STROKE_PAINT = "0.3";

// The strokes run round the table, along the rail. A whole number of tiles
// goes round, so they meet behind the dealer.
const TILES_ROUND = "9.0";
const TILES_PER_UNIT = "0.17";

function glslVector(vector: Vector3): string {
  return `vec3( ${vector
    .toArray()
    .map((value) => value.toFixed(5))
    .join(", ")} )`;
}

const PAINT_FUNCTIONS = `#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform sampler2D strokeMap;

float strokeTone( const in vec3 worldPoint, const in vec3 worldNormal ) {
  vec2 spoke = worldPoint.xz - vec2( ${TABLE.railCentre.x.toFixed(3)}, ${TABLE.railCentre.z.toFixed(3)} );
  float radius = max( length( spoke ), 0.001 );
  vec2 outward = spoke / radius;
  float turn = atan( spoke.x, spoke.y ) / PI2 * ${TILES_ROUND};
  float height = worldPoint.y * ${TILES_PER_UNIT};
  float reach = radius * ${TILES_PER_UNIT};
  vec3 facing = abs( vec3( dot( worldNormal.xz, vec2( outward.y, - outward.x ) ), worldNormal.y, dot( worldNormal.xz, outward ) ) );
  vec3 share = facing * facing * facing;
  share /= share.x + share.y + share.z;
  return share.x * texture2D( strokeMap, vec2( reach, height ) ).r
    + share.y * texture2D( strokeMap, vec2( turn, reach ) ).r
    + share.z * texture2D( strokeMap, vec2( turn, height ) ).r;
}

float paintBands( const in float light ) {
  float scaled = light * ${LIGHT_BANDS};
  float edge = smoothstep( 0.5 - ${BAND_SOFTNESS}, 0.5 + ${BAND_SOFTNESS}, fract( scaled ) );
  return ( floor( scaled ) + edge ) / ${LIGHT_BANDS};
}`;

const PAINT = `vec3 worldPoint = ( vec4( - vViewPosition - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz;
vec3 paintedNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
float stroke = strokeTone( worldPoint, paintedNormal ) - 0.5;
float paintedLight = 0.5 + 0.5 * dot( paintedNormal, ${glslVector(new Vector3(...KEY_POSITION).normalize())} );
paintedLight *= mix( ${SHADOW_LIGHT}, 1.0, getShadowMask() );
paintedLight = paintBands( saturate( paintedLight + stroke * ${STROKE_LIGHT} ) );
reflectedLight.directDiffuse = diffuseColor.rgb * mix( ${COOL_SHADE}, ${WARM_LIGHT}, paintedLight ) * ( 1.0 + stroke * ${STROKE_PAINT} );`;

function createStrokeMap(): DataTexture {
  const { size, pixels } = paintStrokes();
  const strokeMap = new DataTexture(pixels, size, size, RedFormat);
  strokeMap.wrapS = RepeatWrapping;
  strokeMap.wrapT = RepeatWrapping;
  strokeMap.magFilter = LinearFilter;
  strokeMap.minFilter = LinearMipmapLinearFilter;
  strokeMap.generateMipmaps = true;
  strokeMap.needsUpdate = true;
  return strokeMap;
}

/** Lit by a light that's part of the paint, in bands with brushed edges. */
function createPaintedMaterial(
  parameters: MeshLambertMaterialParameters,
  tone: TwoTone | null = null,
): Material {
  const strokeMap = createStrokeMap();
  const material = new MeshLambertMaterial({
    ...parameters,
    toneMapped: false,
  });
  material.addEventListener("dispose", () => strokeMap.dispose());
  material.onBeforeCompile = (shader) => {
    shader.uniforms.strokeMap = { value: strokeMap };
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "shadowmap_pars_fragment",
      PAINT_FUNCTIONS,
    );
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "lights_fragment_begin",
      PAINT,
    );
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "lights_fragment_maps",
      "",
    );
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "lights_fragment_end",
      "",
    );
    if (tone !== null) {
      patchTwoToneShader(shader, tone);
    }
  };
  material.customProgramCacheKey = () =>
    `painted|${tone === null ? "" : twoToneKey(tone)}`;
  return material;
}

/** A painted model: muted colour in brushed bands, warm in the light and cool in the shade. */
export const PAINTED_LOOK: Look = {
  label: "Painted",
  createMaterial(mesh) {
    // The tray is the one part with no base colour map.
    if (mesh.name === "TableTray") {
      return createPaintedMaterial({ color: TRAY });
    }
    return createPaintedMaterial(
      { map: baseColorMap(mesh) },
      forMesh(TWO_TONES, mesh),
    );
  },
  createFloorMaterial: () => createPaintedMaterial({ color: FLOOR }),
  roomColor: ROOM,
  lights: (
    <>
      <ambientLight intensity={AMBIENT_INTENSITY} />
      <KeyLight position={KEY_POSITION} intensity={KEY_INTENSITY} />
    </>
  ),
};
