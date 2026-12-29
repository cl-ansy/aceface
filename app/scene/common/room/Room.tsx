import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { Group, Mesh, Object3D } from "three";
import { invalidate, useFrame } from "@react-three/fiber";

import { ROOM } from "@/lib/room";
import { lampLevel } from "@/scene/common/lighting/lampLevel";
import {
  isMesh,
  meshNode,
  useModelNodes,
} from "@/scene/common/meshes/gltf/useModelNodes";
import type { ModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import {
  basicMaterial,
  createFloorMaterial,
  createFloorUniforms,
  lightFloor,
} from "@/scene/common/room/floorLight";
import type { LitTable } from "@/scene/common/room/floorLight";
import {
  FLOOR_LIGHT_MESHES,
  floorNode,
  floorSurface,
  ROOM_LAMP_MESH,
  ROOM_MODEL_PATH,
} from "@/scene/common/room/roomModel";
import { NodeMesh } from "@/scene/lobby/NodeMesh";
import { Placed } from "@/scene/lobby/Placed";

function floorOf(nodes: ModelNodes, name: string): Object3D {
  const node = nodes[name];
  if (node === undefined) {
    throw new Error(`${ROOM_MODEL_PATH} has no ${name}`);
  }
  return node;
}

/** The floor with a bay for each of these tables, in the light of all their lamps. */
function Floor({
  name,
  nodes,
  tables,
}: {
  readonly name: string;
  readonly nodes: ModelNodes;
  readonly tables: ReadonlyArray<LitTable>;
}) {
  const { node, parts, uniforms } = useMemo(() => {
    const floor = floorOf(nodes, name);
    const lit = createFloorUniforms(floor, {
      blackjack: meshNode(ROOM_MODEL_PATH, nodes, FLOOR_LIGHT_MESHES.blackjack),
      roulette: meshNode(ROOM_MODEL_PATH, nodes, FLOOR_LIGHT_MESHES.roulette),
    });
    return {
      node: floor,
      uniforms: lit,
      parts: floor.children.filter(isMesh).map((mesh) => ({
        mesh,
        material: createFloorMaterial(
          mesh,
          floorSurface(basicMaterial(mesh).name),
          lit,
        ),
      })),
    };
  }, [nodes, name]);
  useEffect(
    () => () => {
      for (const { material } of parts) {
        material.dispose();
      }
    },
    [parts],
  );
  useLayoutEffect(() => {
    lightFloor(uniforms, tables);
    invalidate();
  }, [uniforms, tables]);
  return (
    <group
      position={node.position}
      quaternion={node.quaternion}
      scale={node.scale}
    >
      {parts.map(({ mesh, material }) => (
        <mesh key={mesh.uuid} geometry={mesh.geometry} material={material} />
      ))}
    </group>
  );
}

/** One over each table, as bright as the lamps are. All the way out at a table the camera is above them, and they would cover it. */
function Lamps({
  lamp,
  tables,
}: {
  readonly lamp: Mesh;
  readonly tables: ReadonlyArray<LitTable>;
}) {
  const material = useMemo(() => basicMaterial(lamp).clone(), [lamp]);
  useEffect(() => () => material.dispose(), [material]);
  const group = useRef<Group>(null);
  useFrame(({ camera }) => {
    material.color.setScalar(lampLevel.value);
    if (group.current !== null) {
      group.current.visible = camera.position.y < ROOM.lamp.height;
    }
  });
  return (
    <group ref={group}>
      {tables.map(({ place }) => (
        <Placed key={`${place.x} ${place.z}`} place={place}>
          <NodeMesh mesh={lamp} material={material} />
        </Placed>
      ))}
    </group>
  );
}

/** The floor under these tables and the lamps over them, in the lobby's axes. Past the floor there's nothing. */
export function Room({ tables }: { readonly tables: ReadonlyArray<LitTable> }) {
  const nodes = useModelNodes(ROOM_MODEL_PATH);
  const name = floorNode(tables.map(({ place }) => place));
  return (
    <>
      {name !== null && <Floor name={name} nodes={nodes} tables={tables} />}
      <Lamps
        lamp={meshNode(ROOM_MODEL_PATH, nodes, ROOM_LAMP_MESH)}
        tables={tables}
      />
    </>
  );
}
