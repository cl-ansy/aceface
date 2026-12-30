import { GETTING_CREDITS, SEATS_TAKEN } from "@/scene/common/hud/noSeatText";

function reasonText({
  hasEmptySeat,
  isLastHandOut,
  isWalletKnown,
}: {
  hasEmptySeat: boolean;
  isLastHandOut: boolean;
  isWalletKnown: boolean;
}): string | null {
  if (isLastHandOut) {
    return "You can sit again once your last hand is over.";
  }
  if (!hasEmptySeat) {
    return SEATS_TAKEN;
  }
  return isWalletKnown ? null : GETTING_CREDITS;
}

/** Why you can't have a seat yet, or nothing while the boxes have their Sit keys. */
export function UnseatedText(props: Parameters<typeof reasonText>[0]) {
  const text = reasonText(props);
  return (
    text !== null && (
      <p
        className="max-bar:px-1 bar:pb-lip bar:text-center bar:text-body-large
          max-bar:text-text-muted"
      >
        {text}
      </p>
    )
  );
}
