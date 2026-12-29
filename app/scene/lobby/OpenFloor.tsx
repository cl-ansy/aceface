import { useMemo } from "react";
import { MathUtils, Vector2 } from "three";

import type { LobbyLook } from "@/lib/lobby";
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

/** Colours are mixed as they are on screen, so a gradient is even to the eye and nothing tone maps it. */
const fragmentShader = /* glsl */ `
  uniform vec3 floorColor;
  uniform float fadeStart;
  uniform float fadeEnd;
  uniform vec3 glow;
  uniform float glowHeight;
  uniform vec2 glowToward;
  uniform float glowBehind;
  uniform vec3 middle;
  uniform float middleHeight;
  uniform vec3 top;
  uniform float seatLight;
  uniform float nearness;
  varying vec3 vEye;
  varying vec3 vRay;

  #include <common>
  #include <dithering_pars_fragment>

  /** Rounds off the glow's peak, so the horizon is a soft band and not a line. In degrees. */
  const float SOFTNESS = 1.2;

  vec3 backdropAt( vec3 ray ) {
    float height = degrees( asin( abs( ray.y ) ) );
    float overGlow = sqrt( pow2( height ) + pow2( SOFTNESS ) ) - SOFTNESS;
    float facing = 0.5 + 0.5 * dot( normalize( ray.xz ), glowToward );
    float strength = mix( glowBehind, 1.0, pow2( facing ) );
    vec3 color = mix( top, middle, exp( - pow2( height / middleHeight ) ) );
    return mix( color, glow, strength * exp( - overGlow / glowHeight ) );
  }

  void main() {
    vec3 ray = normalize( vRay );
    vec3 color = backdropAt( ray );
    if ( ray.y < 0.0 ) {
      float distance = vEye.y / - ray.y;
      color = mix( floorColor, color, smoothstep( fadeStart, fadeEnd, distance ) );
    }
    gl_FragColor = vec4( color * mix( 1.0, seatLight, nearness ), 1.0 );
    #include <dithering_fragment>
  }
`;

/** The way across the floor a turn faces, from +x toward +z. */
function toward(degrees: number): Vector2 {
  return new Vector2(1, 0).rotateAround(
    new Vector2(),
    MathUtils.degToRad(degrees),
  );
}

/** An endless floor that fades into a soft backdrop, with no edge or corner. */
export function OpenFloor({ look }: { readonly look: LobbyLook }) {
  const shader = useMemo(
    () => ({
      vertexShader,
      fragmentShader,
      uniforms: {
        floorColor: { value: screenColor(look.floor.color) },
        fadeStart: { value: look.floor.fadeStart },
        fadeEnd: { value: look.floor.fadeEnd },
        glow: { value: screenColor(look.backdrop.glow) },
        glowHeight: { value: look.backdrop.glowHeight },
        glowToward: { value: toward(look.backdrop.glowTurn) },
        glowBehind: { value: look.backdrop.glowBehind },
        middle: { value: screenColor(look.backdrop.middle) },
        middleHeight: { value: look.backdrop.middleHeight },
        top: { value: screenColor(look.backdrop.top) },
        seatLight: { value: look.seatLight },
        nearness,
      },
    }),
    [look],
  );
  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial args={[shader]} depthWrite={false} dithering />
    </mesh>
  );
}
