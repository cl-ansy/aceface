import { Fragment, useRef } from "react";
import type { ReactNode, RefCallback } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useFrame, useThree } from "@react-three/fiber";
import type { Camera } from "three";

import {
  isTwoCardTwentyOne,
  HIDDEN_CARD,
  SEAT_NUMBERS,
} from "@aceface/engine/blackjack";
import type {
  HandResult,
  ClientCard,
  SeatNumber,
} from "@aceface/engine/blackjack";
import type { CardName } from "@aceface/engine";

import { Button } from "@/components/ui/Button";
import { formatAmount, formatNet } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { focusBar } from "@/scene/blackjack/barFocus";
import {
  badgePlacement,
  namePlacement,
} from "@/scene/blackjack/badgePlacement";
import type { NameHold } from "@/scene/blackjack/badgePlacement";
import { totalLabel } from "@/scene/blackjack/cardText";
import { handRows } from "@/scene/blackjack/handRows";
import { amountTone, badgeTone } from "@/scene/blackjack/handTones";
import type { HandRow } from "@/scene/blackjack/handRows";
import {
  amountAnchorKey,
  boxAnchor,
  cardAreas,
  handAnchorKey,
  handAnchors,
  nameAnchorKey,
  sitAnchorKey,
} from "@/scene/blackjack/layout";
import type { Anchor } from "@/scene/blackjack/layout";
import { ui } from "@/scene/ui";
import {
  canSendAtom,
  dealerCardsAtom,
  displayedViewAtom,
  openSeatsAtom,
  seatNamesAtom,
  sitAtom,
  yourHandSeatsAtom,
  yourSeatsAtom,
} from "@/state/blackjackAtoms";

type CanvasSize = { readonly width: number; readonly height: number };
/** Pins a badge to its anchor: the ref for the badge's element. A name comes with what holds it on screen. */
type Pin = (anchor: Anchor, hold?: NameHold) => RefCallback<HTMLDivElement>;
type Pinned = { readonly anchor: Anchor; readonly hold: NameHold | undefined };

const RESULT_LABELS: Readonly<Record<HandResult, string>> = {
  blackjack: "Blackjack",
  win: "Win",
  push: "Push",
  lose: "Lose",
  bust: "Bust",
  surrender: "Surrendered",
  evenMoney: "Even money",
};

/** The results that leave the total out. */
const WHOLE_RESULTS: ReadonlySet<HandResult> = new Set([
  "blackjack",
  "bust",
  "evenMoney",
]);

function faceUp(cards: ReadonlyArray<ClientCard>): ReadonlyArray<CardName> {
  return cards.filter((card): card is CardName => card !== HIDDEN_CARD);
}

/** What the hand came to once settled, else its bet. */
function amountText(row: HandRow): string | null {
  if (row.netCents !== null) {
    return formatNet(row.netCents);
  }
  return row.betCents === null ? null : formatAmount(row.betCents);
}

/** Moves a badge's element over its anchor as the camera sees it, without a React render. */
function place(
  element: HTMLElement,
  { anchor, hold }: Pinned,
  camera: Camera,
  size: CanvasSize,
) {
  const placement =
    hold === undefined
      ? badgePlacement(anchor, camera, size)
      : namePlacement(
          anchor,
          hold,
          { width: element.offsetWidth, height: element.offsetHeight },
          camera,
          size,
        );
  if (placement === null) {
    element.style.visibility = "hidden";
    return;
  }
  const { x, y, scale } = placement;
  element.style.visibility = "";
  element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
}

type Owner = "yours" | "dealer" | "other";

/** A badge's size says whose it is, whatever its color. */
const BADGE_SIZES: Readonly<Record<Owner, string>> = {
  yours: "border-text text-total-yours border-2",
  dealer: "border-text text-total-dealer border-2",
  other: "text-total-other",
};

