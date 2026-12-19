import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { buttonsFor } from "@/scene/blackjack/actions/buttonsFor";
import { legalActionsAtom, sendIntentAtom } from "@/state/blackjackAtoms";

export function ActionButtons() {
  const actions = useAtomValue(legalActionsAtom);
  const sendIntent = useSetAtom(sendIntentAtom);

  return (
    <div className="flex flex-wrap gap-2">
      {buttonsFor(actions ?? []).map(({ label, action }) => (
        <Button key={label} size="sm" onClick={() => sendIntent(action)}>
          {label}
        </Button>
      ))}
    </div>
  );
}
