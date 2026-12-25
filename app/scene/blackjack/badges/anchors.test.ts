import { describe, expect, it } from "vitest";

import type {
  PublicView,
  SeatNumber,
  RoundSummary,
} from "@aceface/engine/blackjack";
import { SEAT_NUMBERS } from "@aceface/engine/blackjack";

import { PerspectiveCamera } from "three";

import { TABLE } from "@/lib/table";
import {
  LARGE_VIEWPORT_MIN_HEIGHT_REM,
  LARGE_VIEWPORT_MIN_WIDTH_REM,
} from "@/lib/viewport";
import {
  cardAreas,
  handAnchors,
  seatHomeAzimuth,
} from "@/scene/blackjack/badges/anchors";
import {
  cardLayout,
  chipLayout,
  stackChipKey,
} from "@/scene/blackjack/pieces/layout";
import {
  corners,
  FIVE_CARDS,
  footprint,
  hand,
  handTargets,
  rimPoints,
  viewWith,
} from "@/scene/blackjack/pieces/testing/layouts";
import {
  AZIMUTH_LIMIT,
  cameraPosition,
  DEFAULT_AZIMUTH,
  orbitPose,
  START_DISTANCE,
  START_POLAR,
} from "@/scene/common/cameras/orbit";
import { CARD_WIDTH } from "@/scene/common/meshes/cards";

const THOUSAND_CREDITS_CENTS = 100_000;

/** The least and greatest x, then z, of these points. */
function extent(points: ReadonlyArray<readonly [number, number]>) {
  const xs = points.map(([x]) => x);
  const zs = points.map(([, z]) => z);
  return [xs, zs].flatMap((values) => [
    Math.min(...values),
    Math.max(...values),
  ]);
}

describe("cardAreas", () => {
  it("reaches the edges of a split seat's cards", () => {
    const view = viewWith({
      hands: [hand(0, 1, ["H2", "S3"]), hand(1, 1, FIVE_CARDS)],
    });
    const cards = [0, 1].flatMap((id) => handTargets(cardLayout(view), id));

    const [area = []] = cardAreas(view);

    const reached = extent(area.map(({ x, z }) => [x, z] as const));
    extent(cards.map(footprint).flatMap(corners)).forEach((edge, index) => {
      expect(reached[index]).toBeCloseTo(edge);
    });
  });
});

