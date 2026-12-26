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
import { useSwitchProblem } from "@/scene/blackjack/panels/useSwitchProblem";
import { canSwitchTableAtom, tableSwitchAtom } from "@/state/blackjackAtoms";
import { joinTableAtom } from "@/state/tableAtoms";

const codeSchema = z.object({
  code: z.string().trim().min(1, "Enter a table’s code"),
});

export function JoinTable() {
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
      <OneFieldForm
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
        <OneFieldFormKey disabled={isSubmitting || !canSwitch}>
          {isLeaving ? "Leaving…" : "Join"}
        </OneFieldFormKey>
      </OneFieldForm>
    </Form>
  );
}
