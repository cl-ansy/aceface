import StaticCards from "@/scene/blackjack/StaticCards";
import { TableHud } from "@/scene/blackjack/TableHud";

export default function BlackjackGameManager() {
  return (
    <>
      <TableHud />
      <StaticCards />
    </>
  );
}
