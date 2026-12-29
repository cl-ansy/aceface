import { useMemo } from "react";
import { Color, Vector2, Vector4 } from "three";
import type { IUniform } from "three";

import { LOBBY_LOOK } from "@/lib/lobby";
import type { Level } from "@/lib/lobby";
import type { Placement } from "@/lib/table";
import { CARD_BACK_GOLD, FOIL_SHIFT } from "@/scene/common/shaders/foil";
import { nearness } from "@/scene/lobby/shading";

/** Out of the hall, for a lobby with no table yet, since a shader can't have an array of nothing. */
const NOWHERE: Placement = { x: 1e4, z: 1e4, rotationY: 0 };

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
 * Finds what each pixel's ray meets first from inside the hall, and how much of
 * each light reaches it. The hall's edges are compared by one over their
 * distance, which is even across the screen, so each can be smoothed over
 * exactly a pixel. Nothing tone maps it but `onScreen`.
 */
const fragmentShader = /* glsl */ `
  uniform vec2 hallMiddle;
  uniform vec2 hallHalf;
  uniform float hallHeight;
  uniform vec3 wallEndPaint;
  uniform vec3 wallSidePaint;
  uniform vec3 skirtingPaint;
  uniform vec3 ceilingPaint;
  uniform vec3 floorPaint;
  uniform vec3 bayPaint;
  uniform vec3 walkwayPaint;
  uniform float skirting;
  uniform vec4 bays[ BAY_COUNT ];
  uniform vec2 bayHalf;
  uniform float walkwayHalf;
  uniform float walkwayMargin;
  uniform vec2 walkwayEnds;
  uniform vec3 latticeColor;
  uniform float latticeShare;
  uniform float latticePitch;
  uniform float latticeWidth;
  uniform float trimWidth;
  uniform float trimJoint;
  uniform vec3 trimJointColor;
  uniform vec3 trimTint;
  uniform float trimSpread;
  uniform float trimDull;
  uniform vec2 trimLight;
  uniform vec2 trimGlint;
  uniform float trimRainbow;
  uniform vec3 goldBase;
  uniform vec3 goldSwing;
  uniform vec3 goldShift;
  uniform float linesApart;
  uniform float linesWidth;
  uniform float warmFrom;
  uniform vec3 roomColor;
  uniform vec2 roomLevel;
  uniform float roomFoot;
  uniform float roomCorner;
  uniform float roomFloor;
  uniform float roomCeiling;
  uniform vec3 washColor;
  uniform vec2 washLevel;
  uniform float washReach;
  uniform vec3 linesColor;
  uniform vec2 linesLevel;
  uniform float linesGlow;
  uniform vec3 poolColor;
  uniform vec2 poolLevel;
  uniform float poolWhole;
  uniform float poolGone;
  uniform vec2 bounceLevel;
  uniform float bounceReach;
  uniform vec3 stripColor;
  uniform vec2 stripLevel;
  uniform float stripReach;
  uniform float stripOnLattice;
  uniform vec2 stripOutside;
  uniform float stripOutsideReach;
  uniform float nearness;
  varying vec3 vEye;
  varying vec3 vRay;

  #define SQRT1_2 0.70710678
  #include <common>
  #include <dithering_pars_fragment>

  const float NEVER = 1e-5;
  const float CORNER_REACH = 120.0;
  const float DULL_SWING = 0.15;
  /** How far before a corner the light outside the trim starts to go. */
  const float GLOW_END = 5.0;

  /** How much of a pixel is on the side where this is over 0. */
  float over( float amount ) {
    return saturate( 0.5 + amount / max( fwidth( amount ), 1e-9 ) );
  }

  /** How much of a pixel a line covers, from its distance to the line's middle and the size of a pixel there. One thinner than a pixel is drawn a pixel wide and as much fainter. */
  float line( float distance, float width, float pixel ) {
    float drawn = max( width, pixel );
    return saturate( 0.5 + ( drawn * 0.5 - abs( distance ) ) / pixel ) * width / drawn;
  }

  float barsBefore( float at, float share ) {
    return floor( at ) * share + min( fract( at ), share );
  }

  /** How much of a pixel is in bars of this width, one at every step, so that far ones fade to an even tone. */
  float bars( float at, float width, float every, float pixel ) {
    float wide = max( pixel, 1e-5 ) * 1.25;
    float from = ( at + 0.5 * width - 0.5 * wide ) / every;
    float share = width / every;
    return ( barsBefore( from + wide / every, share ) - barsBefore( from, share ) ) * every / wide;
  }

  /** A light in between the lobby and a seat. It goes by powers, so each step of the way looks as big as the last, and none is a little, since there are no powers of 0. */
  float between( vec2 level ) {
    vec2 some = max( level, 1e-6 );
    return some.x * pow( some.y / some.x, nearness );
  }

  /** Light as it falls on something. The less there is, the whiter. */
  vec3 settled( vec3 light ) {
    float amount = luminance( light );
    return mix( vec3( amount ), light, smoothstep( 0.0, warmFrom, amount ) );
  }

  /** Eases bright light to white, each of its colours by itself, so a warm one doesn't clip to yellow. */
  vec3 onScreen( vec3 light ) {
    vec3 eased = 1.0 - exp( - 1.25 * light );
    return mix( 12.92 * eased, 1.055 * pow( eased, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, eased ) );
  }

  float roomAt( float fromCorner ) {
    return between( roomLevel ) * mix( roomCorner, 1.0, smoothstep( 0.0, CORNER_REACH, fromCorner ) );
  }

  /** What comes off the lit bays. */
  vec3 bounceAt( vec3 at ) {
    float sum = 0.0;
    for ( int i = 0; i < BAY_COUNT; i ++ ) {
      vec3 from = at - vec3( bays[ i ].x, 0.0, bays[ i ].y );
      sum += 1.0 / ( 1.0 + dot( from, from ) / ( bounceReach * bounceReach ) );
    }
    return poolColor * between( bounceLevel ) * sum;
  }

  vec3 wallAt( vec3 at, float fromCorner, vec3 paint ) {
    float down = max( hallHeight - at.y, 0.0 );
    float room = roomAt( fromCorner );
    vec3 light = roomColor * room * mix( roomFoot, 1.0, smoothstep( 0.0, 0.8 * hallHeight, at.y ) );
    light += washColor * between( washLevel ) * room / between( roomLevel ) * exp( - down / washReach );
    light += bounceAt( at );
    return settled( light ) * mix( paint, skirtingPaint, over( skirting - at.y ) );
  }

  vec3 ceilingAt( vec2 point ) {
    float across = point.y - hallMiddle.y + hallHalf.y - 0.5 * linesApart;
    float pixel = fwidth( point.y );
    vec3 lines = linesColor * between( linesLevel );
    vec2 toWalls = hallHalf - abs( point - hallMiddle );
    vec3 light = roomColor * roomAt( min( toWalls.x, toWalls.y ) ) * roomCeiling;
    light += lines * linesGlow * bars( across, linesWidth, linesApart, pixel + 0.45 * linesApart );
    light += bounceAt( vec3( point.x, hallHeight, point.y ) );
    return mix( settled( light ) * ceilingPaint, lines, bars( across, linesWidth, linesApart, pixel ) );
  }

  /** The card back's foil, as it's seen from here. */
  vec3 goldAt( vec2 point ) {
    vec3 view = normalize( vEye - vec3( point.x, 0.0, point.y ) );
    vec2 art = point / trimSpread;
    float phase = dot( art, vec2( 0.45, 0.7 ) ) + dot( view.xz, vec2( 1.6, 2.2 ) );
    float shine = max( 0.0, 0.5 + 0.5 * cos( PI2 * ( dot( art, vec2( 0.5, 0.35 ) ) - dot( view.xz, vec2( 1.8, 1.1 ) ) ) ) );
    // The orange end of the turn is brown where it's dull, so it turns less there.
    vec3 gold = trimTint * ( goldBase + mix( DULL_SWING, 1.0, shine ) * goldSwing * cos( PI2 * ( phase + goldShift ) ) );
    vec3 rainbow = cos( PI2 * ( 1.7 * phase + vec3( 0.0, 0.33, 0.67 ) ) );
    gold += 0.5 * trimRainbow * pow( shine, 3.0 ) * rainbow;
    return gold * between( trimLight ) * mix( trimDull, 1.0, shine )
      + mix( gold, vec3( 1.0 ), 0.5 ) * between( trimGlint ) * pow( shine, 24.0 );
  }

  /** From a point to a rectangle's edge, from how far it's past each of its sides, and under 0 inside it. */
  float edgeOf( vec2 past ) {
    return max( past.x, past.y );
  }

  float outsideOf( vec2 past ) {
    return length( max( past, 0.0 ) );
  }

  /** The light just outside a rectangle's sides, straight out from each and gone by its corners. */
  float glowBy( vec2 past ) {
    return exp( - max( edgeOf( past ), 0.0 ) / stripOutsideReach )
      * smoothstep( 0.0, GLOW_END, - min( past.x, past.y ) );
  }

  vec3 floorAt( vec2 point ) {
    vec2 pastStrip = abs( point - vec2( 0.5 * ( walkwayEnds.x + walkwayEnds.y ), 0.0 ) )
      - vec2( 0.5 * ( walkwayEnds.y - walkwayEnds.x ), walkwayHalf );
    float toWalkway = edgeOf( pastStrip );
    float glow = glowBy( pastStrip );
    float toBay = 1e5;
    float beyondBay = 1e5;
    float pools = 0.0;
    for ( int i = 0; i < BAY_COUNT; i ++ ) {
      vec4 bay = bays[ i ];
      vec2 from = point - bay.xy;
      vec2 turned = abs( vec2( bay.w * from.x - bay.z * from.y, bay.z * from.x + bay.w * from.y ) );
      vec2 past = turned - bayHalf;
      vec2 pastMargin = past - walkwayMargin;
      vec2 pastLink = abs( point - vec2( bay.x, 0.5 * bay.y ) ) - vec2( walkwayHalf, 0.5 * abs( bay.y ) );
      toBay = min( toBay, edgeOf( past ) );
      beyondBay = min( beyondBay, outsideOf( past ) );
      toWalkway = min( toWalkway, min( edgeOf( pastMargin ), edgeOf( pastLink ) ) );
      glow = max( glow, max( glowBy( pastMargin ), glowBy( pastLink ) ) );
      // Rounder than the bay, as light from over it is.
      vec2 share = turned / bayHalf;
      float left = 1.0 - smoothstep( poolWhole, poolGone, pow( pow( share.x, 3.0 ) + pow( share.y, 3.0 ), 1.0 / 3.0 ) );
      pools += left * left;
    }
    float onWalkway = over( - toWalkway );
    float inBay = over( - toBay );

    vec2 slanted = vec2( point.x + point.y, point.x - point.y ) * SQRT1_2;
    vec2 slantedPixel = fwidth( slanted );
    float lattice = max(
      bars( slanted.x, latticeWidth, latticePitch, slantedPixel.x ),
      bars( slanted.y, latticeWidth, latticePitch, slantedPixel.y )
    );
    lattice *= latticeShare;

    vec2 toWalls = hallHalf - abs( point - hallMiddle );
    vec3 light = roomColor * roomAt( min( toWalls.x, toWalls.y ) ) * roomFloor;
    light += bounceAt( vec3( point.x, 0.0, point.y ) );
    light += poolColor * between( poolLevel ) * pools;
    vec3 inward = stripColor * between( stripLevel ) * ( exp( min( toWalkway, 0.0 ) / stripReach ) + exp( - beyondBay / stripReach ) );
    vec3 outward = stripColor * between( stripOutside );

    vec3 walkway = settled( light + inward ) * walkwayPaint * ( 1.0 - lattice )
      + settled( light + stripOnLattice * inward ) * latticeColor * lattice;
    vec3 color = mix( settled( light + outward * glow ) * floorPaint, walkway, onWalkway );
    color = mix( color, settled( light + outward * exp( min( toBay, 0.0 ) / stripOutsideReach ) ) * bayPaint, inBay );

    float bayPixel = max( fwidth( toBay ), 1e-6 );
    float walkwayPixel = max( fwidth( toWalkway ), 1e-6 );
    float jointed = trimWidth + 2.0 * trimJoint;
    color = mix( color, trimJointColor * light, max( line( toBay, jointed, bayPixel ), line( toWalkway, jointed, walkwayPixel ) ) );
    return mix( color, goldAt( point ), max( line( toBay, trimWidth, bayPixel ), line( toWalkway, trimWidth, walkwayPixel ) ) );
  }

  void main() {
    // One over how far along the ray each is.
    vec2 toWalls = abs( vRay.xz ) / ( hallHalf - sign( vRay.xz ) * ( vEye.xz - hallMiddle ) );
    float toWall = max( toWalls.x, toWalls.y );
    float toFloor = - vRay.y / vEye.y;
    float toCeiling = vRay.y / ( hallHeight - vEye.y );

    vec3 onEnd = vEye + vRay / max( toWalls.x, NEVER );
    vec3 onSide = vEye + vRay / max( toWalls.y, NEVER );
    vec3 onCeiling = vEye + vRay / max( toCeiling, NEVER );
    vec3 onFloor = vEye + vRay / max( toFloor, NEVER );
    vec3 color = mix(
      onScreen( wallAt( onSide, hallHalf.x - abs( onSide.x - hallMiddle.x ), wallSidePaint ) ),
      onScreen( wallAt( onEnd, hallHalf.y - abs( onEnd.z - hallMiddle.y ), wallEndPaint ) ),
      over( toWalls.x - toWalls.y )
    );
    color = mix( color, onScreen( ceilingAt( onCeiling.xz ) ), over( toCeiling - toWall ) );
    color = mix( color, onScreen( floorAt( onFloor.xz ) ), over( toFloor - toWall ) );
    gl_FragColor = vec4( color, 1.0 );
    #include <dithering_fragment>
  }
`;

