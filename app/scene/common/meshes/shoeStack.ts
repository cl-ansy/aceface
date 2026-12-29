import type { BufferGeometry } from "three";
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";

import { cardGeometryAt } from "@/scene/common/meshes/cardGeometry";
import {
  CARD_ROUGHNESS,
  createPaperMaterial,
} from "@/scene/common/meshes/cardLayer";
import { CARD_LENGTH } from "@/scene/common/meshes/cards";

/** What the frame writes of a block: its matrix and a line per card on its sides. */
export type CardBlockParts = {
  readonly mesh: Mesh<BufferGeometry, Array<MeshStandardMaterial>>;
  /** Repeats once per card along the block's depth, so set its repeat.y to the card count. */
  readonly edges: DataTexture;
};

export type ShoeStackParts = {
  /** The shoe's own, then two more for a shuffle. */
  readonly blocks: ReadonlyArray<CardBlockParts>;
  /** A card's size, a hair longer, centred on its origin, so half of it sits in the cards on each side. */
  readonly cutCard: Mesh<BufferGeometry, MeshStandardMaterial>;
};

/** The two piles of a riffle and the one they fall into. */
const BLOCK_COUNT = 3;

const UNIT_DEPTH = 1;
/** Paper, a little warmer than a lone card's white edge, so the block reads as paper. */
const PAPER_COLOR = "#f4efe4";
// One card's edge, front to back: paper, then the seam before the next card.
// Mipmaps average the seams into a flat tone once they're under a pixel apart.
const PAPER_SHADE = 255;
const SEAM_SHADE = 196;
const CARD_EDGE_ROWS = [PAPER_SHADE, PAPER_SHADE, PAPER_SHADE, SEAM_SHADE];
const OPAQUE = 255;
const CUT_CARD_COLOR = "#f2c230";
/** Plastic, glossier than the paper round it. */
const CUT_CARD_ROUGHNESS = 0.4;
const CUT_CARD_THICKNESS = 0.002;
/**
 * How far each end of the cut card stands past the cards' ends, so it shows
 * as a line down the stack's sides instead of flickering in the same plane.
 */
const CUT_CARD_OVERHANG = 0.002;
const CUT_CARD_STRETCH = (CARD_LENGTH + 2 * CUT_CARD_OVERHANG) / CARD_LENGTH;

function createEdgeTexture(anisotropy: number): DataTexture {
  const data = new Uint8Array(
    CARD_EDGE_ROWS.flatMap((shade) => [shade, shade, shade, OPAQUE]),
  );
  const texture = new DataTexture(data, 1, CARD_EDGE_ROWS.length);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createShoeStack(
  anisotropy: number,
  card: BufferGeometry,
  isMatte = false,
): ShoeStackParts {
  return {
    blocks: Array.from({ length: BLOCK_COUNT }, () =>
      createCardBlock(anisotropy, card, isMatte),
    ),
    cutCard: createCutCard(card),
  };
}

/**
 * Cards face to face, one unit deep from the origin along +y, for a matrix to
 * stretch to the stack's depth. The ends are plain paper, in the card
 * model's group order: the far end, the near end, then the edges.
 */
function createCardBlock(
  anisotropy: number,
  card: BufferGeometry,
  isMatte: boolean,
): CardBlockParts {
  const geometry = cardGeometryAt(card, UNIT_DEPTH).translate(
    0,
    UNIT_DEPTH / 2,
    0,
  );
  const edges = createEdgeTexture(anisotropy);
  const paper = createPaperMaterial(
    { color: PAPER_COLOR, roughness: CARD_ROUGHNESS },
    isMatte,
  );
  const edgeMaterial = createPaperMaterial(
    { color: PAPER_COLOR, map: edges, roughness: CARD_ROUGHNESS },
    isMatte,
  );
  const mesh = new Mesh(geometry, [paper, paper, edgeMaterial]);
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  return { mesh, edges };
}

function createCutCard(
  card: BufferGeometry,
): Mesh<BufferGeometry, MeshStandardMaterial> {
  const mesh = new Mesh(
    cardGeometryAt(card, CUT_CARD_THICKNESS).scale(1, 1, CUT_CARD_STRETCH),
    new MeshStandardMaterial({
      color: CUT_CARD_COLOR,
      roughness: CUT_CARD_ROUGHNESS,
    }),
  );
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  return mesh;
}

export function disposeShoeStack({ blocks, cutCard }: ShoeStackParts): void {
  for (const { mesh, edges } of blocks) {
    mesh.geometry.dispose();
    for (const material of new Set(mesh.material)) {
      material.dispose();
    }
    edges.dispose();
  }
  cutCard.geometry.dispose();
  cutCard.material.dispose();
}
