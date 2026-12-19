import type { Material, Texture } from "three";

function isTexture(value: unknown): value is Texture {
  return (
    typeof value === "object" &&
    value !== null &&
    "isTexture" in value &&
    value.isTexture === true
  );
}

// three applies anisotropy when it uploads a texture, so set it before the
// first frame that draws the material.
export function setAnisotropy(
  material: Material | Array<Material>,
  anisotropy: number,
): void {
  const materials = Array.isArray(material) ? material : [material];
  for (const each of materials) {
    const values: Array<unknown> = Object.values(each);
    for (const value of values) {
      if (isTexture(value)) {
        value.anisotropy = anisotropy;
      }
    }
  }
}
