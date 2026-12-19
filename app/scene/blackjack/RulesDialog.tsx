import { useAtomValue } from "jotai";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/Dialog";
import { CURRENCY_NAME } from "@/lib/currency";
import { rulesSummary } from "@/scene/blackjack/rulesText";
import { tableViewAtom } from "@/state/blackjackAtoms";

/** The top bar's Rules button and every rule of the table behind it. */
export default function RulesDialog() {
  const rules = useAtomValue(tableViewAtom)?.rules;
  if (!rules) {
    return null;
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="neutral">Rules</Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)_auto]"
      >
        <DialogTitle className="text-lg font-bold">Table rules</DialogTitle>
        <div
          className="-mr-3 grid grid-cols-[auto_minmax(0,1fr)] content-start
            gap-x-6 gap-y-4 overflow-y-auto pr-3"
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
