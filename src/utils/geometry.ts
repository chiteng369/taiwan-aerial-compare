import type {
  BBox,
  LngLat,
  MissionCalibrationTemplate,
  PhotoAlignment,
  QuadCoords,
  QuarterRotation,
} from '../types/aerial';
import { DEFAULT_ALIGNMENT } from '../types/aerial';

/**
 * Standardize a 4-vertex polygon ring into clockwise [TL, TR, BR, BL]
 * order required by MapLibre GL JS image sources.
 */
export function orderQuadCorners(ring: LngLat[]): QuadCoords {
  const pts = ring.slice();
  if (
    pts.length > 4 &&
    Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-9 &&
    Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-9
  ) {
    pts.pop();
  }
  if (pts.length !== 4) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    return [
      [minX, maxY],
      [maxX, maxY],
      [maxX, minY],
      [minX, minY],
    ];
  }

  const cx = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4;
  const cy = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4;
  const cosLat = Math.cos((cy * Math.PI) / 180);

  const withAngles = pts.map((p) => ({
    p,
    angle: Math.atan2(p[1] - cy, (p[0] - cx) * cosLat),
  }));
  // Sort clockwise (descending angle)
  withAngles.sort((a, b) => b.angle - a.angle);

  // Choose corner closest to NW (135 deg = 3*PI/4)
  const target = (3 * Math.PI) / 4;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < 4; i++) {
    let diff = Math.abs(withAngles[i].angle - target);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    if (diff < bestDist) {
      bestDist = diff;
      bestIdx = i;
    }
  }

  return [
    withAngles[bestIdx % 4].p,
    withAngles[(bestIdx + 1) % 4].p,
    withAngles[(bestIdx + 2) % 4].p,
    withAngles[(bestIdx + 3) % 4].p,
  ];
}

export function quadCentroid(quad: QuadCoords): LngLat {
  return [
    (quad[0][0] + quad[1][0] + quad[2][0] + quad[3][0]) / 4,
    (quad[0][1] + quad[1][1] + quad[2][1] + quad[3][1]) / 4,
  ];
}

/**
 * Apply user alignment (optional customQuad base, 90-degree cyclic rotation,
 * independent X/Y scale along photo axes, fine rotation, and translation).
 */
export function transformQuad(
  baseQuad: QuadCoords,
  alignment: PhotoAlignment
): QuadCoords {
  const sourceQuad = alignment.customQuad ?? baseQuad;

  // 1. Cyclic 90-degree clockwise image rotation
  const shift = ((alignment.rotateQuarter % 4) + 4) % 4;
  const rotatedCorners: QuadCoords = [
    sourceQuad[shift % 4],
    sourceQuad[(shift + 1) % 4],
    sourceQuad[(shift + 2) % 4],
    sourceQuad[(shift + 3) % 4],
  ];

  const [cx, cy] = quadCentroid(rotatedCorners);
  const cosLat = Math.cos((cy * Math.PI) / 180);

  // Determine the photo's local horizontal axis (TL -> TR) so scaleX/scaleY
  // stretch along the photo's own width & height axes cleanly.
  const topDx = (rotatedCorners[1][0] - rotatedCorners[0][0]) * cosLat;
  const topDy = rotatedCorners[1][1] - rotatedCorners[0][1];
  const localAxisAngle = Math.atan2(topDy, topDx);
  const cosL = Math.cos(-localAxisAngle);
  const sinL = Math.sin(-localAxisAngle);

  const sx = alignment.scale * (alignment.scaleX ?? 1);
  const sy = alignment.scale * (alignment.scaleY ?? 1);

  // Positive fineAngleDeg = clockwise rotation on screen
  const totalOutAngle = localAxisAngle - (alignment.fineAngleDeg * Math.PI) / 180;
  const cosO = Math.cos(totalOutAngle);
  const sinO = Math.sin(totalOutAngle);

  const out = rotatedCorners.map(([lng, lat]) => {
    const dx = (lng - cx) * cosLat;
    const dy = lat - cy;
    // Project into photo-local axes
    const lx = (dx * cosL - dy * sinL) * sx;
    const ly = (dx * sinL + dy * cosL) * sy;
    // Rotate back to map axes + fineAngleDeg
    const rx = lx * cosO - ly * sinO;
    const ry = lx * sinO + ly * cosO;
    return [
      cx + rx / cosLat + alignment.offsetLng,
      cy + ry + alignment.offsetLat,
    ] as LngLat;
  });

  return out as QuadCoords;
}

