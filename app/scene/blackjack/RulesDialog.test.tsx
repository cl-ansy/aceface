import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import RulesDialog, { RulesTabs } from "@/scene/blackjack/RulesDialog";
import { rulesPlacard } from "@/scene/blackjack/rulesText";
import { tableViewAtom } from "@/state/blackjackAtoms";
import { RULES_TABS, rulesDialogAtom } from "@/state/rulesDialogAtom";

const SEAT = 3;

it("names the dialog's trigger by the table rules and the dealer rule", () => {
  const view = viewFor(seatedTable([SEAT]), [SEAT]);
  const store = createStore();
  store.set(tableViewAtom, view);

  const markup = renderToStaticMarkup(
    <Provider store={store}>
      <RulesDialog />
    </Provider>,
  );
  const triggerText = /<button[^>]*aria-haspopup="dialog"[^>]*>(.*?)<\/button>/s
    .exec(markup)?.[1]
    ?.replaceAll(/<[^>]+>/g, "");

  expect(triggerText).toContain(
    `Table rules: ${rulesPlacard(view.rules).dealer}`,
  );
});

it.each(RULES_TABS)("shows the %s tab's text when it's open", (tab) => {
  const { rules } = viewFor(seatedTable([SEAT]), [SEAT]);
  const store = createStore();
  store.set(rulesDialogAtom, tab);

  const markup = renderToStaticMarkup(
    <Provider store={store}>
      <RulesTabs rules={rules} />
    </Provider>,
  );
  const openPanel = new RegExp(
    `<div[^>]*role="tabpanel"[^>]*-content-${tab}"[^>]*>(.*?)</div>`,
    "s",
  ).exec(markup)?.[1];

  expect(openPanel).toMatch(/>[^<]+</);
});
