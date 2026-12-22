import { useRef } from "react";
import { useAtom, useSetAtom } from "jotai";
import { LuMenu } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import type { RulesTab } from "@/state/rulesDialogAtom";
import { cheatSheetOpenAtom, hintsOnAtom } from "@/state/strategyAtoms";

/** The rules dialog's tabs, basic strategy's hints and cheat sheet, and the dev panel, behind one button in the bottom-left corner. */
export default function TableMenu() {
  const setRulesTab = useSetAtom(rulesDialogAtom);
  const setDevPanelOpen = useSetAtom(devPanelOpenAtom);
  const [hintsOn, setHintsOn] = useAtom(hintsOnAtom);
  const [cheatSheetOpen, setCheatSheetOpen] = useAtom(cheatSheetOpenAtom);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pickedTabRef = useRef<RulesTab | null>(null);

  function pickTab(tab: RulesTab) {
    pickedTabRef.current = tab;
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
          className="shadow-panel pointer-events-auto self-start md:absolute
            md:bottom-0 md:left-0 pointer-coarse:min-w-11"
        >
          <LuMenu aria-hidden className="size-5" />
        </Button>
      </MenuTrigger>
      <MenuContent
        side="top"
        align="start"
        onCloseAutoFocus={(event) => {
          const tab = pickedTabRef.current;
          if (tab === null) {
            return;
          }
          // The dialog gives focus back to whatever had it as it opened, so
          // it opens only once the picked item is gone and the button has it.
          pickedTabRef.current = null;
          event.preventDefault();
          buttonRef.current?.focus();
          setRulesTab(tab);
        }}
      >
        <MenuItem onSelect={() => pickTab("rules")}>Rules</MenuItem>
        <MenuItem onSelect={() => pickTab("shortcuts")}>Shortcuts</MenuItem>
        <MenuItem onSelect={() => pickTab("stats")}>Stats</MenuItem>
        <MenuItem onSelect={() => setHintsOn(!hintsOn)}>
          {hintsOn ? "Hide hints" : "Show hints"}
        </MenuItem>
        <MenuItem onSelect={() => setCheatSheetOpen(!cheatSheetOpen)}>
          {cheatSheetOpen ? "Hide cheat sheet" : "Show cheat sheet"}
        </MenuItem>
        <MenuItem onSelect={() => setDevPanelOpen(true)}>Dev</MenuItem>
      </MenuContent>
    </Menu>
  );
}
