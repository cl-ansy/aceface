import { AccountDialog } from "@/account/AccountDialog";
import { LobbyTables } from "@/lobby/LobbyTables";
import { LOBBY_HEADER_ID } from "@/lib/barFocus";
import { ConnectingNotice } from "@/scene/common/hud/ConnectingNotice";
import { ReconnectingPlate } from "@/scene/common/hud/ReconnectingPlate";
import Wordmark from "@/scene/common/hud/Wordmark";
import { TableDialog } from "@/scene/common/panels/TableDialog";
import TableMenu from "@/scene/common/panels/TableMenu";
import { ui } from "@/scene/ui";

/** The lobby's HUD, over the canvas as a table's is. It has no wallet, since only a table tells a page its wallet. */
export function LobbyPage() {
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col">
      <div
        id={LOBBY_HEADER_ID}
        className="flex shrink-0 items-start justify-between"
      >
        <TableMenu />
        <Wordmark />
        <div
          className="shrink-0 pt-[env(safe-area-inset-top)]
            pr-[env(safe-area-inset-right)]"
        >
          <ReconnectingPlate />
        </div>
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
