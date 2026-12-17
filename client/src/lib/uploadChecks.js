// Layer 1: instant browser-side image quality checks (size, brightness, contrast, sharpness).
// Runs on JPG and PNG files BEFORE compression and upload. PDFs skip this layer.

export const MIN_SIDE_PX = 600;
export const TARGET_WIDTH_PX = 800;
export const TILE_GRID = 4;
export const SHARP_TILE_FRACTION = 0.25; // sharpest quarter of tiles (4 of 16)
export const MIN_SHARPNESS = 60; // top-quarter Laplacian variance on 800px-wide grayscale
export const MIN_BRIGHTNESS = 35; // mean luminance (0-255)
export const MIN_CONTRAST_STD = 10; // grayscale standard deviation (0-255)

export const REJECTION_MESSAGES = {
  blurry: 'This photo looks blurry. Hold the phone steady, tap to focus, and retake it.',
  not_document: "This doesn't look like a document. Photograph a page, invoice, receipt, or form.",
  too_dark_or_small:
    'This photo is too dark (or too small) to read. Retake it with more light, closer to the page.',
};

async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      close: () => bitmap.close?.(),
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => URL.revokeObjectURL(url),
    };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/**
 * Pure grayscale pixel analysis (exported for unit testing without DOM canvas).
 * Computes mean brightness, contrast std dev, and top-quarter 4x4 tiled Laplacian variance.
 */
export function analyzeGrayscale(gray, width, height) {
  const n = width * height;
  if (n === 0 || width < 3 || height < 3) {
    return { meanBrightness: 0, contrastStd: 0, sharpness: 0, tileVariances: [] };
  }

  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const v = gray[i];
    sum += v;
    sumSq += v * v;
  }
  const meanBrightness = sum / n;
  const variance = Math.max(0, sumSq / n - meanBrightness * meanBrightness);
  const contrastStd = Math.sqrt(variance);

  // 4-neighbor discrete Laplacian variance per tile in a TILE_GRID x TILE_GRID grid
  const tileVariances = [];
  const tileW = Math.floor(width / TILE_GRID);
  const tileH = Math.floor(height / TILE_GRID);

  for (let ty = 0; ty < TILE_GRID; ty++) {
    const yStart = Math.max(1, ty * tileH);
    const yEnd = ty === TILE_GRID - 1 ? height - 1 : Math.min(height - 1, (ty + 1) * tileH);
    for (let tx = 0; tx < TILE_GRID; tx++) {
      const xStart = Math.max(1, tx * tileW);
      const xEnd = tx === TILE_GRID - 1 ? width - 1 : Math.min(width - 1, (tx + 1) * tileW);

      let lSum = 0;
      let lSumSq = 0;
      let count = 0;

      for (let y = yStart; y < yEnd; y++) {
        const row = y * width;
        for (let x = xStart; x < xEnd; x++) {
          const idx = row + x;
          const lap =
            gray[idx - 1] + gray[idx + 1] + gray[idx - width] + gray[idx + width] - 4 * gray[idx];
          lSum += lap;
          lSumSq += lap * lap;
          count++;
        }
      }

      if (count > 0) {
        const lMean = lSum / count;
        tileVariances.push(Math.max(0, lSumSq / count - lMean * lMean));
      } else {
        tileVariances.push(0);
      }
    }
  }

  const sorted = [...tileVariances].sort((a, b) => b - a);
  const topCount = Math.max(1, Math.ceil(sorted.length * SHARP_TILE_FRACTION));
  const sharpness = sorted.slice(0, topCount).reduce((a, b) => a + b, 0) / topCount;

  return { meanBrightness, contrastStd, sharpness, tileVariances };
}

/**
 * Runs Layer 1 checks on an image File.
 * Returns `{ ok: true, scores }` or `{ ok: false, code, message, scores }`.
 * Non-image files (e.g. PDFs) pass immediately.
 */
export async function checkImageQuality(file) {
  if (!file?.type?.startsWith('image/')) {
    return { ok: true, skipped: true };
  }

  const decoded = await decodeImage(file);
  try {
    const origWidth = decoded.width;
    const origHeight = decoded.height;
    const shorterSide = Math.min(origWidth, origHeight);

    const scale = TARGET_WIDTH_PX / origWidth;
    const w = TARGET_WIDTH_PX;
    const h = Math.max(3, Math.round(origHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    decoded.draw(ctx, w, h);

    const { data } = ctx.getImageData(0, 0, w, h);
    const gray = new Float32Array(w * h);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      gray[j] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }

    const { meanBrightness, contrastStd, sharpness } = analyzeGrayscale(gray, w, h);
    const scores = {
      origWidth,
      origHeight,
      shorterSide,
      meanBrightness: Number(meanBrightness.toFixed(1)),
      contrastStd: Number(contrastStd.toFixed(1)),
      sharpness: Number(sharpness.toFixed(1)),
    };

    if (import.meta.env.DEV) {
      console.log('[uploadChecks]', file.name || 'image', scores);
    }

    if (shorterSide < MIN_SIDE_PX || meanBrightness < MIN_BRIGHTNESS || contrastStd < MIN_CONTRAST_STD) {
      return {
        ok: false,
        code: 'too_dark_or_small',
        message: REJECTION_MESSAGES.too_dark_or_small,
        scores,
      };
    }

    if (sharpness < MIN_SHARPNESS) {
      return {
        ok: false,
        code: 'blurry',
        message: REJECTION_MESSAGES.blurry,
        scores,
      };
    }

    return { ok: true, scores };
  } finally {
    decoded.close();
  }
}
