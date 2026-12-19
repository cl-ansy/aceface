import { useAtomValue } from "jotai";

import { rulesPlacard } from "@/scene/blackjack/rulesText";
import { tableViewAtom } from "@/state/blackjackAtoms";

/** The table's sign, where a real table's stands: in the corner over the rail. */
export default function RulesPlacard() {
  const rules = useAtomValue(tableViewAtom)?.rules;
  if (!rules) {
    return null;
  }
  const { dealer, details } = rulesPlacard(rules);
  return (
    <aside
      aria-label="Table rules"
      className="rounded-panel border-panel bg-surface/90 shadow-panel absolute
        top-0 left-0 flex flex-col px-3 py-2 text-sm"
    >
      <p className="font-semibold">{dealer}</p>
      {details.map((line) => (
        <p key={line} className="text-text-muted hidden sm:block">
          {line}
        </p>
      ))}
    </aside>
  );
}
