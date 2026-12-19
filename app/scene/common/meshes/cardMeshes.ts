import type { CompressedTexture, Material } from "three";
import { Mesh, MeshStandardMaterial } from "three";

import { RoundedBoxFlat } from "@/scene/common/geometries/RoundedBoxFlat";
import type { CardTextureName } from "@/scene/common/meshes/cards";
import { CARD_BACK } from "@/scene/common/meshes/cards";

// Today's layout was built around these. Phase 6 sets the card size.
const CARD_WIDTH = 0.79;
const CARD_LENGTH = 1.1;
const CARD_THICKNESS = 0.003;
// The printed outline's corner, measured on the card art: 62 px of 750.
const CARD_CORNER_RADIUS = 0.065;
const CARD_CORNER_SEGMENTS = 6;
const CARD_ROUGHNESS = 0.85;
const CARD_EDGE_COLOR = "white";

// RoundedBoxFlat builds the card standing up, face toward +z and top toward +y.
// Laid flat, the face points up and the top points away from the player.
function createCardGeometry() {
  return RoundedBoxFlat(
    CARD_WIDTH,
    CARD_LENGTH,
    CARD_THICKNESS,
    CARD_CORNER_RADIUS,
    CARD_CORNER_SEGMENTS,
  ).rotateX(-Math.PI / 2);
}

function cardMaterial(texture: CompressedTexture): MeshStandardMaterial {
  return new MeshStandardMaterial({ map: texture, roughness: CARD_ROUGHNESS });
}

// Each mesh's materials follow RoundedBoxFlat's groups: face, back, edge.
export function createCardMeshes(
  textures: ReadonlyMap<CardTextureName, CompressedTexture>,
): Record<string, Mesh> {
  const geometry = createCardGeometry();
  const backTexture = textures.get(CARD_BACK);
  if (backTexture === undefined) {
    throw new Error(`No texture for the card ${CARD_BACK}`);
  }
  const back = cardMaterial(backTexture);
  const edge = new MeshStandardMaterial({
    color: CARD_EDGE_COLOR,
    roughness: CARD_ROUGHNESS,
  });

  return Object.fromEntries(
    [...textures].map(([name, texture]) => {
      const face = name === CARD_BACK ? back : cardMaterial(texture);
      const materials: Array<Material> = [face, back, edge];
      return [name, new Mesh(geometry, materials)];
    }),
  );
}
