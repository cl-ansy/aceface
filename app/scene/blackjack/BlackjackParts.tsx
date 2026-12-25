import TablePlayer from "@/scene/blackjack/pieces/TablePlayer";
import { Announcement } from "@/scene/blackjack/Announcement";
import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import { HandBadges } from "@/scene/blackjack/badges/HandBadges";
import { ui } from "@/scene/ui";

export default function BlackjackParts() {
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
