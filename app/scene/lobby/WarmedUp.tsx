import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { Group } from "three";
import { useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import { warmUp } from "@/scene/lobby/warmUp";
import {
  isLandedAtom,
  isTableShownAtom,
  warmTableAtom,
} from "@/state/lobbyScene";

/**
 * Hides a table until the camera has landed and it can be drawn without a
 * stall, when it takes the low table's place in one frame. The loading band
 * shows if the camera gets there first.
 */
export function WarmedUp({
  table,
  children,
}: {
  readonly table: string;
  readonly children: ReactNode;
}) {
  const group = useRef<Group>(null);
  const isShown = useAtomValue(isTableShownAtom);
  const isLanded = useAtomValue(isLandedAtom);
  const setWarmTable = useSetAtom(warmTableAtom);
  const get = useThree((state) => state.get);

  useEffect(() => {
    const mounted = group.current;
    if (mounted === null) {
      return;
    }
    const { gl, scene, camera } = get();
    let left = false;
    const hasLeft = () => left;
    void warmUp({ gl, scene }, camera, mounted, hasLeft)
      .catch((error: unknown) => {
        // oxlint-disable-next-line no-console -- it shows all the same, with a stall
        console.error("The table didn't warm up", error);
      })
      .then(() => {
        if (!hasLeft()) {
          setWarmTable(table);
        }
      });
    return () => {
      left = true;
      setWarmTable(null);
    };
  }, [get, setWarmTable, table]);

  return (
    <>
      <group ref={group} visible={isShown}>
        {children}
      </group>
      {isLanded && !isShown && <LoadingProgress />}
    </>
  );
}
