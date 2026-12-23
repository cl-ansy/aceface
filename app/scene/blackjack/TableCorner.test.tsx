import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MARKER_CENTS, publicView, viewFor } from "@aceface/engine/blackjack";
import type { TableView } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import type { Account } from "@/session/account";
import { accountAtom } from "@/state/accountAtoms";
import type { Wallet } from "@/connection/TableConnection";
import TableCorner from "@/scene/blackjack/TableCorner";
import {
  displayedViewAtom,
  linkNoticeAtom,
  tableViewAtom,
  walletAtom,
} from "@/state/blackjackAtoms";
import type { LinkNotice } from "@/state/blackjackAtoms";

const SEAT = 3;
const SEATED_VIEW = viewFor(seatedTable([SEAT]), [SEAT]);
const UNSEATED_VIEW = viewFor(seatedTable([]), []);
const GUEST: Account = { id: "guest-1", email: null };
const EMPTY_WALLET: Wallet = {
  balanceCents: 0,
  debtCents: 0,
  isBankruptToday: false,
};

/** The corner for this view and wallet, the scene caught up with the table. */
function corner(
  view: TableView | null,
  wallet: Wallet | null,
  {
    linkNotice = null,
    account = null,
  }: { linkNotice?: LinkNotice | null; account?: Account | null } = {},
): string {
  const store = createStore();
  store.set(linkNoticeAtom, linkNotice);
  store.set(accountAtom, account);
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, view && publicView(view));
  store.set(walletAtom, wallet);
  return renderToStaticMarkup(
    <Provider store={store}>
      <TableCorner />
    </Provider>,
  );
}

describe("TableCorner", () => {
  it("shows the balance while you're seated", () => {
    expect(corner(SEATED_VIEW, EMPTY_WALLET)).toContain("Balance");
  });

  it("shows the wallet's balance while you're not seated", () => {
    expect(
      corner(UNSEATED_VIEW, { ...EMPTY_WALLET, balanceCents: MARKER_CENTS }),
    ).toContain("1,000");
  });

  it("names the currency beside the balance for a screen reader", () => {
    expect(corner(SEATED_VIEW, EMPTY_WALLET)).toMatch(
      /1,000<\/span><span class="sr-only">credits</,
    );
  });

  it("hides the debt while you owe nothing", () => {
    expect(corner(SEATED_VIEW, EMPTY_WALLET)).not.toContain("Debt");
  });

  it("shows no panel with no balance or debt to show", () => {
    expect(corner(null, null)).not.toContain("rounded-panel");
  });

  it("keeps an empty live region while the link is up", () => {
    expect(corner(null, null)).toMatch(/<div role="status"[^>]*><\/div>/);
  });

  it("says it's reconnecting once the link has been down a while", () => {
    expect(
      corner(SEATED_VIEW, EMPTY_WALLET, { linkNotice: "reconnecting" }),
    ).toMatch(/<div role="status"[^>]*>Reconnecting<\/div>/);
  });

  it("leaves the first connection to the middle of the screen", () => {
    expect(corner(null, null, { linkNotice: "connecting" })).toBe(
      corner(null, null),
    );
  });

  it.each([
    ["a guest", GUEST],
    ["a saved player", { id: "player-1", email: "ada@example.com" }],
  ])("has a button for the account of %s", (_name, account) => {
    expect(corner(SEATED_VIEW, EMPTY_WALLET, { account })).toMatch(
      /<button[^>]*aria-label="Account"/,
    );
  });

  it("has it before there's a balance to show", () => {
    expect(corner(null, null, { account: GUEST })).toContain(
      'aria-label="Account"',
    );
  });

  it("shows no panel beside it before there's a balance to show", () => {
    expect(corner(null, null, { account: GUEST })).not.toContain(
      "rounded-panel",
    );
  });

  it("has none at a table with no accounts", () => {
    expect(corner(SEATED_VIEW, EMPTY_WALLET)).not.toContain("Account");
  });

  it("shows the debt once you owe a marker", () => {
    expect(
      corner(SEATED_VIEW, { ...EMPTY_WALLET, debtCents: MARKER_CENTS }),
    ).toContain("Debt");
  });
});
