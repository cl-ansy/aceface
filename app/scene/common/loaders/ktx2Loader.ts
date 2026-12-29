import type { CompressedTexture, WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

// vite.config.ts copies the transcoder here from the installed three, so the
// loader and its transcoder always come from the same version.
export const BASIS_TRANSCODER_PATH = "/decoders/basis/";

// three applies anisotropy only when it first uploads a texture. load() hands
// its bytes to parse(), and GLTFLoader calls parse() directly for a texture
// embedded in a GLB, so setting it here covers every KTX2 texture before its
// first frame.
export class AnisotropicKtx2Loader extends KTX2Loader {
  anisotropy = 1;
  hasTranscoderFailed = false;

  override init(): Promise<void> {
    const transcoder = super.init();
    transcoder.catch(() => {
      this.hasTranscoderFailed = true;
    });
    return transcoder;
  }

  override parse(
    buffer: ArrayBuffer,
    onLoad?: (texture: CompressedTexture) => void,
    onError?: (error: unknown) => void,
  ): void {
    super.parse(
      buffer,
      (texture) => {
        texture.anisotropy = this.anisotropy;
        onLoad?.(texture);
      },
      onError,
    );
  }
}

// Every KTX2 texture loads through one instance at a time: each KTX2Loader
// starts its own transcoder workers.
let ktx2Loader: AnisotropicKtx2Loader | null = null;

import.meta.hot?.dispose(() => {
  ktx2Loader?.dispose();
});

export function getKtx2Loader(renderer: WebGLRenderer): KTX2Loader {
  if (ktx2Loader === null) {
    ktx2Loader = new AnisotropicKtx2Loader().setTranscoderPath(
      BASIS_TRANSCODER_PATH,
    );
    ktx2Loader.detectSupport(renderer);
    ktx2Loader.anisotropy = renderer.capabilities.getMaxAnisotropy();
  }
  return ktx2Loader;
}

// A KTX2Loader fetches its transcoder once and keeps that result, failed or
// not, for every later load, so a retry needs a new loader. One that has its
// transcoder stays, since disposing of it would leave whatever it's still
// loading, such as the lobby's low tables, waiting for good.
/** Says whether the transcoder had failed. */
export function resetKtx2Loader(): boolean {
  if (ktx2Loader?.hasTranscoderFailed !== true) {
    return false;
  }
  ktx2Loader.dispose();
  ktx2Loader = null;
  return true;
}
