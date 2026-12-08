import {
  getSafeDisplayImageUrl,
  validateUploadedImageFile,
} from './security';

export interface StripBackgroundResult {
  changed: boolean;
  foregroundBounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } | null;
}

interface RgbSample {
  r: number;
  g: number;
  b: number;
}

function perceptualColorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Weighted Euclidean distance scaled to ~0..255
  return Math.sqrt((2 * dr * dr + 4 * dg * dg + 3 * db * db) / 9);
}

function addRepresentativeSample(
  palette: RgbSample[],
  r: number,
  g: number,
  b: number,
  minDelta = 10,
  maxSamples = 24
) {
  if (palette.length >= maxSamples) return;
  for (let i = 0; i < palette.length; i++) {
    const s = palette[i];
    if (perceptualColorDist(r, g, b, s.r, s.g, s.b) < minDelta) {
      return;
    }
  }
  palette.push({ r, g, b });
}

/**
 * Removes white or colored studio backgrounds using edge-connected BFS flood fill
 * guarded by Sobel edge barriers so phone body colors, displays, and cameras remain untouched.
 */
export function stripBackgroundFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): StripBackgroundResult {
  const totalPixels = width * height;
  if (width < 4 || height < 4 || data.length < totalPixels * 4) {
    return { changed: false, foregroundBounds: null };
  }

  // 1. Check if image already has meaningful border transparency
  let borderCount = 0;
  let transparentBorderCount = 0;
  for (let x = 0; x < width; x++) {
    borderCount += 2;
    if (data[x * 4 + 3] < 235) transparentBorderCount++;
    if (data[((height - 1) * width + x) * 4 + 3] < 235) transparentBorderCount++;
  }
  for (let y = 1; y < height - 1; y++) {
    borderCount += 2;
    if (data[y * width * 4 + 3] < 235) transparentBorderCount++;
    if (data[(y * width + (width - 1)) * 4 + 3] < 235) transparentBorderCount++;
  }

  const alreadyTransparent =
    borderCount > 0 && transparentBorderCount / borderCount >= 0.1;

  if (alreadyTransparent) {
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return {
      changed: false,
      foregroundBounds:
        maxX >= minX && maxY >= minY ? { minX, minY, maxX, maxY } : null,
    };
  }

  // 2. Sample corner clusters & top/side border colors to build background palette
  const cornerOffsets: Array<[number, number]> = [
    [0, 0],
    [1, 0],
    [0, 1],
    [width - 1, 0],
    [width - 2, 0],
    [width - 1, 1],
    [0, height - 1],
    [1, height - 1],
    [0, height - 2],
    [width - 1, height - 1],
    [width - 2, height - 1],
    [width - 1, height - 2],
  ];

  const cornerPalette: RgbSample[] = [];
  for (const [cx, cy] of cornerOffsets) {
    const idx = (cy * width + cx) * 4;
    if (data[idx + 3] >= 200) {
      addRepresentativeSample(cornerPalette, data[idx], data[idx + 1], data[idx + 2], 8, 12);
    }
  }

  // Add sampled colors along top, left, and right borders that stay reasonably close
  // to corners (or extend smooth studio vertical gradients)
  const borderPalette: RgbSample[] = [...cornerPalette];
  const stepX = Math.max(1, Math.floor(width / 24));
  const stepY = Math.max(1, Math.floor(height / 24));

  const tryAddBorderSample = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (data[idx + 3] < 200) return;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    for (let i = 0; i < cornerPalette.length; i++) {
      const c = cornerPalette[i];
      if (perceptualColorDist(r, g, b, c.r, c.g, c.b) <= 55) {
        addRepresentativeSample(borderPalette, r, g, b, 9, 28);
        return;
      }
    }
  };

  for (let x = 0; x < width; x += stepX) {
    tryAddBorderSample(x, 0);
    tryAddBorderSample(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    tryAddBorderSample(0, y);
    tryAddBorderSample(width - 1, y);
  }

  if (borderPalette.length === 0) {
    return { changed: false, foregroundBounds: null };
  }

  const minPaletteDist = (r: number, g: number, b: number): number => {
    let best = 255;
    for (let i = 0; i < borderPalette.length; i++) {
      const s = borderPalette[i];
      const d = perceptualColorDist(r, g, b, s.r, s.g, s.b);
      if (d < best) best = d;
    }
    return best;
  };

  // 3. Precompute luminance & Sobel edge magnitude map
  const lum = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    lum[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
  }

  const edgeStrength = new Uint16Array(totalPixels);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const tl = lum[idx - width - 1];
      const tc = lum[idx - width];
      const tr = lum[idx - width + 1];
      const ml = lum[idx - 1];
      const mr = lum[idx + 1];
      const bl = lum[idx + width - 1];
      const bc = lum[idx + width];
      const br = lum[idx + width + 1];
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      edgeStrength[idx] = Math.min(65535, Math.round((Math.abs(gx) + Math.abs(gy)) / 4));
    }
  }

  // 4. Edge-connected BFS flood fill starting from background-matching perimeter pixels
  const bgMask = new Uint8Array(totalPixels); // 1 = background
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const idx = y * width + x;
    if (bgMask[idx] === 1) return;
    const o = idx * 4;
    const d = minPaletteDist(data[o], data[o + 1], data[o + 2]);
    if (d <= 44) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    const co = curr * 4;
    const cr = data[co];
    const cg = data[co + 1];
    const cb = data[co + 2];

    for (let dir = 0; dir < 4; dir++) {
      const nx = cx + dx[dir];
      const ny = cy + dy[dir];
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (bgMask[nIdx] === 1) continue;

      const no = nIdx * 4;
      const nr = data[no];
      const ng = data[no + 1];
      const nb = data[no + 2];

      const pDist = minPaletteDist(nr, ng, nb);
      const stepDiff = perceptualColorDist(cr, cg, cb, nr, ng, nb);
      const edge = edgeStrength[nIdx];

      // Allow pixel into background if it matches border studio backdrop
      // and does not cross a sharp device bezel edge
      const strongStudioMatch = pDist <= 34 && edge <= 42 && stepDiff <= 20;
      const smoothGradientMatch = pDist <= 58 && edge <= 26 && stepDiff <= 10;
      const ultraFlatBorderMatch = pDist <= 14 && stepDiff <= 12;

      if (strongStudioMatch || smoothGradientMatch || ultraFlatBorderMatch) {
        bgMask[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  if (tail === 0 || tail >= totalPixels * 0.99) {
    // Nothing removed OR entire canvas was uniform (don't erase a solid image)
    return { changed: false, foregroundBounds: null };
  }

  // 5. Clear background alpha, apply 1px soft anti-aliased feather & fringe decontamination
  const avgBg = borderPalette[0];
  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    if (bgMask[i] === 1) {
      data[o + 3] = 0;
      continue;
    }

    const x = i % width;
    const y = (i - x) / width;
    let touchesBg = false;
    for (let dir = 0; dir < 4; dir++) {
      const nx = x + dx[dir];
      const ny = y + dy[dir];
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        if (bgMask[ny * width + nx] === 1) {
          touchesBg = true;
          break;
        }
      }
    }

    if (touchesBg) {
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const d = minPaletteDist(r, g, b);
      if (d < 46) {
        const alphaRatio = Math.max(0.18, Math.min(1, (d - 10) / 36));
        data[o + 3] = Math.round(data[o + 3] * alphaRatio);
        // Gentle color decontamination to prevent white/colored halo on bezel edge
        if (alphaRatio < 0.95) {
          const inv = 1 / alphaRatio;
          data[o] = Math.max(0, Math.min(255, Math.round((r - (1 - alphaRatio) * avgBg.r) * inv)));
          data[o + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - alphaRatio) * avgBg.g) * inv)));
          data[o + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - alphaRatio) * avgBg.b) * inv)));
        }
      }
    }
  }

  // 6. Remove isolated 1px corner noise specks & compute tight foreground bounds
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const alpha = data[idx * 4 + 3];
      if (alpha <= 24) continue;

      let opaqueNeighbors = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (ox === 0 && oy === 0) continue;
          const nx = x + ox;
          const ny = y + oy;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            if (data[(ny * width + nx) * 4 + 3] > 24) {
              opaqueNeighbors++;
            }
          }
        }
      }

      if (opaqueNeighbors <= 1) {
        data[idx * 4 + 3] = 0;
        continue;
      }

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  return {
    changed: true,
    foregroundBounds:
      maxX >= minX && maxY >= minY ? { minX, minY, maxX, maxY } : null,
  };
}