function Badge({
  anchor,
  pin,
  owner,
  className,
  children,
}: {
  anchor: Anchor;
  pin: Pin;
  owner: Owner;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={pin(anchor)}
      className={cn(
        `caps bg-surface absolute top-0 left-0 flex items-baseline gap-1.5 px-2
        pt-0.75 pb-0.5 whitespace-nowrap`,
        BADGE_SIZES[owner],
        className,
      )}
    >
      {children}
    </div>
  );
}

function HandBadge({
  row,
  anchor,
  pin,
  isYours,
}: {
  row: HandRow;
  anchor: Anchor;
  pin: Pin;
  isYours: boolean;
}) {
  const total = totalLabel(row.cards, row.isNatural);
  if (total === "") {
    return null;
  }
  const resultLabel = row.result === null ? null : RESULT_LABELS[row.result];
  const saysItAll = row.result !== null && WHOLE_RESULTS.has(row.result);
  // Split hands lie too close for a word and a total side by side. The margin
  // keeps the stacked badge's bottom edge off the cards.
  const isStacked = row.isSplit && resultLabel !== null && !saysItAll;
  return (
    <Badge
      anchor={anchor}
      pin={pin}
      owner={isYours ? "yours" : "other"}
      className={cn(
        badgeTone(row, isYours),
        isStacked && "-mt-[0.36em] flex-col items-center gap-0",
      )}
    >
      {row.isActing && <span className="sr-only">Playing</span>}
      {resultLabel !== null && (
        <span className={cn(!saysItAll && "text-[0.72em]")}>{resultLabel}</span>
      )}
      {!saysItAll && <span>{total}</span>}
    </Badge>
  );
}

/** A hand's bet by its chips, or what it came to once settled, in the result's color. */
function AmountTag({
  row,
  anchor,
  pin,
  isYours,
}: {
  row: HandRow;
  anchor: Anchor;
  pin: Pin;
  isYours: boolean;
}) {
  const amount = amountText(row);
  if (amount === null) {
    return null;
  }
  return (
    <div
      ref={pin(anchor)}
      className={cn(
        "caps absolute top-0 left-0 px-2 pt-0.75 pb-0.5 whitespace-nowrap",
        isYours ? "text-amount" : "text-amount-other",
        amountTone(row),
      )}
    >
      {amount}
    </div>
  );
}

/** Who's in a taken seat, on the near edge of their purse, or held on screen when the purse isn't. */
function NamePlate({
  seat,
  name,
  anchor,
  pin,
  isYours,
  areas,
  tags,
}: {
  seat: SeatNumber;
  name: string;
  anchor: Anchor;
  pin: Pin;
  isYours: boolean;
  areas: NameHold["cardAreas"];
  tags: NameHold["tags"];
}) {
  return (
    <div
      ref={pin(anchor, {
        isYours,
        box: boxAnchor(seat),
        cardAreas: areas,
        tags,
      })}
      className="caps text-amount-other bg-surface text-text absolute top-0
        left-0 px-2 pt-0.75 pb-0.5 whitespace-nowrap"
    >
      <span className="sr-only">{isYours ? "Your seat" : `Seat ${seat}`} </span>
      {name}
    </div>
  );
}

/** Sits you down in an empty box, from under the last hand's amount tag while one lies there. */
function SitButton({
  seat,
  anchor,
  pin,
  isUnderTag,
}: {
  seat: SeatNumber;
  anchor: Anchor;
  pin: Pin;
  isUnderTag: boolean;
}) {
  const sit = useSetAtom(sitAtom);
  const canSend = useAtomValue(canSendAtom);
  return (
    <div
      ref={pin(anchor)}
      // Centred on the tag, so the padding puts the button below it on
      // screen, whichever way the seat faces.
      className={cn("absolute top-0 left-0", isUnderTag && "pt-20")}
    >
      <Button
        size="side"
        className="pointer-events-auto min-w-18"
        aria-label={`Sit at seat ${seat}`}
        disabled={!canSend}
        onClick={() => {
          sit(seat);
          focusBar();
        }}
      >
        Sit
      </Button>
    </div>
  );
}

