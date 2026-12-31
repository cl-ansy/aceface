import { Fragment } from "react";
import type { ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { SeatNumber } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { formatCount } from "@/lib/count";
import { formatAmount, formatNet } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  amountAnchorKey,
  boxAnchor,
  cardAreas,
  handAnchorKey,
  handAnchors,
  nameAnchorKey,
  sitAnchorKey,
} from "@/scene/blackjack/badges/anchors";
import type { Anchor } from "@/scene/blackjack/badges/anchors";
import { focusBar } from "@/lib/barFocus";
import type { NameObstacles } from "@/scene/blackjack/badges/badgePlacement";
import { dealerLabel, totalLabel } from "@/scene/blackjack/cardText";
import { handRows } from "@/scene/blackjack/badges/handRows";
import {
  amountTone,
  badgeTone,
  RESULT_LABELS,
  WHOLE_RESULTS,
} from "@/scene/blackjack/badges/handTones";
import type { HandRow } from "@/scene/blackjack/badges/handRows";
import { Plate } from "@/scene/blackjack/badges/Plate";
import { usePinned, usePinRef } from "@/scene/blackjack/badges/usePinned";
import type { Pins } from "@/scene/blackjack/badges/usePinned";
import { ui } from "@/scene/ui";
import { isTableShownAtom } from "@/state/lobbyScene";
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

/** What the hand came to once settled, else its bet. */
function amountText(row: HandRow): string | null {
  if (row.netCents !== null) {
    return formatNet(row.netCents);
  }
  return row.betCents === null ? null : formatAmount(row.betCents);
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
  pins,
  owner,
  className,
  children,
}: {
  anchor: Anchor;
  pins: Pins;
  owner: Owner;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Plate
      pins={pins}
      anchor={anchor}
      className={cn(
        "bg-surface flex items-baseline gap-1.5",
        BADGE_SIZES[owner],
        className,
      )}
    >
      {children}
    </Plate>
  );
}

function HandBadge({
  row,
  anchor,
  pins,
  isYours,
}: {
  row: HandRow;
  anchor: Anchor;
  pins: Pins;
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
      pins={pins}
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
  pins,
  isYours,
}: {
  row: HandRow;
  anchor: Anchor;
  pins: Pins;
  isYours: boolean;
}) {
  const amount = amountText(row);
  if (amount === null) {
    return null;
  }
  return (
    <Plate
      pins={pins}
      anchor={anchor}
      className={cn(
        isYours ? "text-amount" : "text-amount-other",
        amountTone(row),
      )}
    >
      {amount}
    </Plate>
  );
}

/** Who's in a taken seat and how many rounds they've played, on the near edge of their purse, or held on screen when the purse isn't. */
function NamePlate({
  seat,
  name,
  rounds,
  anchor,
  pins,
  isYours,
  obstacles,
}: {
  seat: SeatNumber;
  name: string;
  rounds: number | undefined;
  anchor: Anchor;
  pins: Pins;
  isYours: boolean;
  obstacles: NameObstacles;
}) {
  return (
    <Plate
      pins={pins}
      anchor={anchor}
      hold={{ isYours, box: boxAnchor(seat), obstacles }}
      className="bg-surface text-amount-other text-text"
    >
      <span className="sr-only">{isYours ? "Your seat" : `Seat ${seat}`} </span>
      {name}
      {rounds !== undefined && (
        <span className="text-spot text-text-muted block">
          {` ${formatCount(rounds)} ${rounds === 1 ? "round" : "rounds"}`}
        </span>
      )}
    </Plate>
  );
}

/** Sits you down in an empty box, from under the last hand's amount tag while one lies there. */
function SitButton({
  seat,
  anchor,
  pins,
  isUnderTag,
}: {
  seat: SeatNumber;
  anchor: Anchor;
  pins: Pins;
  isUnderTag: boolean;
}) {
  const sit = useSetAtom(sitAtom);
  const canSend = useAtomValue(canSendAtom);
  const ref = usePinRef(pins, anchor);
  return (
    <div
      ref={ref}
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
 * app/scene/AGENTS.md), and `usePinned` moves them with the camera on each
 * frame the demand frameloop renders.
 */
export function HandBadges() {
  const view = useAtomValue(displayedViewAtom);
  const yourHandSeats = useAtomValue(yourHandSeatsAtom);
  const openSeats = useAtomValue(openSeatsAtom);
  const seatNames = useAtomValue(seatNamesAtom);
  const yourSeats = useAtomValue(yourSeatsAtom);
  const dealerCards = useAtomValue(dealerCardsAtom);
  const isTableShown = useAtomValue(isTableShownAtom);
  const pins = usePinned();

  if (view === null) {
    return null;
  }
  const anchors = handAnchors(view);
  const rows = handRows(view);
  const obstacles: NameObstacles = {
    cardAreas: cardAreas(view),
    tags: rows.flatMap(({ key }) => anchors.get(amountAnchorKey(key)) ?? []),
  };
  const dealerAnchor = anchors.get("dealer");
  const dealerTotal = dealerLabel(dealerCards ?? []);

  return (
    <ui.In>
      {/* Behind the bars, which share the HUD layer, and over the canvas.
          Clipped, not hidden, which would scroll to a Sit button that takes
          focus off the screen and shift every badge. */}
      <div
        className={cn(
          "pointer-events-none fixed inset-0 -z-10 overflow-clip",
          !isTableShown && "invisible",
        )}
      >
        {/* First, so they never cover a total, an amount or a Sit button. */}
        {SEAT_NUMBERS.map((seat) => {
          const player = seatNames.get(seat);
          const anchor = anchors.get(nameAnchorKey(seat));
          return (
            player !== undefined &&
            anchor && (
              <NamePlate
                key={seat}
                seat={seat}
                name={player.name}
                rounds={player.rounds}
                anchor={anchor}
                pins={pins}
                isYours={yourSeats.some((yours) => yours.seat === seat)}
                obstacles={obstacles}
              />
            )
          );
        })}
        {dealerAnchor && dealerTotal !== "" && (
          <Badge anchor={dealerAnchor} pins={pins} owner="dealer">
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
                  pins={pins}
                  isYours={isYours}
                />
              )}
              {amountAnchor && (
                <AmountTag
                  row={row}
                  anchor={amountAnchor}
                  pins={pins}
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
                pins={pins}
                isUnderTag={rows.some((row) => row.seat === seat)}
              />
            )
          );
        })}
      </div>
    </ui.In>
  );
}
