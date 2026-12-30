import type { OrthographicCamera, PerspectiveCamera } from "three";

type AnyCamera = OrthographicCamera | PerspectiveCamera;

/** How many pixels up the screen the camera's picture is moved. */
export function viewLift({ view }: AnyCamera): number {
  return view?.enabled === true ? view.offsetY : 0;
}

/** Moves the camera's picture up the screen without moving the camera, so it still turns round the same point. */
export function setViewLift(
  camera: AnyCamera,
  liftPx: number,
  { width, height }: { readonly width: number; readonly height: number },
): void {
  if (liftPx === 0) {
    if (camera.view?.enabled === true) {
      camera.clearViewOffset();
    }
    return;
  }
  const isSame =
    viewLift(camera) === liftPx &&
    camera.view?.fullWidth === width &&
    camera.view.fullHeight === height;
  if (!isSame) {
    camera.setViewOffset(width, height, 0, liftPx, width, height);
  }
}
