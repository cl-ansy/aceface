import { useState } from "react";
import type { ReactNode } from "react";
import { useAtomValue } from "jotai";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import Badge from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/Dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";
import { Progress } from "@/components/ui/Progress";
import { Switch } from "@/components/ui/Switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { contrastRatio, CONTRAST_PAIRS } from "@/styles/contrast";
import { themeAtom } from "@/styles/theme";
import { formatCredits } from "@/lib/currency";

const SAMPLE_BALANCE_CENTS = 100_000;

const BUTTON_VARIANTS = ["default", "neutral", "ghost", "link"] as const;
const BUTTON_SIZES = ["xs", "sm", "default", "lg"] as const;
const PROGRESS_VALUES = [0, 40, 100] as const;
const SIGN_IN_CODE_LENGTH = 6;

const signInSchema = z.object({
  email: z.string().email("Enter an email address"),
  code: z
    .string()
    .regex(
      new RegExp(`^\\d{${SIGN_IN_CODE_LENGTH}}$`),
      `The code is ${SIGN_IN_CODE_LENGTH} digits`,
    ),
});
type SignIn = z.infer<typeof signInSchema>;

function themeColor(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(`--theme-${name}`)
    .trim();
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-text-muted text-xs font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Swatches() {
  return (
    <ul className="grid grid-cols-2 gap-2">
      {CONTRAST_PAIRS.map(({ foreground, background, minimum }) => {
        const ratio = contrastRatio(
          themeColor(foreground),
          themeColor(background),
        );
        return (
          <li
            key={`${foreground}:${background}`}
            className="rounded-control border-panel flex flex-col gap-1 p-2
              text-xs"
            style={{
              background: themeColor(background),
              color: themeColor(foreground),
            }}
          >
            <span className="font-semibold">
              {foreground} on {background}
            </span>
            <span>
              {ratio.toFixed(2)}:1, needs {minimum}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function SignInForm() {
  const form = useForm<SignIn>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", code: "" },
  });
  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => void form.handleSubmit(() => form.reset())(event)}
      >
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input placeholder="you@example.com" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Code</FormLabel>
              <FormControl>
                <Input inputMode="numeric" {...field} />
              </FormControl>
              <FormDescription>The code we sent you.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" className="self-start">
          Sign in
        </Button>
      </form>
    </Form>
  );
}

/** Every component in each variant and state, over the live table, for checking the themes by eye. */
export default function StyleGuide({ onClose }: { onClose: () => void }) {
  const theme = useAtomValue(themeAtom);
  const [switchOn, setSwitchOn] = useState(true);

  return (
    <div
      className="rounded-panel border-panel bg-surface shadow-panel fixed top-4
        right-4 bottom-4 z-30 flex w-md max-w-[calc(100%-2rem)] flex-col gap-6
        overflow-y-auto p-5"
    >
      <div
        className="bg-surface sticky -top-5 z-10 -mx-5 -mt-5 flex items-center
          justify-between px-5 py-4"
      >
        <h1 className="text-xl font-bold">Style guide</h1>
        <Button variant="link" size="inline" onClick={onClose}>
          Close
        </Button>
      </div>

      <Section title="Theme">
        <p className="text-sm">
          Tokens and contrast for {theme}. Switch themes from the Dev panel.
        </p>
        <Swatches key={theme} />
      </Section>

      <Section title="Buttons">
        {BUTTON_VARIANTS.map((variant) => (
          <div key={variant} className="flex flex-wrap items-center gap-2">
            {BUTTON_SIZES.map((size) => (
              <Button key={size} variant={variant} size={size}>
                {variant} {size}
              </Button>
            ))}
            <Button variant={variant} disabled>
              disabled
            </Button>
          </div>
        ))}
      </Section>

      <Section title="Badge">
        <div className="flex gap-2">
          <Badge
            className="whitespace-nowrap"
            text={formatCredits(SAMPLE_BALANCE_CENTS)}
          />
          <Badge text="Soft 17" />
        </div>
      </Section>

      <Section title="Input and label">
        <div className="flex flex-col gap-2">
          <Label htmlFor="style-guide-amount">Bet</Label>
          <Input id="style-guide-amount" defaultValue="25" />
          <Input aria-label="Empty" placeholder="Placeholder" />
          <Input aria-label="Disabled" defaultValue="Disabled" disabled />
        </div>
      </Section>

      <Section title="Form">
        <SignInForm />
      </Section>

      <Section title="Progress">
        {PROGRESS_VALUES.map((value) => (
          <Progress key={value} value={value} aria-label={`${value}%`} />
        ))}
      </Section>

      <Section title="Switch">
        <div className="flex items-center gap-4">
          <Label className="flex items-center gap-2">
            <Switch checked={switchOn} onCheckedChange={setSwitchOn} />
            {switchOn ? "On" : "Off"}
          </Label>
          <Label className="flex items-center gap-2">
            <Switch disabled />
            Disabled
          </Label>
        </div>
      </Section>

      <Section title="Tabs">
        <Tabs defaultValue="rules">
          <TabsList>
            <TabsTrigger value="rules">Rules</TabsTrigger>
            <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
            <TabsTrigger value="disabled" disabled>
              Disabled
            </TabsTrigger>
          </TabsList>
          <TabsContent value="rules" className="text-sm">
            The rules tab.
          </TabsContent>
          <TabsContent value="shortcuts" className="text-sm">
            The shortcuts tab.
          </TabsContent>
        </Tabs>
      </Section>

      <Section title="Menu">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="neutral" className="self-start">
              Open menu
            </Button>
          </MenuTrigger>
          <MenuContent align="start">
            <MenuItem>Rules</MenuItem>
            <MenuItem>Shortcuts</MenuItem>
            <MenuItem disabled>Disabled</MenuItem>
          </MenuContent>
        </Menu>
      </Section>

      <Section title="Dialog">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="neutral" className="self-start">
              Open dialog
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Table rules</DialogTitle>
              <DialogDescription>
                Dealer stands on soft 17. Blackjack pays 3 to 2.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              Play money with no cash value. It can&apos;t be bought.
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Section>
    </div>
  );
}
