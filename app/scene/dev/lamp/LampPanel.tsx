import { useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import type { PrimitiveAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import type { LampLight } from "@/scene/dev/lamp/lamp";
import {
  isTimingAtom,
  lampLightAtom,
  lampViewAtom,
  motionAtom,
  timingsAtom,
} from "@/scene/dev/lamp/lampAtoms";
import type { LampView, Motion } from "@/scene/dev/lamp/lampAtoms";
import { Choice, Row } from "@/scene/dev/PanelRow";
import { statsAtom } from "@/scene/dev/statsAtom";

type Option<Value> = { readonly value: Value; readonly label: string };

const LIGHTS: ReadonlyArray<Option<LampLight>> = [
  { value: "today", label: "Today’s light" },
  { value: "one", label: "One spotlight" },
  { value: "four", label: "Four spotlights" },
];
const VIEWS: ReadonlyArray<Option<LampView>> = [
  { value: "seat", label: "Seat" },
  { value: "close", label: "Close" },
  { value: "orbit", label: "Orbit" },
];
const MOTIONS: ReadonlyArray<Option<Motion>> = [
  { value: "moving", label: "Moving" },
  { value: "paused", label: "Paused" },
  { value: "none", label: "No moving pieces" },
];

function Options<Value>({
  label,
  options,
  picked,
}: {
  readonly label: string;
  readonly options: ReadonlyArray<Option<Value>>;
  readonly picked: PrimitiveAtom<Value>;
}) {
  const [value, setValue] = useAtom(picked);
  return (
    <Row label={label}>
      {options.map((option) => (
        <Choice
          key={option.label}
          isOn={option.value === value}
          onClick={() => setValue(() => option.value)}
        >
          {option.label}
        </Choice>
      ))}
    </Row>
  );
}

function Timings() {
  const timings = useAtomValue(timingsAtom);
  return (
    <div role="status" className="text-help">
      {timings.map(({ light, frameMs }, index) => (
        <div key={index}>
          {LIGHTS.find(({ value }) => value === light)?.label}:{" "}
          {frameMs.toFixed(2)} ms a frame
        </div>
      ))}
    </div>
  );
}

function Controls({ onHide }: { readonly onHide: () => void }) {
  const [isStatsOn, setIsStatsOn] = useAtom(statsAtom);
  const [isTiming, setIsTiming] = useAtom(isTimingAtom);
  return (
    <div
      className="bg-surface bar:w-lg pointer-events-auto flex w-full flex-col
        gap-1 px-2 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
    >
      <Timings />
      <Options label="Light" options={LIGHTS} picked={lampLightAtom} />
      <Options label="View" options={VIEWS} picked={lampViewAtom} />
      <Options label="Moving pieces" options={MOTIONS} picked={motionAtom} />
      <Row label="Page">
        <Choice isOn={isTiming} onClick={() => setIsTiming(true)}>
          Time this light
        </Choice>
        <Choice isOn={isStatsOn} onClick={() => setIsStatsOn(!isStatsOn)}>
          Stats
        </Choice>
        <Choice onClick={onHide}>Hide</Choice>
      </Row>
    </div>
  );
}

/** Along the foot of the screen, every choice one tap away. */
export function LampPanel() {
  const [isHidden, setIsHidden] = useState(false);
  return isHidden ? (
    <div className="p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
      <Button
        className="pointer-events-auto"
        variant="side"
        size="side"
        onClick={() => setIsHidden(false)}
      >
        Controls
      </Button>
    </div>
  ) : (
    <Controls onHide={() => setIsHidden(true)} />
  );
}
