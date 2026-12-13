import type {
  AerialPhotoRecord,
  AutoAlignCandidate,
  AutoAlignResult,
  QuarterRotation,
} from '../types/aerial';
import { quadCentroid } from './geometry';
import { buildIiifImageUrl } from './iiif';

const NLSC_ORTHO_TILE = (z: number, x: number, y: number) =>
  `https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/${z}/${y}/${x}`;

function lngLatToWorldPx(lng: number, lat: number, z: number): [number, number] {
  const scale = 256 * Math.pow(2, z);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return [x, y];
}

function loadCorsImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/**
 * Compute a slightly smoothed Sobel gradient magnitude map from RGBA image data.
 * Edge magnitude is strongly invariant to B&W vs color and lighting differences
 * between 1947 aerial scans and modern orthophotos (rivers, coastlines, major roads).
 */
function computeEdgeMap(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    gray[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
  }

  // Light 3x3 box blur to suppress scan grain & small buildings
  const smooth = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      smooth[idx] =
        (gray[idx - w - 1] +
          gray[idx - w] +
          gray[idx - w + 1] +
          gray[idx - 1] +
          gray[idx] +
          gray[idx + 1] +
          gray[idx + w - 1] +
          gray[idx + w] +
          gray[idx + w + 1]) /
        9;
    }
  }

  // Sobel gradient magnitude
  const edges = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -smooth[idx - w - 1] +
        smooth[idx - w + 1] -
        2 * smooth[idx - 1] +
        2 * smooth[idx + 1] -
        smooth[idx + w - 1] +
        smooth[idx + w + 1];
      const gy =
        -smooth[idx - w - 1] -
        2 * smooth[idx - w] -
        smooth[idx - w + 1] +
        smooth[idx + w - 1] +
        2 * smooth[idx + w] +
        smooth[idx + w + 1];
      edges[idx] = Math.hypot(gx, gy);
    }
  }

  // Soft 3x3 dilation/blur on edges so slightly shifted rivers/roads overlap smoothly
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      out[idx] =
        (edges[idx - w - 1] +
          edges[idx - w] +
          edges[idx - w + 1] +
          edges[idx - 1] +
          2 * edges[idx] +
          edges[idx + 1] +
          edges[idx + w - 1] +
          edges[idx + w] +
          edges[idx + w + 1]) /
        10;
    }
  }
  return out;
}

function rotateImageDataQuarter(
  src: Float32Array,
  size: number,
  quarter: QuarterRotation
): Float32Array {
  if (quarter === 0) return src;
  const dst = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const val = src[y * size + x];
      let nx = x;
      let ny = y;
      if (quarter === 1) {
        nx = size - 1 - y;
        ny = x;
      } else if (quarter === 2) {
        nx = size - 1 - x;
        ny = size - 1 - y;
      } else if (quarter === 3) {
        nx = y;
        ny = size - 1 - x;
      }
      dst[ny * size + nx] = val;
    }
  }
  return dst;
}

function downsample2x(src: Float32Array, w: number, h: number): Float32Array {
  const nw = Math.floor(w / 2);
  const nh = Math.floor(h / 2);
  const dst = new Float32Array(nw * nh);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const i = (y * 2) * w + x * 2;
      dst[y * nw + x] = (src[i] + src[i + 1] + src[i + w] + src[i + w + 1]) * 0.25;
    }
  }
  return dst;
}

function normalizedCrossCorrelation(
  modern: Float32Array,
  mw: number,
  tmpl: Float32Array,
  tw: number,
  ox: number,
  oy: number
): number {
  let sumM = 0;
  let sumT = 0;
  const margin = 3; // ignore outer border artifacts
  const count = (tw - margin * 2) * (tw - margin * 2);
  for (let y = margin; y < tw - margin; y++) {
    const mRow = (oy + y) * mw + ox;
    const tRow = y * tw;
    for (let x = margin; x < tw - margin; x++) {
      sumM += modern[mRow + x];
      sumT += tmpl[tRow + x];
    }
  }
  const meanM = sumM / count;
  const meanT = sumT / count;

  let num = 0;
  let denM = 0;
  let denT = 0;
  for (let y = margin; y < tw - margin; y++) {
    const mRow = (oy + y) * mw + ox;
    const tRow = y * tw;
    for (let x = margin; x < tw - margin; x++) {
      const dm = modern[mRow + x] - meanM;
      const dt = tmpl[tRow + x] - meanT;
      num += dm * dt;
      denM += dm * dm;
      denT += dt * dt;
    }
  }
  const denom = Math.sqrt(denM * denT);
  return denom > 1e-6 ? num / denom : 0;
}

