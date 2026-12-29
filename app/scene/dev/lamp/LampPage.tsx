import { LampPanel } from "@/scene/dev/lamp/LampPanel";
import { LampScene } from "@/scene/dev/lamp/LampScene";
import { scene, ui } from "@/scene/ui";

/** The blackjack table under the lamp designed in Blender, to see whether live light can match it. It has no table to connect to. */
export default function LampPage() {
  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-10 flex flex-col
          justify-end"
      >
        <ui.Out />
        <LampPanel />
      </div>
      <scene.In>
        <LampScene />
      </scene.In>
    </>
  );
}
