import { useId, useState } from "react";
import type { ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/Button";
import { DialogKeys } from "@/components/ui/Dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { tablePath } from "@/connection/tablePath";
import { copyText } from "@/lib/clipboard";
import {
  copyOutcomeText,
  HAND_IN_THE_WAY,
  JOIN_FAILURE_TEXT,
  NEW_TABLE_FAILURE_TEXT,
  SWITCH_FAILED,
} from "@/scene/blackjack/tableText";
import {
  canSwitchTableAtom,
  currentTableAtom,
  isHandInTheWayAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/blackjackAtoms";
import { joinTableAtom, makeTableAtom, newTableAtom } from "@/state/tableAtoms";
import type { TableDialog } from "@/state/tableAtoms";

const codeSchema = z.object({
  code: z.string().trim().min(1, "Enter a table’s code"),
});

/** Why you can't go to another table, or couldn't, or null. */
function useSwitchProblem(): string | null {
  const isHandInTheWay = useAtomValue(isHandInTheWayAtom);
  const hasFailed = useAtomValue(tableSwitchAtom)?.status === "failed";
  if (isHandInTheWay) {
    return HAND_IN_THE_WAY;
  }
  return hasFailed ? SWITCH_FAILED : null;
}

/** Text to share, in a field so that it can be selected. */
function SharedText({ label, text }: { label: string; text: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        readOnly
        value={text}
        onFocus={(event) => event.target.select()}
      />
    </div>
  );
}

/** A table's code and link, and a key that copies the link. */
function ShareTable({
  code,
  children,
}: {
  code: string;
  /** The main key, if there's something to do but copy. */
  children?: ReactNode;
}) {
  const [isCopied, setCopied] = useState<boolean | null>(null);
  const link = `${location.origin}${tablePath(code)}`;
  return (
    <>
      <p>Anyone with the code or the link can join.</p>
      <div className="bar:grid-cols-2 mt-3 grid gap-x-2 gap-y-4">
        <SharedText label="Code" text={code} />
        <SharedText label="Link" text={link} />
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

function NewTable() {
  const newTable = useAtomValue(newTableAtom);
  const makeTable = useSetAtom(makeTableAtom);
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const isLeaving = useAtomValue(tableSwitchAtom)?.status === "leaving";
  const switchTable = useSetAtom(switchTableAtom);
  const problem = useSwitchProblem();
  if (newTable?.kind === "failed") {
    return (
      <>
        <p role="alert" className="text-error">
          {NEW_TABLE_FAILURE_TEXT[newTable.reason]}
        </p>
        {newTable.reason !== "tooManyTables" && (
          <DialogKeys>
            <Button onClick={() => void makeTable()}>Try again</Button>
          </DialogKeys>
        )}
      </>
    );
  }
  if (newTable?.kind !== "made") {
    return (
      <p role="status" className="text-text-muted">
        Making your table…
      </p>
    );
  }
  const { code } = newTable;
  return (
    <>
      <ShareTable code={code}>
        <Button disabled={!canSwitch} onClick={() => switchTable(code)}>
          {isLeaving ? "Leaving…" : "Go"}
        </Button>
      </ShareTable>
      {problem !== null && (
        <p role="alert" className="text-error mt-2">
          {problem}
        </p>
      )}
    </>
  );
}

function JoinTable() {
  const joinTable = useSetAtom(joinTableAtom);
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const isLeaving = useAtomValue(tableSwitchAtom)?.status === "leaving";
  const problem = useSwitchProblem();
  const form = useForm({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: "" },
  });
  const { isSubmitting } = form.formState;
  return (
    <Form {...form}>
      <form
        className="bar:grid-cols-2 mt-2 grid gap-x-2 gap-y-4"
        onSubmit={(event) =>
          void form.handleSubmit(async ({ code }) => {
            const failure = await joinTable(code);
            if (failure !== null) {
              form.setError(
                "code",
                { message: JOIN_FAILURE_TEXT[failure] },
                { shouldFocus: true },
              );
            }
          })(event)
        }
      >
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Code</FormLabel>
              <FormControl>
                <Input
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  autoFocus
                  className="uppercase"
                  readOnly={isSubmitting || isLeaving}
                  spellCheck={false}
                  {...field}
                />
              </FormControl>
              <FormMessage role="alert">{problem}</FormMessage>
            </FormItem>
          )}
        />
        {/* Level with the field, under its label. */}
        <Button
          type="submit"
          className="bar:mt-6"
          disabled={isSubmitting || !canSwitch}
        >
          {isLeaving ? "Leaving…" : "Join"}
        </Button>
      </form>
    </Form>
  );
}

export default function TableScreens({ dialog }: { dialog: TableDialog }) {
  const table = useAtomValue(currentTableAtom);
  switch (dialog) {
    case "new":
      return <NewTable />;
    case "join":
      return <JoinTable />;
    case "invite":
      return <ShareTable code={table} />;
  }
}
