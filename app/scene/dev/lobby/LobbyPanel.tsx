import { useEffect, useReducer, useState } from "react";
import type { ReactNode } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { copyText } from "@/lib/clipboard";
import type { LobbyLookName } from "@/lib/lobby";
import {
  atTableAtom,
  canShowFullAtom,
  firstFrameAtom,
  goToLobbyAtom,
  goToTableAtom,
  hasMoreTablesAtom,
  isLowHeldAtom,
  showMoreTablesAtom,
  stageAtom,
  swapsAtom,
  tablesAtom,
  tableViewAtom,
} from "@/scene/dev/lobby/lobbyAtoms";
import { LOBBY_TABLES, MORE_LOBBY_TABLES } from "@/scene/dev/lobby/lobbyTables";
import { TABLE_VIEWS } from "@/scene/dev/lobby/lobbyViews";
import { readingsText } from "@/scene/dev/lobby/readings";
import { statsAtom } from "@/scene/dev/statsAtom";
import { lobbyLookNameAtom } from "@/state/lobbyScene";

const READ_EVERY_MS = 1000;

function Choice({
  isOn,
  onClick,
  children,
}: {
  readonly isOn?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Button
      className="flex-auto px-1"
      variant={isOn === true ? "main" : "side"}
      size="side"
      aria-pressed={isOn}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function Row({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-0.5">
      {children}
    </div>
  );
}

/** Where you can go from the lobby. */
function Tables() {
  const tables = useAtomValue(tablesAtom);
  const goToTable = useSetAtom(goToTableAtom);
  return (
    <Row label="Go to">
      {tables.map((table) => (
        <Choice key={table.name} onClick={() => goToTable(table)}>
          {table.name.replace("-", " ")}
        </Choice>
      ))}
    </Row>
  );
}

const LOOKS: ReadonlyArray<{
  readonly name: LobbyLookName;
  readonly label: string;
}> = [
  { name: "dusk", label: "Dusk" },
  { name: "daylight", label: "Daylight" },
  { name: "teal", label: "Teal" },
];

/** The lobby's looks, to pick one from. */
function Looks() {
  const [look, setLook] = useAtom(lobbyLookNameAtom);
  return (
    <Row label="Look">
      {LOOKS.map(({ name, label }) => (
        <Choice key={name} isOn={name === look} onClick={() => setLook(name)}>
          {label}
        </Choice>
      ))}
    </Row>
  );
}

/** Back, and the views from the table you're at. */
function Views() {
  const at = useAtomValue(atTableAtom);
  const [view, setView] = useAtom(tableViewAtom);
  const goToLobby = useSetAtom(goToLobbyAtom);
  return (
    <Row label="View">
      <Choice onClick={goToLobby}>Lobby</Choice>
      {at !== null &&
        TABLE_VIEWS[at.game].map((each) => (
          <Choice
            key={each.label}
            isOn={each === view}
            onClick={() => setView(each)}
          >
            {each.label}
          </Choice>
        ))}
    </Row>
  );
}

/** The low table or the full one, to swap by hand once the full one has shown. */
function Swap() {
  const [isLowHeld, setIsLowHeld] = useAtom(isLowHeldAtom);
  return (
    <Row label="Table shown">
      <Choice isOn={isLowHeld} onClick={() => setIsLowHeld(true)}>
        Low table
      </Choice>
      <Choice isOn={!isLowHeld} onClick={() => setIsLowHeld(false)}>
        Full table
      </Choice>
    </Row>
  );
}

/** The page's readings, read again every second. */
function Readings() {
  const stage = useAtomValue(stageAtom);
  const first = useAtomValue(firstFrameAtom);
  const swaps = useAtomValue(swapsAtom);
  const [copied, setCopied] = useState<boolean | null>(null);
  const [, readAgain] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    const timer = window.setInterval(readAgain, READ_EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);

  const report =
    stage === null
      ? "The canvas hasn’t started"
      : readingsText(stage, first, swaps);
  return (
    <>
      <textarea
        readOnly
        aria-label="Readings"
        className="border-edge bg-surface-raised rounded-control
          focus-visible:focus-ring text-help h-40 w-full border-2 p-2"
        value={report}
      />
      <Row label="Copy">
        <Choice onClick={() => void copyText(report).then(setCopied)}>
          {copied === null && "Copy the readings"}
          {copied === true && "Copied"}
          {copied === false && "Select the text instead"}
        </Choice>
      </Row>
    </>
  );
}

function Controls({ onHide }: { readonly onHide: () => void }) {
  const at = useAtomValue(atTableAtom);
  const canShowFull = useAtomValue(canShowFullAtom);
  const hasMoreTables = useAtomValue(hasMoreTablesAtom);
  const showMoreTables = useSetAtom(showMoreTablesAtom);
  const [isStatsOn, setIsStatsOn] = useAtom(statsAtom);
  const [isReading, setIsReading] = useState(false);
  return (
    <div
      className="bg-surface bar:w-lg pointer-events-auto flex w-full flex-col
        gap-1 px-2 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
    >
      {isReading && <Readings />}
      {at === null ? <Tables /> : <Views />}
      {canShowFull && <Swap />}
      <Looks />
      <Row label="Page">
        <Choice
          isOn={!hasMoreTables}
          onClick={() => showMoreTables(false)}
        >{`${LOBBY_TABLES.length} tables`}</Choice>
        <Choice
          isOn={hasMoreTables}
          onClick={() => showMoreTables(true)}
        >{`${MORE_LOBBY_TABLES.length} tables`}</Choice>
        <Choice isOn={isStatsOn} onClick={() => setIsStatsOn(!isStatsOn)}>
          Stats
        </Choice>
        <Choice isOn={isReading} onClick={() => setIsReading(!isReading)}>
          Readings
        </Choice>
        <Choice onClick={onHide}>Hide</Choice>
      </Row>
    </div>
  );
}

/** Along the foot of the screen, every choice one tap away. */
export function LobbyPanel() {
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
