import { useEffect, useMemo } from "react";
import type { Object3D } from "three";
import { InstancedMesh, Matrix4 } from "three";

import { stoolPlacement, TABLE } from "@/lib/table";
import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
import {
  STOOL_MESH,
  TABLE_MESHES,
} from "@/scene/common/meshes/gltf/tableModel";
import {
  meshNode,
  useModelNodes,
} from "@/scene/common/meshes/gltf/useModelNodes";
import {
  isLit,
  LOW_MODEL_PATHS,
  LOW_SHADOW_MESHES,
  LOW_TABLE_MESHES,
} from "@/scene/lobby/lobbyModels";
import type { LowKind } from "@/scene/lobby/lobbyModels";
import { NodeMeshes } from "@/scene/lobby/NodeMeshes";
import { RouletteModel } from "@/scene/lobby/RouletteModel";

import type { GameName } from "../../../apiContract.ts";

function namedNode(
  path: AssetPath,
  nodes: Readonly<Record<string, Object3D>>,
  name: string,
): Object3D {
  const node = nodes[name];
  if (node === undefined) {
    throw new Error(`${path} has no node named ${name}`);
  }
  return node;
}

/** One draw for all seven, set once. drei's Instances writes every matrix again each frame. */
function LowStools({
  path,
  hasShadows,
}: {
  readonly path: AssetPath;
  readonly hasShadows: boolean;
}) {
  const stool = meshNode(path, useModelNodes(path), STOOL_MESH);
  const stools = useMemo(() => {
    const mesh = new InstancedMesh(
      stool.geometry,
      stool.material,
      TABLE.cupHolders.length,
    );
    const nodeMatrix = new Matrix4().compose(
      stool.position,
      stool.quaternion,
      stool.scale,
    );
    for (const [index, cupHolder] of TABLE.cupHolders.entries()) {
      const { x, z, rotationY } = stoolPlacement(cupHolder);
      mesh.setMatrixAt(
        index,
        new Matrix4()
          .makeRotationY(rotationY)
          .setPosition(x, 0, z)
          .multiply(nodeMatrix),
      );
    }
    mesh.castShadow = hasShadows;
    mesh.receiveShadow = hasShadows;
    return mesh;
  }, [stool, hasShadows]);
  useEffect(() => () => void stools.dispose(), [stools]);

  return <primitive object={stools} dispose={null} />;
}

function LowZones({
  game,
  path,
}: {
  readonly game: GameName;
  readonly path: AssetPath;
}) {
  const nodes = useModelNodes(path);
  return game === "roulette" ? (
    <RouletteModel path={path} />
  ) : (
    TABLE_MESHES.map((name) => (
      <ModelMesh key={name} mesh={meshNode(path, nodes, name)} />
    ))
  );
}

/** A table as the lobby shows it, with its shadow on the carpet, which stays once the full table has taken its place. */
export function LowTable({
  game,
  kind,
  isReplaced = false,
}: {
  readonly game: GameName;
  readonly kind: LowKind;
  /** Whether the full table is drawn in its place. */
  readonly isReplaced?: boolean;
}) {
  const path = LOW_MODEL_PATHS[game][kind];
  const nodes = useModelNodes(path);
  const hasShadows = isLit(kind);
  return (
    <>
      <NodeMeshes node={namedNode(path, nodes, LOW_SHADOW_MESHES[game])} />
      <group visible={!isReplaced}>
        {kind === "512" ? (
          <LowZones game={game} path={path} />
        ) : (
          <NodeMeshes
            node={namedNode(path, nodes, LOW_TABLE_MESHES[game])}
            hasShadows={hasShadows}
          />
        )}
        {game === "blackjack" && (
          <LowStools path={path} hasShadows={hasShadows} />
        )}
      </group>
    </>
  );
}
