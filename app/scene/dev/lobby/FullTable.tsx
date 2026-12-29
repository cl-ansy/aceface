import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { Camera, CompressedTexture, Group } from "three";
import { useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import Peeker from "@/scene/blackjack/pieces/Peeker";
import RackFloat from "@/scene/blackjack/pieces/RackFloat";
import { ROULETTE_MODEL_PATH } from "@/scene/common/meshes/gltf/rouletteModel";
import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import { useChipTexture } from "@/scene/common/meshes/useChipTexture";
import { gpuDone, nextRender } from "@/scene/dev/lobby/frames";
import { isFullReadyAtom, isFullShownAtom } from "@/scene/dev/lobby/lobbyAtoms";
import type { Stage } from "@/scene/dev/lobby/lobbyAtoms";
import { objectTextures } from "@/scene/dev/lobby/readings";
import { RouletteModel } from "@/scene/lobby/RouletteModel";

import type { GameName } from "../../../../apiContract.ts";

/** Uploads its maps a frame apart and compiles its shaders, all before it's drawn. */
async function warmUp(
  { gl, scene }: Stage,
  camera: Camera,
  group: Group,
  hasLeft: () => boolean,
): Promise<void> {
  for (const texture of objectTextures(group)) {
    if (hasLeft()) {
      return;
    }
    gl.initTexture(texture);
    await nextRender();
  }
  await gl.compileAsync(group, camera, scene);
  await gpuDone(gl);
}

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

/** Lists a map only a shader of our own samples, which no material has. */
function ShaderTextures({
  textures,
  children,
}: {
  readonly textures: ReadonlyArray<CompressedTexture>;
  readonly children: ReactNode;
}) {
  return <group userData={{ shaderTextures: textures }}>{children}</group>;
}

function FullBlackjack() {
  const chipTexture = useChipTexture();
  return (
    <ShaderTextures textures={[chipTexture]}>
      <TableMesh />
      <Stools />
      <Peeker />
      <RackFloat />
    </ShaderTextures>
  );
}

/** The game's own table, with nobody at it. */
export function FullModel({ game }: { readonly game: GameName }) {
  return game === "blackjack" ? (
    <FullBlackjack />
  ) : (
    <RouletteModel path={ROULETTE_MODEL_PATH} />
  );
}

/** The full table, which stays hidden until the camera is there. */
export function FullTable({ game }: { readonly game: GameName }) {
  return (
    <WarmedUp>
      <FullModel game={game} />
    </WarmedUp>
  );
}
