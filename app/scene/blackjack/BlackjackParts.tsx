import TablePlayer from "@/scene/blackjack/pieces/TablePlayer";
import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import { HandBadges } from "@/scene/blackjack/badges/HandBadges";
import { Announcement } from "@/scene/common/hud/Announcement";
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
