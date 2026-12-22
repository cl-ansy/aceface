import type { WebGLProgramParametersWithUniforms } from "three";

export type ShaderSource = Pick<
  WebGLProgramParametersWithUniforms,
  "vertexShader" | "fragmentShader" | "uniforms"
>;

// A chunk renamed in a later three would otherwise leave the shader
// unpatched, and every instance would render blank.
export function replaceChunk(
  shader: string,
  chunk: string,
  code: string,
): string {
  const include = `#include <${chunk}>`;
  if (!shader.includes(include)) {
    throw new Error(`The shader patch found no ${include}`);
  }
  return shader.replace(include, code);
}