/**
 * Translate all 4 corners of a quad by (dLng, dLat).
 */
export function translateQuad(
  quad: QuadCoords,
  dLng: number,
  dLat: number
): QuadCoords {
  return quad.map(([lng, lat]) => [lng + dLng, lat + dLat] as LngLat) as QuadCoords;
}

/**
 * Rotate all 4 corners of a quad clockwise around its centroid by deltaDeg degrees.
 */
export function rotateQuadAroundCenter(
  quad: QuadCoords,
  deltaDeg: number
): QuadCoords {
  const [cx, cy] = quadCentroid(quad);
  const cosLat = Math.cos((cy * Math.PI) / 180);
  const rad = (-deltaDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  return quad.map(([lng, lat]) => {
    const dx = (lng - cx) * cosLat;
    const dy = lat - cy;
    const rx = dx * cosA - dy * sinA;
    const ry = dx * sinA + dy * cosA;
    return [cx + rx / cosLat, cy + ry] as LngLat;
  }) as QuadCoords;
}

/**
 * Compute an exact 2-point similarity transform (translation + rotation + uniform scale)
 * mapping old landmark pair (old1, old2) onto modern target pair (new1, new2).
 */
export function computeTwoPointSnapQuad(
  currentQuad: QuadCoords,
  old1: LngLat,
  new1: LngLat,
  old2: LngLat,
  new2: LngLat
): QuadCoords | null {
  const refLat = (old1[1] + new1[1] + old2[1] + new2[1]) / 4;
  const cosLat = Math.cos((refLat * Math.PI) / 180);

  const vx = (old2[0] - old1[0]) * cosLat;
  const vy = old2[1] - old1[1];
  const vLen = Math.hypot(vx, vy);

  const wx = (new2[0] - new1[0]) * cosLat;
  const wy = new2[1] - new1[1];
  const wLen = Math.hypot(wx, wy);

  if (vLen < 1e-6 || wLen < 1e-6) return null;

  const scale = Math.max(0.25, Math.min(4.0, wLen / vLen));
  const theta = Math.atan2(wy, wx) - Math.atan2(vy, vx);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  return currentQuad.map(([lng, lat]) => {
    const dx = (lng - old1[0]) * cosLat;
    const dy = lat - old1[1];
    const rx = (dx * cosT - dy * sinT) * scale;
    const ry = (dx * sinT + dy * cosT) * scale;
    return [new1[0] + rx / cosLat, new1[1] + ry] as LngLat;
  }) as QuadCoords;
}

/**
 * Compute position of the interactive rotation handle slightly outside the top edge (TL-TR).
 */
export function getRotationHandlePos(quad: QuadCoords): LngLat {
  const [cx, cy] = quadCentroid(quad);
  const topMidLng = (quad[0][0] + quad[1][0]) / 2;
  const topMidLat = (quad[0][1] + quad[1][1]) / 2;
  return [
    cx + (topMidLng - cx) * 1.24,
    cy + (topMidLat - cy) * 1.24,
  ];
}

/**
 * Ray-casting point-in-polygon check for a 4-vertex geographic quad.
 */
export function pointInQuad(lng: number, lat: number, quad: QuadCoords): boolean {
  let inside = false;
  for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
    const xi = quad[i][0];
    const yi = quad[i][1];
    const xj = quad[j][0];
    const yj = quad[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Fast AABB intersection check between two [minLng, minLat, maxLng, maxLat] boxes.
 */
export function bboxIntersects(a: BBox, b: BBox): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

/**
 * Compute geographic distance squared (cosine-adjusted) between two LngLat points.
 */
export function distSq(a: LngLat, b: LngLat): number {
  const cosLat = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  const dx = (a[0] - b[0]) * cosLat;
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

/**
 * Extract relative mission calibration parameters (quarter rotation, fine rotation,
 * X/Y scale ratio, systematic centroid offset, and border crop) from a calibrated photo
 * so it can be batch-propagated across all sibling photos in the same flight mission.
 */
export function extractMissionCalibration(
  baseQuad: QuadCoords,
  effectiveQuad: QuadCoords,
  cropBorder: boolean,
  cropPct = 4.5
): MissionCalibrationTemplate {
  const baseC = quadCentroid(baseQuad);
  const effC = quadCentroid(effectiveQuad);
  const cosLat = Math.cos((baseC[1] * Math.PI) / 180);

  const edgeLen = (a: LngLat, b: LngLat) =>
    Math.hypot((b[0] - a[0]) * cosLat, b[1] - a[1]);

  const baseAngle = Math.atan2(
    baseQuad[1][1] - baseQuad[0][1],
    (baseQuad[1][0] - baseQuad[0][0]) * cosLat
  );
  const effAngle = Math.atan2(
    effectiveQuad[1][1] - effectiveQuad[0][1],
    (effectiveQuad[1][0] - effectiveQuad[0][0]) * cosLat
  );

  // Positive CW rotation angle in degrees
  let cwDeg = ((baseAngle - effAngle) * 180) / Math.PI;
  cwDeg = ((cwDeg % 360) + 360) % 360;

  const quarter = (Math.round(cwDeg / 90) % 4) as QuarterRotation;
  let fineAngleDeg = cwDeg - quarter * 90;
  if (fineAngleDeg > 180) fineAngleDeg -= 360;
  if (fineAngleDeg < -180) fineAngleDeg += 360;

  // Compare dimensions against the quarter-rotated base quad edges
  const baseW = edgeLen(baseQuad[quarter % 4], baseQuad[(quarter + 1) % 4]);
  const baseH = edgeLen(baseQuad[quarter % 4], baseQuad[(quarter + 3) % 4]);
  const effW = edgeLen(effectiveQuad[0], effectiveQuad[1]);
  const effH = edgeLen(effectiveQuad[0], effectiveQuad[3]);

  const clampScale = (s: number) =>
    Math.max(0.4, Math.min(2.2, Number(s.toFixed(3))));

  return {
    rotateQuarter: quarter,
    fineAngleDeg: Number(fineAngleDeg.toFixed(1)),
    scaleX: baseW > 1e-7 ? clampScale(effW / baseW) : 1,
    scaleY: baseH > 1e-7 ? clampScale(effH / baseH) : 1,
    offsetLng: Number((effC[0] - baseC[0]).toFixed(6)),
    offsetLat: Number((effC[1] - baseC[1]).toFixed(6)),
    cropBorder,
    cropPct,
  };
}

/**
 * Convert an extracted MissionCalibrationTemplate into a clean PhotoAlignment
 * applicable to any sibling photo in the same mission.
 */
export function buildAlignmentFromMissionTemplate(
  tpl: MissionCalibrationTemplate,
  includeOffset: boolean
): PhotoAlignment {
  return {
    ...DEFAULT_ALIGNMENT,
    rotateQuarter: tpl.rotateQuarter,
    fineAngleDeg: tpl.fineAngleDeg,
    scale: 1,
    scaleX: tpl.scaleX,
    scaleY: tpl.scaleY,
    offsetLng: includeOffset ? tpl.offsetLng : 0,
    offsetLat: includeOffset ? tpl.offsetLat : 0,
    cropBorder: tpl.cropBorder,
    cropPct: tpl.cropPct,
    customQuad: null,
  };
}

