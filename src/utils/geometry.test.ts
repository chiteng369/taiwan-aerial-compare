import { describe, expect, it } from 'vitest';
import { DEFAULT_ALIGNMENT, type QuadCoords } from '../types/aerial';
import {
  bboxIntersects,
  buildAlignmentFromMissionTemplate,
  computeTwoPointSnapQuad,
  extractMissionCalibration,
  orderQuadCorners,
  pointInQuad,
  rotateQuadAroundCenter,
  transformQuad,
  translateQuad,
} from './geometry';

describe('geometry utilities', () => {
  const sampleQuad: QuadCoords = [
    [121.50, 25.20], // TL
    [121.60, 25.20], // TR
    [121.60, 25.10], // BR
    [121.50, 25.10], // BL
  ];

  it('orders an unordered 5-point closed ring into [TL, TR, BR, BL]', () => {
    const scrambled: [number, number][] = [
      [121.60, 25.10],
      [121.50, 25.20],
      [121.50, 25.10],
      [121.60, 25.20],
      [121.60, 25.10],
    ];
    const ordered = orderQuadCorners(scrambled);
    expect(ordered).toEqual(sampleQuad);
  });

  it('rotates quad corners cyclically by 90 and 180 degrees', () => {
    const r90 = transformQuad(sampleQuad, { ...DEFAULT_ALIGNMENT, rotateQuarter: 1 });
    expect(r90[0][0]).toBeCloseTo(121.60, 6);
    expect(r90[0][1]).toBeCloseTo(25.20, 6);

    const r180 = transformQuad(sampleQuad, { ...DEFAULT_ALIGNMENT, rotateQuarter: 2 });
    expect(r180[0][0]).toBeCloseTo(121.60, 6);
    expect(r180[0][1]).toBeCloseTo(25.10, 6);

    const r360 = transformQuad(sampleQuad, { ...DEFAULT_ALIGNMENT, rotateQuarter: 0 });
    expect(r360[0][0]).toBeCloseTo(sampleQuad[0][0], 6);
    expect(r360[0][1]).toBeCloseTo(sampleQuad[0][1], 6);
  });

  it('applies translation and independent X/Y scale symmetrically around centroid', () => {
    const scaled = transformQuad(sampleQuad, {
      ...DEFAULT_ALIGNMENT,
      scale: 1.0,
      scaleX: 1.5,
      scaleY: 0.8,
      offsetLng: 0.01,
      offsetLat: -0.02,
    });
    const cx = scaled.reduce((s, p) => s + p[0], 0) / 4;
    const cy = scaled.reduce((s, p) => s + p[1], 0) / 4;
    expect(cx).toBeCloseTo(121.56, 6);
    expect(cy).toBeCloseTo(25.13, 6);
    // Width grew 1.5x (0.10 -> 0.15), Height shrank 0.8x (0.10 -> 0.08)
    expect(scaled[1][0] - scaled[0][0]).toBeCloseTo(0.15, 5);
    expect(scaled[0][1] - scaled[3][1]).toBeCloseTo(0.08, 5);
  });

  it('computes exact 2-point similarity snap mapping old1->new1 and old2->new2', () => {
    const snapped = computeTwoPointSnapQuad(
      sampleQuad,
      [121.50, 25.20], // old1 = TL
      [121.52, 25.18], // new1
      [121.60, 25.20], // old2 = TR
      [121.64, 25.18]  // new2 (shifted + scaled 1.2x horizontally)
    );
    expect(snapped).not.toBeNull();
    expect(snapped![0][0]).toBeCloseTo(121.52, 5);
    expect(snapped![0][1]).toBeCloseTo(25.18, 5);
    expect(snapped![1][0]).toBeCloseTo(121.64, 5);
    expect(snapped![1][1]).toBeCloseTo(25.18, 5);
  });

  it('translates and rotates quads cleanly around centroid', () => {
    const shifted = translateQuad(sampleQuad, 0.02, -0.01);
    expect(shifted[0][0]).toBeCloseTo(121.52, 6);
    expect(shifted[0][1]).toBeCloseTo(25.19, 6);

    const rot = rotateQuadAroundCenter(sampleQuad, 90);
    const rotBack = rotateQuadAroundCenter(rot, -90);
    expect(rotBack[0][0]).toBeCloseTo(sampleQuad[0][0], 5);
    expect(rotBack[0][1]).toBeCloseTo(sampleQuad[0][1], 5);
  });

  it('detects points inside and outside quad accurately', () => {
    expect(pointInQuad(121.55, 25.15, sampleQuad)).toBe(true);
    expect(pointInQuad(121.45, 25.15, sampleQuad)).toBe(false);
    expect(pointInQuad(121.55, 25.25, sampleQuad)).toBe(false);
  });

  it('checks bbox intersection correctly', () => {
    expect(bboxIntersects([121.0, 25.0, 121.5, 25.5], [121.4, 25.4, 122.0, 26.0])).toBe(true);
    expect(bboxIntersects([121.0, 25.0, 121.5, 25.5], [121.6, 25.0, 122.0, 25.5])).toBe(false);
  });

  it('extracts and propagates relative mission calibration across sibling photos', () => {
    // Suppose photo 1 was flipped 180 deg, scaled 1.15x/0.9x, and shifted (+0.008, -0.005)
    const manualAlign = {
      ...DEFAULT_ALIGNMENT,
      rotateQuarter: 2 as const,
      fineAngleDeg: 5,
      scale: 1,
      scaleX: 1.15,
      scaleY: 0.9,
      offsetLng: 0.008,
      offsetLat: -0.005,
      cropBorder: true,
      cropPct: 6.0,
    };
    const calibratedQuad = transformQuad(sampleQuad, manualAlign);
    const tpl = extractMissionCalibration(sampleQuad, calibratedQuad, true, 6.0);

    expect(tpl.rotateQuarter).toBe(2);
    expect(tpl.fineAngleDeg).toBeCloseTo(5, 0);
    expect(tpl.scaleX).toBeCloseTo(1.15, 2);
    expect(tpl.scaleY).toBeCloseTo(0.9, 2);
    expect(tpl.offsetLng).toBeCloseTo(0.008, 4);
    expect(tpl.offsetLat).toBeCloseTo(-0.005, 4);

    // Propagated alignment without offset keeps rotation/scale/crop but zero translation
    const siblingNoOffset = buildAlignmentFromMissionTemplate(tpl, false);
    expect(siblingNoOffset.rotateQuarter).toBe(2);
    expect(siblingNoOffset.offsetLng).toBe(0);
    expect(siblingNoOffset.cropPct).toBe(6.0);
  });
});
