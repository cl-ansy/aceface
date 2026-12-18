import { useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { sendIntentAtom } from "@/state/blackjackAtoms";

export const HitButton = () => {
  const sendIntent = useSetAtom(sendIntentAtom);

  return (
    <Button size="xs" onClick={() => sendIntent({ type: "hit" })}>
      H
    </Button>
  );
};
