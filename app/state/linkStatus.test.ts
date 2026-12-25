import { describe, expect, it } from "vitest";

import {
  canBetAtom,
  canTakeMarkerAtom,
  legalActionsAtom,
  offeredActionsAtom,
  LINK_NOTICE_DELAY_MS,
  reconnectAtom,
  rejectionAtom,
  sendIntentAtom,
  linkNoticeAtom,
  sitAtom,
  stoppedStatusAtom,
} from "@/state/blackjackAtoms";
import {
  BET_CENTS,
  fakeClock,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

fakeClock();

describe("while the link is down", () => {
  it("lets no bet out", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });

    status("reconnecting");

    expect(store.get(canBetAtom)).toBe(false);
  });

  it("lets no action out", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });

    status("reconnecting");

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("sends no action set directly", () => {
    const { store, connection, status } = sharedTable({ seats: [YOU, 5] });
    status("reconnecting");

    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    expect(connection.send).not.toHaveBeenCalled();
  });

  it("asks for no seat", () => {
    const { store, connection, status } = sharedTable({
      seats: [1],
      you: null,
    });
    status("reconnecting");

    store.set(sitAtom, 5);

    expect(connection.sit).not.toHaveBeenCalled();
  });

  it("keeps what's offered in place", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });
    const before = store.get(offeredActionsAtom);

    status("reconnecting");

    expect(store.get(offeredActionsAtom)).toEqual(before);
  });

  it("lets no marker out", () => {
    const { store, status } = sharedTable({ seats: [YOU], balanceCents: 0 });

    status("reconnecting");

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });

  it("lets you act again once it's back", () => {
    const { store, status, snapshot } = sharedTable({ seats: [YOU, 5] });
    status("reconnecting");
    snapshot();

    status("online");

    expect(store.get(canBetAtom)).toBe(true);
  });
});

describe("linkNoticeAtom", () => {
  it("stays off for a drop that's over in a moment", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(LINK_NOTICE_DELAY_MS - 1);
    status("online");

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBeNull();
  });

  it("comes on once the link has been down a while", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBe("reconnecting");
  });

  it("counts from the drop when each try is reported", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(LINK_NOTICE_DELAY_MS - 1);
    status("reconnecting");

    wait(1);

    expect(store.get(linkNoticeAtom)).toBe("reconnecting");
  });

  it("goes off once the link is back", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(LINK_NOTICE_DELAY_MS);

    status("online");

    expect(store.get(linkNoticeAtom)).toBeNull();
  });

  it("stays off after the connection is unbound", () => {
    const { store, status, unbind, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    unbind();

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBeNull();
  });

  it("comes on when the first link takes a while", () => {
    const { store, status, wait } = sharedTable({ seats: [], you: null });
    status("connecting");

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBe("connecting");
  });

  it("stays off while you try again after a stop", () => {
    const { store, status, wait } = sharedTable({ seats: [], you: null });
    status("tableFull");
    status("connecting");

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBeNull();
  });
});

describe("stoppedStatusAtom", () => {
  it("holds why while you try again", () => {
    const { store, status } = sharedTable({ seats: [], you: null });
    status("tableFull");

    status("connecting");

    expect(store.get(stoppedStatusAtom)).toBe("tableFull");
  });

  it("clears once you're online", () => {
    const { store, status } = sharedTable({ seats: [], you: null });
    status("tableFull");

    status("online");

    expect(store.get(stoppedStatusAtom)).toBeNull();
  });

  it("takes the last refusal down", () => {
    const { store, refuse, status } = sharedTable({ seats: [YOU] });
    refuse();

    status("openedElsewhere");

    expect(store.get(rejectionAtom)).toBeNull();
  });
});

describe("reconnectAtom", () => {
  it("asks the connection to try again", () => {
    const { store, connection } = sharedTable({ seats: [], you: null });

    store.set(reconnectAtom);

    expect(connection.reconnect).toHaveBeenCalled();
  });
});
