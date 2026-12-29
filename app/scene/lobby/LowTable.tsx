import { useEffect, useMemo } from "react";
import type { Mesh } from "three";
import { Box3, InstancedMesh, Matrix4, MeshBasicMaterial } from "three";
import { useFrame } from "@react-three/fiber";

import { EDGE_LOOK } from "@/lib/lobby";
import { stoolPlacement, TABLE } from "@/lib/table";
import { lampLevel } from "@/scene/common/lighting/lampLevel";
import { STOOL_MESH } from "@/scene/common/meshes/gltf/tableModel";
import { meshNode } from "@/scene/common/meshes/gltf/useModelNodes";
import type { ModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import { basicMaterial } from "@/scene/common/room/floorLight";
import {
  LOW_EDGE_MESHES,
  LOW_MODEL_PATHS,
  LOW_SHADOW_MESHES,
  LOW_TABLE_MESHES,
} from "@/scene/lobby/lobbyModels";
import { NodeMesh } from "@/scene/lobby/NodeMesh";

import type { GameName } from "../../../apiContract.ts";

/** A copy of a mesh's material, baked at a seat's light, as bright as the lamps are. */
function useLampLit(mesh: Mesh): MeshBasicMaterial {
  const { material, color } = useMemo(() => {
    const baked = basicMaterial(mesh);
    return { material: baked.clone(), color: baked.color };
  }, [mesh]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    material.color.copy(color).multiplyScalar(lampLevel.value);
  });
  return material;
}

function LowBody({ mesh }: { readonly mesh: Mesh }) {
  return <NodeMesh mesh={mesh} material={useLampLit(mesh)} />;
}

/** One draw for all seven, set once. drei's Instances writes every matrix again each frame. */
function LowStools({ stool }: { readonly stool: Mesh }) {
  const material = useLampLit(stool);
  const stools = useMemo(() => {
    const mesh = new InstancedMesh(
      stool.geometry,
      material,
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
    return mesh;
  }, [stool, material]);
  useEffect(() => () => void stools.dispose(), [stools]);

  return <primitive object={stools} dispose={null} />;
}

/** The line of light under a table's rail. */
function Edge({ mesh }: { readonly mesh: Mesh }) {
  const { color, stretch } = EDGE_LOOK;
  const material = useMemo(
    () => new MeshBasicMaterial({ color, toneMapped: false }),
    [color],
  );
  useEffect(() => () => material.dispose(), [material]);
  // Down from its top, which is against the rail.
  const top = useMemo(() => new Box3().setFromObject(mesh).max.y, [mesh]);
  return (
    <group position-y={top * (1 - stretch)} scale-y={stretch}>
      <NodeMesh mesh={mesh} material={material} />
    </group>
  );
}

/** three looks no further into a group that answers false, so the pointer never finds what's in it. */
function hitsNothing(): boolean {
  return false;
}

/** A table as the lobby shows it. Its shadow stays on the floor once the full table has taken its place. */
export function LowTable({
  game,
  nodes,
  isEdgeLit = false,
  isReplaced = false,
}: {
  readonly game: GameName;
  /** The game's file, loaded once above every table that draws from it, since the first to unmount would free it for all. */
  readonly nodes: ModelNodes;
  /** Whether it's pointed at or picked. */
  readonly isEdgeLit?: boolean;
  /** Whether the full table is drawn in its place. */
  readonly isReplaced?: boolean;
}) {
  const mesh = (name: string) => meshNode(LOW_MODEL_PATHS[game], nodes, name);
  return (
    <>
      <group raycast={hitsNothing}>
        <NodeMesh mesh={mesh(LOW_SHADOW_MESHES[game])} />
        <group visible={isEdgeLit && !isReplaced}>
          <Edge mesh={mesh(LOW_EDGE_MESHES[game])} />
        </group>
      </group>
      <group visible={!isReplaced}>
        <LowBody mesh={mesh(LOW_TABLE_MESHES[game])} />
        {game === "blackjack" && <LowStools stool={mesh(STOOL_MESH)} />}
      </group>
    </>
  );
}
