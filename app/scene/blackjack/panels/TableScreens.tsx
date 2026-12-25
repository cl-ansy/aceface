import { useAtomValue } from "jotai";

import { JoinTable } from "@/scene/blackjack/panels/JoinTable";
import { LobbyList } from "@/scene/blackjack/panels/LobbyList";
import { NewTable } from "@/scene/blackjack/panels/NewTable";
import { ShareTable } from "@/scene/blackjack/panels/ShareTable";
import { currentTableAtom } from "@/state/blackjackAtoms";
import type { TableDialog } from "@/state/tableAtoms";

export default function TableScreens({ dialog }: { dialog: TableDialog }) {
  const table = useAtomValue(currentTableAtom);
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