function loadBrowserImage(src: string, crossOrigin?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function renderCroppedCanvas(
  sourceCanvas: HTMLCanvasElement,
  bounds: StripBackgroundResult['foregroundBounds']
): HTMLCanvasElement {
  if (!bounds) return sourceCanvas;
  const fgW = bounds.maxX - bounds.minX + 1;
  const fgH = bounds.maxY - bounds.minY + 1;
  if (fgW < 8 || fgH < 8) return sourceCanvas;

  const pad = Math.max(8, Math.round(Math.max(fgW, fgH) * 0.04));
  const outCanvas = document.createElement('canvas');
  outCanvas.width = fgW + pad * 2;
  outCanvas.height = fgH + pad * 2;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return sourceCanvas;

  outCtx.drawImage(
    sourceCanvas,
    bounds.minX,
    bounds.minY,
    fgW,
    fgH,
    pad,
    pad,
    fgW,
    fgH
  );
  return outCanvas;
}

const processedUrlCache = new Map<string, Promise<string>>();
let backgroundWorkQueue: Promise<void> = Promise.resolve();
let pendingBackgroundTasks = 0;

function waitForNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

function runSerializedIdleTask<T>(work: () => Promise<T>): Promise<T> {
  const shouldYieldFrame = pendingBackgroundTasks > 0;
  pendingBackgroundTasks += 1;
  const next = backgroundWorkQueue
    .then(async () => {
      if (shouldYieldFrame) {
        await waitForNextFrame();
      }
      return work();
    })
    .finally(() => {
      pendingBackgroundTasks = Math.max(0, pendingBackgroundTasks - 1);
    });
  backgroundWorkQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/**
 * Automatically strips white or colored backgrounds from any phone image URL
 * and caches a transparent Blob URL for smooth reuse across cards and modals.
 * Serialized per animation frame so mobile rendering stays smooth without a slow delay.
 * Falls back safely to the original URL if an external host blocks CORS canvas reads.
 */
export function getCleanStudioPhoneUrl(src: string): Promise<string> {
  const safeSrc = getSafeDisplayImageUrl(src);
  if (!safeSrc) return Promise.resolve('');
  if (safeSrc.startsWith('blob:')) return Promise.resolve(safeSrc);

  const cached = processedUrlCache.get(safeSrc);
  if (cached) return cached;

  const task = runSerializedIdleTask(async () => {
    try {
      const needsCrossOrigin = safeSrc.startsWith('https://');
      const img = await loadBrowserImage(
        safeSrc,
        needsCrossOrigin ? 'anonymous' : undefined
      );

      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 400) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || 300) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return safeSrc;

      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const result = stripBackgroundFromImageData(imageData.data, w, h);

      if (!result.changed) {
        return safeSrc;
      }

      ctx.putImageData(imageData, 0, 0);
      const outputCanvas = renderCroppedCanvas(canvas, result.foregroundBounds);

      const blob = await new Promise<Blob | null>((resolve) =>
        outputCanvas.toBlob(resolve, 'image/webp', 0.88)
      );
      if (!blob) {
        return outputCanvas.toDataURL('image/png');
      }
      return URL.createObjectURL(blob);
    } catch {
      return safeSrc;
    }
  });

  processedUrlCache.set(safeSrc, task);
  return task;
}

