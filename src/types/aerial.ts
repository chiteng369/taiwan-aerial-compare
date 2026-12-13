export type LngLat = [number, number];
export type QuadCoords = [LngLat, LngLat, LngLat, LngLat]; // [TL, TR, BR, BL]
export type BBox = [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]

export interface AerialPhotoRecord {
  fid: number;
  photoNo: string;
  misNo: string;
  year: string;
  date: string;
  county: string;
  town: string;
  client: string;
  image: string;
  org: string;
  missingHint: boolean;
  center: LngLat;
  bbox: BBox;
  quad: QuadCoords;
}

export interface PhotoCatalog {
  source: string;
  featureServer: string;
  fetchedAt: string;
  totalCount: number;
  yearCounts: Record<string, number>;
  countyCounts: Record<string, number>;
  countyCenters: Record<string, LngLat>;
  townsByCounty: Record<string, Record<string, number>>;
  missionCount: number;
  photos: AerialPhotoRecord[];
}

export interface HistoricMosaicRecord {
  id: string; // e.g. "taipei:Taipei_aerialphoto_1948"
  endpoint: string;
  layerId: string;
  region: string;
  regionOrder: number;
  title: string;
  year: string;
  isAiColor: boolean;
  isWideCoverage: boolean;
  format: 'png' | 'jpg';
  tileUrl: string;
  bbox: BBox;
  center: LngLat;
  defaultZoom: number;
  maxzoom: number;
  attribution: string;
}

export interface MosaicCatalog {
  source: string;
  fetchedAt: string;
  totalCount: number;
  regionCounts: Record<string, number>;
  mosaics: HistoricMosaicRecord[];
}

export type QuarterRotation = 0 | 1 | 2 | 3; // 0, 90, 180, 270 degrees clockwise
export type ImageQualityTier = 1037 | 2074 | 4148;

export interface PhotoAlignment {
  rotateQuarter: QuarterRotation;
  fineAngleDeg: number; // -180 to +180
  offsetLng: number; // degrees
  offsetLat: number; // degrees
  scale: number; // 0.4 to 2.2 uniform scale
  scaleX?: number; // independent horizontal multiplier (default 1)
  scaleY?: number; // independent vertical multiplier (default 1)
  cropBorder: boolean; // trim black film frame via IIIF pct region
  cropPct?: number; // percentage trimmed per edge when cropBorder=true (default 4.5)
  customQuad?: QuadCoords | null; // direct 4-corner override from map drag / 2-point snap
}

export const DEFAULT_ALIGNMENT: PhotoAlignment = {
  rotateQuarter: 0,
  fineAngleDeg: 0,
  offsetLng: 0,
  offsetLat: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  cropBorder: true,
  cropPct: 4.5,
  customQuad: null,
};

export interface MissionCalibrationTemplate {
  rotateQuarter: QuarterRotation;
  fineAngleDeg: number;
  scaleX: number;
  scaleY: number;
  offsetLng: number;
  offsetLat: number;
  cropBorder: boolean;
  cropPct: number;
}

export interface AutoAlignCandidate {
  rotateQuarter: QuarterRotation;
  score: number; // normalized correlation score
  offsetLng: number;
  offsetLat: number;
}

export interface AutoAlignResult {
  best: AutoAlignCandidate;
  candidates: AutoAlignCandidate[];
  elapsedMs: number;
}

export interface GcpCalibrationState {
  active: boolean;
  step: 0 | 1 | 2 | 3; // 0: old1, 1: new1, 2: old2, 3: new2
  old1: LngLat | null;
  new1: LngLat | null;
  old2: LngLat | null;
}

export type CompareLayerMode = 'mosaic' | 'single';
export type SwipeOrientation = 'horizontal' | 'vertical' | 'opacity';
export type ModernBasemapId = 'nlsc-hybrid' | 'nlsc-ortho' | 'esri-sat' | 'google-hybrid';
export type HistoricMosaicId = string;

export interface FilterState {
  county: string; // '' = all
  town: string; // '' = all
  years: string[]; // empty = all
  query: string; // photoNo / misNo / town / county keyword
  viewportOnly: boolean;
  pinnedPoint: LngLat | null; // point-in-polygon "點地查圖" filter
}
