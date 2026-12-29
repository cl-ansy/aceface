import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import {
  lampBrightnessAtom,
  lampLevel,
  levelAt,
  nearness,
} from "@/scene/common/lighting/lampLevel";

/** A useFrame priority, after what moves the camera and before what the lamps light. */
const AFTER_THE_CAMERA = -0.5;

/** Keeps the lamps' level up with the camera and the Dev panel. */
export function LampLevel() {
  const brightness = useAtomValue(lampBrightnessAtom);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => invalidate(), [brightness, invalidate]);
  useFrame(() => {
    lampLevel.value = levelAt(brightness, nearness.value);
  }, AFTER_THE_CAMERA);
  return null;
}
