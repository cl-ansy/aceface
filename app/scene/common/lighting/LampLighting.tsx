import { useLayoutEffect, useRef, useState } from "react";
import { Object3D } from "three";
import type { SpotLight, WebGLRenderer } from "three";
import { useFrame, useThree } from "@react-three/fiber";

import {
  LAMP_COLOR,
  LAMP_SPOTS,
  LAMP_TARGET,
  SPOT_SETTINGS,
} from "@/scene/common/lighting/lamp";
import type { LampSpot } from "@/scene/common/lighting/lamp";
import { lampLevel } from "@/scene/common/lighting/lampLevel";

const SHADOW_NEAR = 20;
const SHADOW_FAR = 75;
const SHADOW_NORMAL_BIAS = 0.025;
const DARK = 0;

function Spot({
  spot,
  isLit,
}: {
  readonly spot: LampSpot;
  readonly isLit: boolean;
}) {
  const [target] = useState(() => new Object3D());
  const light = useRef<SpotLight>(null);
  useFrame(() => {
    if (light.current !== null) {
      light.current.intensity = isLit ? spot.candela * lampLevel.value : DARK;
    }
  });
  const { angle, penumbra, shadowFocus, shadowMapSize, shadowRadius } =
    SPOT_SETTINGS;
  return (
    <>
      {/* three aims a light by its target's world matrix, which only an object in the scene keeps up to date. */}
      <primitive object={target} position={LAMP_TARGET} />
      <spotLight
        ref={light}
        target={target}
        position={spot.position}
        color={LAMP_COLOR}
        intensity={DARK}
        angle={angle}
        penumbra={penumbra}
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-focus={shadowFocus}
        shadow-radius={shadowRadius}
        shadow-normalBias={SHADOW_NORMAL_BIAS}
        shadow-camera-near={SHADOW_NEAR}
        shadow-camera-far={SHADOW_FAR}
      />
    </>
  );
}

function drawShadows(gl: WebGLRenderer, isOn: boolean): void {
  gl.shadowMap.autoUpdate = isOn;
}

/**
 * The lamp over the table at the origin, as spotlights, with its shape in
 * `Reflections`. In the lobby it's dark, not gone, since a light more or less
 * recompiles every lit shader, and its shadow maps are left as they were.
 */
export function LampLighting({ isLit }: { readonly isLit: boolean }) {
  const gl = useThree((state) => state.gl);
  useLayoutEffect(() => {
    drawShadows(gl, isLit);
    return () => drawShadows(gl, true);
  }, [gl, isLit]);
  return LAMP_SPOTS.map((spot) => (
    <Spot key={spot.name} spot={spot} isLit={isLit} />
  ));
}
