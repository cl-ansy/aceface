import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { LuMenu } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";
import { SettingsDialog } from "@/scene/common/panels/SettingsDialog";
import { TABLE_DIALOG_LABELS } from "@/scene/common/panels/tableText";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import { inviteAtom } from "@/state/lobby";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import { tableDialogAtom } from "@/state/tableAtoms";

/** A row that opens a dialog of the game's own. */
export type DialogRow = {
  readonly label: string;
  readonly className?: string;
  readonly open: () => void;
};

const NO_ROWS: ReadonlyArray<DialogRow> = [];

/** The game's own rows, the rules dialog, the lobby's link, your account and the settings, behind one button at the top left, straight on the scene. */
export default function TableMenu({
  hasRules = false,
  dialogRows = NO_ROWS,
  children,
}: {
  /** Left out by the lobby, which has no rules dialog and plays no sound. */
  hasRules?: boolean;
  dialogRows?: ReadonlyArray<DialogRow>;
  /** The game's own rows, which come first. */
  children?: ReactNode;
}) {
  const setRulesTab = useSetAtom(rulesDialogAtom);
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const hasAccount = useAtomValue(accountAtom) !== null;
  // The lobby has its link on its own panel.
  const canInvite = useAtomValue(inviteAtom) !== null && hasRules && hasAccount;
  const setTableDialog = useSetAtom(tableDialogAtom);
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openPickedRef = useRef<(() => void) | null>(null);

  function pickRules() {
    openPickedRef.current = () => setRulesTab("rules");
  }

  function pickInvite() {
    openPickedRef.current = () => setTableDialog("invite");
  }

  function pickAccount() {
    openPickedRef.current = () => setAccountDialogOpen(true);
  }

  function pickSettings() {
    openPickedRef.current = () => setSettingsOpen(true);
  }

  // With no account the lobby has no rows.
  if (!hasRules && !hasAccount) {
    return null;
  }

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button
            ref={buttonRef}
            variant="icon"
            size="flushIcon"
            className="pointer-events-auto mt-[env(safe-area-inset-top)]
              ml-[env(safe-area-inset-left)] w-11"
            aria-label="Menu"
          >
            <LuMenu aria-hidden className="size-7" />
          </Button>
        </MenuTrigger>
        <MenuContent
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
          {hasRules && <MenuItem onSelect={pickRules}>Rules</MenuItem>}
          {canInvite && (
            <MenuItem onSelect={pickInvite}>
              {TABLE_DIALOG_LABELS.invite}
            </MenuItem>
          )}
          {hasAccount && <MenuItem onSelect={pickAccount}>Account</MenuItem>}
          {hasRules && <MenuItem onSelect={pickSettings}>Settings</MenuItem>}
        </MenuContent>
      </Menu>
      {hasRules && (
        <SettingsDialog
          isOpen={isSettingsOpen}
          onOpenChange={setSettingsOpen}
        />
      )}
    </>
  );
}
