import type {
  Piece,
  PieceKey,
  PieceTarget,
} from "@/scene/blackjack/pieces/layout";
import type { Pose } from "@/scene/blackjack/pieces/pose";
import type { Path } from "@/scene/blackjack/timeline/paths";
import type { Easing, LayerChange } from "@/scene/blackjack/timeline/tracks";

/**
 * The stretch of an entering piece's track over which it takes on its
 * jitter, from none to all of it, counted from the track's start.
 */
export type JitterIn = {
  readonly atMs: number;
  readonly durationMs: number;
  readonly easing: Easing;
};

type MoveBase = {
  readonly piece: Piece;
  readonly delayMs: number;
  readonly path: Path;
  readonly layer: number;
  readonly layerChange: LayerChange | null;
};

/**
 * One piece's part in an event. An entering piece is new to the table and
 * starts at `from`; a moving or leaving one starts where it rests. A leaving
 * piece frees its instance when it lands. A passing piece, such as a payout
 * on its way to the purse, has no place in any layout: it enters at `from`,
 * follows its path and frees its instance at the end.
 */
export type Move =
  | (MoveBase & {
      readonly kind: "enter";
      readonly key: PieceKey;
      readonly from: Pose;
      /** Null for a piece jittered from the start. */
      readonly jitterIn: JitterIn | null;
    })
  | (MoveBase & { readonly kind: "move" | "leave"; readonly key: PieceKey })
  | (MoveBase & {
      readonly kind: "pass";
      readonly seed: string;
      readonly from: Pose;
    });

export function isSameTarget(a: PieceTarget, b: PieceTarget): boolean {
  return (
    a.layer === b.layer &&
    a.pose.x === b.pose.x &&
    a.pose.y === b.pose.y &&
    a.pose.z === b.pose.z &&
    a.pose.yaw === b.pose.yaw &&
    a.pose.roll === b.pose.roll
  );
}
