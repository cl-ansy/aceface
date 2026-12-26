import { useAtom, useAtomValue } from "jotai";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { FactList } from "@/scene/common/panels/FactList";
import { ShortcutList } from "@/scene/common/panels/ShortcutList";
import { SHORTCUTS } from "@/scene/roulette/hud/shortcuts";
import { rulesSummary } from "@/scene/roulette/panels/rulesText";
import { displayedRouletteViewAtom } from "@/state/rouletteAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";

const TAB_PANEL = "-mr-3 min-h-0 overflow-y-auto pr-3";

/** Roulette's rules and keys, opened from the table's menu or by a key. */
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
        <DialogTitle className="sr-only">Table rules and shortcuts</DialogTitle>
        <Tabs
          // Blackjack's other tabs aren't here.
          value={tab === "shortcuts" ? "shortcuts" : "rules"}
          onValueChange={(value) =>
            setTab(value === "shortcuts" ? "shortcuts" : "rules")
          }
          className="flex min-h-0 flex-col"
        >
          <TabsList className="mr-12 shrink-0">
            <TabsTrigger value="rules">Rules</TabsTrigger>
            <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
          </TabsList>
          <TabsContent value="rules" className={TAB_PANEL}>
            <FactList groups={rulesSummary(rules)} />
          </TabsContent>
          <TabsContent value="shortcuts" className={TAB_PANEL}>
            <ShortcutList shortcuts={SHORTCUTS} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
