import type { BufferGeometry } from "three";
import {
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Texture,
} from "three";

import { CARD_SIDES } from "@/scene/common/meshes/cardGeometry";
import {
  CARD_BOW,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

/** Gives a geometry a morph target as GLTFLoader loads the card's bow: each point's move, here CARD_BOW straight up. For tests. */
export function withBow<Geometry extends BufferGeometry>(
  geometry: Geometry,
): Geometry {
  const count = geometry.getAttribute("position").count;
  geometry.morphAttributes.position = [
    new Float32BufferAttribute(
      Array.from({ length: count }, () => [0, CARD_BOW, 0]).flat(),
      3,
    ),
  ];
  geometry.morphTargetsRelative = true;
  return geometry;
}

/** A stand-in for the card model's node: three card-sized boxes as its face, back and edge, each with the bow. For tests. */
export function cardModelStandIn(): Group {
  const card = new Group();
  for (let side = 0; side < CARD_SIDES; side++) {
    card.add(
      new Mesh(
        withBow(new BoxGeometry(CARD_WIDTH, CARD_THICKNESS, CARD_LENGTH)),
      ),
    );
  }
  return card;
}

/** A stand-in for a card's or chip's shadow node: a plane with a texture. For tests. */
export function shadowStandIn(): Mesh {
  return new Mesh(
    new PlaneGeometry(CARD_WIDTH, CARD_LENGTH),
    new MeshStandardMaterial({ map: new Texture() }),
  );
}