/**
 * Each hand's total and result over its cards, and its bet or what it came
 * to past its chips, for every seat, the dealer's total, the name of everyone
 * seated, and a Sit button in each box you can sit at. Badges are plain DOM in
 * the HUD layer, since drei's Html mounts a React root per badge (see
 * app/scene/AGENTS.md), and each frame the demand frameloop renders moves them
 * with the camera.
 */
export function HandBadges() {
  const view = useAtomValue(displayedViewAtom);
  const yourHandSeats = useAtomValue(yourHandSeatsAtom);
  const openSeats = useAtomValue(openSeatsAtom);
  const seatNames = useAtomValue(seatNamesAtom);
  const yourSeats = useAtomValue(yourSeatsAtom);
  const dealerCards = useAtomValue(dealerCardsAtom);
  const getThree = useThree((state) => state.get);
  const pinned = useRef(new Map<HTMLElement, Pinned>());

  useFrame(({ camera, size }) => {
    for (const [element, badge] of pinned.current) {
      place(element, badge, camera, size);
    }
  });

  // The tunnel mounts a badge in the DOM's commit, after this one, so each
  // badge is placed as it mounts rather than waiting for the next frame.
  const pin: Pin = (anchor, hold) => (element) => {
    if (element === null) {
      return;
    }
    const badge = { anchor, hold };
    pinned.current.set(element, badge);
    const { camera, size } = getThree();
    place(element, badge, camera, size);
    return () => {
      pinned.current.delete(element);
    };
  };

  if (view === null) {
    return null;
  }
  const anchors = handAnchors(view);
  const areas = cardAreas(view);
  const rows = handRows(view);
  const tags = rows.flatMap(
    ({ key }) => anchors.get(amountAnchorKey(key)) ?? [],
  );
  const dealerAnchor = anchors.get("dealer");
  const dealerFaceUp = faceUp(dealerCards ?? []);
  const dealerIsNatural =
    dealerFaceUp.length === dealerCards?.length &&
    isTwoCardTwentyOne(dealerFaceUp);
  const dealerTotal = totalLabel(dealerCards ?? [], dealerIsNatural);

  return (
    <ui.In>
      {/* Behind the bars, which share the HUD layer, and over the canvas.
          Clipped, not hidden, which would scroll to a Sit button that takes
          focus off the screen and shift every badge. */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-clip">
        {/* First, so they never cover a total, an amount or a Sit button. */}
        {SEAT_NUMBERS.map((seat) => {
          const name = seatNames.get(seat);
          const anchor = anchors.get(nameAnchorKey(seat));
          return (
            name !== undefined &&
            anchor && (
              <NamePlate
                key={seat}
                seat={seat}
                name={name}
                anchor={anchor}
                pin={pin}
                isYours={yourSeats.some((yours) => yours.seat === seat)}
                areas={areas}
                tags={tags}
              />
            )
          );
        })}
        {dealerAnchor && dealerTotal !== "" && (
          <Badge anchor={dealerAnchor} pin={pin} owner="dealer">
            {dealerTotal}
          </Badge>
        )}
        {rows.map((row) => {
          const badgeAnchor = anchors.get(handAnchorKey(row.key));
          const amountAnchor = anchors.get(amountAnchorKey(row.key));
          const isYours = !row.departed && yourHandSeats.includes(row.seat);
          return (
            <Fragment key={row.key}>
              {badgeAnchor && (
                <HandBadge
                  row={row}
                  anchor={badgeAnchor}
                  pin={pin}
                  isYours={isYours}
                />
              )}
              {amountAnchor && (
                <AmountTag
                  row={row}
                  anchor={amountAnchor}
                  pin={pin}
                  isYours={isYours}
                />
              )}
            </Fragment>
          );
        })}
        {/* The players face the dealer, so seat 7 is on the left. */}
        {openSeats.toReversed().map((seat) => {
          const anchor = anchors.get(sitAnchorKey(seat));
          return (
            anchor && (
              <SitButton
                key={seat}
                seat={seat}
                anchor={anchor}
                pin={pin}
                isUnderTag={rows.some((row) => row.seat === seat)}
              />
            )
          );
        })}
      </div>
    </ui.In>
  );
}
