import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import type { BarState } from "@/scene/blackjack/bar/barState";
import { chipWindow } from "@/scene/blackjack/bar/chipWindow";
import { sideActions } from "@/scene/blackjack/bar/sideActions";
import type { SideHandlers } from "@/scene/blackjack/bar/sideActions";

const SEAT = 3;
const VIEW = publicView(viewFor(seatedTable([SEAT]), [SEAT]));

const HANDLERS: SideHandlers = {
  playAsGuest: () => {},
  declareBankruptcy: () => {},
  surrender: () => {},
  clearBet: () => {},
};
const CONTEXT = {
  canSend: true,
  isTrying: false,
  hasChips: false,
  isSurrenderBest: false,
  handlers: HANDLERS,
};

const SIGNED_OUT: BarState = {
  kind: "stopped",
  stopped: "signedOut",
};
const BROKE: BarState = { kind: "broke", bankruptcy: "open" };
const BUILDING_BET: BarState = {
  kind: "buildingBet",
  view: VIEW,
  seat: SEAT,
  chipRow: chipWindow(VIEW.rules, 100_000, null, true),
  isSittingOut: false,
};
const PLAYING: BarState = {
  kind: "playing",
  view: VIEW,
  seat: SEAT,
  isYourTurn: true,
  canSurrender: true,
};

describe("sideActions", () => {
  it("let a signed-out player in as a guest", () => {
    expect(sideActions(SIGNED_OUT, CONTEXT)).toEqual([
      {
        label: "Play as a guest",
        disabled: false,
        onClick: HANDLERS.playAsGuest,
      },
    ]);
  });

  it("turn the guest off while the connection tries again", () => {
    expect(
      sideActions(SIGNED_OUT, { ...CONTEXT, isTrying: true }),
    ).toMatchObject([{ label: "Play as a guest", disabled: true }]);
  });

  it("are bankruptcy while it's yours to declare", () => {
    expect(sideActions(BROKE, CONTEXT)).toEqual([
      {
        label: "Bankruptcy",
        disabled: false,
        onClick: HANDLERS.declareBankruptcy,
      },
    ]);
  });

  it("turn bankruptcy off while the table can't hear you", () => {
    expect(sideActions(BROKE, { ...CONTEXT, canSend: false })).toMatchObject([
      { label: "Bankruptcy", disabled: true },
    ]);
  });

  it("clear the bet's chips", () => {
    expect(
      sideActions(BUILDING_BET, { ...CONTEXT, hasChips: true }),
    ).toMatchObject([
      { label: "Clear", disabled: false, onClick: HANDLERS.clearBet },
    ]);
  });

  it("surrender while it's legal", () => {
    expect(sideActions(PLAYING, CONTEXT)).toEqual([
      {
        label: "Surrender",
        letter: "R",
        disabled: false,
        isBest: false,
        onClick: HANDLERS.surrender,
      },
    ]);
  });

  it("mark surrender when it's the best play", () => {
    expect(
      sideActions(PLAYING, { ...CONTEXT, isSurrenderBest: true }),
    ).toMatchObject([{ label: "Surrender", isBest: true }]);
  });

  it("turn surrender off while the table can't hear you", () => {
    expect(sideActions(PLAYING, { ...CONTEXT, canSend: false })).toMatchObject([
      { label: "Surrender", disabled: true },
    ]);
  });

  it.each<[string, BarState]>([
    ["after another stop", { kind: "stopped", stopped: "openedElsewhere" }],
    [
      "when the table has all its viewers",
      { kind: "stopped", stopped: "tableFull" },
    ],
    [
      "with no seat",
      { kind: "noSeat", hasEmptySeat: true, isLastHandOut: false },
    ],
    [
      "with your money elsewhere",
      { kind: "moneyElsewhere", tableId: "ABC234" },
    ],
    [
      "when you're broke with no bankruptcy to declare",
      { kind: "broke", bankruptcy: "none" },
    ],
    ["with no chips in the bet", BUILDING_BET],
    [
      "once your bet is placed",
      { kind: "betPlaced", view: VIEW, seat: SEAT, betCents: 1000 },
    ],
    [
      "for an offer",
      { kind: "offer", offer: "evenMoney", insuranceCents: null },
    ],
    ["when you can't surrender", { ...PLAYING, canSurrender: false }],
  ])("are none %s", (_, state) => {
    expect(sideActions(state, CONTEXT)).toEqual([]);
  });
});
