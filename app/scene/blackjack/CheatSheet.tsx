import { Fragment, useMemo } from "react";
import { useAtom, useAtomValue } from "jotai";
import { LuChevronDown, LuChevronUp, LuX } from "react-icons/lu";

import { strategyChart, UP_CARD_VALUES } from "@aceface/engine/blackjack";
import type {
  ChartHand,
  ChartSpot,
  PlayMove,
  TableRules,
} from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import {
  PLAY_ACTION_KEYS,
  PLAY_ACTION_LABELS,
  PLAY_ACTIONS,
} from "@/scene/blackjack/actions/actionSlots";
import {
  cardLabel,
  cheatSheetRows,
  isSpot,
} from "@/scene/blackjack/cheatSheetRows";
import type { SheetCell } from "@/scene/blackjack/cheatSheetRows";
import { tableViewAtom } from "@/state/blackjackAtoms";
import { chartSpotAtom, strategyPanelAtom } from "@/state/strategyAtoms";

const SECTIONS: ReadonlyArray<{ kind: ChartHand["kind"]; title: string }> = [
  { kind: "hard", title: "Hard" },
  { kind: "soft", title: "Soft" },
  { kind: "pair", title: "Pairs" },
];

const MOVE_STYLES: Readonly<Record<PlayMove, string>> = {
  hit: "bg-action-hit text-action-hit-text",
  stand: "bg-action-stand text-action-stand-text",
  double: "bg-action-double text-action-double-text",
  split: "bg-action-split text-action-split-text",
  surrender: "bg-action-surrender text-action-surrender-text",
};

function spokenCell({ move, otherwise }: SheetCell): string {
  const label = PLAY_ACTION_LABELS[move];
  return otherwise === null
    ? label
    : `${label}, or else ${PLAY_ACTION_LABELS[otherwise].toLowerCase()}`;
}

/** The chart is taller than most screens leave it, so your cell can be past the fold. */
function scrollToCell(cell: HTMLTableCellElement | null) {
  cell?.scrollIntoView({ block: "nearest" });
}

function Cell({ cell, isYours }: { cell: SheetCell; isYours: boolean }) {
  return (
    <td
      ref={isYours ? scrollToCell : undefined}
      aria-current={isYours || undefined}
      className={cn(
        "h-5 text-center font-semibold",
        MOVE_STYLES[cell.move],
        isYours &&
          `outline-hint relative z-10 scroll-mt-8 scroll-mb-2 font-bold
          outline-3`,
      )}
    >
      <span aria-hidden>{cell.code}</span>
      <span className="sr-only">{spokenCell(cell)}</span>
    </td>
  );
}

function Chart({ rules, spot }: { rules: TableRules; spot: ChartSpot | null }) {
  const rows = useMemo(() => cheatSheetRows(strategyChart(rules)), [rules]);
  return (
    <table
      className="w-full table-fixed border-separate border-spacing-px text-xs"
    >
      <caption className="sr-only">
        The best play for each hand, by the dealer&apos;s up card
      </caption>
      <thead className="bg-surface sticky top-0 z-20">
        <tr>
          <th scope="col" className="w-12 text-left font-semibold">
            <span className="sr-only">Your hand</span>
          </th>
          {UP_CARD_VALUES.map((value) => (
            <th key={value} scope="col" className="font-bold">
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
              className="text-text-muted text-left font-semibold"
            >
              {title}
            </th>
          </tr>
          {rows
            .filter((row) => row.kind === kind)
            .map((row) => (
              <tr key={row.label}>
                <th scope="row" className="text-left font-bold">
                  {row.label}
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
      className="text-text-muted grid grid-cols-[auto_1fr_auto_1fr_auto_1fr]
        gap-x-1.5 gap-y-1 text-xs"
    >
      {PLAY_ACTIONS.map((move) => (
        <Fragment key={move}>
          <dt
            className={cn("w-5 text-center font-semibold", MOVE_STYLES[move])}
          >
            {PLAY_ACTION_KEYS[move]}
          </dt>
          <dd>{PLAY_ACTION_LABELS[move]}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/**
 * Basic strategy for this table's rules, with the hand you're deciding on
 * marked. A panel rather than a dialog, so you can play with it open, and
 * it gives way to the bottom bar rather than covering it. Collapsed, it's
 * only its title, beside the menu button on a phone.
 */
export default function CheatSheet() {
  const [panel, setPanel] = useAtom(strategyPanelAtom);
  const rules = useAtomValue(tableViewAtom)?.rules;
  const spot = useAtomValue(chartSpotAtom);
  if (panel === "closed" || !rules) {
    return null;
  }
  const collapsed = panel === "collapsed";
  const CollapseIcon = collapsed ? LuChevronDown : LuChevronUp;
  return (
    <section
      aria-label="Basic strategy"
      data-collapsed={collapsed || undefined}
      className={cn(
        `rounded-panel border-panel bg-surface shadow-panel pointer-events-auto
        relative z-10 mb-auto flex min-h-0 w-full flex-col gap-2 p-3 sm:mt-17
        sm:w-76 sm:self-end`,
        collapsed && "max-sm:mb-0 max-sm:w-auto max-sm:py-0",
      )}
    >
      <div className="flex items-center gap-1">
        <h2 className="mr-auto text-base font-bold">Basic strategy</h2>
        <Button
          variant="ghost"
          size="xs"
          aria-label="Chart"
          aria-expanded={!collapsed}
          onClick={() => setPanel(collapsed ? "open" : "collapsed")}
        >
          <CollapseIcon aria-hidden className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="xs"
          aria-label="Close basic strategy"
          onClick={() => setPanel("closed")}
        >
          <LuX aria-hidden className="size-4" />
        </Button>
      </div>
      {!collapsed && (
        <div className="-mr-2 flex min-h-0 flex-col gap-2 overflow-y-auto pr-2">
          <Chart rules={rules} spot={spot} />
          <Legend />
        </div>
      )}
    </section>
  );
}
