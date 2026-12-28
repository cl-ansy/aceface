import { useAtomValue, useSetAtom } from "jotai";
import { LuX } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { focusBar } from "@/lib/barFocus";
import { formatCredits } from "@/lib/currency";
import {
  accountDialogAtom,
  dismissSavePromptAtom,
  savePromptAtom,
} from "@/state/accountAtoms";
import { balanceCentsAtom, debtCentsAtom } from "@/state/wallet";

/** Suggests that a guest saves their account, since their credits are lost with this browser's cookie. */
export function SavePrompt() {
  const isShown = useAtomValue(savePromptAtom);
  const balanceCents = useAtomValue(balanceCentsAtom) ?? 0;
  const hasDebt = (useAtomValue(debtCentsAtom) ?? 0) > 0;
  const setDialogOpen = useSetAtom(accountDialogAtom);
  const dismiss = useSetAtom(dismissSavePromptAtom);
  if (!isShown) {
    return null;
  }
  return (
    <section
      aria-label="Create an account"
      className="bg-surface border-line
        bar:w-[calc(22.5rem+env(safe-area-inset-right))] bar:pl-4
        pointer-events-auto flex w-full shrink-0 items-center gap-3 self-end
        border-t-2 py-2 pr-[env(safe-area-inset-right)]
        pl-[max(1rem,env(safe-area-inset-left))]"
    >
      <p className="pb-lip min-w-0 flex-1 text-pretty">
        You have {formatCredits(balanceCents)}. Create an account to keep them
        {hasDebt && " and clear your debt"}.
      </p>
      <Button variant="side" size="side" onClick={() => setDialogOpen(true)}>
        Create
      </Button>
      <Button
        variant="icon"
        size="flushIcon"
        className="pb-lip"
        aria-label="Not now"
        onClick={() => {
          dismiss();
          focusBar();
        }}
      >
        <LuX aria-hidden className="size-7" />
      </Button>
    </section>
  );
}
