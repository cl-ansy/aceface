import { useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { LuMenu } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import type { RulesTab } from "@/state/rulesDialogAtom";
import { strategyPanelAtom } from "@/state/strategyAtoms";

/** Basic strategy, the rules dialog's tabs, your account and the dev panel, behind one button in the corner. */
export default function TableMenu() {
  const setRulesTab = useSetAtom(rulesDialogAtom);
  const setDevPanelOpen = useSetAtom(devPanelOpenAtom);
  const setStrategyPanel = useSetAtom(strategyPanelAtom);
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const hasAccount = useAtomValue(accountAtom) !== null;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openPickedRef = useRef<(() => void) | null>(null);

  function pickTab(tab: RulesTab) {
    openPickedRef.current = () => setRulesTab(tab);
  }

  function pickAccount() {
    openPickedRef.current = () => setAccountDialogOpen(true);
  }

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          ref={buttonRef}
          variant="icon"
          size="flushIcon"
          aria-label="Menu"
        >
          <LuMenu aria-hidden className="size-7" />
        </Button>
      </MenuTrigger>
      <MenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          const openPicked = openPickedRef.current;
          if (openPicked === null) {
            return;
          }
          // The dialog gives focus back to whatever had it as it opened, so
          // it opens only once the picked item is gone and the button has it.
          openPickedRef.current = null;
          event.preventDefault();
          buttonRef.current?.focus();
          openPicked();
        }}
      >
        <MenuItem onSelect={() => setStrategyPanel("open")}>
          Basic strategy
        </MenuItem>
        <MenuItem onSelect={() => pickTab("rules")}>Rules</MenuItem>
        <MenuItem onSelect={() => pickTab("stats")}>Stats</MenuItem>
        {hasAccount && <MenuItem onSelect={pickAccount}>Account</MenuItem>}
        <MenuItem onSelect={() => pickTab("about")}>About</MenuItem>
        <MenuItem onSelect={() => setDevPanelOpen(true)}>Dev</MenuItem>
      </MenuContent>
    </Menu>
  );
}
