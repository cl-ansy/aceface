import { AccountDialog } from "@/account/AccountDialog";
import { LobbyTables } from "@/lobby/LobbyTables";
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
      <div className="flex shrink-0 items-start justify-between">
        <Wordmark />
        <div className="flex shrink-0 flex-col items-end">
          <div
            className="bg-surface pointer-events-auto
              pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)]"
          >
            <TableMenu />
          </div>
          <ReconnectingPlate />
        </div>
      </div>
      <LobbyTables />
      <ui.Out />
      <ConnectingNotice />
      <AccountDialog />
      <TableDialog />
    </div>
  );
}
