import { describe, expect, it } from "vitest";
import { MeshStandardMaterial, Texture } from "three";

import { setAnisotropy } from "@/scene/common/loaders/anisotropy";

const ANISOTROPY = 16;

describe("setAnisotropy", () => {
  it("sets every texture a material holds", () => {
    const material = new MeshStandardMaterial({
      map: new Texture(),
      normalMap: new Texture(),
      roughnessMap: new Texture(),
    });

    setAnisotropy(material, ANISOTROPY);

    expect([
      material.map?.anisotropy,
      material.normalMap?.anisotropy,
      material.roughnessMap?.anisotropy,
    ]).toEqual([ANISOTROPY, ANISOTROPY, ANISOTROPY]);
  });

  it("sets the textures of every material in a list", () => {
    const face = new MeshStandardMaterial({ map: new Texture() });
    const back = new MeshStandardMaterial({ map: new Texture() });

    setAnisotropy([face, back], ANISOTROPY);

    expect([face.map?.anisotropy, back.map?.anisotropy]).toEqual([
      ANISOTROPY,
      ANISOTROPY,
    ]);
  });
});
