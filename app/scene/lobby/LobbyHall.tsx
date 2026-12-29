import { useMemo } from "react";
import { Vector2, Vector4 } from "three";

import type { LobbyLook } from "@/lib/lobby";
import type { Placement } from "@/lib/table";
import { nearness, screenColor } from "@/scene/lobby/shading";

/** The screen's two triangles, at the far plane, so anything else is in front whatever order it's drawn in. */
const vertexShader = /* glsl */ `
  varying vec3 vEye;
  varying vec3 vRay;

  void main() {
    gl_Position = vec4( position.xy, 1.0, 1.0 );
    mat4 toLobby = inverse( modelViewMatrix );
    vec4 far = inverse( projectionMatrix ) * gl_Position;
    vEye = toLobby[ 3 ].xyz;
    vRay = mat3( toLobby ) * ( far.xyz / far.w );
  }
`;

/**
 * Finds what each pixel's ray meets first from inside the hall. The hall's
 * edges are compared by one over their distance, which is even across the
 * screen, so each can be smoothed over exactly a pixel. Colours are mixed as
 * they are on screen, and nothing tone maps them.
 */
const fragmentShader = /* glsl */ `
  uniform vec2 hallMiddle;
  uniform vec2 hallHalf;
  uniform float hallHeight;
  uniform vec3 wallEnd;
  uniform vec3 wallSide;
  uniform vec3 seam;
  uniform float seamWidth;
  uniform float panel;
  uniform vec3 skyLow;
  uniform vec3 skyHigh;
  uniform float skyHighAt;
  uniform vec3 floorColor;
  uniform float cornerLight;
  uniform float cornerReach;
  uniform vec4 bays[ BAY_SLOTS ];
  uniform vec2 bayHalf;
  uniform vec3 bayColor;
  uniform vec3 lineColor;
  uniform float lineWidth;
  uniform float lineInset;
  uniform vec3 walkwayColor;
  uniform float walkwayHalf;
  uniform float walkwayMargin;
  uniform vec2 walkwayEnds;
  uniform vec3 seatLight;
  uniform float seatSaturation;
  uniform float nearness;
  varying vec3 vEye;
  varying vec3 vRay;

  #include <common>
  #include <dithering_pars_fragment>

  const float NEVER = 1e-5;

  /** How much of a pixel is on the side where this is over 0. */
  float over( float amount ) {
    return saturate( 0.5 + amount / max( fwidth( amount ), 1e-9 ) );
  }

  /** How much of a pixel a line covers, from its distance to the line's middle and the size of a pixel there. One thinner than a pixel is drawn a pixel wide and as much fainter. */
  float line( float distance, float width, float pixel ) {
    float drawn = max( width, pixel );
    return saturate( 0.5 + ( drawn * 0.5 - abs( distance ) ) / pixel ) * width / drawn;
  }

  /** From a point to a rectangle's edge, under 0 inside it. */
  float rectangle( vec2 point, vec2 halfSize ) {
    vec2 past = abs( point ) - halfSize;
    return max( past.x, past.y );
  }

  float cornerShade( float distance ) {
    return mix( cornerLight, 1.0, smoothstep( 0.0, cornerReach, distance ) );
  }

  vec3 floorAt( vec2 point ) {
    float toBay = 1e5;
    float toWalkway = 1e5;
    #if BAY_COUNT > 0
    toWalkway = rectangle(
      point - vec2( 0.5 * ( walkwayEnds.x + walkwayEnds.y ), 0.0 ),
      vec2( 0.5 * ( walkwayEnds.y - walkwayEnds.x ), walkwayHalf )
    );
    #endif
    for ( int i = 0; i < BAY_COUNT; i ++ ) {
      vec4 bay = bays[ i ];
      vec2 from = point - bay.xy;
      vec2 turned = vec2( bay.w * from.x - bay.z * from.y, bay.z * from.x + bay.w * from.y );
      toBay = min( toBay, rectangle( turned, bayHalf ) );
      toWalkway = min( toWalkway, rectangle( turned, bayHalf + walkwayMargin ) );
      toWalkway = min(
        toWalkway,
        rectangle( point - vec2( bay.x, 0.5 * bay.y ), vec2( walkwayHalf, 0.5 * abs( bay.y ) ) )
      );
    }
    vec3 color = mix( floorColor, walkwayColor, over( - toWalkway ) );
    color = mix( color, bayColor, over( - toBay ) );
    color = mix( color, lineColor, line( toBay + lineInset, lineWidth, max( fwidth( toBay ), 1e-6 ) ) );
    vec2 toWalls = hallHalf - abs( point - hallMiddle );
    return color * cornerShade( min( toWalls.x, toWalls.y ) );
  }

  vec3 wallAt( float along, float height, vec3 color ) {
    float fromSeam = ( abs( fract( along / panel ) - 0.5 ) - 0.5 ) * panel;
    return mix( color, seam, line( fromSeam, seamWidth, max( fwidth( along ), 1e-6 ) ) ) * cornerShade( height );
  }

  vec3 skyAt( vec3 ray ) {
    float height = degrees( atan( max( ray.y, 0.0 ), length( ray.xz ) ) );
    return mix( skyLow, skyHigh, smoothstep( 0.0, skyHighAt, height ) );
  }

  void main() {
    // One over how far along the ray each is.
    vec2 toWalls = abs( vRay.xz ) / ( hallHalf - sign( vRay.xz ) * ( vEye.xz - hallMiddle ) );
    float toWall = max( toWalls.x, toWalls.y );
    float toFloor = - vRay.y / vEye.y;

    vec2 reached = vEye.xz + vRay.xz / max( toFloor, NEVER );
    vec2 along = vEye.zx + vRay.zx / max( toWalls, NEVER );
    float height = vEye.y + vRay.y / max( toWall, NEVER );
    vec3 wall = mix(
      wallAt( along.y, height, wallSide ),
      wallAt( along.x, height, wallEnd ),
      over( toWalls.x - toWalls.y )
    );

    vec3 color = mix( skyAt( vRay ), wall, over( ( hallHeight - vEye.y ) * toWall - vRay.y ) );
    color = mix( color, floorAt( reached ), over( toFloor - toWall ) );
    vec3 seated = seatLight * max( mix( vec3( luminance( color ) ), color, seatSaturation ), 0.0 );
    gl_FragColor = vec4( mix( color, seated, nearness ), 1.0 );
    #include <dithering_fragment>
  }
`;

