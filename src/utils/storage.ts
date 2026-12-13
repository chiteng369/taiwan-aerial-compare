import {
  DEFAULT_ALIGNMENT,
  type CompareLayerMode,
  type HistoricMosaicId,
  type ModernBasemapId,
  type PhotoAlignment,
  type SwipeOrientation,
} from '../types/aerial';

const ALIGNMENT_STORAGE_KEY = 'tw-aerial-compare:alignments:v1';

export type AlignmentMap = Record<number, PhotoAlignment>;

export function loadSavedAlignments(): AlignmentMap {
  try {
    const raw = localStorage.getItem(ALIGNMENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as AlignmentMap;
    }
    return {};
  } catch {
    return {};
  }
}

export function isCustomAlignment(alignment: PhotoAlignment): boolean {
  return (
    Boolean(alignment.customQuad) ||
    alignment.rotateQuarter !== DEFAULT_ALIGNMENT.rotateQuarter ||
    Math.abs(alignment.fineAngleDeg) > 1e-6 ||
    Math.abs(alignment.offsetLng) > 1e-7 ||
    Math.abs(alignment.offsetLat) > 1e-7 ||
    Math.abs(alignment.scale - 1) > 1e-6 ||
    Math.abs((alignment.scaleX ?? 1) - 1) > 1e-6 ||
    Math.abs((alignment.scaleY ?? 1) - 1) > 1e-6 ||
    alignment.cropBorder !== DEFAULT_ALIGNMENT.cropBorder ||
    Math.abs((alignment.cropPct ?? 4.5) - 4.5) > 0.05
  );
}

export function saveAlignment(fid: number, alignment: PhotoAlignment): AlignmentMap {
  const map = loadSavedAlignments();
  if (!isCustomAlignment(alignment)) {
    delete map[fid];
  } else {
    map[fid] = alignment;
  }
  try {
    localStorage.setItem(ALIGNMENT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
  return map;
}

export function saveAlignmentsBatch(
  entries: Array<{ fid: number; alignment: PhotoAlignment }>
): AlignmentMap {
  const map = loadSavedAlignments();
  for (const { fid, alignment } of entries) {
    if (!isCustomAlignment(alignment)) {
      delete map[fid];
    } else {
      map[fid] = alignment;
    }
  }
  try {
    localStorage.setItem(ALIGNMENT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
  return map;
}

export function importAlignmentsJson(jsonText: string): AlignmentMap {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('無效的對位 JSON 格式');
  }
  const merged = { ...loadSavedAlignments(), ...(parsed as AlignmentMap) };
  localStorage.setItem(ALIGNMENT_STORAGE_KEY, JSON.stringify(merged));
  return merged;
}

export interface UrlAppState {
  mode?: CompareLayerMode;
  fid?: number;
  mosaic?: HistoricMosaicId;
  modern?: ModernBasemapId;
  swipe?: number;
  orient?: SwipeOrientation;
  lng?: number;
  lat?: number;
  zoom?: number;
}

export function readUrlState(): UrlAppState {
  try {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return {};
    const p = new URLSearchParams(hash);
    const out: UrlAppState = {};
    const mode = p.get('mode');
    if (mode === 'single' || mode === 'mosaic') out.mode = mode;
    const fid = Number(p.get('fid'));
    if (Number.isFinite(fid) && fid > 0) out.fid = fid;
    const mosaic = p.get('mosaic') as HistoricMosaicId | null;
    if (mosaic) out.mosaic = mosaic;
    const modern = p.get('modern') as ModernBasemapId | null;
    if (modern) out.modern = modern;
    const swipe = Number(p.get('swipe'));
    if (Number.isFinite(swipe) && swipe >= 0 && swipe <= 100) out.swipe = swipe;
    const orient = p.get('orient');
    if (orient === 'horizontal' || orient === 'vertical' || orient === 'opacity') {
      out.orient = orient;
    }
    const lng = Number(p.get('lng'));
    const lat = Number(p.get('lat'));
    const zoom = Number(p.get('zoom'));
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      out.lng = lng;
      out.lat = lat;
    }
    if (Number.isFinite(zoom) && zoom >= 5 && zoom <= 20) {
      out.zoom = zoom;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeUrlState(state: UrlAppState): void {
  const p = new URLSearchParams();
  if (state.mode) p.set('mode', state.mode);
  if (state.fid) p.set('fid', String(state.fid));
  if (state.mosaic) p.set('mosaic', state.mosaic);
  if (state.modern) p.set('modern', state.modern);
  if (state.swipe !== undefined) p.set('swipe', String(Math.round(state.swipe)));
  if (state.orient) p.set('orient', state.orient);
  if (state.lng !== undefined && state.lat !== undefined) {
    p.set('lng', state.lng.toFixed(5));
    p.set('lat', state.lat.toFixed(5));
  }
  if (state.zoom !== undefined) p.set('zoom', state.zoom.toFixed(2));
  const next = `#${p.toString()}`;
  if (window.location.hash !== next) {
    window.history.replaceState(null, '', next);
  }
}
