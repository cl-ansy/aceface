import { useEffect, useMemo, useRef } from "react";
import { MathUtils } from "three";
import type { Camera } from "three";
import { invalidate, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import CameraControlsPrimitive from "camera-controls";
import { useAtomValue, useStore } from "jotai";

import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import {
  ORBIT_MOUSE_BUTTONS,
  ORBIT_TOUCHES,
} from "@/scene/common/controls/orbitInputs";
import { sendHome } from "@/scene/common/controls/sendHome";
import {
  createSpotFinder,
  listenToLayout,
} from "@/scene/roulette/camera/layoutPointer";
import { MAX_DISTANCE, viewOf, viewPose } from "@/scene/roulette/camera/views";
import { isWatchingWheelAtom } from "@/state/rouletteAtoms";
import {
  aimedSpotAtom,
  isBettingOpenAtom,
  placeChipAtom,
} from "@/state/rouletteBets";

const MIN_POLAR = MathUtils.degToRad(5);
const MAX_POLAR = MathUtils.degToRad(60);
/** How far either way a drag swings from a view. */
const SWING = MathUtils.degToRad(70);
const MIN_DISTANCE = 6;
/** Two fingers still zoom while one aims. */
const AIMING_TOUCHES = {
  ...ORBIT_TOUCHES,
  one: CameraControlsPrimitive.ACTION.NONE,
};

/**
 * Looks at the layout for betting and at the wheel for a spin. A drag orbits
 * what's in view, and the camera goes to its place again when the view
 * changes, as it does when the screen is turned. A tap on the layout bets.
 */
export default function RouletteControls() {
  const ref = useRef<CameraControlsPrimitive>(null);
  const placedCamera = useRef<Camera | null>(null);
  const camera = useThree((state) => state.camera);
  const clock = useThree((state) => state.clock);
  const width = useThree(({ size }) => size.width);
  const height = useThree(({ size }) => size.height);
  const canvas = useThree((state) => state.gl.domElement);
  const store = useStore();
  const isWatchingWheel = useAtomValue(isWatchingWheelAtom);
  const view = useMemo(
    () => viewOf(isWatchingWheel, { width, height }),
    [isWatchingWheel, width, height],
  );

  // drei builds new controls when TableCamera becomes the default camera,
  // after this component's first effects have run, so a new camera lands on
  // its view at once.
  useEffect(() => {
    const controls = ref.current;
    if (controls === null) {
      return;
    }
    const isEasing =
      placedCamera.current === camera &&
      !window.matchMedia(REDUCED_MOTION_QUERY).matches;
    placedCamera.current = camera;
    sendHome(controls, clock, viewPose(view), isEasing);
    // setLookAt fires no event, so nothing else asks for a frame.
    invalidate();
  }, [camera, clock, view]);

  useEffect(
    () =>
      listenToLayout(canvas, {
        spotUnder: createSpotFinder(camera, canvas),
        isBettingOpen: () => store.get(isBettingOpenAtom),
        aim: (spot) => store.set(aimedSpotAtom, spot),
        place: (spot) => store.set(placeChipAtom, spot.id),
        holdCamera(isHeld) {
          if (ref.current !== null) {
            ref.current.touches = isHeld ? AIMING_TOUCHES : ORBIT_TOUCHES;
          }
        },
      }),
    [camera, canvas, store],
  );

  return (
    <CameraControls
      ref={ref}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      minPolarAngle={MIN_POLAR}
      maxPolarAngle={MAX_POLAR}
      minAzimuthAngle={view.azimuth - SWING}
      maxAzimuthAngle={view.azimuth + SWING}
      mouseButtons={ORBIT_MOUSE_BUTTONS}
      touches={ORBIT_TOUCHES}
    />
  );
}
