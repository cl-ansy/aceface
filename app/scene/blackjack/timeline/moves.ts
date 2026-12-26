import type { Piece, PieceKey } from "@/scene/blackjack/pieces/layout";
import type { Move as GameMove } from "@/scene/common/timeline/moves";

/** A card's or a chip's part in an event. */
export type Move = GameMove<PieceKey, Piece>;
