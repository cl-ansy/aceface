import { useAtom, useAtomValue } from "jotai";

import { POCKETS } from "@aceface/engine/roulette";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { FACT_HEADING, FactList } from "@/scene/common/panels/FactList";
import { ShortcutList } from "@/scene/common/panels/ShortcutList";
import { SHORTCUTS } from "@/scene/roulette/hud/shortcuts";
import { rulesSummary } from "@/scene/roulette/panels/rulesText";
import { displayedRouletteViewAtom } from "@/state/rouletteAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import type { RulesTab } from "@/state/rulesDialogAtom";

const TAB_PANEL = "-mr-3 min-h-0 overflow-y-auto pr-3";

/** Blackjack's Stats tab isn't one of them. */
const TABS = ["rules", "shortcuts", "about"] as const;

function tabFor(value: string | null): RulesTab {
  return TABS.find((each) => each === value) ?? "rules";
}

function AboutText() {
  return (
    <div className="bar:grid-cols-2 grid gap-x-12 gap-y-5">
      <section>
        <h3 className={FACT_HEADING}>Fair play</h3>
        <p>
          The server draws the number, and only once bets have locked. The
          number, the payouts and everyone’s new balance are saved together
          before anyone is sent them, so nobody can bet on a spin after its
          number is known. Every player is sent the number as the ball starts to
          roll, and the ball you see rolls to it.
        </p>
      </section>
      <section>
        <h3 className={FACT_HEADING}>How we draw</h3>
        <p>
          A cryptographic random number generator picks one of the wheel’s{" "}
          {POCKETS.length} pockets, each equally likely. Bets, balances and
          earlier numbers never affect it.
        </p>
      </section>
    </div>
  );
}

/** Roulette's rules, keys and an about text, opened from the table's menu or by a key. */
export function RouletteRules() {
  const rules = useAtomValue(displayedRouletteViewAtom)?.rules;
  const [tab, setTab] = useAtom(rulesDialogAtom);
  const openerFocus = useOpenerFocus(tab !== null);
  if (rules === undefined) {
    return null;
  }
  return (
    <Dialog
      open={tab !== null}
      onOpenChange={(open) => setTab(open ? "rules" : null)}
    >
      <DialogContent aria-describedby={undefined} {...openerFocus}>
        <DialogTitle className="sr-only">
          Table rules, shortcuts and about
        </DialogTitle>
        <Tabs
          value={tabFor(tab)}
          onValueChange={(value) => setTab(tabFor(value))}
          className="flex min-h-0 flex-col"
        >
          <TabsList className="mr-12 shrink-0">
            <TabsTrigger value="rules">Rules</TabsTrigger>
            <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
            <TabsTrigger value="about">About</TabsTrigger>
          </TabsList>
          <TabsContent value="rules" className={TAB_PANEL}>
            <FactList groups={rulesSummary(rules)} />
          </TabsContent>
          <TabsContent value="shortcuts" className={TAB_PANEL}>
            <ShortcutList shortcuts={SHORTCUTS} />
          </TabsContent>
          <TabsContent value="about" className={TAB_PANEL}>
            <AboutText />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
