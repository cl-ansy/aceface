import {
  ClampToEdgeWrapping,
  Color,
  Matrix4,
  RepeatWrapping,
  Vector3,
  Vector4,
} from "three";
import type {
  Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Texture,
} from "three";

import { ROOM } from "@/lib/room";
import type { Placement } from "@/lib/table";
import { lampLevel } from "@/scene/common/lighting/lampLevel";
import type { FloorSurface } from "@/scene/common/room/roomModel";
import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";

import { MAX_LOBBY_TABLES } from "../../../../apiContract.ts";
import type { GameName } from "../../../../apiContract.ts";

export type LitTable = { readonly game: GameName; readonly place: Placement };

/** The light on the floor and the lamps it mirrors, the same objects for all it's made of. */
export type FloorUniforms = {
  /** From a vertex to the lobby's own axes. */
  readonly floorMatrix: { readonly value: Matrix4 };
  readonly blackjackLight: { readonly value: Texture };
  readonly rouletteLight: { readonly value: Texture };
  readonly blackjackLightUv: { readonly value: Vector4 };
  readonly rouletteLightUv: { readonly value: Vector4 };
  /** Each table's x and z, and its turn's sine and cosine. */
  readonly roomTables: { readonly value: ReadonlyArray<Vector4> };
  readonly isRoulette: { readonly value: Array<boolean> };
  readonly roomTableCount: { value: number };
  readonly lampColor: { readonly value: Color };
  /** Half its width, its height and half its depth. */
  readonly lampShape: { readonly value: Vector3 };
  readonly lampLevel: { readonly value: number };
};

/** From a place on the floor under a table to the map: how much each unit is, then where the table's middle is. The plane's sides run along its axes. */
export function lightMapping(plane: Mesh): Vector4 {
  const { position, uv } = plane.geometry.attributes;
  if (position === undefined || uv === undefined) {
    throw new Error(`${plane.name} has no map to read a place from`);
  }
  const matrix = new Matrix4().compose(
    plane.position,
    plane.quaternion,
    plane.scale,
  );
  const corners = Array.from({ length: position.count }, (_, index) => ({
    at: new Vector3().fromBufferAttribute(position, index).applyMatrix4(matrix),
    u: uv.getX(index),
    v: uv.getY(index),
  })).toSorted((a, b) => a.at.x + a.at.z - (b.at.x + b.at.z));
  const first = corners.at(0);
  const last = corners.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error(`${plane.name} has no corners`);
  }
  const perX = (last.u - first.u) / (last.at.x - first.at.x);
  const perZ = (last.v - first.v) / (last.at.z - first.at.z);
  return new Vector4(
    perX,
    perZ,
    first.u - perX * first.at.x,
    first.v - perZ * first.at.z,
  );
}

function isBasicMaterial(
  material: Material | Array<Material>,
): material is MeshBasicMaterial {
  return "isMeshBasicMaterial" in material;
}

export function basicMaterial({ name, material }: Mesh): MeshBasicMaterial {
  if (!isBasicMaterial(material)) {
    throw new TypeError(`${name} isn't unlit`);
  }
  return material;
}

function mapOf(mesh: Mesh): Texture {
  const { map } = basicMaterial(mesh);
  if (map === null) {
    throw new Error(`${mesh.name} has no map`);
  }
  return map;
}

/** The plane's map, which has no light left at its edges, so past them it has none. */
function lightMap(plane: Mesh): Texture {
  const map = mapOf(plane);
  map.wrapS = ClampToEdgeWrapping;
  map.wrapT = ClampToEdgeWrapping;
  return map;
}

export function createFloorUniforms(
  floor: Object3D,
  lights: Readonly<Record<GameName, Mesh>>,
): FloorUniforms {
  const { color, halfWidth, halfDepth, height } = ROOM.lamp;
  return {
    floorMatrix: {
      value: new Matrix4().compose(
        floor.position,
        floor.quaternion,
        floor.scale,
      ),
    },
    blackjackLight: { value: lightMap(lights.blackjack) },
    rouletteLight: { value: lightMap(lights.roulette) },
    blackjackLightUv: { value: lightMapping(lights.blackjack) },
    rouletteLightUv: { value: lightMapping(lights.roulette) },
    roomTables: {
      value: Array.from({ length: MAX_LOBBY_TABLES }, () => new Vector4()),
    },
    isRoulette: {
      value: Array.from({ length: MAX_LOBBY_TABLES }, () => false),
    },
    roomTableCount: { value: 0 },
    lampColor: { value: new Color(color) },
    lampShape: { value: new Vector3(halfWidth, height, halfDepth) },
    lampLevel,
  };
}

/** Lights the floor with a lamp over each of these. */
export function lightFloor(
  uniforms: FloorUniforms,
  tables: ReadonlyArray<LitTable>,
): void {
  const { roomTables, isRoulette, roomTableCount } = uniforms;
  for (const [index, { game, place }] of tables.entries()) {
    roomTables.value[index]?.set(
      place.x,
      place.z,
      Math.sin(place.rotationY),
      Math.cos(place.rotationY),
    );
    isRoulette.value[index] = game === "roulette";
  }
  roomTableCount.value = Math.min(tables.length, MAX_LOBBY_TABLES);
}

