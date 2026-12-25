import { useAtomValue } from "jotai";

import { sentMessageAtom } from "@/state/blackjackAtoms";

export const SEATS_TAKEN = "Every seat is taken. Watch until one opens.";

/** How to get a seat, or why you can't have one yet. */
export function UnseatedText({
  hasEmptySeat,
  isLastHandOut,
  isWalletKnown,
}: {
  hasEmptySeat: boolean;
  isWalletKnown: boolean;
  isLastHandOut: boolean;
}) {
  const isSitting = useAtomValue(sentMessageAtom)?.kind === "sit";
  function text(): string {
    if (isSitting) {
      return "Taking your seat…";
    }
    if (isLastHandOut) {
      return "You can sit again once your last hand is over.";
    }
    if (!hasEmptySeat) {
      return SEATS_TAKEN;
    }
    return isWalletKnown
      ? "Sit in any empty box. Drag to see more."
      : "Getting your credits…";
  }
  return (
    <p
      className="max-bar:px-1 max-bar:pb-1 bar:pb-lip bar:text-center
        bar:text-body-large max-bar:text-text-muted"
    >
      {text()}
    </p>
  );
}
