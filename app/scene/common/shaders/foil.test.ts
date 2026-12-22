import { describe, expect, it } from "vitest";
import { ShaderLib, Vector3 } from "three";

import { patchFoilShader } from "@/scene/common/shaders/foil";

const PHASES = Array.from({ length: 100 }, (_, step) => step / 100);
// Green over red, in linear light. A card's red suits are under 0.1, and
// copper starts to read as red near 0.35.
const LEAST_GREEN = 0.45;
const VEC3 = String.raw`vec3\( ([\d., ]+) \)`;
const GOLD = new RegExp(
  String.raw`vec3 gold = ${VEC3} \+ ${VEC3} \* cos\( PI2 \* \( phase \+ ${VEC3} \) \);`,
);

function standardShader() {
  return {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  };
}

function patchedStandardShader() {
  const shader = standardShader();
  patchFoilShader(shader);
  return shader;
}

function parsedVec3(numbers: string | undefined): Vector3 {
  return new Vector3().fromArray((numbers ?? "").split(", ").map(Number));
}

/** The shader's own gold at each phase, worked out from its GLSL. */
function shaderGolds() {
  const match = GOLD.exec(patchedStandardShader().fragmentShader);
  if (match === null) {
    throw new Error("The foil shader has no gold of the form this test reads");
  }
  const base = parsedVec3(match[1]);
  const swing = parsedVec3(match[2]);
  const shift = parsedVec3(match[3]);
  return PHASES.map((phase) => {
    const channel = (axis: "x" | "y" | "z") =>
      base[axis] + swing[axis] * Math.cos(2 * Math.PI * (phase + shift[axis]));
    return { red: channel("x"), green: channel("y"), blue: channel("z") };
  });
}

describe("patchFoilShader", () => {
  it("never turns red, which would read as a diamond", () => {
    const greens = shaderGolds().map(({ red, green }) => green / red);

    expect(Math.min(...greens)).toBeGreaterThan(LEAST_GREEN);
  });

  it("stays warm, with less blue than green", () => {
    const blues = shaderGolds().map(({ green, blue }) => blue / green);

    expect(Math.max(...blues)).toBeLessThan(1);
  });

  it("colours the mark with the gold", () => {
    expect(patchedStandardShader().fragmentShader).toContain(
      "diffuseColor.rgb = mix( diffuseColor.rgb, gold * 0.6, foil );",
    );
  });

  it("passes the camera's direction to the fragment shader", () => {
    expect(patchedStandardShader().vertexShader).toContain(
      "vFoilView = ( cameraPosition",
    );
  });

  it.each(["vertexShader", "fragmentShader"] as const)(
    "declares the camera's direction in the %s",
    (stage) => {
      expect(patchedStandardShader()[stage]).toContain(
        "varying vec3 vFoilView;",
      );
    },
  );

  it("throws when a chunk it replaces is missing", () => {
    const shader = {
      ...standardShader(),
      fragmentShader: ShaderLib.standard.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "",
      ),
    };

    expect(() => {
      patchFoilShader(shader);
    }).toThrow("emissivemap_fragment");
  });
});
