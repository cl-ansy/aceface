import { Fragment, useMemo } from "react";
import { useAtom, useAtomValue } from "jotai";
import { LuChevronDown, LuChevronUp, LuX } from "react-icons/lu";

import { strategyChart, UP_CARD_VALUES } from "@aceface/engine/blackjack";
import type {
  ChartCell,
  ChartHand,
  ChartSpot,
  PlayMove,
  TableRules,
} from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import {
  PLAY_ACTION_LABELS,
  PLAY_ACTIONS,
} from "@/scene/blackjack/bar/actionSlots";
import {
  cardLabel,
  cellCode,
  isSpot,
  rowLabel,
} from "@/scene/blackjack/panels/cheatSheetText";
import { TABLE_KEYS } from "@/scene/blackjack/bar/shortcuts";
import { tableRulesAtom } from "@/state/blackjackAtoms";
import { chartSpotAtom, strategyPanelAtom } from "@/state/strategyAtoms";

const SECTIONS: ReadonlyArray<{ kind: ChartHand["kind"]; title: string }> = [
  { kind: "hard", title: "Hard" },
  { kind: "soft", title: "Soft" },
  { kind: "pair", title: "Pairs" },
];

const MOVE_STYLES: Readonly<Record<PlayMove, string>> = {
  hit: "bg-key-hit text-key-hit-text",
  stand: "bg-key-stand text-key-stand-text",
  double: "bg-key-double text-key-double-text",
  split: "bg-key-split text-key-split-text",
  surrender: "bg-key-side text-key-side-text",
};

function spokenCell({ move, otherwise }: ChartCell): string {
  const label = PLAY_ACTION_LABELS[move];
  return otherwise === null
    ? label
    : `${label}, or else ${PLAY_ACTION_LABELS[otherwise].toLowerCase()}`;
}

/** The chart is taller than most screens leave it, so your cell can be past the fold. */
function scrollToCell(cell: HTMLTableCellElement | null) {
  cell?.scrollIntoView({ block: "nearest" });
}

function Cell({ cell, isYours }: { cell: ChartCell; isYours: boolean }) {
  return (
    <td
      ref={isYours ? scrollToCell : undefined}
      aria-current={isYours || undefined}
      className={cn(
        "h-5.5 text-center normal-case",
        MOVE_STYLES[cell.move],
        isYours &&
          "outline-hint relative z-10 scroll-mt-8 scroll-mb-2 outline-3",
      )}
    >
      <span aria-hidden>{cellCode(cell)}</span>
      <span className="sr-only">{spokenCell(cell)}</span>
    </td>
  );
}

function Chart({ rules, spot }: { rules: TableRules; spot: ChartSpot | null }) {
  const rows = useMemo(() => strategyChart(rules), [rules]);
  return (
    <table
      className="caps text-chart w-full table-fixed border-separate
        border-spacing-0.5"
    >
      <caption className="sr-only">
        Basic strategy&apos;s play for each hand, by the dealer&apos;s up card
      </caption>
      <thead className="bg-surface sticky top-0 z-20">
        <tr>
          <th scope="col" className="w-11">
            <span className="sr-only">Your hand</span>
          </th>
          {UP_CARD_VALUES.map((value) => (
            <th key={value} scope="col" className="h-5.5">
              {cardLabel(value)}
            </th>
          ))}
        </tr>
      </thead>
      {SECTIONS.map(({ kind, title }) => (
        <tbody key={kind}>
          <tr>
            <th
              scope="rowgroup"
              colSpan={UP_CARD_VALUES.length + 1}
              className="text-text-muted h-5 text-left"
            >
              {title}
            </th>
          </tr>
          {rows
            .filter((row) => row.kind === kind)
            .map((row) => (
              <tr key={rowLabel(row)}>
                <th scope="row" className="text-left whitespace-nowrap">
                  {rowLabel(row)}
                </th>
                {row.cells.map((cell, index) => (
                  <Cell
                    key={UP_CARD_VALUES[index]}
                    cell={cell}
                    isYours={isSpot(spot, row, index)}
                  />
                ))}
              </tr>
            ))}
        </tbody>
      ))}
    </table>
  );
}

function Legend() {
  return (
    <dl
      className="caps text-chart text-text-muted flex flex-wrap items-center
        gap-x-1.25 gap-y-1"
    >
      {PLAY_ACTIONS.map((move) => (
        <Fragment key={move}>
          <dt className={cn("w-5 text-center", MOVE_STYLES[move])}>
            {TABLE_KEYS[move]}
          </dt>
          <dd className="not-last:mr-2">{PLAY_ACTION_LABELS[move]}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/**
 * Basic strategy for this table's rules, with the hand you're deciding on
 * marked. A panel rather than a dialog, so you can play with it open, and
 * it gives way to the bottom bar rather than covering it. Collapsed, it's
 * only its title.
 */
export default function CheatSheet() {
  const [panel, setPanel] = useAtom(strategyPanelAtom);
  const rules = useAtomValue(tableRulesAtom);
  const spot = useAtomValue(chartSpotAtom);
  if (panel === "closed" || !rules) {
    return null;
  }
  const collapsed = panel === "collapsed";
  const CollapseIcon = collapsed ? LuChevronDown : LuChevronUp;
  return (
    <section
      aria-label="Basic strategy"
      className="bg-surface border-line
        bar:w-[calc(22.5rem+env(safe-area-inset-right))] bar:pl-4
        bar:pr-[calc(1rem+env(safe-area-inset-right))] pointer-events-auto
        relative z-10 ml-auto flex max-h-full w-full flex-col border-t-2
        pr-[calc(0.75rem+env(safe-area-inset-right))]
        pl-[max(0.75rem,env(safe-area-inset-left))]"
    >
      <div className="bar:-mr-4 -mr-3 flex h-12 shrink-0 items-center">
        <h2 className="caps text-tab mr-auto">Basic strategy</h2>
        <Button
          variant="icon"
          size="flushIcon"
          aria-label="Chart"
          aria-expanded={!collapsed}
          onClick={() => setPanel(collapsed ? "open" : "collapsed")}
        >
          <CollapseIcon aria-hidden className="size-7" />
        </Button>
        <Button
          variant="icon"
          size="flushIcon"
          aria-label="Close basic strategy"
          onClick={() => setPanel("closed")}
        >
          <LuX aria-hidden className="size-7" />
        </Button>
      </div>
      {!collapsed && (
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto pb-3">
          <Chart rules={rules} spot={spot} />
          <Legend />
        </div>
      )}
    </section>
  );
}
