import { BoxGeometry, Group, Mesh } from "three";

import { CARD_SIDES } from "@/scene/common/meshes/cardGeometry";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

/** A stand-in for the card model's node: three card-sized boxes as its face, back and edge. For tests. */
export function cardModelStandIn(): Group {
  const card = new Group();
  for (let side = 0; side < CARD_SIDES; side++) {
    card.add(
      new Mesh(new BoxGeometry(CARD_WIDTH, CARD_THICKNESS, CARD_LENGTH)),
    );
  }
  return card;
}
