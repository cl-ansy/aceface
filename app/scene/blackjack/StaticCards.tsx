import { useAtomValue } from "jotai";

import { publicView } from "@game/blackjack/project";

import { cardLayout } from "@/scene/blackjack/layout";
import { CARD_NAMES } from "@/scene/common/meshes/cards";
import { MeshInstance } from "@/scene/common/meshes/gltf/InstanceProvider";
import { tableViewAtom } from "@/state/blackjackAtoms";

/** Every card at rest in the latest view's layout, until the card layer animates them. */
export default function StaticCards() {
  const view = useAtomValue(tableViewAtom);
  if (view === null) {
    return null;
  }
  return [...cardLayout(publicView(view))].map(([key, { pose, layer }]) => {
    const name = CARD_NAMES[layer];
    return (
      name && (
        <MeshInstance
          key={key}
          name={name}
          position={[pose.x, pose.y, pose.z]}
          rotation={[0, pose.yaw, pose.roll]}
        />
      )
    );
  });
}
