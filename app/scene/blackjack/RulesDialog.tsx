import { useRef } from "react";
import { useAtom, useAtomValue } from "jotai";
import { LuChevronRight } from "react-icons/lu";

import type { TableRules } from "@aceface/engine/blackjack";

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

const TAB = "max-sm:px-2";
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

function AboutText() {
  return (
    <div className="space-y-4 text-sm">
      <p>
        Gambaly is a 3D blackjack table right in your browser, free to play,
        with nothing to download.
      </p>
      <section className="space-y-1.5">
        <h3 className="text-text-muted text-xs font-semibold uppercase">
          Fair play
        </h3>
        <p>
          The server shuffles every shoe and deals by the rules in the Rules
          tab. No player’s device is ever sent the dealer’s hidden card or the
          order of the shoe before the cards are turned over. Bets, balances and
          results never affect the shuffle.
        </p>
      </section>
      <section className="space-y-1.5">
        <h3 className="text-text-muted text-xs font-semibold uppercase">
          How we shuffle
        </h3>
        <p>
          A Fisher-Yates shuffle. Going from the last card to the first, each
          card swaps places with one picked at random from those not yet placed,
          itself included. The picks come from a cryptographic random number
          generator, with any that would favor some cards thrown out and drawn
          again, so every order of the shoe is equally likely.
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
      <TabsList className="self-start">
        <TabsTrigger value="rules" className={TAB}>
          Rules
        </TabsTrigger>
        <TabsTrigger value="shortcuts" className={TAB}>
          Shortcuts
        </TabsTrigger>
        <TabsTrigger value="stats" className={TAB}>
          Stats
        </TabsTrigger>
        <TabsTrigger value="about" className={TAB}>
          About
        </TabsTrigger>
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

/** The table's sign, where a real table's stands in the corner over the rail, and its rules, keys, stats and an about text behind it. */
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
          hover:brightness-110 max-sm:mr-auto max-sm:max-w-max max-sm:grow
          max-sm:basis-32 pointer-coarse:min-h-11"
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
        className="max-h-[85dvh] grid-rows-[minmax(0,1fr)] max-sm:pt-16"
      >
        <DialogTitle className="sr-only">
          Table rules, shortcuts, stats and about
        </DialogTitle>
        <RulesTabs rules={rules} />
      </DialogContent>
    </Dialog>
  );
}
