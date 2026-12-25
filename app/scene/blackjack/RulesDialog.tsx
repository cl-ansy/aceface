import { useRef } from "react";
import { useAtom, useAtomValue } from "jotai";

import type { TableRules } from "@aceface/engine/blackjack";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { focusBar } from "@/scene/blackjack/barFocus";
import { rulesSummary } from "@/scene/blackjack/rulesText";
import { SHORTCUTS } from "@/scene/blackjack/shortcuts";
import { statsSummary } from "@/scene/blackjack/statsText";
import type { FactGroup } from "@/scene/blackjack/statsText";
import {
  seatStatsAtom,
  strategyStatsAtom,
  tableStatsAtom,
  tableViewAtom,
  yourSeatAtom,
} from "@/state/blackjackAtoms";
import { RULES_TABS, rulesDialogAtom } from "@/state/rulesDialogAtom";

const TAB_PANEL = "-mr-3 min-h-0 overflow-y-auto pr-3";
const HEADING = "caps text-heading text-accent mb-1.5";

function FactList({ groups }: { groups: ReadonlyArray<FactGroup> }) {
  return (
    <div className="bar:columns-2 gap-12">
      {groups.map((group) => (
        <section key={group.title} className="break-inside-avoid not-last:mb-5">
          <h3 className={HEADING}>{group.title}</h3>
          <dl
            className="bar:grid-cols-[10.5rem_minmax(0,1fr)] grid
              grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-1"
          >
            {group.rows.map((row) => (
              <div key={row.label} className="contents">
                <dt className="text-text-muted">{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

function ShortcutList() {
  return (
    <dl className="bar:columns-2 gap-12">
      {SHORTCUTS.map(({ key, label }) => (
        <div
          key={key}
          className="flex break-inside-avoid items-center gap-4 pb-2"
        >
          <dt>
            <kbd
              className="caps text-key-hint bg-line flex size-7 items-center
                justify-center"
            >
              {key}
            </kbd>
          </dt>
          <dd>{label}</dd>
        </div>
      ))}
    </dl>
  );
}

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
        <h3 className={HEADING}>Fair play</h3>
        <p>
          The server shuffles and deals. No player’s device is ever sent the
          order of the shoe, and none is sent the dealer’s hidden card until the
          dealer’s turn or a dealer blackjack. Bets, balances and results never
          affect the shuffle.
        </p>
      </section>
      <section>
        <h3 className={HEADING}>How we shuffle</h3>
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
        <ShortcutList />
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
  const rules = useAtomValue(tableViewAtom)?.rules;
  const [tab, setTab] = useAtom(rulesDialogAtom);
  const openerRef = useRef<HTMLElement | null>(null);
  if (!rules) {
    return null;
  }
  return (
    <Dialog
      open={tab !== null}
      onOpenChange={(open) => setTab(open ? "rules" : null)}
    >
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          openerRef.current = document.querySelector<HTMLElement>(":focus");
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const opener = openerRef.current;
          opener?.focus();
          // Gone when it was a chip whose bet has landed since.
          if (opener === null || document.activeElement !== opener) {
            focusBar();
          }
        }}
      >
        <DialogTitle className="sr-only">
          Table rules, shortcuts, stats and about
        </DialogTitle>
        <RulesTabs rules={rules} />
      </DialogContent>
    </Dialog>
  );
}
