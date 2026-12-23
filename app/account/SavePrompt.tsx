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
      className="rounded-panel border-panel bg-surface shadow-panel
        pointer-events-auto flex max-w-sm items-center gap-2 self-end p-2 pl-3"
    >
      <p className="text-sm">
        Save your account so you don’t lose your credits.
      </p>
      <Button size="sm" onClick={() => setDialogOpen(true)}>
        Save
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Not now"
        className="shrink-0"
        onClick={() => {
          dismiss();
          focusBar();
        }}
      >
        <LuX aria-hidden className="size-4" />
      </Button>
    </section>
  );
}