/** How far the strip along the centre line runs, to the far edges of what it joins. */
function walkwayEnds(
  { bay, walkway }: LobbyLook,
  places: ReadonlyArray<Placement>,
): Vector2 {
  const reach = bay.width / 2 + walkway.margin;
  const xs = places.map(({ x }) => x);
  return places.length === 0
    ? new Vector2()
    : new Vector2(Math.min(...xs) - reach, Math.max(...xs) + reach);
}

/**
 * A hall with no ceiling, and the plan on its floor: a bay for each table and
 * the walkway that joins them. It's worked out for each pixel, so it has no
 * meshes, and changing it is changing `look`.
 */
export function LobbyHall({
  look,
  places,
}: {
  readonly look: LobbyLook;
  /** Of the tables that are drawn. */
  readonly places: ReadonlyArray<Placement>;
}) {
  const shader = useMemo(() => {
    const { hall, wall, sky, corner, bay, walkway, seat } = look;
    // A shader can't have an array of nothing.
    const slots = Math.max(places.length, 1);
    return {
      vertexShader,
      fragmentShader,
      defines: { BAY_COUNT: places.length, BAY_SLOTS: slots },
      uniforms: {
        hallMiddle: { value: new Vector2(hall.x, hall.z) },
        hallHalf: { value: new Vector2(hall.length / 2, hall.width / 2) },
        hallHeight: { value: hall.height },
        wallEnd: { value: screenColor(wall.end) },
        wallSide: { value: screenColor(wall.side) },
        seam: { value: screenColor(wall.seam) },
        seamWidth: { value: wall.seamWidth },
        panel: { value: wall.panel },
        skyLow: { value: screenColor(sky.low) },
        skyHigh: { value: screenColor(sky.high) },
        skyHighAt: { value: sky.highAt },
        floorColor: { value: screenColor(look.floor) },
        cornerLight: { value: corner.light },
        cornerReach: { value: corner.reach },
        bays: {
          value: Array.from({ length: slots }, (_, index) => {
            const { x, z, rotationY } = places[index] ?? {
              x: 0,
              z: 0,
              rotationY: 0,
            };
            return new Vector4(x, z, Math.sin(rotationY), Math.cos(rotationY));
          }),
        },
        bayHalf: { value: new Vector2(bay.width / 2, bay.depth / 2) },
        bayColor: { value: screenColor(bay.color) },
        lineColor: { value: screenColor(bay.line) },
        lineWidth: { value: bay.lineWidth },
        lineInset: { value: bay.lineInset },
        walkwayColor: { value: screenColor(walkway.color) },
        walkwayHalf: { value: walkway.width / 2 },
        walkwayMargin: { value: walkway.margin },
        walkwayEnds: { value: walkwayEnds(look, places) },
        seatLight: { value: screenColor(seat.light) },
        seatSaturation: { value: seat.saturation },
        nearness,
      },
    };
  }, [look, places]);
  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial args={[shader]} depthWrite={false} dithering />
    </mesh>
  );
}