/**
 * Processes an admin-uploaded phone image file:
 * - Validates strict JPEG, PNG, WebP MIME type and 5 MB max file size before reading
 * - Removes white or colored studio background automatically
 * - Preserves full phone front & back, original colors, and camera details
 * - Exports compact transparent WebP (or PNG fallback) within Firestore's 290KB limit
 */
export async function processUploadedPhoneImageFile(file: File): Promise<string> {
  const fileCheck = validateUploadedImageFile(file);
  if (!fileCheck.valid) {
    throw new Error(fileCheck.error || 'Invalid image file.');
  }

  const fileDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await loadBrowserImage(fileDataUrl);
  const maxDim = 640;
  const scale = Math.min(
    1,
    maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
  );
  const w = Math.max(1, Math.round((img.naturalWidth || 400) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 300) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not process phone image.');
  }

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const result = stripBackgroundFromImageData(imageData.data, w, h);
  if (result.changed) {
    ctx.putImageData(imageData, 0, 0);
  }
  const outputCanvas = renderCroppedCanvas(canvas, result.foregroundBounds);

  const qualities = [0.88, 0.78, 0.68, 0.56];
  for (const q of qualities) {
    const webp = outputCanvas.toDataURL('image/webp', q);
    if (webp.startsWith('data:image/webp') && webp.length <= 285000) {
      return webp;
    }
  }

  // Fallback: downscale slightly and try WebP / PNG
  const smallCanvas = document.createElement('canvas');
  const downScale = Math.min(1, 460 / Math.max(outputCanvas.width, outputCanvas.height));
  smallCanvas.width = Math.max(1, Math.round(outputCanvas.width * downScale));
  smallCanvas.height = Math.max(1, Math.round(outputCanvas.height * downScale));
  const sCtx = smallCanvas.getContext('2d');
  if (!sCtx) {
    throw new Error('Could not optimize uploaded image.');
  }
  sCtx.drawImage(outputCanvas, 0, 0, smallCanvas.width, smallCanvas.height);

  const compactWebp = smallCanvas.toDataURL('image/webp', 0.78);
  if (compactWebp.startsWith('data:image/webp') && compactWebp.length <= 285000) {
    return compactWebp;
  }
  const compactPng = smallCanvas.toDataURL('image/png');
  if (compactPng.length <= 285000) {
    return compactPng;
  }
  throw new Error('Processed image is too large. Please choose a cleaner or smaller photo.');
}
