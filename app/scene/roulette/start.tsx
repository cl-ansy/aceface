import { invalidate } from "@react-three/fiber";
import type { Store } from "jotai";

import { soundPlayer } from "@/audio/soundPlayer";
import { createTableConnection } from "@/connection/createTableConnection";
import type {
  PageWindow,
  ServerAccess,
} from "@/connection/createTableConnection";
import { connectedRoulette } from "@/connection/roulette";
import { pageAssetsAtom } from "@/scene/common/loaders/loadingProgress";
import { CHIP_TEXTURE_PATH } from "@/scene/common/meshes/chipModel";
import { CHIPS_MODEL_PATH } from "@/scene/common/meshes/gltf/chipsModel";
import { ROULETTE_MODEL_PATH } from "@/scene/common/meshes/gltf/rouletteModel";
import { bindMotionPreferences } from "@/scene/common/timeline/motionPreferences";
import type { MotionWindow } from "@/scene/common/timeline/motionPreferences";
import { createSpinSounds } from "@/scene/roulette/timeline/spinSounds";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import { bindRouletteTable } from "@/state/bindRouletteTable";

export { default } from "@/scene/roulette/Roulette";

/** Opens a roulette table, and returns what leaves it. */
export function startRoulette(
  store: Store,
  win: PageWindow & MotionWindow,
  table: string,
  access: ServerAccess,
): () => void {
  store.set(pageAssetsAtom, [
    ROULETTE_MODEL_PATH,
    CHIPS_MODEL_PATH,
    CHIP_TEXTURE_PATH,
  ]);
  const timeline = createTimeline({
    onWake: () => invalidate(),
    sounds: createSpinSounds(soundPlayer),
  });
  // Until its scene mounts, which it may never do.
  timeline.setInstant("noScene", true, performance.now());
  const connection = createTableConnection(
    win,
    table,
    connectedRoulette,
    access,
  );
  const unbind = bindRouletteTable(store, connection, timeline);
  const stopFollowingMotion = bindMotionPreferences(timeline, win);
  return () => {
    unbind();
    connection.close();
    stopFollowingMotion();
    timeline.close();
  };
}
