import { useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { LuMenu } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";
import { MAIN_TABLE } from "@/connection/tablePath";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import {
  HAND_IN_THE_WAY,
  TABLE_ITEM_LABELS,
  tableItems,
} from "@/scene/blackjack/tableText";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import {
  canSwitchTableAtom,
  currentTableAtom,
  isHandInTheWayAtom,
  stoppedStatusAtom,
  switchTableAtom,
} from "@/state/blackjackAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import type { RulesTab } from "@/state/rulesDialogAtom";
import { strategyPanelAtom } from "@/state/strategyAtoms";
import { tableDialogAtom } from "@/state/tableAtoms";

/** Basic strategy, the rules dialog's tabs, other tables, your account and the dev panel, behind one button in the corner. */
export default function TableMenu() {
  const setRulesTab = useSetAtom(rulesDialogAtom);
  const setDevPanelOpen = useSetAtom(devPanelOpenAtom);
  const setStrategyPanel = useSetAtom(strategyPanelAtom);
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const hasAccount = useAtomValue(accountAtom) !== null;
  const table = useAtomValue(currentTableAtom);
  const isMissing = useAtomValue(stoppedStatusAtom) === "tableMissing";
  const setTableDialog = useSetAtom(tableDialogAtom);
  const canSwitchTable = useAtomValue(canSwitchTableAtom);
  const isHandInTheWay = useAtomValue(isHandInTheWayAtom);
  const switchTable = useSetAtom(switchTableAtom);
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
        {tableItems(hasAccount, table, isMissing).map((item) =>
          item === "main" ? (
            <MenuItem
              key={item}
              className="h-auto min-h-12 flex-col items-start justify-center"
              disabled={!canSwitchTable}
              onSelect={() => switchTable(MAIN_TABLE)}
            >
              {TABLE_ITEM_LABELS[item]}
              {isHandInTheWay && (
                <span
                  className="text-help pb-1 font-sans font-medium normal-case"
                >
                  {HAND_IN_THE_WAY}
                </span>
              )}
            </MenuItem>
          ) : (
            <MenuItem
              key={item}
              onSelect={() => {
                openPickedRef.current = () => setTableDialog(item);
              }}
            >
              {TABLE_ITEM_LABELS[item]}
            </MenuItem>
          ),
        )}
        {hasAccount && <MenuItem onSelect={pickAccount}>Account</MenuItem>}
        <MenuItem onSelect={() => pickTab("about")}>About</MenuItem>
        <MenuItem onSelect={() => setDevPanelOpen(true)}>Dev</MenuItem>
      </MenuContent>
    </Menu>
  );
}
