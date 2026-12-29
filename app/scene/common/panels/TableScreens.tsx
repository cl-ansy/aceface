import { useAtomValue } from "jotai";

import { MAIN_TABLE } from "@/connection/tablePath";
import { JoinTable } from "@/scene/common/panels/JoinTable";
import { LobbyList } from "@/scene/common/panels/LobbyList";
import { NewTable } from "@/scene/common/panels/NewTable";
import { ShareTable } from "@/scene/common/panels/ShareTable";
import { currentTableAtom } from "@/state/table";
import type { TableDialog } from "@/state/tableAtoms";

export default function TableScreens({ dialog }: { dialog: TableDialog }) {
  const table = useAtomValue(currentTableAtom) ?? MAIN_TABLE;
  switch (dialog) {
    case "lobby":
      return <LobbyList />;
    case "new":
      return <NewTable />;
    case "join":
      return <JoinTable />;
    case "invite":
      return <ShareTable code={table} />;
  }
}
