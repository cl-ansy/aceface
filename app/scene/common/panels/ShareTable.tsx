import { useId, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { DialogKeys } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { placePath } from "@/connection/tablePath";
import { copyText } from "@/lib/clipboard";
import { copyOutcomeText } from "@/scene/common/panels/tableText";
import type { LobbyPlace } from "@/state/lobby";

/** Text to share, in a field so that it can be selected. */
function SharedText({
  label,
  text,
  autoFocus,
}: {
  label: string;
  text: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        autoFocus={autoFocus}
        readOnly
        value={text}
        onFocus={(event) => event.target.select()}
      />
    </div>
  );
}

/** A lobby's code and its link, and a key that copies the link. */
export function ShareTable({
  place,
  takesFocus,
  children,
}: {
  place: LobbyPlace;
  /** Whether it's in place of a form that had the focus. */
  takesFocus?: boolean;
  /** The main key, if there's something to do but copy. */
  children?: ReactNode;
}) {
  const [isCopied, setCopied] = useState<boolean | null>(null);
  const link = `${location.origin}${placePath(place)}`;
  return (
    <>
      <p>Friends can join with the code or the link.</p>
      <div className="bar:grid-cols-2 mt-3 grid gap-x-2 gap-y-4">
        <SharedText label="Code" text={place.lobby} />
        <SharedText label="Link" text={link} autoFocus={takesFocus} />
      </div>
      <p role="status" className="mt-2 empty:hidden">
        {isCopied !== null && copyOutcomeText(isCopied)}
      </p>
      <DialogKeys>
        <Button
          variant={children === undefined ? "main" : "side"}
          onClick={() => void copyText(link).then(setCopied)}
        >
          Copy link
        </Button>
        {children}
      </DialogKeys>
    </>
  );
}
