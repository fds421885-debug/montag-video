import { renderOfflineMixWav } from '../audio/sfxEngine';
import { SCENES, START_OFFSET, TOTAL_DURATION } from '../data/timeline';
import { renderMontageFrame } from './canvasRenderer';

interface HeadlessRenderOptions {
  showCaptions: boolean;
  showChapterTag: boolean;
}

interface HeadlessBridge {
  waitForFonts: () => Promise<void>;
  getTimelineRange: (scope: 'full' | 'scene', sceneId?: number) => { startSec: number; endSec: number };
  renderAudioToBridge: (params: {
    voiceUrl: string;
    uploadUrl: string;
    startSec: number;
    endSec: number;
    voiceVol: number;
    sfxVol: number;
  }) => Promise<number>;
  renderFramesToBridge: (params: {
    uploadUrl: string;
    width: number;
    height: number;
    startSec: number;
    endSec: number;
    fps: number;
    startFrame: number;
    endFrame: number;
    options: HeadlessRenderOptions;
  }) => Promise<number>;
}

declare global {
  interface Window {
    __MONTAGE_RENDER__?: HeadlessBridge;
  }
}

let cachedCanvas: HTMLCanvasElement | null = null;
let cachedCtx: CanvasRenderingContext2D | null = null;

function ensureCanvas(width: number, height: number): CanvasRenderingContext2D {
  if (!cachedCanvas) {
    cachedCanvas = document.createElement('canvas');
  }
  if (cachedCanvas.width !== width || cachedCanvas.height !== height) {
    cachedCanvas.width = width;
    cachedCanvas.height = height;
    cachedCtx = cachedCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!cachedCtx) {
    cachedCtx = cachedCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!cachedCtx) {
    throw new Error('Unable to acquire 2D canvas context');
  }
  return cachedCtx;
}

export function installHeadlessRenderBridge(): void {
  window.__MONTAGE_RENDER__ = {
    async waitForFonts() {
      const loadAll = Promise.all([
        document.fonts.load('700 28px "Cairo"'),
        document.fonts.load('900 44px "Cairo"'),
        document.fonts.load('700 20px "JetBrains Mono"'),
        document.fonts.load('800 28px "Outfit"'),
      ]).then(() => document.fonts.ready);

      const timeout = new Promise<void>((resolve) => {
        setTimeout(resolve, 15000);
      });

      await Promise.race([loadAll, timeout]);
    },

    getTimelineRange(scope, sceneId) {
      if (scope === 'scene') {
        const scene = SCENES.find((s) => s.id === sceneId) ?? SCENES[0];
        return { startSec: scene.start, endSec: scene.end };
      }
      return { startSec: START_OFFSET, endSec: TOTAL_DURATION };
    },

    async renderAudioToBridge({ voiceUrl, uploadUrl, startSec, endSec, voiceVol, sfxVol }) {
      const resp = await fetch(voiceUrl);
      if (!resp.ok) {
        throw new Error(`Failed to fetch trimmed voice audio: ${resp.status}`);
      }
      const voiceBytes = await resp.arrayBuffer();
      const wavBytes = await renderOfflineMixWav(startSec, endSec, voiceBytes, voiceVol, sfxVol);
      const copyBuffer = new Uint8Array(wavBytes.byteLength);
      copyBuffer.set(wavBytes);
      const putResp = await fetch(uploadUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: copyBuffer.buffer,
      });
      if (!putResp.ok) {
        throw new Error(`Failed to upload mixed audio WAV: ${putResp.status}`);
      }
      return wavBytes.byteLength;
    },

    async renderFramesToBridge({
      uploadUrl,
      width,
      height,
      startSec,
      endSec,
      fps,
      startFrame,
      endFrame,
      options,
    }) {
      const ctx = ensureCanvas(width, height);
      let renderedCount = 0;
      let pendingUpload: Promise<void> | null = null;

      for (let f = startFrame; f < endFrame; f++) {
        const t = Math.min(endSec, startSec + f / fps);
        renderMontageFrame(ctx, width, height, t, options);
        const imageData = ctx.getImageData(0, 0, width, height);
        const raw = new Uint8Array(
          imageData.data.buffer,
          imageData.data.byteOffset,
          imageData.data.byteLength
        );

        if (pendingUpload) {
          await pendingUpload;
        }

        pendingUpload = fetch(uploadUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: raw,
        }).then((res) => {
          if (!res.ok) {
            throw new Error(`Bridge rejected frame ${f}: ${res.status}`);
          }
        });
        renderedCount++;
      }

      if (pendingUpload) {
        await pendingUpload;
      }

      return renderedCount;
    },
  };
}
