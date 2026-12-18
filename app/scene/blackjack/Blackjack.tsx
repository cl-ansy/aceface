import tunnel from "tunnel-rat";

import Canvas from "@/scene/Canvas";
import TableScene from "@/scene/common/scenes/TableScene";
import BlackjackScene from "@/scene/blackjack/BlackjackScene";

export const ui = tunnel();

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
