import { useAtom, useAtomValue } from "jotai";

import type { TableRules } from "@game/blackjack/rules";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { CURRENCY_NAME } from "@/lib/currency";
import { rulesSummary } from "@/scene/blackjack/rulesText";
import { SHORTCUTS } from "@/scene/blackjack/shortcuts";
import { tableViewAtom } from "@/state/blackjackAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";

const TAB_PANEL = "-mr-3 min-h-0 overflow-y-auto pr-3";

function RulesList({ rules }: { rules: TableRules }) {
  return (
    <div
      className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-6
        gap-y-4"
    >
      {rulesSummary(rules).map((group) => (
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
    <div className="flex flex-col gap-3 text-sm">
      <dl
        className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4
          gap-y-2"
      >
        {SHORTCUTS.map(({ key, label }) => (
          <div key={key} className="contents">
            <dt>
              <kbd
                className="bg-line text-text soft-brutal:bg-text
                  soft-brutal:text-surface flex size-6 items-center
                  justify-center rounded-md font-sans text-xs font-bold"
              >
                {key}
              </kbd>
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
      <p className="text-text-muted">
        A key works when its button would, and not while you&apos;re typing in a
        field.
      </p>
    </div>
  );
}

/** The top bar's Rules button, and the table's rules and keys behind it. */
export default function RulesDialog() {
  const rules = useAtomValue(tableViewAtom)?.rules;
  const [tab, setTab] = useAtom(rulesDialogAtom);
  if (!rules) {
    return null;
  }
  return (
    <Dialog
      open={tab !== null}
      onOpenChange={(open) => setTab(open ? "rules" : null)}
    >
      <DialogTrigger asChild>
        <Button variant="neutral">Rules</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] grid-rows-[minmax(0,1fr)_auto]">
        <DialogTitle className="sr-only">Table rules and shortcuts</DialogTitle>
        <Tabs
          value={tab ?? "rules"}
          onValueChange={(value) =>
            setTab(value === "shortcuts" ? "shortcuts" : "rules")
          }
          className="flex min-h-0 flex-col"
        >
          <TabsList className="self-start">
            <TabsTrigger value="rules">Rules</TabsTrigger>
            <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
          </TabsList>
          <TabsContent value="rules" className={TAB_PANEL}>
            <RulesList rules={rules} />
          </TabsContent>
          <TabsContent value="shortcuts" className={TAB_PANEL}>
            <ShortcutList />
          </TabsContent>
        </Tabs>
        <DialogDescription
          className="text-text-muted border-line border-t pt-3 text-sm"
        >
          The {CURRENCY_NAME} here are play money. They have no cash value and
          can&apos;t be bought.
        </DialogDescription>
      </DialogContent>
    </Dialog>
  );
}
