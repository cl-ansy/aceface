import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MathUtils, Matrix4, Vector3 } from "three";
import type { Camera } from "three";
import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import type CameraControlsPrimitive from "camera-controls";
import { useAtomValue, useStore } from "jotai";

import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { setViewLift } from "@/scene/common/cameras/viewLift";
import {
  MIN_ZOOM,
  ORBIT_MOUSE_BUTTONS,
  ORBIT_TOUCHES,
} from "@/scene/common/controls/orbitInputs";
import { sendHome } from "@/scene/common/controls/sendHome";
import { holdInputs } from "@/scene/roulette/camera/holdInputs";
import { holdStill } from "@/scene/roulette/camera/holdStill";
import {
  createSpotFinder,
  listenToLayout,
} from "@/scene/roulette/camera/layoutPointer";
import type { LayoutPointer } from "@/scene/roulette/camera/layoutPointer";
import { resumeAfterClick } from "@/scene/roulette/camera/resumeAfterClick";
import {
  layoutView,
  MAX_DISTANCE,
  MAX_POLAR,
  viewPose,
  wheelView,
} from "@/scene/roulette/camera/views";
import {
  followWheelArc,
  liftAt,
  MIN_WHEEL_POLAR,
  pinchAsScroll,
} from "@/scene/roulette/camera/wheelArc";
import { landingAtom } from "@/state/lobbyScene";
import { isWheelInViewAtom } from "@/state/rouletteAtoms";
import {
  isBettingOpenAtom,
  isKeyboardAimingAtom,
  placeChipAtom,
  pointerSpotAtom,
  takeChipBackAtom,
} from "@/state/rouletteBets";

const MIN_POLAR = MathUtils.degToRad(5);
/** How far either way a drag swings from a view. */
const SWING = MathUtils.degToRad(70);
const MIN_DISTANCE = 6;
const NO_ZOOM = 1;
/** A useFrame priority. drei moves the camera at -1, and what's placed over the scene reads it at 0. */
const AFTER_CONTROLS = -0.5;

/**
 * Looks at the layout for betting and at the wheel for a spin, or at the one
 * you've switched to. A drag from off the layout orbits what's in view, and the
 * camera goes to its place again when the view changes, as it does when the
 * screen is turned. Zooming in on the wheel tips the camera up. A press on the
 * layout bets.
 */
export default function RouletteControls() {
  const ref = useRef<CameraControlsPrimitive>(null);
  const placedCamera = useRef<Camera | null>(null);
  const pointer = useRef<LayoutPointer | null>(null);
  const sendOn = useRef<(() => void) | null>(null);
  const callOffResume = useRef<(() => void) | null>(null);
  const [seenFrom] = useState(() => new Matrix4());
  const [target] = useState(() => new Vector3());
  const camera = useThree((state) => state.camera);
  const clock = useThree((state) => state.clock);
  const width = useThree(({ size }) => size.width);
  const height = useThree(({ size }) => size.height);
  const canvas = useThree((state) => state.gl.domElement);
  const store = useStore();
  const isWheelInView = useAtomValue(isWheelInViewAtom);
  const hasGlided = useAtomValue(landingAtom)?.hasGlided === true;
  const wheel = useMemo(() => wheelView({ width, height }), [width, height]);
  const layout = useMemo(() => layoutView({ width, height }), [width, height]);
  const view = isWheelInView ? wheel : layout;

  // drei builds new controls when TableCamera becomes the default camera,
  // after this component's first effects have run, so a new camera lands on
  // its view at once, before the next frame. One that glided here is at the
  // layout's view, and eases from there if a ball is rolling.
  useLayoutEffect(() => {
    const controls = ref.current;
    if (controls === null) {
      return;
    }
    const isNewCamera = placedCamera.current !== camera;
    const isEasing =
      (!isNewCamera || hasGlided) &&
      !window.matchMedia(REDUCED_MOTION_QUERY).matches;
    placedCamera.current = camera;
    if (isNewCamera && isEasing) {
      sendHome(controls, clock, viewPose(layout), false);
    }
    // Where a press stopped it going is out of date.
    sendOn.current = null;
    callOffResume.current?.();
    sendHome(controls, clock, viewPose(view), isEasing);
    if (isWheelInView) {
      void controls.zoomTo(NO_ZOOM, isEasing);
    }
    // setLookAt fires no event, so nothing else asks for a frame.
    invalidate();
    return isWheelInView ? followWheelArc(controls, wheel) : undefined;
  }, [camera, clock, hasGlided, isWheelInView, layout, view, wheel]);

  useEffect(
    () => (isWheelInView ? pinchAsScroll(canvas) : undefined),
    [canvas, isWheelInView],
  );

  useEffect(() => {
    const listener = listenToLayout(canvas, {
      spotUnder: createSpotFinder(camera, canvas),
      isBettingOpen: () => store.get(isBettingOpenAtom),
      aim: (spot) => store.set(pointerSpotAtom, spot),
      place: (spot) => store.set(placeChipAtom, spot.id),
      takeBack: (spot) => store.set(takeChipBackAtom, spot.id),
      holdCamera(isHeld) {
        if (ref.current !== null) {
          holdInputs(ref.current, isHeld);
        }
      },
      stillCamera(isStill) {
        if (isStill && ref.current !== null) {
          sendOn.current = holdStill(ref.current, clock);
        } else {
          sendOn.current?.();
          sendOn.current = null;
        }
        invalidate();
      },
      pressCamera(press) {
        callOffResume.current?.();
        if (ref.current !== null) {
          callOffResume.current = resumeAfterClick(ref.current, clock, press);
        }
      },
    });
    pointer.current = listener;
    return () => {
      pointer.current = null;
      callOffResume.current?.();
      listener.stop();
    };
  }, [camera, canvas, clock, store]);

  useFrame(({ size }) => {
    if (ref.current !== null) {
      ref.current.getTarget(target, false);
      setViewLift(camera, liftAt(target, wheel, layout), size);
    }
    camera.updateMatrixWorld();
    if (!seenFrom.equals(camera.matrixWorld)) {
      seenFrom.copy(camera.matrixWorld);
      // A mouse left lying on the layout doesn't take over from the keyboard.
      if (!store.get(isKeyboardAimingAtom)) {
        pointer.current?.cameraMoved();
      }
    }
  }, AFTER_CONTROLS);

  return (
    <CameraControls
      ref={ref}
      minDistance={isWheelInView ? wheel.closest : MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      minZoom={MIN_ZOOM}
      minPolarAngle={isWheelInView ? MIN_WHEEL_POLAR : MIN_POLAR}
      maxPolarAngle={MAX_POLAR}
      minAzimuthAngle={view.azimuth - SWING}
      maxAzimuthAngle={view.azimuth + SWING}
      mouseButtons={ORBIT_MOUSE_BUTTONS}
      touches={ORBIT_TOUCHES}
    />
  );
}
