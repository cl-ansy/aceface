import Canvas from "@/scene/Canvas";
import TableScene from "@/scene/common/scenes/TableScene";
import BlackjackScene from "@/scene/blackjack/BlackjackScene";
import { ui } from "@/scene/ui";

export default function Blackjack() {
  return (
    <>
      <div id="ui">
        <ui.Out />
      </div>
      <Canvas>
        <TableScene>
          <BlackjackScene />
        </TableScene>
      </Canvas>
    </>
  );
}
