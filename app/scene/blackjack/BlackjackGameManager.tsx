import TablePlayer from "@/scene/blackjack/TablePlayer";
import { Announcement } from "@/scene/blackjack/Announcement";
import { BottomBar } from "@/scene/blackjack/BottomBar";
import { HandBadges } from "@/scene/blackjack/HandBadges";
import { ui } from "@/scene/ui";

export default function BlackjackGameManager() {
  return (
    <>
      <ui.In>
        <Announcement />
        <BottomBar />
      </ui.In>
      <HandBadges />
      <TablePlayer />
    </>
  );
}
