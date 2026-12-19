import { Fragment, useRef } from "react";
import type { ReactNode, RefCallback } from "react";
import { LuPlay } from "react-icons/lu";
import { useAtomValue } from "jotai";
import { useFrame, useThree } from "@react-three/fiber";
import type { Camera } from "three";

import { isTwoCardTwentyOne } from "@game/blackjack/hand";
import type { HandResult } from "@game/blackjack/state";
import { HIDDEN_CARD } from "@game/blackjack/view";
import type { ClientCard } from "@game/blackjack/view";
import type { CardName } from "@game/cards";

import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { badgePlacement } from "@/scene/blackjack/badgePlacement";
import { totalLabel } from "@/scene/blackjack/cardText";
import { handRows } from "@/scene/blackjack/handRows";
import type { HandRow } from "@/scene/blackjack/handRows";
import {
  amountAnchorKey,
  handAnchorKey,
  handAnchors,
} from "@/scene/blackjack/layout";
import type { Anchor } from "@/scene/blackjack/layout";
import { ui } from "@/scene/ui";
import {
  dealerCardsAtom,
  displayedViewAtom,
  youAtom,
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

const RESULT_TONES: Readonly<Record<HandResult, string>> = {
  blackjack: "bg-positive text-positive-text",
  win: "bg-positive text-positive-text",
  evenMoney: "bg-positive text-positive-text",
  push: "",
  lose: "bg-negative text-negative-text",
  bust: "bg-negative text-negative-text",
  surrender: "bg-negative text-negative-text",
};

function faceUp(cards: ReadonlyArray<ClientCard>): ReadonlyArray<CardName> {
  return cards.filter((card): card is CardName => card !== HIDDEN_CARD);
}

function signed(cents: number): string {
  return cents > 0 ? `+${formatAmount(cents)}` : formatAmount(cents);
}

/** What the hand came to once settled, else its bet. */
function amountText(row: HandRow): string | null {
  if (row.netCents !== null) {
    return signed(row.netCents);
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
  // Once the hand settles its amount tag takes the result's color.
  const decided = row.result !== null && row.netCents === null;
  return (
    <Badge
      anchor={anchor}
      pin={pin}
      isYours={isYours}
      className={cn(
        "font-bold",
        row.result !== null && decided && RESULT_TONES[row.result],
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
  const settledTone =
    row.result === null ? "" : RESULT_TONES[row.result] || "bg-surface";
  return (
    <div
      ref={pin(anchor)}
      className={cn(
        `absolute top-0 left-0 rounded-full px-2 py-0.5 text-xs font-bold
        whitespace-nowrap`,
        row.netCents === null
          ? "bg-black/60 text-white"
          : cn(settledTone, "text-text"),
      )}
    >
      {amount}
    </div>
  );
}

/**
 * Each hand's total and result over its cards, and its bet or what it came
 * to past its chips, for every seat, and the dealer's total. Badges are plain DOM in the HUD layer, since drei's Html mounts a
 * React root per badge (see AGENTS.md), and each frame the demand frameloop
 * renders moves them with the camera.
 */
export function HandBadges() {
  const view = useAtomValue(displayedViewAtom);
  const you = useAtomValue(youAtom);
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
  const dealerAnchor = anchors.get("dealer");
  const dealerFaceUp = faceUp(dealerCards ?? []);
  const dealerIsNatural =
    dealerFaceUp.length === dealerCards?.length &&
    isTwoCardTwentyOne(dealerFaceUp);
  const dealerTotal = totalLabel(dealerCards ?? [], dealerIsNatural);

  return (
    <ui.In>
      {/* Behind the bars, which share the HUD layer, and over the canvas. */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        {dealerAnchor && dealerTotal !== "" && (
          <Badge anchor={dealerAnchor} pin={pin}>
            <span className="capitalize">{dealerTotal}</span>
          </Badge>
        )}
        {handRows(view).map((row) => {
          const badgeAnchor = anchors.get(handAnchorKey(row.key));
          const amountAnchor = anchors.get(amountAnchorKey(row.key));
          return (
            <Fragment key={row.key}>
              {badgeAnchor && (
                <HandBadge
                  row={row}
                  anchor={badgeAnchor}
                  pin={pin}
                  isYours={row.seat === you?.seat && !row.departed}
                />
              )}
              {amountAnchor && (
                <AmountTag row={row} anchor={amountAnchor} pin={pin} />
              )}
            </Fragment>
          );
        })}
      </div>
    </ui.In>
  );
}
