import { useAtomValue } from "jotai";

import { JoinTable } from "@/scene/common/panels/JoinTable";
import { LobbyList } from "@/scene/common/panels/LobbyList";
import { NewTable } from "@/scene/common/panels/NewTable";
import { ShareTable } from "@/scene/common/panels/ShareTable";
import { inviteAtom } from "@/state/lobby";
import type { TableDialog } from "@/state/tableAtoms";

export default function TableScreens({ dialog }: { dialog: TableDialog }) {
  const invite = useAtomValue(inviteAtom);
  switch (dialog) {
    case "playerTables":
      return <LobbyList />;
    case "new":
      return <NewTable />;
    case "join":
      return <JoinTable />;
    case "invite":
      return invite === null ? null : <ShareTable place={invite} />;
  }
}