describe("handAnchors", () => {
  it("gives each hand a badge anchor and the dealer one", () => {
    const view = viewWith({
      hands: [
        ...SEAT_NUMBERS.map((seat) => hand(seat - 1, seat, ["H2", "S3"])),
        hand(7, 4, ["D4", "C5"]),
      ],
    });

    const keys = [...handAnchors(view).keys()].filter(
      (key) => key === "dealer" || key.startsWith("hand:"),
    );

    expect(keys.toSorted()).toEqual(
      [
        "dealer",
        ...[0, 1, 2, 3, 4, 5, 6, 7].map((id) => `hand:${id}`),
      ].toSorted(),
    );
  });

  it("gives each hand an amount anchor", () => {
    const view = viewWith({
      hands: [hand(0, 4, ["H8", "S3"]), hand(1, 5, ["D8", "C5"])],
    });

    const keys = [...handAnchors(view).keys()].filter((key) =>
      key.startsWith("amount:"),
    );

    expect(keys.toSorted()).toEqual(["amount:0", "amount:1"]);
  });

  it("puts a hand's amount on the far side of its bet from its badge", () => {
    const view = viewWith({ hands: [hand(0, 4, ["H8", "S3"])] });
    const anchors = handAnchors(view);
    const badge = anchors.get("hand:0");
    const amount = anchors.get("amount:0");
    const stack = chipLayout(view).get(stackChipKey(4, 0, 0));
    if (!badge || !amount || !stack) {
      throw new Error("Missing anchor or stack");
    }
    const toStack = (point: { x: number; z: number }) =>
      Math.hypot(point.x - stack.pose.x, point.z - stack.pose.z);

    expect(toStack(amount)).toBeLessThan(toStack(badge));
  });

  it("keeps split hands' anchors at one seat a hand apart", () => {
    const view = viewWith({
      hands: [
        hand(0, 4, ["H8", "S3"]),
        hand(1, 4, ["D8", "C5"]),
        hand(2, 4, ["S8", "C9"]),
      ],
    });
    const anchors = handAnchors(view);
    const points = [0, 1, 2].map((id) => anchors.get(`hand:${id}`));

    const gaps = points.slice(1).map((point, index) => {
      const before = points[index];
      if (!point || !before) {
        throw new Error("Missing anchor");
      }
      return Math.hypot(point.x - before.x, point.z - before.z);
    });

    expect(Math.min(...gaps)).toBeGreaterThan(CARD_WIDTH);
  });

  it("keeps a hand's anchor from its round to the round's summary", () => {
    const round = viewWith({ hands: [hand(5, 2, ["H9", "S8"])] });
    const summary: RoundSummary = {
      dealer: ["S9", "C7"],
      hands: [
        {
          seat: 2,
          hand: 5,
          cards: ["H9", "S8"],
          betCents: 1000,
          doubled: false,
          natural: false,
          result: "win",
          netCents: 1000,
        },
      ],
      insurance: [],
      departedSeats: [],
    };
    const over: PublicView = { ...round, round: null, lastRound: summary };

    expect(handAnchors(over).get("hand:5")).toEqual(
      handAnchors(round).get("hand:5"),
    );
  });

  it("puts an anchor in each empty seat's box", () => {
    const view: PublicView = {
      ...viewWith({}),
      seats: { 3: { balanceCents: 1000, betCents: null, satOut: false } },
    };

    const keys = [...handAnchors(view).keys()].filter((key) =>
      key.startsWith("sit:"),
    );

    expect(keys).toEqual([
      "sit:1",
      "sit:2",
      "sit:4",
      "sit:5",
      "sit:6",
      "sit:7",
    ]);
  });

  it("puts an empty seat's anchor in the middle of its box", () => {
    const { x, z } = TABLE.bettingBoxes[4]!;

    expect(handAnchors(viewWith({})).get("sit:5")).toMatchObject({ x, z });
  });

  it("puts an empty seat's anchor on the amount tag of a hand still lying there", () => {
    const anchors = handAnchors(
      viewWith({ hands: [hand(0, 6, ["H8", "S3"])] }),
    );

    expect(anchors.get("sit:6")).toEqual(anchors.get("amount:0"));
  });

  it("puts an empty seat's anchor on the split hand's tag nearest the players", () => {
    const anchors = handAnchors(
      viewWith({
        hands: [hand(0, 1, ["H8", "S3"]), hand(1, 1, ["D8", "C5"])],
      }),
    );
    const tags = [anchors.get("amount:0")!, anchors.get("amount:1")!];

    expect(anchors.get("sit:1")?.z).toBe(Math.max(...tags.map(({ z }) => z)));
  });

  it("puts a name anchor at each taken seat, with no hand in a round", () => {
    const view: PublicView = {
      ...viewWith({}),
      seats: { 3: { balanceCents: 1000, betCents: null, satOut: false } },
    };

    const keys = [...handAnchors(view).keys()].filter((key) =>
      key.startsWith("name:"),
    );

    expect(keys).toEqual(["name:3"]);
  });

  it("leaves the dealer out before any card is dealt", () => {
    const view = viewWith({ dealer: [] });

    expect(handAnchors(view).has("dealer")).toBe(false);
  });
});

describe("seatHomeAzimuth", () => {
  const SEAT_3 = 3;
  const SEAT_3_BOX = TABLE.bettingBoxes[SEAT_3 - 1]!;

  it("opens seat 3 behind its box, on the line out from the rail centre", () => {
    const { position } = orbitPose(
      seatHomeAzimuth(SEAT_3),
      START_DISTANCE.large,
    );
    const toBox = {
      x: SEAT_3_BOX.x - TABLE.railCentre.x,
      z: SEAT_3_BOX.z - TABLE.railCentre.z,
    };
    const toCamera = {
      x: position.x - TABLE.railCentre.x,
      z: position.z - TABLE.railCentre.z,
    };

    expect(toBox.x * toCamera.z - toBox.z * toCamera.x).toBeCloseTo(0);
    expect(toBox.x * toCamera.x + toBox.z * toCamera.z).toBeGreaterThan(0);
  });

  it("opens a spectator on the centre seat's view", () => {
    expect(seatHomeAzimuth(null)).toBe(DEFAULT_AZIMUTH);
  });

  it.each(SEAT_NUMBERS)("opens seat %i inside the azimuth limits", (seat) => {
    expect(Math.abs(seatHomeAzimuth(seat))).toBeLessThan(AZIMUTH_LIMIT);
  });
});

