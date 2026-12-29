import { useEffect, useMemo } from "react";
import type { Material, Mesh, MeshBasicMaterial, Object3D } from "three";
import {
  CustomBlending,
  DstColorFactor,
  InstancedMesh,
  Matrix4,
  OneFactor,
} from "three";

import { stoolPlacement, TABLE } from "@/lib/table";
import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import { STOOL_MESH } from "@/scene/common/meshes/gltf/tableModel";
import {
  meshNode,
  useModelNodes,
} from "@/scene/common/meshes/gltf/useModelNodes";
import {
  LOW_EDGE_MESHES,
  LOW_MODEL_PATHS,
  LOW_POOL_MESHES,
  LOW_SHADOW_MESHES,
  LOW_TABLE_MESHES,
} from "@/scene/lobby/lobbyModels";
import { NodeMeshes } from "@/scene/lobby/NodeMeshes";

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
function LowStools({ path }: { readonly path: AssetPath }) {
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
    return mesh;
  }, [stool]);
  useEffect(() => () => void stools.dispose(), [stools]);

  return <primitive object={stools} dispose={null} />;
}

function isBasicMaterial(material: Material): material is MeshBasicMaterial {
  return "isMeshBasicMaterial" in material;
}

/**
 * The lamp's light on the carpet. It multiplies what's drawn under it, so the
 * carpet's pile stays sharp, and its map holds colours as they are on screen,
 * so it takes no tone mapping.
 */
function Pool({ pool }: { readonly pool: Mesh }) {
  const material = [pool.material].flat().find(isBasicMaterial);
  if (material === undefined) {
    throw new Error(`${pool.name} has no unlit material`);
  }
  return (
    <mesh
      geometry={pool.geometry}
      position={pool.position}
      quaternion={pool.quaternion}
      scale={pool.scale}
    >
      <meshBasicMaterial
        map={material.map}
        blending={CustomBlending}
        blendSrc={DstColorFactor}
        blendDst={OneFactor}
        toneMapped={false}
        depthWrite={false}
        transparent
      />
    </mesh>
  );
}

/** three looks no further into a group that answers false, so the pointer never finds what's in it. */
function hitsNothing(): boolean {
  return false;
}

/** A table as the lobby shows it. Its shadow and its pool of light stay on the carpet once the full table has taken its place. */
export function LowTable({
  game,
  isEdgeLit = false,
  isReplaced = false,
}: {
  readonly game: GameName;
  /** Whether it's pointed at or picked. */
  readonly isEdgeLit?: boolean;
  /** Whether the full table is drawn in its place. */
  readonly isReplaced?: boolean;
}) {
  const path = LOW_MODEL_PATHS[game];
  const nodes = useModelNodes(path);
  return (
    <>
      <group raycast={hitsNothing}>
        <NodeMeshes node={namedNode(path, nodes, LOW_SHADOW_MESHES[game])} />
        <Pool pool={meshNode(path, nodes, LOW_POOL_MESHES[game])} />
        <group visible={isEdgeLit && !isReplaced}>
          <NodeMeshes node={namedNode(path, nodes, LOW_EDGE_MESHES[game])} />
        </group>
      </group>
      <group visible={!isReplaced}>
        <NodeMeshes node={namedNode(path, nodes, LOW_TABLE_MESHES[game])} />
        {game === "blackjack" && <LowStools path={path} />}
      </group>
    </>
  );
}
