import { describe, expect, it } from "vitest";

// The same files vite.config.ts copies to BASIS_TRANSCODER_PATH.
const transcoderFiles = Object.keys(
  import.meta.glob(
    "/node_modules/three/examples/jsm/libs/basis/basis_transcoder.{js,wasm}",
  ),
);

describe("basis transcoder", () => {
  it("is installed where vite.config.ts copies it from", () => {
    expect(transcoderFiles.toSorted()).toEqual([
      "/node_modules/three/examples/jsm/libs/basis/basis_transcoder.js",
      "/node_modules/three/examples/jsm/libs/basis/basis_transcoder.wasm",
    ]);
  });
});