function levels({ lobby, seat }: Level): Vector2 {
  return new Vector2(lobby, seat);
}

/** What `LOBBY_LOOK` is to the shader. */
function lookUniforms(): Record<string, IUniform> {
  const { hall, paint, bay, walkway, lattice, trim, lines, light } = LOBBY_LOOK;
  const { room, wash, pool, bounce, strip } = light;
  return {
    hallMiddle: { value: new Vector2(hall.x, hall.z) },
    hallHalf: { value: new Vector2(hall.length / 2, hall.width / 2) },
    hallHeight: { value: hall.height },
    wallEndPaint: { value: new Color(paint.wallEnd) },
    wallSidePaint: { value: new Color(paint.wallSide) },
    skirtingPaint: { value: new Color(paint.skirting) },
    ceilingPaint: { value: new Color(paint.ceiling) },
    floorPaint: { value: new Color(paint.floor) },
    bayPaint: { value: new Color(paint.bay) },
    walkwayPaint: { value: new Color(paint.walkway) },
    skirting: { value: LOBBY_LOOK.skirting },
    bayHalf: { value: new Vector2(bay.width / 2, bay.depth / 2) },
    walkwayHalf: { value: walkway.width / 2 },
    walkwayMargin: { value: walkway.margin },
    latticeColor: { value: new Color(lattice.color) },
    latticeShare: { value: lattice.share },
    latticePitch: { value: lattice.pitch },
    latticeWidth: { value: lattice.width },
    trimWidth: { value: trim.width },
    trimJoint: { value: trim.joint },
    trimJointColor: { value: new Color(trim.jointColor) },
    trimTint: { value: new Color(trim.tint) },
    trimSpread: { value: trim.spread },
    trimDull: { value: trim.dull },
    trimLight: { value: levels(trim.light) },
    trimGlint: { value: levels(trim.glint) },
    trimRainbow: { value: trim.rainbow },
    goldBase: { value: CARD_BACK_GOLD.base },
    goldSwing: { value: CARD_BACK_GOLD.swing },
    goldShift: { value: FOIL_SHIFT },
    linesApart: { value: hall.width / lines.count },
    linesWidth: { value: lines.width },
    warmFrom: { value: light.warmFrom },
    roomColor: { value: new Color(room.color) },
    roomLevel: { value: levels(room.level) },
    roomFoot: { value: room.foot },
    roomCorner: { value: room.corner },
    roomFloor: { value: room.floor },
    roomCeiling: { value: room.ceiling },
    washColor: { value: new Color(wash.color) },
    washLevel: { value: levels(wash.level) },
    washReach: { value: wash.reach },
    linesColor: { value: new Color(light.lines.color) },
    linesLevel: { value: levels(light.lines.level) },
    linesGlow: { value: light.lines.glow },
    poolColor: { value: new Color(pool.color) },
    poolLevel: { value: levels(pool.level) },
    poolWhole: { value: pool.whole },
    poolGone: { value: pool.gone },
    bounceLevel: { value: levels(bounce.level) },
    bounceReach: { value: bounce.reach },
    stripColor: { value: new Color(strip.color) },
    stripLevel: { value: levels(strip.level) },
    stripReach: { value: strip.reach },
    stripOnLattice: { value: strip.onLattice },
    stripOutside: { value: levels(strip.outside) },
    stripOutsideReach: { value: strip.outsideReach },
  };
}

