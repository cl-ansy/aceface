import { Fragment, useRef } from "react";
import type { ReactNode, RefCallback } from "react";
import { LuPlay } from "react-icons/lu";
import { useAtomValue, useSetAtom } from "jotai";
import { useFrame, useThree } from "@react-three/fiber";
import type { Camera } from "three";

import { isTwoCardTwentyOne, HIDDEN_CARD } from "@aceface/engine/blackjack";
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
import { badgePlacement } from "@/scene/blackjack/badgePlacement";
import { totalLabel } from "@/scene/blackjack/cardText";
import { handRows } from "@/scene/blackjack/handRows";
import { amountTagTone, badgeTone } from "@/scene/blackjack/handTones";
import type { HandRow } from "@/scene/blackjack/handRows";
import {
  amountAnchorKey,
  handAnchorKey,
  handAnchors,
  sitAnchorKey,
} from "@/scene/blackjack/layout";
import type { Anchor } from "@/scene/blackjack/layout";
import { ui } from "@/scene/ui";
import {
  canSendAtom,
  dealerCardsAtom,
  displayedViewAtom,
  openSeatsAtom,
  sitAtom,
  yourSeatsAtom,
} from "@/state/blackjackAtoms";

type CanvasSize = { readonly width: number; readonly height: number };
/** Pins a badge to its anchor: the ref for the badge's element. */
type Pin = (anchor: Anchor) => RefCallback<HTMLDivElement>;

const RESULT_LABELS: Readonly<Record<HandResult, string>> = {
  blackjack: "Blackjack",
  win: "Win",
  push: "Push",
  lose: "Lose",
  bust: "Bust",
  surrender: "Surrendered",
  evenMoney: "Even money",
};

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
  anchor: Anchor,
  camera: Camera,
  size: CanvasSize,
) {
  const placement = badgePlacement(anchor, camera, size);
  if (placement === null) {
    element.style.visibility = "hidden";
    return;
  }
  const { x, y, scale } = placement;
  element.style.visibility = "";
  element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
}

function Badge({
  anchor,
  pin,
  isYours,
  className,
  children,
}: {
  anchor: Anchor;
  pin: Pin;
  isYours?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={pin(anchor)}
      className={cn(
        `rounded-control border-control bg-surface text-text absolute top-0
        left-0 flex items-baseline gap-1.5 px-2.5 py-0.5 text-sm font-semibold
        whitespace-nowrap`,
        isYours && "game-night:border-2 game-night:border-accent text-base",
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
  // The total already says "blackjack" or "bust".
  const resultLabel =
    row.result === null || RESULT_LABELS[row.result].toLowerCase() === total
      ? null
      : RESULT_LABELS[row.result];
  return (
    <Badge
      anchor={anchor}
      pin={pin}
      isYours={isYours}
      className={cn(
        "font-bold",
        badgeTone(row),
        row.isActing &&
          `bg-accent text-accent-text ring-accent ring-offset-surface ring-2
          ring-offset-2`,
      )}
    >
      {row.isActing && (
        <LuPlay aria-label="Playing" className="size-3 self-center" />
      )}
      {resultLabel !== null && (
        <span className="font-semibold">{resultLabel}</span>
      )}
      <span className="capitalize">{total}</span>
    </Badge>
  );
}

/** A hand's bet by its chips, or what it came to once settled, in the result's color. */
function AmountTag({
  row,
  anchor,
  pin,
}: {
  row: HandRow;
  anchor: Anchor;
  pin: Pin;
}) {
  const amount = amountText(row);
  if (amount === null) {
    return null;
  }
  return (
    <div
      ref={pin(anchor)}
      className={cn(
        `absolute top-0 left-0 rounded-full px-2 py-0.5 text-xs font-bold
        whitespace-nowrap`,
        amountTagTone(row),
      )}
    >
      {amount}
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
      className={cn("absolute top-0 left-0", isUnderTag && "pt-18")}
    >
      <Button
        size="sm"
        className="pointer-events-auto"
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
 * to past its chips, for every seat, the dealer's total, and a Sit button in
 * each box you can sit at. Badges are
 * plain DOM in the HUD layer, since drei's Html mounts a React root per
 * badge (see AGENTS.md), and each frame the demand frameloop renders
 * moves them with the camera.
 */
export function HandBadges() {
  const view = useAtomValue(displayedViewAtom);
  const yourSeats = useAtomValue(yourSeatsAtom);
  const openSeats = useAtomValue(openSeatsAtom);
  const dealerCards = useAtomValue(dealerCardsAtom);
  const getThree = useThree((state) => state.get);
  const pinned = useRef(new Map<HTMLElement, Anchor>());

  useFrame(({ camera, size }) => {
    for (const [element, anchor] of pinned.current) {
      place(element, anchor, camera, size);
    }
  });

  // The tunnel mounts a badge in the DOM's commit, after this one, so each
  // badge is placed as it mounts rather than waiting for the next frame.
  const pin: Pin = (anchor) => (element) => {
    if (element === null) {
      return;
    }
    pinned.current.set(element, anchor);
    const { camera, size } = getThree();
    place(element, anchor, camera, size);
    return () => {
      pinned.current.delete(element);
    };
  };

  if (view === null) {
    return null;
  }
  const anchors = handAnchors(view);
  const rows = handRows(view);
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
        {dealerAnchor && dealerTotal !== "" && (
          // As large as your own badge: the dealer's total is the other one
          // you play by, and it sits farthest from your seat.
          <Badge anchor={dealerAnchor} pin={pin} className="text-base">
            <span className="capitalize">{dealerTotal}</span>
          </Badge>
        )}
        {rows.map((row) => {
          const badgeAnchor = anchors.get(handAnchorKey(row.key));
          const amountAnchor = anchors.get(amountAnchorKey(row.key));
          return (
            <Fragment key={row.key}>
              {badgeAnchor && (
                <HandBadge
                  row={row}
                  anchor={badgeAnchor}
                  pin={pin}
                  isYours={
                    !row.departed &&
                    yourSeats.some(({ seat }) => seat === row.seat)
                  }
                />
              )}
              {amountAnchor && (
                <AmountTag row={row} anchor={amountAnchor} pin={pin} />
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
