// @vitest-environment happy-dom
import type { ComponentType } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it } from "vitest";

import type { Wallet } from "@/connection/TableConnection";
import TableCorner from "@/scene/blackjack/panels/TableCorner";
import { RouletteCorner } from "@/scene/roulette/hud/RouletteCorner";
import { accountAtom } from "@/state/accountAtoms";
import { statsDialogAtom } from "@/state/statsDialogAtom";
import { EMPTY_WALLET } from "@/state/testing/wallet";
import { walletAtom } from "@/state/wallet";

afterEach(cleanup);

function shown(Corner: ComponentType) {
  render(
    <Provider store={createStore()}>
      <Corner />
    </Provider>,
  );
  return {
    user: userEvent.setup(),
    button: screen.getByRole("button", { name: "Stats" }),
  };
}

describe.each([
  ["blackjack", TableCorner],
  ["roulette", RouletteCorner],
])("the Stats button at %s", (_, Corner) => {
  it("opens your stats", async () => {
    const { user, button } = shown(Corner);

    await user.click(button);

    expect(await screen.findByRole("dialog", { name: "Stats" })).toBeDefined();
  });

  it("has focus again once they close", async () => {
    const { user, button } = shown(Corner);
    await user.click(button);
    await screen.findByRole("dialog");

    await user.keyboard("{Escape}");

    await expect.poll(() => document.activeElement).toBe(button);
  });
});

// Every amount differs, so a row showing the wrong one fails.
const WALLET: Wallet = {
  ...EMPTY_WALLET,
  balanceCents: 900_000,
  debtCents: 100_000,
  netWorthCents: 812_550,
  peakNetWorthCents: 1_250_000,
  gameStats: {
    rounds: 1234,
    wageredCents: 5_000_000,
    netCents: 712_550,
    wins: 600,
    losses: 500,
    pushes: 134,
    biggestWinCents: 300_000,
  },
};

const GUEST_LINE =
  "Your all-time stats are only in this browser. Create an account to keep them.";

/** The open sheet of a player with this wallet and email. No email is a guest's, and undefined is a table with no accounts. */
function openSheet(
  Corner: ComponentType,
  wallet: Wallet | null,
  email?: string | null,
): HTMLElement {
  const store = createStore();
  store.set(walletAtom, wallet);
  if (email !== undefined) {
    store.set(accountAtom, {
      id: "player-1",
      email,
      name: "Guest 4821",
      canPickName: false,
    });
  }
  store.set(statsDialogAtom, true);
  render(
    <Provider store={store}>
      <Corner />
    </Provider>,
  );
  return screen.getByRole("dialog", { name: "Stats" });
}

describe.each([
  {
    game: "blackjack",
    Corner: TableCorner,
    rounds: "Blackjack rounds",
    net: "Blackjack net",
    biggestWin: "Biggest blackjack win",
  },
  {
    game: "roulette",
    Corner: RouletteCorner,
    rounds: "Roulette spins",
    net: "Roulette net",
    biggestWin: "Biggest roulette win",
  },
])("the All time stats at $game", ({ Corner, rounds, net, biggestWin }) => {
  it("have your net worth and all your rounds of the game", () => {
    const sheet = openSheet(Corner, WALLET);

    const [first] = within(sheet).getAllByRole("heading", { level: 3 });
    const texts = [
      ...(first?.parentElement?.querySelectorAll("h3, dt, dd") ?? []),
    ].map(({ textContent }) => textContent);
    expect(texts).toEqual([
      "All time",
      "Net worth",
      "8,125.50 credits",
      "Peak",
      "12,500 credits",
      rounds,
      "1,234",
      net,
      "+7,125.50 credits",
      biggestWin,
      "3,000 credits",
    ]);
  });

  it("aren't there until the wallet is known", () => {
    const sheet = openSheet(Corner, null);

    expect(within(sheet).queryByText("All time")).toBeNull();
  });

  it("tell a guest how to keep them", () => {
    const sheet = openSheet(Corner, WALLET, null);

    expect(within(sheet).getByText(GUEST_LINE)).toBeDefined();
  });

  it.each([
    ["a saved player", "ada@example.com"],
    ["a table with no accounts", undefined],
  ])("say nothing of the browser to %s", (_, email) => {
    const sheet = openSheet(Corner, WALLET, email);

    expect(within(sheet).queryByText(GUEST_LINE)).toBeNull();
  });
});
