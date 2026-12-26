import { invalidate } from "@react-three/fiber";
import type { Store } from "jotai";

import { createLocalTable } from "@/connection/LocalTable";
import { landingOn, localRoulette } from "@/connection/roulette";
import { ROULETTE_PARAM } from "@/dev/devParams";
import { pageAssetsAtom } from "@/scene/common/loaders/loadingProgress";
import { CHIP_TEXTURE_PATH } from "@/scene/common/meshes/chipModel";
import { CHIPS_MODEL_PATH } from "@/scene/common/meshes/gltf/chipsModel";
import { ROULETTE_MODEL_PATH } from "@/scene/common/meshes/gltf/rouletteModel";
import { bindMotionPreferences } from "@/scene/common/timeline/motionPreferences";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import { bindRouletteTable } from "@/state/bindRouletteTable";

export { default } from "@/scene/roulette/Roulette";

/** Binds a roulette table played in the browser, as `main.tsx` does blackjack's. */
export function startRoulette(store: Store, win: Window): void {
  store.set(pageAssetsAtom, [
    ROULETTE_MODEL_PATH,
    CHIPS_MODEL_PATH,
    CHIP_TEXTURE_PATH,
  ]);
  const timeline = createTimeline({ onWake: () => invalidate() });
  const number = new URLSearchParams(win.location.search).get(ROULETTE_PARAM);
  const connection = createLocalTable({
    ...localRoulette(),
    randomInt: landingOn(number),
  });
  bindRouletteTable(store, connection, timeline);
  bindMotionPreferences(timeline, win);
}
