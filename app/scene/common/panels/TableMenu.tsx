import { useRef } from "react";
import type { ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { LuMenu } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/Menu";
import { MAIN_TABLE } from "@/connection/tablePath";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import {
  SWITCH_OBSTACLE_TEXT,
  isPermanentTable,
  TABLE_ITEM_LABELS,
  tableItems,
} from "@/scene/common/panels/tableText";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import {
  canSwitchTableAtom,
  switchObstacleAtom,
  switchTableAtom,
} from "@/state/switching";
import { currentTableAtom, stoppedStatusAtom } from "@/state/table";
import { tableDialogAtom } from "@/state/tableAtoms";

/** A row that opens a dialog of the game's own. */
export type DialogRow = {
  readonly label: string;
  readonly className?: string;
  readonly open: () => void;
};

const NO_ROWS: ReadonlyArray<DialogRow> = [];

/** The game's own rows, the rules dialog, other tables, your account and the dev panel, behind one button in the corner. */
export default function TableMenu({
  rulesLabel,
  dialogRows = NO_ROWS,
  children,
}: {
  /** What the row that opens the rules dialog says. */
  rulesLabel: string;
  dialogRows?: ReadonlyArray<DialogRow>;
  /** The game's own rows, which come first. */
  children?: ReactNode;
}) {
  const setRulesTab = useSetAtom(rulesDialogAtom);
  const setDevPanelOpen = useSetAtom(devPanelOpenAtom);
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const hasAccount = useAtomValue(accountAtom) !== null;
  const table = useAtomValue(currentTableAtom) ?? MAIN_TABLE;
  const isMissing = useAtomValue(stoppedStatusAtom) === "tableMissing";
  const setTableDialog = useSetAtom(tableDialogAtom);
  const canSwitchTable = useAtomValue(canSwitchTableAtom);
  const obstacle = useAtomValue(switchObstacleAtom);
  const switchTable = useSetAtom(switchTableAtom);
  const tableRows = tableItems(hasAccount, table, isMissing);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openPickedRef = useRef<(() => void) | null>(null);

  function pickRules() {
    openPickedRef.current = () => setRulesTab("rules");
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
        {children}
        {dialogRows.map(({ label, className, open }) => (
          <MenuItem
            key={label}
            className={className}
            onSelect={() => {
              openPickedRef.current = open;
            }}
          >
            {label}
          </MenuItem>
        ))}
        <MenuItem onSelect={pickRules}>{rulesLabel}</MenuItem>
        {tableRows.length > 0 && <MenuSeparator />}
        {tableRows.map((item) =>
          isPermanentTable(item) ? (
            <MenuItem
              key={item}
              className="h-auto min-h-12 flex-col items-start justify-center"
              disabled={!canSwitchTable}
              onSelect={() => switchTable(item)}
            >
              {TABLE_ITEM_LABELS[item]}
              {obstacle !== null && (
                <span
                  className="text-help pb-1 font-sans font-medium normal-case"
                >
                  {SWITCH_OBSTACLE_TEXT[obstacle]}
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
        <MenuSeparator />
        {hasAccount && <MenuItem onSelect={pickAccount}>Account</MenuItem>}
        <MenuItem onSelect={() => setDevPanelOpen(true)}>Dev</MenuItem>
      </MenuContent>
    </Menu>
  );
}