/** How far the strip along the centre line runs, to the far edges of what it joins. */
function walkwayEnds(places: ReadonlyArray<Placement>): Vector2 {
  const { bay, walkway } = LOBBY_LOOK;
  const reach = bay.width / 2 + walkway.margin;
  const xs = places.map(({ x }) => x);
  return new Vector2(Math.min(...xs) - reach, Math.max(...xs) + reach);
}

/**
 * The hall, its light, and the plan on its floor: a bay for each table and the
 * walkway that joins them. It's worked out for each pixel, so it has no meshes,
 * and changing it is changing `LOBBY_LOOK`.
 */
export function LobbyHall({
  places,
}: {
  /** Of the tables that are drawn. */
  readonly places: ReadonlyArray<Placement>;
}) {
  const shader = useMemo(() => {
    const drawn = places.length === 0 ? [NOWHERE] : places;
    return {
      vertexShader,
      fragmentShader,
      defines: { BAY_COUNT: drawn.length },
      uniforms: {
        ...lookUniforms(),
        bays: {
          value: drawn.map(
            ({ x, z, rotationY }) =>
              new Vector4(x, z, Math.sin(rotationY), Math.cos(rotationY)),
          ),
        },
        walkwayEnds: {
          value: walkwayEnds(drawn),
        },
        nearness,
      },
    };
  }, [places]);
  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial args={[shader]} depthWrite={false} dithering />
    </mesh>
  );
}
