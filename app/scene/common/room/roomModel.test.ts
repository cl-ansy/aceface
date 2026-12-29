import { expect, it } from "vitest";

import glbDataUrl from "/public/assets/models/Room.glb?inline";
import { LOBBY_MIXES } from "@/lib/testing/lobbyMixes";
import { readGltfJson } from "@/scene/common/meshes/gltf/testing";
import { floorNode, ROOM_NODES } from "@/scene/common/room/roomModel";

it("Room.glb has a mesh node for exactly the meshes the scene uses", () => {
  const meshNodes = readGltfJson(glbDataUrl)
    .nodes.filter((node) => node.mesh !== undefined)
    .map((node) => node.name);

  expect(meshNodes.toSorted()).toEqual([...ROOM_NODES].toSorted());
});

it.each(LOBBY_MIXES)("the file has a floor for $mix", ({ places }) => {
  expect(ROOM_NODES).toContain(floorNode(places));
});

it("numbers a floor by the corners that have a table", () => {
  expect(
    floorNode([
      { x: 26, z: 21 },
      { x: -26, z: -21 },
    ]),
  ).toBe("RoomFloor9");
});

it("has no floor for a lobby with no tables", () => {
  expect(floorNode([])).toBeNull();
});
