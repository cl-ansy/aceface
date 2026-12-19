import type { WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

// vite.config.ts copies the transcoder here from the installed three, so the
// loader and its transcoder always come from the same version.
export const BASIS_TRANSCODER_PATH = "/decoders/basis/";

// Every KTX2 texture loads through this one instance: each KTX2Loader starts
// its own transcoder workers.
const ktx2Loader = new KTX2Loader().setTranscoderPath(BASIS_TRANSCODER_PATH);
let supportDetected = false;

export function getKtx2Loader(renderer: WebGLRenderer): KTX2Loader {
  if (!supportDetected) {
    ktx2Loader.detectSupport(renderer);
    supportDetected = true;
  }
  return ktx2Loader;
}
