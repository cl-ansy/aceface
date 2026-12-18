import { useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { sendIntentAtom } from "@/state/blackjackAtoms";

export const StandButton = () => {
  const sendIntent = useSetAtom(sendIntentAtom);

  return (
    <Button size="xs" onClick={() => sendIntent({ type: "stand" })}>
      S
    </Button>
  );
};
