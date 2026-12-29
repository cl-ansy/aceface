import { useEffect, useRef } from "react";
import type { Group } from "three";
import { Vector3 } from "three";
import { invalidate, useFrame } from "@react-three/fiber";

import { isBehindWall, LOBBY } from "@/lib/lobby";
import type { Placement } from "@/lib/table";
import {
  meshNode,
  useModelNodes,
} from "@/scene/common/meshes/gltf/useModelNodes";
import type { ModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import {
  LOBBY_BAR_END_MESH,
  LOBBY_BAY_MESH,
  LOBBY_CEILING_MESH,
  LOBBY_ENTRY_END_MESH,
  LOBBY_LAMP_MESH,
  LOBBY_MODEL_PATH,
  LOBBY_SIGN_MESH,
  LOBBY_WALL_MESH,
} from "@/scene/lobby/lobbyModels";
import { NodeMesh } from "@/scene/lobby/NodeMesh";
import { Placed } from "@/scene/lobby/Placed";

function LobbyMesh({
  nodes,
  name,
}: {
  readonly nodes: ModelNodes;
  readonly name: string;
}) {
  return <NodeMesh mesh={meshNode(LOBBY_MODEL_PATH, nodes, name)} />;
}

/**
 * The lobby and a lamp over each table. A table's camera can zoom out past
 * the walls and the ceiling, so each piece hides while the camera is on the
 * far side of it, and what's overhead hides at a table wherever the camera is.
 */
export function Lobby({
  places,
  isAtTable,
}: {
  /** Of the tables, for their lamps. */
  readonly places: ReadonlyArray<Placement>;
  /** Whether the camera has come to a table and not left it. */
  readonly isAtTable: boolean;
}) {
  const nodes = useModelNodes(LOBBY_MODEL_PATH);
  const lobby = useRef<Group>(null);
  const overhead = useRef<Group>(null);
  const walls = useRef<Group>(null);
  const sign = useRef<Group>(null);

  useEffect(() => {
    invalidate();
  }, [isAtTable]);

  useFrame(({ camera }) => {
    if (
      lobby.current === null ||
      overhead.current === null ||
      walls.current === null ||
      sign.current === null
    ) {
      return;
    }
    const eye = lobby.current.worldToLocal(
      camera.getWorldPosition(new Vector3()),
    );
    overhead.current.visible = !isAtTable && eye.y < LOBBY.height;
    sign.current.visible = eye.x < LOBBY.signX;
    for (const [index, bay] of LOBBY.bays.entries()) {
      const wall = walls.current.children[index];
      if (wall !== undefined) {
        wall.visible = !isBehindWall(bay, eye);
      }
    }
  });

  return (
    <group ref={lobby}>
      {LOBBY.bays.map((bay, index) => (
        <Placed key={index} place={bay}>
          <LobbyMesh nodes={nodes} name={LOBBY_BAY_MESH} />
        </Placed>
      ))}
      <group ref={walls}>
        {LOBBY.bays.map((bay, index) => (
          <Placed key={index} place={bay}>
            <LobbyMesh nodes={nodes} name={LOBBY_WALL_MESH} />
          </Placed>
        ))}
      </group>
      <Placed place={LOBBY.barEnd}>
        <LobbyMesh nodes={nodes} name={LOBBY_BAR_END_MESH} />
        <group ref={sign}>
          <LobbyMesh nodes={nodes} name={LOBBY_SIGN_MESH} />
        </group>
      </Placed>
      <Placed place={LOBBY.entryEnd}>
        <LobbyMesh nodes={nodes} name={LOBBY_ENTRY_END_MESH} />
      </Placed>
      <group ref={overhead}>
        <LobbyMesh nodes={nodes} name={LOBBY_CEILING_MESH} />
        {places.map((place) => (
          <Placed key={`${place.x} ${place.z}`} place={place}>
            <LobbyMesh nodes={nodes} name={LOBBY_LAMP_MESH} />
          </Placed>
        ))}
      </group>
    </group>
  );
}
