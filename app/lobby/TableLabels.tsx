import { useLayoutEffect, useRef, useState } from "react";
import { Vector3 } from "three";
import type { RootState } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { BAR_ID, LOBBY_HEADER_ID } from "@/lib/barFocus";
import { formatAmount } from "@/lib/currency";
import type { Placement } from "@/lib/table";
import { cn } from "@/lib/utils";
import { labelPlaces } from "@/lobby/labelPlaces";
import type { Box, LabelledTable, LabelPlace } from "@/lobby/labelPlaces";
import {
  CLOSING,
  tableAction,
  tableActionLabel,
  tableTitle,
} from "@/lobby/lobbyText";
import { usePointing } from "@/lobby/usePointing";
import { isUpright } from "@/scene/roulette/camera/views";
import { seatTableAtom } from "@/state/lobby";
import {
  hasLabelsAtom,
  landingAtom,
  placedTablesAtom,
} from "@/state/lobbyScene";
import { switchTableAtom } from "@/state/switching";

import type { LobbyTableView } from "../../apiContract.ts";

type Seen = Pick<RootState, "camera" | "size">;

/** Over the felt and under the lamp. */
const OVER_TABLE_Y = 14;
/** Just over the felt. */
const BESIDE_TABLE_Y = 10;
/** Between a label and what's along the top and the foot of the screen. */
const MARGIN_PX = 8;

function onScreen(
  { x, z }: Placement,
  y: number,
  { camera, size }: Seen,
): { readonly x: number; readonly y: number } {
  const point = new Vector3(x, y, z).project(camera);
  return {
    x: ((point.x + 1) / 2) * size.width,
    y: ((1 - point.y) / 2) * size.height,
  };
}

function labelledTable(
  name: string,
  place: Placement,
  label: HTMLElement,
  seen: Seen,
): LabelledTable {
  const { position } = seen.camera;
  return {
    name,
    distance: position.distanceTo(
      new Vector3(place.x, BESIDE_TABLE_Y, place.z),
    ),
    over: onScreen(place, OVER_TABLE_Y, seen),
    besideY: onScreen(place, BESIDE_TABLE_Y, seen).y,
    width: label.offsetWidth,
    height: label.offsetHeight,
  };
}

/** What's between the lobby's header and its board, clear of a phone's notch, which the layer's padding is as wide as. */
function freeBox(layer: HTMLElement, { size }: Seen): Box {
  const { paddingLeft, paddingRight } = getComputedStyle(layer);
  const header = document.getElementById(LOBBY_HEADER_ID);
  const board = document.getElementById(BAR_ID);
  return {
    left: Number.parseFloat(paddingLeft) || 0,
    top: (header?.getBoundingClientRect().bottom ?? 0) + MARGIN_PX,
    right: size.width - (Number.parseFloat(paddingRight) || 0),
    bottom: (board?.getBoundingClientRect().top ?? size.height) - MARGIN_PX,
  };
}

function placeLabel(label: HTMLElement, place: LabelPlace | undefined): void {
  // Hidden, so Tab doesn't stop at it either.
  label.style.visibility = place === undefined ? "hidden" : "";
  if (place !== undefined) {
    label.style.transform = `translate(${Math.round(place.left)}px, ${Math.round(place.top)}px)`;
    label.dataset.notch = place.notchSide;
    label.style.setProperty("--notch", `${place.notch}px`);
  }
}

function FreeSeats({ seats, taken }: Pick<LobbyTableView, "seats" | "taken">) {
  const free = Math.max(seats - taken.length, 0);
  return free === 0 ? (
    <span>No seats free</span>
  ) : (
    <span>
      <span className="text-text font-bold">{free}</span>{" "}
      {free === 1 ? "seat free" : "seats free"}
    </span>
  );
}

