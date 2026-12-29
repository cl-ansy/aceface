import { zodResolver } from "@hookform/resolvers/zod";
import { useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";
import { z } from "zod";

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  OneFieldForm,
  OneFieldFormKey,
} from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { JOIN_FAILURE_TEXT } from "@/scene/common/panels/tableText";
import { canSwitchTableAtom, tableSwitchAtom } from "@/state/switching";
import { joinLobbyAtom } from "@/state/tableAtoms";

import type { OpenLobby } from "../../../../apiContract.ts";

const codeSchema = z.object({
  code: z.string().trim().min(1, "Enter a lobby’s code"),
});

/** Goes to a lobby by its code. The field takes no focus as the sheet opens, or a phone's keyboard would cover the list. */
export function JoinLobby({
  listed,
}: {
  /** The lobbies with a row, which says itself when you're leaving for it. */
  listed: ReadonlyArray<OpenLobby>;
}) {
  const joinLobby = useSetAtom(joinLobbyAtom);
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const tableSwitch = useAtomValue(tableSwitchAtom);
  const isLeaving = tableSwitch?.status === "leaving";
  const isRowLeaving = listed.some(({ code }) => code === tableSwitch?.lobby);
  const form = useForm({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: "" },
  });
  const { isSubmitting } = form.formState;
  return (
    <Form {...form}>
      <OneFieldForm
        onSubmit={(event) =>
          void form.handleSubmit(async ({ code }) => {
            const failure = await joinLobby(code);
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
                  className="uppercase"
                  readOnly={isSubmitting || isLeaving}
                  spellCheck={false}
                  {...field}
                />
              </FormControl>
              <FormMessage role="alert" />
            </FormItem>
          )}
        />
        <OneFieldFormKey disabled={isSubmitting || !canSwitch}>
          {isLeaving && !isRowLeaving ? "Leaving…" : "Join"}
        </OneFieldFormKey>
      </OneFieldForm>
    </Form>
  );
}
