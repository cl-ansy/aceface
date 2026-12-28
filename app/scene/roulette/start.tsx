import { invalidate } from "@react-three/fiber";
import type { Store } from "jotai";

import { createTableConnection } from "@/connection/createTableConnection";
import type { PageWindow } from "@/connection/createTableConnection";
import { connectedRoulette } from "@/connection/roulette";
import { pageAssetsAtom } from "@/scene/common/loaders/loadingProgress";
import { CHIP_TEXTURE_PATH } from "@/scene/common/meshes/chipModel";
import { CHIPS_MODEL_PATH } from "@/scene/common/meshes/gltf/chipsModel";
import { ROULETTE_MODEL_PATH } from "@/scene/common/meshes/gltf/rouletteModel";
import { bindMotionPreferences } from "@/scene/common/timeline/motionPreferences";
import type { MotionWindow } from "@/scene/common/timeline/motionPreferences";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import type { Account } from "@/session/account";
import { bindRouletteTable } from "@/state/bindRouletteTable";

export { default } from "@/scene/roulette/Roulette";

/** Opens a roulette table, and returns what leaves it. */
export function startRoulette(
  store: Store,
  win: PageWindow & MotionWindow,
  table: string,
  onAccount: (account: Account | null) => void,
): () => void {
  store.set(pageAssetsAtom, [
    ROULETTE_MODEL_PATH,
    CHIPS_MODEL_PATH,
    CHIP_TEXTURE_PATH,
  ]);
  const timeline = createTimeline({ onWake: () => invalidate() });
  const connection = createTableConnection(
    win,
    table,
    connectedRoulette,
    onAccount,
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
