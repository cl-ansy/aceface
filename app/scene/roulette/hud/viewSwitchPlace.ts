import { Vector3, Vector4 } from "three";
import type { Camera } from "three";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { BAR_BREAKPOINT_REM } from "@/lib/viewport";
import {
  BAR_PX,
  BETS_PANEL_PX,
  betsTopPx,
  CORNER_PX,
  isBesideWheel,
  isUpright,
  RECENT_NUMBERS_PX,
  SHORT_SCREEN_PX,
} from "@/scene/roulette/camera/views";
import type { ScreenSize } from "@/scene/roulette/camera/views";

/** What a phone's notch and rounded corners take from each side. */
export type Insets = {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
};

const { y } = ROULETTE_TABLE.felt;
// Bare felt, picked by eye: beside the zeros and the dozens, or above the zeros where the print is too near the left edge, and behind the wheel.
const WHEEL_WORD = new Vector3(-1.2, y, 2);
const UPRIGHT_WHEEL_WORD = new Vector3(-0.8, y, 2.45);
const NARROW_WHEEL_WORD = new Vector3(-0.3, y, -3.9);
const SHORT_WHEEL_WORD = new Vector3(-1.9, y, -1.6);
const LAYOUT_WORD = new Vector3(-5, y, -4.2);
/** `bar`, from which the players are listed under the corner. */
const PLAYERS_WIDTH_PX = BAR_BREAKPOINT_REM * 16;

/** Holds the middle of something this long between two edges. */
function held(middle: number, size: number, min: number, max: number): number {
  return Math.max(min + size / 2, Math.min(middle, max - size / 2)) - size / 2;
}

function wheelWord(screen: ScreenSize): Vector3 {
  if (isUpright(screen)) {
    return UPRIGHT_WHEEL_WORD;
  }
  if (screen.height < SHORT_SCREEN_PX) {
    return SHORT_WHEEL_WORD;
  }
  return isBesideWheel(screen) ? WHEEL_WORD : NARROW_WHEEL_WORD;
}

/** The top left corner of the button, over its place on the felt or at the edge of what the HUD leaves that way. */
export function viewSwitchPlace(
  isWheelInView: boolean,
  button: ScreenSize,
  insets: Insets,
  camera: Camera,
  screen: ScreenSize,
): { readonly left: number; readonly top: number } {
  const { width, height } = screen;
  const word = isWheelInView ? LAYOUT_WORD : wheelWord(screen);
  const at = new Vector4(word.x, word.y, word.z, 1)
    .applyMatrix4(camera.matrixWorldInverse)
    .applyMatrix4(camera.projectionMatrix);
  // Its depth, unless it's behind the camera, which this puts on the edge that way.
  const depth = at.w > 0 ? at.w : Math.max(Math.abs(at.x), Math.abs(at.y));
  const isBeside = isBesideWheel(screen);
  const listPx = isBeside || width >= PLAYERS_WIDTH_PX ? BETS_PANEL_PX : 0;
  const footPx = isBeside ? BAR_PX : betsTopPx(screen);
  return {
    left: held(
      ((at.x / depth + 1) / 2) * width,
      button.width,
      insets.left + RECENT_NUMBERS_PX,
      width - insets.right - listPx,
    ),
    top: held(
      ((1 - at.y / depth) / 2) * height,
      button.height,
      // Only the corners are taken on a short screen, and the list's width clears the right one.
      height < SHORT_SCREEN_PX ? 0 : CORNER_PX,
      height - insets.bottom - footPx,
    ),
  };
}