function TableLabel({
  table,
  isTall,
  shown,
}: {
  readonly table: LobbyTableView;
  readonly isTall: boolean;
  readonly shown: Map<string, HTMLElement>;
}) {
  const isYours = useAtomValue(seatTableAtom) === table.name;
  const switchTable = useSetAtom(switchTableAtom);
  const pointing = usePointing(table.name);
  const title = tableTitle(table);
  const action = tableAction(table, isYours);
  return (
    <li
      ref={(element) => {
        if (element === null) {
          return;
        }
        shown.set(table.name, element);
        return () => {
          shown.delete(table.name);
        };
      }}
      {...pointing}
      className={cn(
        `bg-surface group pointer-events-auto absolute top-0 left-0 flex
        whitespace-nowrap`,
        isTall ? "min-w-32.5 flex-col gap-2.5 p-2.5" : "items-center gap-4 p-3",
      )}
    >
      <span
        aria-hidden
        className="bg-surface absolute size-3 rotate-45
          group-data-[notch=bottom]:bottom-0
          group-data-[notch=bottom]:left-(--notch)
          group-data-[notch=bottom]:-translate-x-1/2
          group-data-[notch=bottom]:translate-y-1/2
          group-data-[notch=left]:top-(--notch) group-data-[notch=left]:left-0
          group-data-[notch=left]:-translate-1/2"
      />
      <div className="relative">
        <h2 className="caps text-state">{title}</h2>
        <p
          className={cn(
            "text-text-muted mt-1 flex gap-x-4",
            isTall && "flex-col",
          )}
        >
          <span>Min {formatAmount(table.minBetCents)}</span>
          <FreeSeats seats={table.seats} taken={table.taken} />
        </p>
      </div>
      {action === null ? (
        <span className="relative">{CLOSING}</span>
      ) : (
        <Button
          // Brass means there's a seat for you.
          variant={action === "Watch" ? "side" : "main"}
          size="side"
          className="min-w-21"
          aria-label={tableActionLabel(action, title)}
          onClick={() => switchTable(table.name)}
        >
          {action}
        </Button>
      )}
    </li>
  );
}

function Labels({ getThree }: { readonly getThree: () => Seen }) {
  const tables = useAtomValue(placedTablesAtom);
  // A new one comes with each size of the screen, once the camera has moved for it.
  useAtomValue(landingAtom);
  const layer = useRef<HTMLUListElement>(null);
  const [shown] = useState(() => new Map<string, HTMLElement>());
  const isTall = isUpright(getThree().size);

  useLayoutEffect(() => {
    const placeAll = () => {
      if (layer.current === null) {
        return;
      }
      const seen = getThree();
      seen.camera.updateMatrixWorld();
      const labelled = tables.flatMap(({ table: { name }, place }) => {
        const label = shown.get(name);
        return label === undefined
          ? []
          : [labelledTable(name, place, label, seen)];
      });
      const places = new Map(
        labelPlaces(labelled, freeBox(layer.current, seen), isTall).map(
          (place) => [place.name, place],
        ),
      );
      for (const [name, label] of shown) {
        placeLabel(label, places.get(name));
      }
    };
    placeAll();
    // The board grows with a notice, and the words change with their font.
    const observer = new ResizeObserver(placeAll);
    for (const id of [LOBBY_HEADER_ID, BAR_ID]) {
      const element = document.getElementById(id);
      if (element !== null) {
        observer.observe(element);
      }
    }
    for (const label of shown.values()) {
      observer.observe(label);
    }
    return () => observer.disconnect();
  });

  return (
    <ul
      ref={layer}
      aria-label="Tables"
      className="px-safe-2 pointer-events-none fixed inset-0 -z-10
        overflow-clip"
    >
      {tables.map(({ table }) => (
        <TableLabel
          key={table.name}
          table={table}
          isTall={isTall}
          shown={shown}
        />
      ))}
    </ul>
  );
}

/** A label for each table in the lobby, with its key, while the camera is still and the list is folded. */
export function TableLabels({ getThree }: { readonly getThree: () => Seen }) {
  return useAtomValue(hasLabelsAtom) && <Labels getThree={getThree} />;
}
