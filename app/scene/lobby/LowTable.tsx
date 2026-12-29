import { useEffect, useMemo } from "react";
import type { Material, Mesh } from "three";
import { Box3, InstancedMesh, Matrix4, MeshBasicMaterial } from "three";
import { useFrame } from "@react-three/fiber";

import { LOBBY_LOOK } from "@/lib/lobby";
import { stoolPlacement, TABLE } from "@/lib/table";
import { STOOL_MESH } from "@/scene/common/meshes/gltf/tableModel";
import { meshNode } from "@/scene/common/meshes/gltf/useModelNodes";
import type { ModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import {
  LOW_EDGE_MESHES,
  LOW_MODEL_PATHS,
  LOW_SHADOW_MESHES,
  LOW_TABLE_MESHES,
} from "@/scene/lobby/lobbyModels";
import { NodeMesh } from "@/scene/lobby/NodeMesh";
import { nearness } from "@/scene/lobby/shading";

import type { GameName } from "../../../apiContract.ts";

function isBasicMaterial(material: Material): material is MeshBasicMaterial {
  return "isMeshBasicMaterial" in material;
}

/** A copy of a mesh's material that eases from this many times the game's own light in the lobby to that light at a seat. */
function useBrightened(mesh: Mesh, brightness: number): MeshBasicMaterial {
  const { material, color } = useMemo(() => {
    const baked = [mesh.material].flat().find(isBasicMaterial);
    if (baked === undefined) {
      throw new Error(`${mesh.name} has no unlit material`);
    }
    return { material: baked.clone(), color: baked.color };
  }, [mesh]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    // By powers, so each step of the way looks as big as the last.
    material.color
      .copy(color)
      .multiplyScalar(brightness ** (1 - nearness.value));
  });
  return material;
}

function LowBody({
  mesh,
  brightness,
}: {
  readonly mesh: Mesh;
  readonly brightness: number;
}) {
  return <NodeMesh mesh={mesh} material={useBrightened(mesh, brightness)} />;
}

/** One draw for all seven, set once. drei's Instances writes every matrix again each frame. */
function LowStools({
  stool,
  brightness,
}: {
  readonly stool: Mesh;
  readonly brightness: number;
}) {
  const material = useBrightened(stool, brightness);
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
  const { color, stretch } = LOBBY_LOOK.edge;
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
  const { brightness } = LOBBY_LOOK;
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
        <LowBody
          mesh={mesh(LOW_TABLE_MESHES[game])}
          brightness={brightness[game]}
        />
        {game === "blackjack" && (
          <LowStools stool={mesh(STOOL_MESH)} brightness={brightness.stools} />
        )}
      </group>
    </>
  );
}
