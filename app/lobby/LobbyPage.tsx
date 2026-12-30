import { useAtomValue } from "jotai";

import { AccountDialog } from "@/account/AccountDialog";
import { LobbyTables } from "@/lobby/LobbyTables";
import { LOBBY_HEADER_ID } from "@/lib/barFocus";
import { cn } from "@/lib/utils";
import { ConnectingNotice } from "@/scene/common/hud/ConnectingNotice";
import { ReconnectingPlate } from "@/scene/common/hud/ReconnectingPlate";
import { Balance } from "@/scene/common/hud/Wallet";
import Wordmark from "@/scene/common/hud/Wordmark";
import { TableDialog } from "@/scene/common/panels/TableDialog";
import TableMenu from "@/scene/common/panels/TableMenu";
import { ui } from "@/scene/ui";
import { lobbyBalanceCentsAtom } from "@/state/lobby";

/** Your credits, flush in the corner across from the menu, and whether the link to the lobby is down. */
function LobbyCorner() {
  const balanceCents = useAtomValue(lobbyBalanceCentsAtom);
  return (
    <div className="flex shrink-0 flex-col items-end">
      {balanceCents !== null && (
        <div
          className="caps text-state bg-surface pointer-events-auto
            pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)]"
        >
          <div className="flex h-12 items-center px-3">
            <Balance cents={balanceCents} />
          </div>
        </div>
      )}
      <div
        className={cn(
          "pr-[env(safe-area-inset-right)]",
          balanceCents === null && "pt-[env(safe-area-inset-top)]",
        )}
      >
        <ReconnectingPlate />
      </div>
    </div>
  );
}

/** The lobby's HUD, over the canvas as a table's is. */
export function LobbyPage() {
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col">
      <div
        id={LOBBY_HEADER_ID}
        className="flex shrink-0 items-start justify-between"
      >
        <TableMenu />
        <Wordmark />
        <LobbyCorner />
      </div>
      {/* Before the board, so Tab goes down the screen. */}
      <ui.Out />
      <LobbyTables />
      <ConnectingNotice />
      <AccountDialog />
      <TableDialog />
    </div>
  );
}
