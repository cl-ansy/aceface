import { HIDDEN_CARD } from "@aceface/engine/blackjack";
import type { ClientCard } from "@aceface/engine/blackjack";

import { TABLE } from "@/lib/table";
import { JITTER_OFFSET, JITTER_YAW } from "@/scene/blackjack/pieces/pose";
import {
  CARD_BOW,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

const CARD_GAP = 0.001;
/** Half the bowed card's height: its long edges below its centre face up, its middle face down. */
const CARD_HALF_HEIGHT = (CARD_THICKNESS + CARD_BOW) / 2;
/** A face-up card's centre, its bowed shape a gap clear of the felt. */
export const CARD_REST_Y = TABLE.feltY + CARD_HALF_HEIGHT + CARD_GAP;
/**
 * The share of the model's bow a face-down card keeps: it lies nearly flat
 * until a dealer's flip bends it face up.
 */
export const FACE_DOWN_BOW = 0.25;
/** A face-down card's centre, its flatter shape a gap clear of the felt. */
export const FACE_DOWN_REST_Y =
  TABLE.feltY + (CARD_THICKNESS + FACE_DOWN_BOW * CARD_BOW) / 2 + CARD_GAP;

/** The bow's steepest slope, at a card's long edges. */
const BOW_SLOPE = (4 * CARD_BOW) / CARD_WIDTH;
/** The most two cards' jitters can move one across the other, at the cards' ends: their offsets, and their turns. */
const JITTER_SHIFT = 2 * JITTER_OFFSET + CARD_LENGTH * JITTER_YAW;
/** Points across a card where its surfaces are held clear of the felt and the card under it. */
const SECTION_SAMPLES = 16;
/** The furthest a fanned card turns, its free edge down, looking for its rest. */
export const MAX_CARD_TILT = 0.5;
const TILT_SEARCH_STEPS = 40;
/** A face-up card's centre over the felt when it lies flat on it. */
const FLAT_HEIGHT = CARD_HALF_HEIGHT + CARD_GAP;

/**
 * A bowed card's surface over its centre at `x` across it: arched face up,
 * cupped a little face down.
 */
export function bowOffset(card: ClientCard, x: number): number {
  const across = (2 * x) / CARD_WIDTH;
  const arch = CARD_BOW * (1 - across * across) - CARD_BOW / 2;
  return card === HIDDEN_CARD ? -arch * FACE_DOWN_BOW : arch;
}

/**
 * A card at rest in a fanned hand: how far its centre stands over the first
 * card's, and how far it turns about its long axis, its free edge down.
 */
export type CardRest = { readonly rise: number; readonly tilt: number };

type SectionPoint = { readonly x: number; readonly y: number };

/** A card lying in a hand's cross-section across the cards' width, with heights over the felt. */
type LyingCard = {
  readonly card: ClientCard;
  readonly centre: SectionPoint;
  readonly tilt: number;
};

/** A card's top or underside across its width, turned by its tilt about its centre. */
function cardSection(
  { card, centre, tilt }: LyingCard,
  side: "top" | "underside",
): ReadonlyArray<SectionPoint> {
  const surface = side === "top" ? CARD_THICKNESS / 2 : -CARD_THICKNESS / 2;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  return Array.from({ length: SECTION_SAMPLES + 1 }, (_, sample) => {
    const x = -CARD_WIDTH / 2 + (CARD_WIDTH * sample) / SECTION_SAMPLES;
    const y = bowOffset(card, x) + surface;
    return { x: centre.x + x * cos - y * sin, y: centre.y + x * sin + y * cos };
  });
}

/** Where a section stands at `x`, between its points, or null past its ends. */
function sectionHeightAt(
  section: ReadonlyArray<SectionPoint>,
  x: number,
): number | null {
  for (let index = 1; index < section.length; index++) {
    const from = section[index - 1];
    const to = section[index];
    if (from && to && x >= from.x && x <= to.x) {
      return from.y + ((x - from.x) / (to.x - from.x)) * (to.y - from.y);
    }
  }
  return null;
}

/** How high a card's centre has to stand, turned `tilt`, to clear the felt and, apart, the card under it. */
function clearingHeights(
  below: LyingCard,
  card: ClientCard,
  x: number,
  tilt: number,
): { readonly felt: number; readonly below: number } {
  const underside = cardSection(
    { card, centre: { x, y: 0 }, tilt },
    "underside",
  );
  const top = cardSection(below, "top");
  // Jitter slides one card across the other, so the gap allows for the
  // slope of the surface it slides over.
  const jitterClearance =
    (BOW_SLOPE + Math.abs(Math.tan(below.tilt))) * JITTER_SHIFT;
  const overBelow = underside.flatMap((point) => {
    const height = sectionHeightAt(top, point.x);
    return height === null
      ? []
      : [height + CARD_GAP + jitterClearance - point.y];
  });
  return {
    felt: CARD_GAP - Math.min(...underside.map((point) => point.y)),
    below: Math.max(-Infinity, ...overBelow),
  };
}

/**
 * Lays a card `x` across from the one under it as a card falls: turning its
 * free edge down until it rests on both the felt and the card under it,
 * where its centre stands lowest.
 */
function restOn(below: LyingCard, card: ClientCard, x: number): LyingCard {
  const level = clearingHeights(below, card, x, 0);
  if (level.felt >= level.below) {
    return { card, centre: { x, y: level.felt }, tilt: 0 };
  }
  // Turning further lowers what the card under it needs and raises what the
  // felt does, so the rest is where they meet.
  let resting = -MAX_CARD_TILT;
  let hanging = 0;
  for (let step = 0; step < TILT_SEARCH_STEPS; step++) {
    const tilt = (resting + hanging) / 2;
    const heights = clearingHeights(below, card, x, tilt);
    if (heights.felt >= heights.below) {
      resting = tilt;
    } else {
      hanging = tilt;
    }
  }
  const heights = clearingHeights(below, card, x, resting);
  return {
    card,
    centre: { x, y: Math.max(heights.felt, heights.below) },
    tilt: resting,
  };
}

export const FLAT_REST: CardRest = { rise: 0, tilt: 0 };
const restsByHand = new Map<string, ReadonlyArray<CardRest>>();

/** Where each card of a hand fanned `fanX` apart rests: the first flat on the felt, each after on the one before and the felt. */
export function cardRests(
  cards: ReadonlyArray<ClientCard>,
  fanX: number,
): ReadonlyArray<CardRest> {
  const key = `${fanX}:${cards.map((card) => (card === HIDDEN_CARD ? "down" : "up")).join(",")}`;
  const known = restsByHand.get(key);
  if (known !== undefined) {
    return known;
  }
  const lying: Array<LyingCard> = [];
  cards.forEach((card, index) => {
    const below = lying[index - 1];
    lying.push(
      below === undefined
        ? {
            card,
            centre: {
              x: 0,
              y:
                card === HIDDEN_CARD
                  ? FACE_DOWN_REST_Y - TABLE.feltY
                  : FLAT_HEIGHT,
            },
            tilt: 0,
          }
        : restOn(below, card, below.centre.x + fanX),
    );
  });
  const rests = lying.map(({ centre, tilt }) => ({
    rise: centre.y - FLAT_HEIGHT,
    tilt,
  }));
  restsByHand.set(key, rests);
  return rests;
}

/**
 * The dealer's cards while the hole card is face down: it lies flat under the
 * upcard, which leans on it from the left, so its rest is a card's leaning
 * from the right, mirrored.
 */
export function tuckedRests(
  upcard: ClientCard,
  fanX: number,
): ReadonlyArray<CardRest> {
  const [hole = FLAT_REST, leaning = FLAT_REST] = cardRests(
    [HIDDEN_CARD, upcard],
    fanX,
  );
  return [{ rise: leaning.rise, tilt: -leaning.tilt }, hole];
}
