export const TABLE_MODEL_PATH = "/assets/models/Blackjack.glb";

/** The table's material zones, a mesh each with a material of its own. */
export const TABLE_MESHES: ReadonlyArray<string> = [
  "TableRail",
  "TableArmrest",
  "TableMetal",
  "TableTray",
  "TableBase",
  "TableFelt",
];
export const STOOL_MESH = "BarStool";
/**
 * The playing card, flat: its face, back and edge, three primitives of one
 * mesh, each with one morph target that bows it across its width.
 */
export const CARD_MESH = "Card";
/** A plane under a resting card with its contact shadow, baked from the bowed card. */
export const CARD_SHADOW_MESH = "CardShadow";
/** The dealer's peeker: its housing, its window and its slot's floor, three primitives of one mesh. */
export const PEEKER_MESH = "Peeker";
/** A plane under the peeker with its contact shadow. */
export const PEEKER_SHADOW_MESH = "PeekerShadow";
/** The discard holder's opaque base. */
export const DISCARD_HOLDER_MESH = "DiscardHolder";
/** Its see-through walls and lid from the inside, drawn before the outside. */
export const DISCARD_HOLDER_INNER_MESH = "DiscardHolderInner";
/** The same from the outside: its walls, its lid and their edges, three primitives of one mesh. */
export const DISCARD_HOLDER_OUTER_MESH = "DiscardHolderOuter";
/** A plane under the discard holder with its contact shadow. */
export const DISCARD_HOLDER_SHADOW_MESH = "DiscardHolderShadow";
export const TABLE_MODEL_MESHES: ReadonlyArray<string> = [
  ...TABLE_MESHES,
  STOOL_MESH,
  CARD_MESH,
  CARD_SHADOW_MESH,
  PEEKER_MESH,
  PEEKER_SHADOW_MESH,
  DISCARD_HOLDER_MESH,
  DISCARD_HOLDER_INNER_MESH,
  DISCARD_HOLDER_OUTER_MESH,
  DISCARD_HOLDER_SHADOW_MESH,
];
