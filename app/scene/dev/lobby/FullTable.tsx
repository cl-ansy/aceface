import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { Group } from "three";
import { useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import DiscardHolder from "@/scene/blackjack/pieces/DiscardHolder";
import Peeker from "@/scene/blackjack/pieces/Peeker";
import RackFloat from "@/scene/blackjack/pieces/RackFloat";
import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import { isFullReadyAtom, isFullShownAtom } from "@/scene/dev/lobby/lobbyAtoms";
import { RouletteModel } from "@/scene/dev/lobby/RouletteModel";
import { warmUp } from "@/scene/lobby/warmUp";

import type { GameName } from "../../../../apiContract.ts";

/** Hides what's in it until it's ready to take the low table's place in one frame. */
function WarmedUp({ children }: { readonly children: ReactNode }) {
  const group = useRef<Group>(null);
  const isShown = useAtomValue(isFullShownAtom);
  const setIsReady = useSetAtom(isFullReadyAtom);
  const get = useThree((state) => state.get);

  useEffect(() => {
    const mounted = group.current;
    if (mounted === null) {
      return;
    }
    const { gl, scene, camera } = get();
    let left = false;
    const hasLeft = () => left;
    void warmUp({ gl, scene }, camera, mounted, hasLeft).then(() => {
      if (!hasLeft()) {
        setIsReady(true);
      }
    });
    return () => {
      left = true;
    };
  }, [get, setIsReady]);

  return (
    <group ref={group} visible={isShown}>
      {children}
    </group>
  );
}

function FullBlackjack() {
  return (
    <>
      <TableMesh />
      <Stools />
      <Peeker />
      <DiscardHolder />
      <RackFloat />
    </>
  );
}

/** The game's own table, with nobody at it. */
function FullModel({ game }: { readonly game: GameName }) {
  return game === "blackjack" ? <FullBlackjack /> : <RouletteModel />;
}

/** The full table, which stays hidden until the camera is there. */
export function FullTable({ game }: { readonly game: GameName }) {
  return (
    <WarmedUp>
      <FullModel game={game} />
    </WarmedUp>
  );
}
