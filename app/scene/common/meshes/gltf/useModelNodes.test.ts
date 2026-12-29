// @vitest-environment happy-dom
import { cleanup, renderHook } from "@testing-library/react";
import { BoxGeometry, Mesh } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { useModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import { ROOM_MODEL_PATH } from "@/scene/common/room/roomModel";

const model = vi.hoisted(() => ({ nodes: {} }));
// There's no canvas to load it in.
vi.mock("@react-three/fiber", () => ({
  useThree: () => null,
  useLoader: () => model,
}));

afterEach(cleanup);

/** The lobby and a table outside it, both drawing the room, and whether the GPU's copy has been freed. */
function sharedRoom() {
  const geometry = new BoxGeometry();
  const freed = vi.fn();
  geometry.addEventListener("dispose", freed);
  model.nodes = { floor: new Mesh(geometry) };
  const lobby = renderHook(() => useModelNodes(ROOM_MODEL_PATH));
  const table = renderHook(() => useModelNodes(ROOM_MODEL_PATH));
  return { lobby, table, freed };
}

it("keeps a model on the GPU while something else draws from it", () => {
  const { table, freed } = sharedRoom();

  table.unmount();

  expect(freed).not.toHaveBeenCalled();
});

it("frees a model once nothing draws from it", () => {
  const { lobby, table, freed } = sharedRoom();

  table.unmount();
  lobby.unmount();

  expect(freed).toHaveBeenCalledOnce();
});
