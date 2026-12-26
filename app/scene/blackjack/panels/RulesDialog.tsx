import { useAtom, useAtomValue } from "jotai";

import type { TableRules } from "@aceface/engine/blackjack";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { rulesSummary } from "@/scene/blackjack/panels/rulesText";
import { SHORTCUTS } from "@/scene/blackjack/bar/shortcuts";
import { statsSummary } from "@/scene/blackjack/panels/statsText";
import { FACT_HEADING, FactList } from "@/scene/common/panels/FactList";
import { ShortcutList } from "@/scene/common/panels/ShortcutList";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import {
  seatStatsAtom,
  strategyStatsAtom,
  tableRulesAtom,
  tableStatsAtom,
  yourSeatAtom,
} from "@/state/blackjackAtoms";
import { RULES_TABS, rulesDialogAtom } from "@/state/rulesDialogAtom";

const TAB_PANEL = "-mr-3 min-h-0 overflow-y-auto pr-3";

function StatsList() {
  const isSeated = typeof useAtomValue(yourSeatAtom) === "number";
  const seatStats = useAtomValue(seatStatsAtom);
  const strategyStats = useAtomValue(strategyStatsAtom);
  const tableStats = useAtomValue(tableStatsAtom);
  return (
    <FactList
      groups={statsSummary(isSeated, seatStats, strategyStats, tableStats)}
    />
  );
}

function AboutText() {
  return (
    <div className="bar:grid-cols-2 grid gap-x-12 gap-y-5">
      <section>
        <h3 className={FACT_HEADING}>Fair play</h3>
        <p>
          The server shuffles and deals. No player’s device is ever sent the
          order of the shoe, and none is sent the dealer’s hidden card while any
          player still has a decision to make. Bets, balances and results never
          affect the shuffle.
        </p>
      </section>
      <section>
        <h3 className={FACT_HEADING}>How we shuffle</h3>
        <p>
          A Fisher-Yates shuffle, picking with a cryptographic random number
          generator. Every order of the shoe is equally likely.
        </p>
      </section>
    </div>
  );
}

export function RulesTabs({ rules }: { rules: TableRules }) {
  const [tab, setTab] = useAtom(rulesDialogAtom);
  return (
    <Tabs
      value={tab ?? "rules"}
      onValueChange={(value) =>
        setTab(RULES_TABS.find((each) => each === value) ?? "rules")
      }
      className="flex min-h-0 flex-col"
    >
      <TabsList className="mr-12 shrink-0">
        <TabsTrigger value="rules">Rules</TabsTrigger>
        <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
        <TabsTrigger value="stats">Stats</TabsTrigger>
        <TabsTrigger value="about">About</TabsTrigger>
      </TabsList>
      <TabsContent value="rules" className={TAB_PANEL}>
        <FactList groups={rulesSummary(rules)} />
      </TabsContent>
      <TabsContent value="shortcuts" className={TAB_PANEL}>
        <ShortcutList shortcuts={SHORTCUTS} />
      </TabsContent>
      <TabsContent value="stats" className={TAB_PANEL}>
        <StatsList />
      </TabsContent>
      <TabsContent value="about" className={TAB_PANEL}>
        <AboutText />
      </TabsContent>
    </Tabs>
  );
}

/** The table's rules, keys, stats and an about text, opened from the table's menu or by a key. */
export default function RulesDialog() {
  const rules = useAtomValue(tableRulesAtom);
  const [tab, setTab] = useAtom(rulesDialogAtom);
  const openerFocus = useOpenerFocus(tab !== null);
  if (!rules) {
    return null;
  }
  return (
    <Dialog
      open={tab !== null}
      onOpenChange={(open) => setTab(open ? "rules" : null)}
    >
      <DialogContent aria-describedby={undefined} {...openerFocus}>
        <DialogTitle className="sr-only">
          Table rules, shortcuts, stats and about
        </DialogTitle>
        <RulesTabs rules={rules} />
      </DialogContent>
    </Dialog>
  );
}