type Viewport = { readonly width: number; readonly height: number };

const PX_PER_REM = 16;
const SHORTEST_LARGE_VIEWPORT: Viewport = {
  width: LARGE_VIEWPORT_MIN_WIDTH_REM * PX_PER_REM,
  height: LARGE_VIEWPORT_MIN_HEIGHT_REM * PX_PER_REM,
};
const LAPTOP: Viewport = { width: 1280, height: 720 };
const PHONE: Viewport = { width: 390, height: 844 };
// The bottom bar's band, from the canvas's bottom to the top of the side
// actions over it: 12 px, the 60 px keys and 8 px, then 44 px and an 8 px gap.
// A phone's keys are 56 px.
const BOTTOM_BAR_HEIGHT = 132;
const PHONE_BOTTOM_BAR_HEIGHT = 128;

function seatedAt(seat: SeatNumber): PublicView {
  return {
    ...viewWith({}),
    seats: {
      [seat]: {
        balanceCents: THOUSAND_CREDITS_CENTS,
        betCents: null,
        satOut: false,
      },
    },
  };
}

/** The seat's start view as camera-controls builds it: turned to the target from the pose, then moved by the focal offset. */
function startView(
  seat: SeatNumber,
  distance: number,
  viewport: Viewport,
): PerspectiveCamera {
  const azimuth = seatHomeAzimuth(seat);
  const camera = new PerspectiveCamera(
    50,
    viewport.width / viewport.height,
    0.5,
    100,
  );
  const { position, target } = orbitPose(azimuth, distance);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.position.copy(cameraPosition(distance, START_POLAR, azimuth));
  camera.updateMatrixWorld();
  return camera;
}

/** How far down the canvas, in CSS pixels, the lowest edge of the top chip of the seat's starting purse draws. */
function purseTopChipBottom(
  seat: SeatNumber,
  distance: number,
  viewport: Viewport,
): number {
  const camera = startView(seat, distance, viewport);
  const purseChips = [...chipLayout(seatedAt(seat))].flatMap(
    ([key, { pose }]) => (key.startsWith(`purse:${seat}:`) ? [pose] : []),
  );
  const topY = Math.max(...purseChips.map((pose) => pose.y));
  const topChips = purseChips.filter((pose) => pose.y === topY);
  const rimYs = topChips.flatMap((pose) =>
    rimPoints(pose).map(
      (point) => ((1 - point.clone().project(camera).y) / 2) * viewport.height,
    ),
  );
  return Math.max(...rimYs);
}

describe("the start view", () => {
  it.each(SEAT_NUMBERS)(
    "keeps the top of seat %i's purse above the bottom bar from the large start on the shortest large screen",
    (seat) => {
      expect(
        purseTopChipBottom(seat, START_DISTANCE.large, SHORTEST_LARGE_VIEWPORT),
      ).toBeLessThan(SHORTEST_LARGE_VIEWPORT.height - BOTTOM_BAR_HEIGHT);
    },
  );

  it.each(SEAT_NUMBERS)(
    "keeps the top of seat %i's purse above the bottom bar from the small start at 1280x720",
    (seat) => {
      expect(
        purseTopChipBottom(seat, START_DISTANCE.small, LAPTOP),
      ).toBeLessThan(LAPTOP.height - BOTTOM_BAR_HEIGHT);
    },
  );

  it.each(SEAT_NUMBERS)(
    "keeps the top of seat %i's purse above the bottom bar from the small start on a phone",
    (seat) => {
      expect(
        purseTopChipBottom(seat, START_DISTANCE.small, PHONE),
      ).toBeLessThan(PHONE.height - PHONE_BOTTOM_BAR_HEIGHT);
    },
  );
});
