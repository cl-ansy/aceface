import { useEffect, useMemo, useReducer, useState } from "react";
import { useAtomValue } from "jotai";
import type { Store } from "jotai";

import { parseScenario } from "@aceface/engine/blackjack/testing";
import type { Scenario } from "@aceface/engine/blackjack/testing";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import { buildReplay, createReplayTable } from "@/dev/replay";
import { cn } from "@/lib/utils";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import { bindTableConnection } from "@/state/bindTableConnection";

const SCENARIO_FILES = import.meta.glob<string>("/docs/scenarios/*.json", {
  query: "?raw",
  import: "default",
});
const SCENARIO_PATH = /^\/docs\/scenarios\/(.+)\.json$/;
const SCENARIO_IDS = Object.keys(SCENARIO_FILES).flatMap((path) => {
  const id = SCENARIO_PATH.exec(path)?.[1];
  return id === undefined ? [] : [id];
});
const FIRST_SCENARIO = "dealer-bust-pays-every-live-hand";
const DEFAULT_STEP_MS = 1500;
const SELECT =
  "rounded-control border-edge bg-surface-raised focus-visible:focus-ring h-11 border-2 px-2";

type Selection = { readonly scenario: Scenario; readonly variant: string };

async function loadScenario(id: string): Promise<Scenario> {
  const load = SCENARIO_FILES[`/docs/scenarios/${id}.json`];
  if (load === undefined) {
    throw new Error(`No scenario ${id}`);
  }
  return parseScenario(JSON.parse(await load()), id);
}

/** Plays a phase 3 scenario into the table, to tune the timeline's timing by eye. */
export default function ReplayPanel({
  store,
  timeline,
}: {
  store: Store;
  timeline: Timeline;
}) {
  const isDevPanelOpen = useAtomValue(devPanelOpenAtom, { store });
  const [scenarioId, setScenarioId] = useState(FIRST_SCENARIO);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [stepMs, setStepMs] = useState(DEFAULT_STEP_MS);
  const [reducedMotion, setReducedMotion] = useState(timeline.isInstant());
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    let isCurrent = true;
    void loadScenario(scenarioId).then((scenario) => {
      if (isCurrent) {
        setSelection({ scenario, variant: scenario.cases[0]?.variant ?? "" });
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [scenarioId]);

  const table = useMemo(
    () =>
      selection &&
      createReplayTable(buildReplay(selection.scenario, selection.variant)),
    [selection],
  );

  useEffect(() => {
    if (table === null) {
      return;
    }
    const unbind = bindTableConnection(store, table, timeline);
    const unsubscribe = table.subscribe(rerender);
    return () => {
      unsubscribe();
      unbind();
      table.close();
    };
  }, [table, store, timeline]);

  function act(command: () => void) {
    command();
    rerender();
  }

  return (
    <div
      className={cn(
        "bg-surface fixed top-12 left-0 z-20 flex w-80 flex-col gap-3 p-4",
        // Under the Dev panel on a phone, and beside it from `bar`.
        isDevPanelOpen && "bar:top-12 bar:left-56 top-48",
      )}
    >
      <div className="caps text-tab">Replay</div>
      <select
        aria-label="Scenario"
        className={SELECT}
        value={scenarioId}
        onChange={(event) => setScenarioId(event.target.value)}
      >
        {SCENARIO_IDS.map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>
      {selection && selection.scenario.cases.length > 1 && (
        <select
          aria-label="Variant"
          className={SELECT}
          value={selection.variant}
          onChange={(event) =>
            setSelection({ ...selection, variant: event.target.value })
          }
        >
          {selection.scenario.cases.map(({ variant }) => (
            <option key={variant} value={variant}>
              {variant}
            </option>
          ))}
        </select>
      )}
      {table && (
        <>
          <div>
            Step {table.position()} of {table.length}
          </div>
          <div className="flex flex-wrap gap-2">
            {table.isPlaying() ? (
              <Button
                variant="side"
                size="side"
                onClick={() => act(() => table.pause())}
              >
                Pause
              </Button>
            ) : (
              <Button
                variant="side"
                size="side"
                onClick={() => act(() => table.play(stepMs))}
              >
                Play
              </Button>
            )}
            <Button
              variant="side"
              size="side"
              onClick={() => act(() => table.step())}
            >
              Step
            </Button>
            <Button
              variant="side"
              size="side"
              onClick={() => act(() => table.reconnect())}
            >
              Reconnect
            </Button>
            <Button
              variant="side"
              size="side"
              onClick={() => selection && setSelection({ ...selection })}
            >
              Restart
            </Button>
          </div>
        </>
      )}
      <label className="flex items-center gap-2">
        Step every
        <Input
          aria-label="Step interval in milliseconds"
          className="w-24"
          inputMode="numeric"
          value={stepMs}
          onChange={(event) => setStepMs(Number(event.target.value) || 0)}
        />
        ms
      </label>
      <label className="flex items-center gap-2">
        <Switch
          checked={reducedMotion}
          onCheckedChange={(checked) => {
            timeline.setInstant("reducedMotion", checked, performance.now());
            setReducedMotion(checked);
          }}
        />
        Reduced motion
      </label>
    </div>
  );
}
