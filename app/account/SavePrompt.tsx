import { useAtomValue, useSetAtom } from "jotai";
import { LuX } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { focusBar } from "@/scene/blackjack/barFocus";
import {
  accountDialogAtom,
  dismissSavePromptAtom,
  savePromptAtom,
} from "@/state/accountAtoms";

/** Suggests that a guest saves their account, since their credits are lost with this browser's cookie. */
export function SavePrompt() {
  const isShown = useAtomValue(savePromptAtom);
  const setDialogOpen = useSetAtom(accountDialogAtom);
  const dismiss = useSetAtom(dismissSavePromptAtom);
  if (!isShown) {
    return null;
  }
  return (
    <section
      aria-label="Save your account"
      className="bg-surface border-line bar:w-90 pointer-events-auto flex w-full
        shrink-0 items-center gap-3 self-end border-t-2 py-2 pl-4"
    >
      <p className="min-w-0 flex-1 text-pretty">
        Save your account to keep your credits.
      </p>
      <Button size="side" onClick={() => setDialogOpen(true)}>
        Save
      </Button>
      <Button
        variant="icon"
        size="flushIcon"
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
