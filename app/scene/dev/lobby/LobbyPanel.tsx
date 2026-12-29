import { useEffect, useReducer, useState } from "react";
import type { ReactNode } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { copyText } from "@/lib/clipboard";
import {
  atTableAtom,
  compareAtom,
  comparedGameAtom,
  firstFrameAtom,
  goToLobbyAtom,
  goToTableAtom,
  hasLandedAtom,
  hasMoreTablesAtom,
  isFullReadyAtom,
  isLowHeldAtom,
  lowKindAtom,
  showLowKindAtom,
  showMoreTablesAtom,
  stageAtom,
  swapsAtom,
  tablesAtom,
  tableViewAtom,
} from "@/scene/dev/lobby/lobbyAtoms";
import { LOBBY_TABLES, MORE_LOBBY_TABLES } from "@/scene/dev/lobby/lobbyTables";
import { TABLE_VIEWS } from "@/scene/dev/lobby/lobbyViews";
import { readingsText } from "@/scene/dev/lobby/readings";
import { ROW } from "@/scene/dev/lobby/TableRow";
import { statsAtom } from "@/scene/dev/statsAtom";
import { LOW_KINDS } from "@/scene/lobby/lobbyModels";
import type { LowKind } from "@/scene/lobby/lobbyModels";

import { GAME_NAMES } from "../../../../apiContract.ts";

const READ_EVERY_MS = 1000;

const KIND_LABELS: Readonly<Record<LowKind | "full", string>> = {
  "512": "512",
  flat: "Flat",
  baked512: "Baked 512",
  baked1024: "Baked 1024",
  full: "Full",
};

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
      className="flex-auto px-1.5"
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
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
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

/** The kind of low table, and at a table the full one too, to swap by hand. */
function Kinds() {
  const isAtTable = useAtomValue(atTableAtom) !== null;
  const hasLanded = useAtomValue(hasLandedAtom);
  const isFullReady = useAtomValue(isFullReadyAtom);
  const [isLowHeld, setIsLowHeld] = useAtom(isLowHeldAtom);
  const kind = useAtomValue(lowKindAtom);
  const showLowKind = useSetAtom(showLowKindAtom);
  const isFull = isAtTable && hasLanded && isFullReady && !isLowHeld;
  return (
    <Row label="Table shown">
      {LOW_KINDS.map((each) => (
        <Choice
          key={each}
          isOn={!isFull && each === kind}
          onClick={() => showLowKind(each)}
        >
          {KIND_LABELS[each]}
        </Choice>
      ))}
      {isAtTable && (
        <Choice isOn={isFull} onClick={() => setIsLowHeld(false)}>
          {isFullReady ? KIND_LABELS.full : "Loading"}
        </Choice>
      )}
    </Row>
  );
}

/** Each table's kind over it, as they stand in the row. */
function RowLabels() {
  return (
    <div className="caps text-side-phone fixed inset-x-0 top-1/4 flex">
      {ROW.map((kind) => (
        <span key={kind} className="flex-1 text-center">
          {KIND_LABELS[kind]}
        </span>
      ))}
    </div>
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
  const comparedGame = useAtomValue(comparedGameAtom);
  const hasMoreTables = useAtomValue(hasMoreTablesAtom);
  const showMoreTables = useSetAtom(showMoreTablesAtom);
  const compare = useSetAtom(compareAtom);
  const [isStatsOn, setIsStatsOn] = useAtom(statsAtom);
  const [isReading, setIsReading] = useState(false);
  const isInLobby = at === null && comparedGame === null;
  return (
    <div
      className="bg-surface bar:w-lg pointer-events-auto flex w-full flex-col
        gap-1 px-2 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
    >
      {isReading && <Readings />}
      {isInLobby ? <Tables /> : <Views />}
      {comparedGame === null && <Kinds />}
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
      <div className="bar:block hidden">
        <Row label="Side by side">
          {GAME_NAMES.map((game) => (
            <Choice
              key={game}
              isOn={game === comparedGame}
              onClick={() => compare(game)}
            >
              Compare {game}
            </Choice>
          ))}
        </Row>
      </div>
    </div>
  );
}

/** Along the foot of the screen, every choice one tap away. */
export function LobbyPanel() {
  const [isHidden, setIsHidden] = useState(false);
  const isComparing = useAtomValue(comparedGameAtom) !== null;
  return (
    <>
      {isComparing && <RowLabels />}
      {isHidden ? (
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
      )}
    </>
  );
}
