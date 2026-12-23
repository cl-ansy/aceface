import { useRef } from "react";
import { useAtom, useAtomValue } from "jotai";
import { LuChevronRight } from "react-icons/lu";

import wordmarkUrl from "/brand/gambaly-wordmark-ink.svg";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { rulesPlacard, rulesSummary } from "@/scene/blackjack/rulesText";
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

function FactList({ groups }: { groups: ReadonlyArray<FactGroup> }) {
  return (
    <div
      className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-6
        gap-y-4"
    >
      {groups.map((group) => (
        <section
          key={group.title}
          className="col-span-2 grid grid-cols-subgrid gap-y-1.5"
        >
          <h3
            className="text-text-muted col-span-2 text-xs font-semibold
              uppercase"
          >
            {group.title}
          </h3>
          <dl className="col-span-2 grid grid-cols-subgrid gap-y-1 text-sm">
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
    <dl
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4
        gap-y-2 text-sm"
    >
      {SHORTCUTS.map(({ key, label }) => (
        <div key={key} className="contents">
          <dt>
            <kbd
              className="bg-line text-text soft-brutal:bg-text
                soft-brutal:text-surface flex size-6 items-center justify-center
                rounded-md font-sans text-xs font-bold"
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

/** The table's sign, where a real table's stands in the corner over the rail, and its rules, keys and stats behind it. */
export default function RulesDialog() {
  const rules = useAtomValue(tableViewAtom)?.rules;
  const [tab, setTab] = useAtom(rulesDialogAtom);
  const openerRef = useRef<HTMLElement | null>(null);
  if (!rules) {
    return null;
  }
  const { dealer, details } = rulesPlacard(rules);
  return (
    <Dialog
      open={tab !== null}
      onOpenChange={(open) => setTab(open ? "rules" : null)}
    >
      <DialogTrigger
        className="rounded-panel border-panel bg-surface shadow-panel
          focus-visible:focus-ring soft-brutal:hover:bg-accent
          pointer-events-auto flex min-w-0 cursor-pointer flex-col
          justify-center self-start px-3 py-2 text-left text-sm transition
          hover:brightness-110 pointer-coarse:min-h-11"
      >
        {/* The colors meet at 75.4%, the gap between the wordmark's last A and its L. */}
        <span
          aria-hidden
          className="from-text to-logo my-1.5 h-3.5 w-24 max-w-full
            bg-linear-to-r from-[75.4%] to-[75.4%] mask-contain mask-left
            mask-no-repeat"
          style={{ maskImage: `url("${wordmarkUrl}")` }}
        />
        <span className="flex items-center gap-1 font-semibold">
          <span className="sr-only">Table rules: </span>
          {dealer}
          <LuChevronRight
            aria-hidden
            className="text-text-muted size-4 shrink-0"
          />
        </span>
        {details.map((line) => (
          <span key={line} className="text-text-muted hidden sm:block">
            {line}
          </span>
        ))}
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          openerRef.current = document.querySelector<HTMLElement>(":focus");
        }}
        onCloseAutoFocus={(event) => {
          // Radix gives focus back to the placard, whatever opened the dialog.
          // Leave it that when the opener is gone, as a chip is once its bet lands.
          const opener = openerRef.current;
          opener?.focus();
          if (opener && document.activeElement === opener) {
            event.preventDefault();
          }
        }}
        className="max-h-[85dvh] grid-rows-[minmax(0,1fr)]"
      >
        <DialogTitle className="sr-only">
          Table rules, shortcuts and stats
        </DialogTitle>
        <Tabs
          value={tab ?? "rules"}
          onValueChange={(value) =>
            setTab(RULES_TABS.find((each) => each === value) ?? "rules")
          }
          className="flex min-h-0 flex-col"
        >
          <TabsList className="self-start">
            <TabsTrigger value="rules">Rules</TabsTrigger>
            <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
            <TabsTrigger value="stats">Stats</TabsTrigger>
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
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
