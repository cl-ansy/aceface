import type { ClientEvent } from "@aceface/engine/blackjack";

import { CHIP_CAPACITY } from "@/scene/blackjack/pieces/chipStack";
import { pieceOf } from "@/scene/blackjack/pieces/layout";
import type { Piece, PieceKey } from "@/scene/blackjack/pieces/layout";
import { CARD_CAPACITY } from "@/scene/common/meshes/cards";
import { createInstancePool } from "@/scene/common/timeline/instancePool";
import type {
  InstancePool,
  PooledInstance,
} from "@/scene/common/timeline/instancePool";
import { hashSeed } from "@/scene/common/timeline/random";

export type TablePool = InstancePool<PieceKey, Piece, ClientEvent>;
export type TableInstance = PooledInstance<PieceKey, Piece>;

/** The shoe's front card sits square to the cards behind it, and a dealt card's jitter comes from its deal. */
function jitterSeed(key: PieceKey, event: ClientEvent | null): number | null {
  if (key === "shoe") {
    return null;
  }
  return event?.type === "cardDealt" ? event.seq : hashSeed(key);
}

export function createTablePool(): TablePool {
  return createInstancePool({
    capacity: { card: CARD_CAPACITY, chip: CHIP_CAPACITY },
    pieceOf,
    jitterSeed,
  });
}