/**
 * Pure-browser coarse auto-alignment:
 * Fetches NLSC modern orthophoto tiles around the photo's footprint + 519px IIIF old scan,
 * computes Sobel edge maps, and runs coarse-to-fine NCC across all 4 quadrant rotations
 * (0°, 90°, 180°, 270°) + ±25% translation search (~±1.4km).
 */
export async function runBrowserAutoAlign(
  photo: AerialPhotoRecord,
  cropPct = 4.5
): Promise<AutoAlignResult> {
  const t0 = performance.now();
  const quad = photo.quad;
  const [cx, cy] = quadCentroid(quad);
  const cosLat = Math.cos((cy * Math.PI) / 180);

  // Local photo top-edge orientation & width/height in degrees (cosine-adjusted)
  const topDx = (quad[1][0] - quad[0][0]) * cosLat;
  const topDy = quad[1][1] - quad[0][1];
  const photoAxisRad = Math.atan2(topDy, topDx); // math angle of TL->TR
  const spanW = Math.hypot(topDx, topDy);
  const spanH = Math.hypot(
    (quad[3][0] - quad[0][0]) * cosLat,
    quad[3][1] - quad[0][1]
  );

  // Pick WMTS zoom where photo width is ~160–320 px
  const z = spanW > 0.09 ? 12 : 13;
  const [cwx, cwy] = lngLatToWorldPx(cx, cy, z);
  const [tlx, tly] = lngLatToWorldPx(quad[0][0], quad[0][1], z);
  const [trx, tryy] = lngLatToWorldPx(quad[1][0], quad[1][1], z);
  const [blx, bly] = lngLatToWorldPx(quad[3][0], quad[3][1], z);
  const worldQuadW = Math.hypot(trx - tlx, tryy - tly);
  const worldQuadH = Math.hypot(blx - tlx, bly - tly);

  // Build search canvas: 192x192 covering 1.5x photo width/height (allows ±25% shift)
  const M_SIZE = 192;
  const T_SIZE = 128; // template size = M_SIZE / 1.5
  const searchRadiusPx = (Math.max(worldQuadW, worldQuadH) * 1.5) / 2;

  const minTileX = Math.floor((cwx - searchRadiusPx * 1.3) / 256);
  const maxTileX = Math.floor((cwx + searchRadiusPx * 1.3) / 256);
  const minTileY = Math.floor((cwy - searchRadiusPx * 1.3) / 256);
  const maxTileY = Math.floor((cwy + searchRadiusPx * 1.3) / 256);

  const tilePromises: Promise<{ tx: number; ty: number; img: HTMLImageElement } | null>[] = [];
  for (let ty = minTileY; ty <= maxTileY; ty++) {
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      tilePromises.push(
        loadCorsImage(NLSC_ORTHO_TILE(z, tx, ty))
          .then((img) => ({ tx, ty, img }))
          .catch(() => null)
      );
    }
  }

  const oldUrl = buildIiifImageUrl(photo, 519, true, cropPct);
  const [oldImg, tiles] = await Promise.all([
    loadCorsImage(oldUrl),
    Promise.all(tilePromises),
  ]);

  // Draw modern stitched orthophoto rotated to align with photo's local axes
  const modCanvas = document.createElement('canvas');
  modCanvas.width = M_SIZE;
  modCanvas.height = M_SIZE;
  const mCtx = modCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas 2D context unavailable');

  mCtx.fillStyle = '#000';
  mCtx.fillRect(0, 0, M_SIZE, M_SIZE);
  mCtx.save();
  mCtx.translate(M_SIZE / 2, M_SIZE / 2);
  // Rotate canvas by +photoAxisRad so photo's TL->TR edge becomes horizontal (+X)
  mCtx.rotate(photoAxisRad);
  const scaleToCanvasX = T_SIZE / Math.max(worldQuadW, 1);
  const scaleToCanvasY = T_SIZE / Math.max(worldQuadH, 1);
  mCtx.scale(scaleToCanvasX, scaleToCanvasY);
  for (const t of tiles) {
    if (!t) continue;
    mCtx.drawImage(t.img, t.tx * 256 - cwx, t.ty * 256 - cwy, 256, 256);
  }
  mCtx.restore();

  // Draw old photo onto T_SIZE x T_SIZE
  const oldCanvas = document.createElement('canvas');
  oldCanvas.width = T_SIZE;
  oldCanvas.height = T_SIZE;
  const oCtx = oldCanvas.getContext('2d');
  if (!oCtx) throw new Error('Canvas 2D context unavailable');
  oCtx.drawImage(oldImg, 0, 0, T_SIZE, T_SIZE);

  const modernEdge = computeEdgeMap(
    mCtx.getImageData(0, 0, M_SIZE, M_SIZE).data,
    M_SIZE,
    M_SIZE
  );
  const oldEdge0 = computeEdgeMap(
    oCtx.getImageData(0, 0, T_SIZE, T_SIZE).data,
    T_SIZE,
    T_SIZE
  );

  const modernCoarse = downsample2x(modernEdge, M_SIZE, M_SIZE); // 96x96
  const mCoarseW = M_SIZE / 2;
  const tCoarseW = T_SIZE / 2; // 64x64
  const maxShiftCoarse = mCoarseW - tCoarseW; // 32
  const maxShiftFine = M_SIZE - T_SIZE; // 64
  const zeroShiftFine = maxShiftFine / 2; // 32

  const candidates: AutoAlignCandidate[] = [];

  for (const q of [0, 1, 2, 3] as QuarterRotation[]) {
    const oldEdgeQ = rotateImageDataQuarter(oldEdge0, T_SIZE, q);
    const oldCoarseQ = downsample2x(oldEdgeQ, T_SIZE, T_SIZE);

    // Stage 1: Coarse search (step 2 on 96x96 -> 17x17)
    let bestCx = maxShiftCoarse / 2;
    let bestCy = maxShiftCoarse / 2;
    let bestCoarseScore = -Infinity;
    for (let oy = 0; oy <= maxShiftCoarse; oy += 2) {
      for (let ox = 0; ox <= maxShiftCoarse; ox += 2) {
        const s = normalizedCrossCorrelation(
          modernCoarse,
          mCoarseW,
          oldCoarseQ,
          tCoarseW,
          ox,
          oy
        );
        if (s > bestCoarseScore) {
          bestCoarseScore = s;
          bestCx = ox;
          bestCy = oy;
        }
      }
    }

    // Stage 2: Fine search around coarse peak (step 1 on 192x192)
    const fCenterX = bestCx * 2;
    const fCenterY = bestCy * 2;
    let bestFx = fCenterX;
    let bestFy = fCenterY;
    let bestFineScore = -Infinity;
    for (
      let oy = Math.max(0, fCenterY - 5);
      oy <= Math.min(maxShiftFine, fCenterY + 5);
      oy++
    ) {
      for (
        let ox = Math.max(0, fCenterX - 5);
        ox <= Math.min(maxShiftFine, fCenterX + 5);
        ox++
      ) {
        const s = normalizedCrossCorrelation(
          modernEdge,
          M_SIZE,
          oldEdgeQ,
          T_SIZE,
          ox,
          oy
        );
        if (s > bestFineScore) {
          bestFineScore = s;
          bestFx = ox;
          bestFy = oy;
        }
      }
    }

    // Convert canvas pixel shift (dxLocal, dyLocal) back to geographic (offsetLng, offsetLat)
    // Remember canvas +Y is south (-lat), canvas +X is along photoAxisRad
    const dxLocalDeg = ((bestFx - zeroShiftFine) / T_SIZE) * spanW;
    const dyLocalDeg = -((bestFy - zeroShiftFine) / T_SIZE) * spanH;

    const cosA = Math.cos(photoAxisRad);
    const sinA = Math.sin(photoAxisRad);
    const dEast = dxLocalDeg * cosA - dyLocalDeg * sinA;
    const dNorth = dxLocalDeg * sinA + dyLocalDeg * cosA;

    candidates.push({
      rotateQuarter: q,
      score: Number(bestFineScore.toFixed(4)),
      offsetLng: Number((dEast / cosLat).toFixed(6)),
      offsetLat: Number(dNorth.toFixed(6)),
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  return {
    best: candidates[0],
    candidates,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
