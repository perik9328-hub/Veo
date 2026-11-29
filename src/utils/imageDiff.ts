import { RegionBox } from '../types/translator';

const HASH_SIZE = 32;

export interface CapturedRegionFrame {
  base64: string;
  mimeType: string;
  signature: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
}

/**
 * Crops a normalized RegionBox from a video or image element, returns compressed JPEG base64
 * plus a 32x32 grayscale signature for fast local change detection.
 */
export function captureRegionFrame(
  source: HTMLVideoElement | HTMLImageElement,
  region: RegionBox | null,
  captureCanvas: HTMLCanvasElement,
  hashCanvas: HTMLCanvasElement
): CapturedRegionFrame | null {
  const naturalWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const naturalHeight =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

  if (!naturalWidth || !naturalHeight) {
    return null;
  }

  const box: RegionBox = region ?? { x: 0, y: 0, width: 1, height: 1 };
  const sx = Math.max(0, Math.round(box.x * naturalWidth));
  const sy = Math.max(0, Math.round(box.y * naturalHeight));
  const sw = Math.max(16, Math.min(naturalWidth - sx, Math.round(box.width * naturalWidth)));
  const sh = Math.max(16, Math.min(naturalHeight - sy, Math.round(box.height * naturalHeight)));

  // Scale down overly large captures to keep OCR fast and bandwidth low while preserving legibility
  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const outW = Math.max(16, Math.round(sw * scale));
  const outH = Math.max(16, Math.round(sh * scale));

  captureCanvas.width = outW;
  captureCanvas.height = outH;
  const ctx = captureCanvas.getContext('2d', { willReadFrequently: false });
  if (!ctx) return null;

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);

  // Downscale to 32x32 grayscale for perceptual diff
  hashCanvas.width = HASH_SIZE;
  hashCanvas.height = HASH_SIZE;
  const hashCtx = hashCanvas.getContext('2d', { willReadFrequently: true });
  if (!hashCtx) return null;

  hashCtx.drawImage(captureCanvas, 0, 0, HASH_SIZE, HASH_SIZE);
  const imgData = hashCtx.getImageData(0, 0, HASH_SIZE, HASH_SIZE).data;
  const signature = new Uint8Array(HASH_SIZE * HASH_SIZE);

  for (let i = 0; i < signature.length; i++) {
    const idx = i * 4;
    // Standard luminance
    signature[i] = Math.round(
      0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2]
    );
  }

  const dataUrl = captureCanvas.toDataURL('image/jpeg', 0.86);
  const base64 = dataUrl.split(',')[1] ?? '';

  return {
    base64,
    mimeType: 'image/jpeg',
    signature,
    pixelWidth: sw,
    pixelHeight: sh,
  };
}

/**
 * Returns percentage (0..100) of sampled blocks whose luminance changed meaningfully.
 */
export function computeSignatureDiffPercent(
  prev: Uint8Array | null,
  next: Uint8Array
): number {
  if (!prev || prev.length !== next.length) {
    return 100;
  }

  let changed = 0;
  const pixelThreshold = 14; // ignore subtle compression noise / cursor blink

  for (let i = 0; i < next.length; i++) {
    if (Math.abs(next[i] - prev[i]) > pixelThreshold) {
      changed++;
    }
  }

  return (changed / next.length) * 100;
}
