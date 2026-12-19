import type { CompressedTexture, WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

// vite.config.ts copies the transcoder here from the installed three, so the
// loader and its transcoder always come from the same version.
export const BASIS_TRANSCODER_PATH = "/decoders/basis/";

// three applies anisotropy only when it first uploads a texture. loadAsync and
// GLTFLoader both load through load(), so setting it here covers every KTX2
// texture before its first frame.
export class AnisotropicKtx2Loader extends KTX2Loader {
  anisotropy = 1;

  override load(
    url: string,
    onLoad: (texture: CompressedTexture) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ): void {
    super.load(
      url,
      (texture) => {
        texture.anisotropy = this.anisotropy;
        onLoad(texture);
      },
      onProgress,
      onError,
    );
  }
}

// Every KTX2 texture loads through this one instance: each KTX2Loader starts
// its own transcoder workers.
const ktx2Loader = new AnisotropicKtx2Loader().setTranscoderPath(
  BASIS_TRANSCODER_PATH,
);
let supportDetected = false;

import.meta.hot?.dispose(() => {
  ktx2Loader.dispose();
});

export function getKtx2Loader(renderer: WebGLRenderer): KTX2Loader {
  if (!supportDetected) {
    ktx2Loader.detectSupport(renderer);
    ktx2Loader.anisotropy = renderer.capabilities.getMaxAnisotropy();
    supportDetected = true;
  }
  return ktx2Loader;
}
