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

/** Your account, the rules dialog's tabs, basic strategy and the dev panel, behind one button in the bottom-left corner. */
export default function TableMenu() {
  const hasAccount = useAtomValue(accountAtom) !== null;
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const setRulesTab = useSetAtom(rulesDialogAtom);
  const setDevPanelOpen = useSetAtom(devPanelOpenAtom);
  const setStrategyPanel = useSetAtom(strategyPanelAtom);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openPickedRef = useRef<(() => void) | null>(null);

  function pickTab(tab: RulesTab) {
    openPickedRef.current = () => setRulesTab(tab);
  }

  return (
    <Menu>
      <MenuTrigger asChild>
        {/* Above the bottom bar until the screen is wide enough for both side by side. */}
        <Button
          ref={buttonRef}
          variant="neutral"
          size="icon"
          aria-label="Menu"
          className="shadow-panel pointer-events-auto md:absolute md:bottom-0
            md:left-0 pointer-coarse:min-w-11"
        >
          <LuMenu aria-hidden className="size-5" />
        </Button>
      </MenuTrigger>
      <MenuContent
        side="top"
        align="start"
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
        {hasAccount && (
          <MenuItem
            onSelect={() => {
              openPickedRef.current = () => setAccountDialogOpen(true);
            }}
          >
            Account
          </MenuItem>
        )}
        <MenuItem onSelect={() => pickTab("rules")}>Rules</MenuItem>
        <MenuItem onSelect={() => pickTab("shortcuts")}>Shortcuts</MenuItem>
        <MenuItem onSelect={() => pickTab("stats")}>Stats</MenuItem>
        <MenuItem onSelect={() => pickTab("about")}>About</MenuItem>
        <MenuItem onSelect={() => setStrategyPanel("open")}>
          Basic strategy
        </MenuItem>
        <MenuItem onSelect={() => setDevPanelOpen(true)}>Dev</MenuItem>
      </MenuContent>
    </Menu>
  );
}
