import { useAtomValue } from "jotai";

import { LobbyList } from "@/scene/common/panels/LobbyList";
import { NewLobby } from "@/scene/common/panels/NewLobby";
import { ShareTable } from "@/scene/common/panels/ShareTable";
import { inviteAtom } from "@/state/lobby";
import type { TableDialog } from "@/state/tableAtoms";

export default function TableScreens({ dialog }: { dialog: TableDialog }) {
  const invite = useAtomValue(inviteAtom);
  switch (dialog) {
    case "invite":
      return invite === null ? null : <ShareTable place={invite} />;
    case "lobbies":
      return <LobbyList />;
    case "new":
      return <NewLobby />;
  }
}
