import type { TableIntent, TableView } from "@game/protocol";

import type {
  TableConnection,
  TableListener,
} from "@/connection/TableConnection";

const LOCAL_SEAT = 3;
const HIT_CARD = "S3";

export const INITIAL_VIEW: TableView = {
  type: "blackjack",
  rules: {
    deckCount: 6,
    penetration: 0.65,
  },
  shoe: {
    shoeUid: "",
    remaining: 20,
  },
  round: {
    roundUid: "",
    status: "new",
    turn: 1,
  },
  players: {
    1: { hand: {} },
    2: { hand: {} },
    3: {
      userUid: "asdf",
      handUid: "",
      displayName: "Wowza",
      hand: {
        0: "HA",
        1: "HQ",
      },
    },
    4: { hand: {} },
    5: { hand: {} },
  },
  dealer: {
    handUid: "",
    hand: ["0", "SK"],
  },
};

function applyHit(view: TableView): TableView {
  const player = view.players[LOCAL_SEAT];
  if (!player) {
    return view;
  }

  return {
    ...view,
    players: {
      ...view.players,
      [LOCAL_SEAT]: {
        ...player,
        hand: {
          ...player.hand,
          [Object.keys(player.hand).length]: HIT_CARD,
        },
      },
    },
  };
}

function applyIntent(view: TableView, intent: TableIntent): TableView {
  switch (intent.type) {
    case "hit":
      return applyHit(view);
    case "stand":
      return view;
  }
}

export function createLocalTable(
  initialView: TableView = INITIAL_VIEW,
): TableConnection {
  let view = initialView;
  let isClosed = false;
  const listeners = new Set<TableListener>();

  return {
    send(intent) {
      queueMicrotask(() => {
        if (isClosed) {
          return;
        }
        const nextView = applyIntent(view, intent);
        if (nextView === view) {
          return;
        }
        view = nextView;
        for (const listener of listeners) {
          listener({ kind: "update", view, events: [] });
        }
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      queueMicrotask(() => {
        if (listeners.has(listener)) {
          listener({ kind: "snapshot", view });
        }
      });
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      isClosed = true;
      listeners.clear();
    },
  };
}