/** Wool mirrors nothing. */
const WOOL = "diffuseColor.rgb *= floorLight;";

const SHINE: Readonly<Record<FloorSurface, string>> = {
  Bay: WOOL,
  Walkway: WOOL,
  Tiles: `const float TILE_BLUR = 2.2;
const float TILE_SHINE = 0.007;
const float TILE_GRAZING = 0.12;
float grazing = pow( 1.0 - toEye.y, 5.0 );
diffuseColor.rgb = diffuseColor.rgb * floorLight
  + lampColor * lampLevel * mix( TILE_SHINE, TILE_GRAZING, grazing ) * mirroredLamps( vFloorPoint.xz, toEye, TILE_BLUR );`,
  // A metal shows what it mirrors in its own colour, and brushing spreads it. Its brightest channel levels off, since tone mapping turns a bright gold pale.
  Brass: `const float BRASS_BLUR = 17.0;
const float BRASS_SHINE = 1.6;
const float BRASS_BRIGHTEST = 0.09;
const float BRASS_LIT = 0.3;
vec3 shine = diffuseColor.rgb * lampColor * BRASS_SHINE * mirroredLamps( vFloorPoint.xz, toEye, BRASS_BLUR );
shine *= BRASS_BRIGHTEST / ( BRASS_BRIGHTEST + max( shine.r, max( shine.g, shine.b ) ) );
diffuseColor.rgb = diffuseColor.rgb * BRASS_LIT * floorLight + lampLevel * shine;`,
};

/** Multiplies a floor's own colour by the lamps' light on it, summed over the tables, and adds what it mirrors of them. */
export function patchFloorShader(
  shader: ShaderSource,
  surface: FloorSurface,
  uniforms: FloorUniforms,
): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "common",
    `#include <common>
uniform mat4 floorMatrix;
varying vec3 vFloorPoint;
varying vec3 vFloorEye;`,
  );
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "begin_vertex",
    `#include <begin_vertex>
vFloorPoint = ( floorMatrix * vec4( position, 1.0 ) ).xyz;
vFloorEye = ( floorMatrix * inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz;`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "common",
    `#include <common>
uniform sampler2D blackjackLight;
uniform sampler2D rouletteLight;
uniform vec4 blackjackLightUv;
uniform vec4 rouletteLightUv;
uniform vec4 roomTables[ ${MAX_LOBBY_TABLES} ];
uniform bool isRoulette[ ${MAX_LOBBY_TABLES} ];
uniform int roomTableCount;
uniform vec3 lampColor;
uniform vec3 lampShape;
uniform float lampLevel;
varying vec3 vFloorPoint;
varying vec3 vFloorEye;

/** A place in the lobby, in a table's own axes. */
vec2 atTable( vec4 table, vec2 place ) {
  vec2 from = place - table.xy;
  return vec2( table.w * from.x - table.z * from.y, table.z * from.x + table.w * from.y );
}

float lampLightAt( vec2 place ) {
  float sum = 0.0;
  for ( int i = 0; i < roomTableCount; i ++ ) {
    vec2 at = atTable( roomTables[ i ], place );
    sum += isRoulette[ i ]
      ? texture2D( rouletteLight, at * rouletteLightUv.xy + rouletteLightUv.zw ).g
      : texture2D( blackjackLight, at * blackjackLightUv.xy + blackjackLightUv.zw ).g;
  }
  return sum * ${ROOM.floorLight.gain.toFixed(3)};
}

/** How much of the lamps' outlines a flat floor shows here, blurred by this many units at their height. */
float mirroredLamps( vec2 place, vec3 toEye, float blur ) {
  vec2 seen = place - toEye.xz / max( toEye.y, 1e-3 ) * lampShape.y;
  float sum = 0.0;
  for ( int i = 0; i < roomTableCount; i ++ ) {
    vec2 past = abs( atTable( roomTables[ i ], seen ) ) - lampShape.xz;
    float off = abs( length( max( past, 0.0 ) ) + min( max( past.x, past.y ), 0.0 ) );
    sum += exp( - off * off / ( blur * blur ) );
  }
  return sum;
}`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "color_fragment",
    `#include <color_fragment>
{
vec3 floorLight = lampColor * lampLevel * lampLightAt( vFloorPoint.xz );
vec3 toEye = normalize( vFloorEye - vFloorPoint );
${SHINE[surface]}
}`,
  );
}

/** A copy of one of the floor's materials, lit by the lamps. */
export function createFloorMaterial(
  mesh: Mesh,
  surface: FloorSurface,
  uniforms: FloorUniforms,
): MeshBasicMaterial {
  const map = mapOf(mesh);
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  const material = basicMaterial(mesh).clone();
  material.onBeforeCompile = (shader) => {
    patchFloorShader(shader, surface, uniforms);
  };
  material.customProgramCacheKey = () => `room-floor-${surface}`;
  return material;
}
