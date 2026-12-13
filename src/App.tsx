import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Blend,
  Check,
  Columns2,
  Loader2,
  Map as MapIcon,
  PanelLeftOpen,
  Rows2,
  Share2,
} from 'lucide-react';
import { AlignmentToolbar } from './components/AlignmentToolbar';
import { FlightFilmstrip } from './components/FlightFilmstrip';
import { MosaicTimelineBar } from './components/MosaicTimelineBar';
import { SearchSidebar } from './components/SearchSidebar';
import { StatsModal } from './components/StatsModal';
import { SwipeMapView } from './components/SwipeMapView';
import { MODERN_BASEMAPS } from './data/basemaps';
import {
  DEFAULT_ALIGNMENT,
  type AerialPhotoRecord,
  type AutoAlignCandidate,
  type AutoAlignResult,
  type BBox,
  type CompareLayerMode,
  type FilterState,
  type GcpCalibrationState,
  type HistoricMosaicRecord,
  type ImageQualityTier,
  type LngLat,
  type ModernBasemapId,
  type MosaicCatalog,
  type PhotoAlignment,
  type PhotoCatalog,
  type QuadCoords,
  type SwipeOrientation,
} from './types/aerial';
import { runBrowserAutoAlign } from './utils/autoAlign';
import {
  bboxIntersects,
  buildAlignmentFromMissionTemplate,
  computeTwoPointSnapQuad,
  distSq,
  extractMissionCalibration,
  pointInQuad,
  transformQuad,
} from './utils/geometry';
import {
  importAlignmentsJson,
  loadSavedAlignments,
  readUrlState,
  saveAlignment,
  saveAlignmentsBatch,
  writeUrlState,
  type AlignmentMap,
} from './utils/storage';

const DEFAULT_MOSAIC_ID = 'taipei:Taipei_aerialphoto_1948'; // Zero-offset 1948 Taipei orthophoto
const DEFAULT_PHOTO_FID = 2683; // 1947 臺北市萬華／中正區 47-M7044 #030

const INITIAL_GCP: GcpCalibrationState = {
  active: false,
  step: 0,
  old1: null,
  new1: null,
  old2: null,
};

export function App() {
  const initialUrl = useMemo(() => readUrlState(), []);

  const [catalog, setCatalog] = useState<PhotoCatalog | null>(null);
  const [mosaicCatalog, setMosaicCatalog] = useState<MosaicCatalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 768
  );
  const [statsOpen, setStatsOpen] = useState(false);

  // Default to zero-offset Orthorectified Historical Aerial WMTS (99 layers across Taiwan)
  const [mode, setMode] = useState<CompareLayerMode>(initialUrl.mode || 'mosaic');
  const [modernBasemap, setModernBasemap] = useState<ModernBasemapId>(
    initialUrl.modern || 'nlsc-hybrid'
  );
  const [activeMosaicId, setActiveMosaicId] = useState<string>(
    initialUrl.mosaic || DEFAULT_MOSAIC_ID
  );
  const [orientation, setOrientation] = useState<SwipeOrientation>(
    initialUrl.orient || 'horizontal'
  );
  const [swipePercent, setSwipePercent] = useState<number>(
    initialUrl.swipe ?? 50
  );
  const [showFootprints, setShowFootprints] = useState(true);

  // Interactive Georeferencing / Alignment Studio state
  const [alignMode, setAlignMode] = useState(false);
  const [alignOpacity, setAlignOpacity] = useState(65);
  const [alignPreviewSwipe, setAlignPreviewSwipe] = useState(false);
  const [peekModern, setPeekModern] = useState(false);
  const [gcpState, setGcpState] = useState<GcpCalibrationState>(INITIAL_GCP);
  const [undoStacks, setUndoStacks] = useState<Record<number, PhotoAlignment[]>>(
    {}
  );
  const [autoAlignLoading, setAutoAlignLoading] = useState(false);
  const [autoAlignResults, setAutoAlignResults] = useState<
    Record<number, AutoAlignResult>
  >({});
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const [activeFid, setActiveFid] = useState<number | null>(
    initialUrl.fid || DEFAULT_PHOTO_FID
  );
  const [hoveredFid, setHoveredFid] = useState<number | null>(null);
  const [quality, setQuality] = useState<ImageQualityTier>(4148);
  const [imageStatus, setImageStatus] = useState<
    'idle' | 'loading' | 'loaded' | 'error'
  >('idle');
  const [imageDimensions, setImageDimensions] = useState<{
    w: number;
    h: number;
  } | null>(null);

  const [savedAlignments, setSavedAlignments] = useState<AlignmentMap>(() =>
    loadSavedAlignments()
  );

  const [filters, setFilters] = useState<FilterState>({
    county: '',
    town: '',
    years: [],
    query: '',
    viewportOnly: false,
    pinnedPoint: null,
  });

  const [viewportBBox, setViewportBBox] = useState<BBox | null>(null);
  const [mapCenter, setMapCenter] = useState<LngLat>(
    initialUrl.lng !== undefined && initialUrl.lat !== undefined
      ? [initialUrl.lng, initialUrl.lat]
      : [121.522, 25.042]
  );
  const [mapZoom, setMapZoom] = useState<number>(initialUrl.zoom ?? 13.6);
  const [flyRequest, setFlyRequest] = useState<{
    center: LngLat;
    zoom: number;
    seq: number;
  } | null>(null);

  const [copiedToast, setCopiedToast] = useState(false);

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    setTimeout(() => {
      setStatusToast((cur) => (cur === msg ? null : cur));
    }, 3600);
  }, []);

  // Load both catalogs in parallel (99 orthorectified mosaics + 3,707 single photos)
  useEffect(() => {
    let active = true;
    const base = import.meta.env.BASE_URL;
    Promise.all([
      fetch(`${base}data/mosaics-index.json`).then((r) => {
        if (!r.ok) throw new Error(`mosaics HTTP ${r.status}`);
        return r.json() as Promise<MosaicCatalog>;
      }),
      fetch(`${base}data/photos-index.json`).then((r) => {
        if (!r.ok) throw new Error(`photos HTTP ${r.status}`);
        return r.json() as Promise<PhotoCatalog>;
      }),
    ])
      .then(([mData, pData]) => {
        if (!active) return;
        setMosaicCatalog(mData);
        setCatalog(pData);
        // Ensure activeMosaicId resolves cleanly
        const matchedMosaic =
          mData.mosaics.find((m) => m.id === (initialUrl.mosaic || DEFAULT_MOSAIC_ID)) ||
          mData.mosaics.find((m) => m.id === DEFAULT_MOSAIC_ID) ||
          mData.mosaics[0];
        if (matchedMosaic) {
          setActiveMosaicId(matchedMosaic.id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(`無法載入航照索引檔：${String(err)}`);
      });
    return () => {
      active = false;
    };
  }, [initialUrl.mosaic]);

  const activeMosaic: HistoricMosaicRecord | null = useMemo(() => {
    if (!mosaicCatalog) return null;
    return (
      mosaicCatalog.mosaics.find((m) => m.id === activeMosaicId) ||
      mosaicCatalog.mosaics[0] ||
      null
    );
  }, [mosaicCatalog, activeMosaicId]);

  // All orthorectified historical aerial layers covering current mapCenter (sorted chronologically)
  const viewportMosaics = useMemo(() => {
    if (!mosaicCatalog) return [];
    const [lng, lat] = mapCenter;
    const covering = mosaicCatalog.mosaics.filter((m) => {
      // Exclude regional single-river layers whose GetCapabilities XML lists a dummy island-wide bbox
      if (m.isWideCoverage && m.endpoint !== 'tileserver') return false;
      return (
        lng >= m.bbox[0] &&
        lng <= m.bbox[2] &&
        lat >= m.bbox[1] &&
        lat <= m.bbox[3]
      );
    });
    // Prefer specific local layers ahead of island-wide Corona layers when years tie
    covering.sort(
      (a, b) =>
        a.year.localeCompare(b.year) ||
        Number(a.isWideCoverage) - Number(b.isWideCoverage) ||
        a.title.localeCompare(b.title)
    );
    return covering;
  }, [mosaicCatalog, mapCenter]);

  const photosByFid = useMemo(() => {
    const map = new Map<number, AerialPhotoRecord>();
    if (catalog) {
      for (const p of catalog.photos) map.set(p.fid, p);
    }
    return map;
  }, [catalog]);

  const activePhoto = useMemo(
    () => (activeFid ? photosByFid.get(activeFid) || null : null),
    [activeFid, photosByFid]
  );

  const activeAlignment: PhotoAlignment = useMemo(() => {
    if (!activePhoto) return DEFAULT_ALIGNMENT;
    return {
      ...DEFAULT_ALIGNMENT,
      ...(savedAlignments[activePhoto.fid] || {}),
    };
  }, [activePhoto, savedAlignments]);

  const activeUndoStack = activePhoto ? undoStacks[activePhoto.fid] || [] : [];
  const activeAutoResult = activePhoto
    ? autoAlignResults[activePhoto.fid] || null
    : null;

  // Same-mission continuous flight strip photos sorted by photoNo
  const missionPhotos = useMemo(() => {
    if (!catalog || !activePhoto) return [];
    return catalog.photos
      .filter((p) => p.misNo === activePhoto.misNo)
      .sort((a, b) =>
        a.photoNo.localeCompare(b.photoNo, 'en', { numeric: true })
      );
  }, [catalog, activePhoto]);

  // Sub-5ms in-memory faceted + spatial filtering across all 3,707 photos
  const filteredPhotos = useMemo(() => {
    if (!catalog) return [];
    const q = filters.query.trim().toLowerCase();
    const yearsSet =
      filters.years.length > 0 ? new Set(filters.years) : null;

    const results: AerialPhotoRecord[] = [];
    for (const p of catalog.photos) {
      if (filters.county && p.county !== filters.county) continue;
      if (filters.town && p.town !== filters.town) continue;
      if (yearsSet && !yearsSet.has(p.year)) continue;
      if (q) {
        const hay = `${p.photoNo} ${p.misNo} ${p.county} ${p.town} ${p.year} ${p.date}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (filters.viewportOnly && viewportBBox) {
        if (!bboxIntersects(p.bbox, viewportBBox)) continue;
      }
      if (filters.pinnedPoint) {
        const [lng, lat] = filters.pinnedPoint;
        if (
          lng < p.bbox[0] ||
          lng > p.bbox[2] ||
          lat < p.bbox[1] ||
          lat > p.bbox[3]
        ) {
          continue;
        }
        if (!pointInQuad(lng, lat, p.quad)) continue;
      }
      results.push(p);
    }

    if (filters.pinnedPoint) {
      results.sort(
        (a, b) =>
          a.year.localeCompare(b.year) ||
          a.date.localeCompare(b.date) ||
          distSq(a.center, filters.pinnedPoint!) -
            distSq(b.center, filters.pinnedPoint!)
      );
    }
    return results;
  }, [catalog, filters, viewportBBox]);

  const handleFlyTo = useCallback((center: LngLat, zoom: number) => {
    setFlyRequest({ center, zoom, seq: Date.now() + Math.random() });
  }, []);

  const handleSelectMosaic = useCallback(
    (mosaic: HistoricMosaicRecord, keepView = false) => {
      setMode('mosaic');
      setAlignMode(false);
      setGcpState(INITIAL_GCP);
      setActiveMosaicId(mosaic.id);
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setSidebarOpen(false);
      }

      // Only fly if keepView is false AND current center is outside this mosaic's bbox
      const [lng, lat] = mapCenter;
      const inside =
        lng >= mosaic.bbox[0] &&
        lng <= mosaic.bbox[2] &&
        lat >= mosaic.bbox[1] &&
        lat <= mosaic.bbox[3];
      if (!keepView && !inside) {
        handleFlyTo(mosaic.center, mosaic.defaultZoom);
      }
    },
    [mapCenter, handleFlyTo]
  );

  const handleSelectPhoto = useCallback(
    (photo: AerialPhotoRecord) => {
      setMode('single');
      setGcpState(INITIAL_GCP);
      setActiveFid(photo.fid);
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setSidebarOpen(false);
      }
      handleFlyTo(photo.center, Math.max(mapZoom, 13.0));
    },
    [handleFlyTo, mapZoom]
  );

  const handleMapClickPoint = useCallback(
    (lngLat: LngLat) => {
      if (mode !== 'single' || !catalog) return;
      const [lng, lat] = lngLat;
      const hits: AerialPhotoRecord[] = [];
      for (const p of catalog.photos) {
        if (
          lng >= p.bbox[0] &&
          lng <= p.bbox[2] &&
          lat >= p.bbox[1] &&
          lat <= p.bbox[3] &&
          pointInQuad(lng, lat, p.quad)
        ) {
          hits.push(p);
        }
      }

      setFilters((prev) => ({
        ...prev,
        county: '',
        town: '',
        query: '',
        pinnedPoint: lngLat,
      }));

      if (hits.length > 0) {
        hits.sort((a, b) => distSq(a.center, lngLat) - distSq(b.center, lngLat));
        const nextPick = hits.find((h) => h.fid !== activeFid) || hits[0];
        setActiveFid(nextPick.fid);
      }
      setSidebarOpen(true);
    },
    [mode, catalog, activeFid]
  );

  const handleViewportChange = useCallback(
    (bbox: BBox, center: LngLat, zoom: number) => {
      setViewportBBox(bbox);
      setMapCenter(center);
      setMapZoom(zoom);
    },
    []
  );

  const pushUndo = useCallback((fid: number, prev: PhotoAlignment) => {
    setUndoStacks((stacks) => ({
      ...stacks,
      [fid]: [...(stacks[fid] || []).slice(-19), prev],
    }));
  }, []);

  const handleChangeAlignment = useCallback(
    (next: PhotoAlignment, recordUndo = false) => {
      if (!activePhoto) return;
      if (recordUndo) {
        pushUndo(activePhoto.fid, activeAlignment);
      }
      const updated = saveAlignment(activePhoto.fid, next);
      setSavedAlignments({ ...updated });
    },
    [activePhoto, activeAlignment, pushUndo]
  );

  const handleCommitCustomQuad = useCallback(
    (quad: QuadCoords) => {
      if (!activePhoto) return;
      pushUndo(activePhoto.fid, activeAlignment);
      const baked: PhotoAlignment = {
        ...DEFAULT_ALIGNMENT,
        cropBorder: activeAlignment.cropBorder,
        cropPct: activeAlignment.cropPct ?? 4.5,
        customQuad: quad,
      };
      const updated = saveAlignment(activePhoto.fid, baked);
      setSavedAlignments({ ...updated });
    },
    [activePhoto, activeAlignment, pushUndo]
  );

  const handleUndoAlignment = useCallback(() => {
    if (!activePhoto) return;
    const stack = undoStacks[activePhoto.fid];
    if (!stack || stack.length === 0) return;
    const prev = stack[stack.length - 1];
    setUndoStacks((s) => ({
      ...s,
      [activePhoto.fid]: stack.slice(0, -1),
    }));
    const updated = saveAlignment(activePhoto.fid, prev);
    setSavedAlignments({ ...updated });
  }, [activePhoto, undoStacks]);

  // Pure-browser Auto-Align (4 quadrant Sobel edge + NCC coarse-to-fine matching)
  const handleRunAutoAlign = useCallback(async () => {
    if (!activePhoto || autoAlignLoading) return;
    setAutoAlignLoading(true);
    try {
      const result = await runBrowserAutoAlign(
        activePhoto,
        activeAlignment.cropPct ?? 4.5
      );
      setAutoAlignResults((prev) => ({ ...prev, [activePhoto.fid]: result }));
      const best = result.best;
      pushUndo(activePhoto.fid, activeAlignment);
      const next: PhotoAlignment = {
        ...DEFAULT_ALIGNMENT,
        rotateQuarter: best.rotateQuarter,
        offsetLng: best.offsetLng,
        offsetLat: best.offsetLat,
        cropBorder: activeAlignment.cropBorder,
        cropPct: activeAlignment.cropPct ?? 4.5,
        customQuad: null,
      };
      const updated = saveAlignment(activePhoto.fid, next);
      setSavedAlignments({ ...updated });
      showToast(
        `⚡ 自動對位完成（最佳方位 ${best.rotateQuarter * 90}°，耗時 ${result.elapsedMs}ms），可點選 4 象限縮圖或「兩點地標對齊」精調`
      );
    } catch (err) {
      showToast(`⚠️ 自動對位暫時無法完成：${String(err)}`);
    } finally {
      setAutoAlignLoading(false);
    }
  }, [activePhoto, activeAlignment, autoAlignLoading, pushUndo, showToast]);

  const handleApplyAutoCandidate = useCallback(
    (cand: AutoAlignCandidate) => {
      if (!activePhoto) return;
      pushUndo(activePhoto.fid, activeAlignment);
      const next: PhotoAlignment = {
        ...DEFAULT_ALIGNMENT,
        rotateQuarter: cand.rotateQuarter,
        offsetLng: cand.offsetLng,
        offsetLat: cand.offsetLat,
        cropBorder: activeAlignment.cropBorder,
        cropPct: activeAlignment.cropPct ?? 4.5,
        customQuad: null,
      };
      const updated = saveAlignment(activePhoto.fid, next);
      setSavedAlignments({ ...updated });
    },
    [activePhoto, activeAlignment, pushUndo]
  );

  // Batch Mission Propagate: apply relative calibration from activePhoto to ALL photos in same MIS_NO
  const handlePropagateMission = useCallback(
    (includeOffset: boolean) => {
      if (!activePhoto || missionPhotos.length <= 1) return;
      const effQuad = transformQuad(activePhoto.quad, activeAlignment);
      const tpl = extractMissionCalibration(
        activePhoto.quad,
        effQuad,
        activeAlignment.cropBorder,
        activeAlignment.cropPct ?? 4.5
      );
      const siblingAlign = buildAlignmentFromMissionTemplate(tpl, includeOffset);
      const entries = missionPhotos
        .filter((p) => p.fid !== activePhoto.fid)
        .map((p) => ({ fid: p.fid, alignment: siblingAlign }));

      const updated = saveAlignmentsBatch(entries);
      setSavedAlignments({ ...updated });
      showToast(
        `✅ 已批次套用至 ${activePhoto.misNo} 同任務其餘 ${entries.length} 張相片（旋轉 ${tpl.rotateQuarter * 90 + tpl.fineAngleDeg}°、縮放 ${Math.round(tpl.scaleX * 100)}%${includeOffset ? ' + 系統平移' : ''}）`
      );
    },
    [activePhoto, activeAlignment, missionPhotos, showToast]
  );

  const handleGcpMapClick = useCallback(
    (lngLat: LngLat) => {
      if (!activePhoto) return;
      setGcpState((prev) => {
        if (!prev.active) return prev;
        if (prev.step === 0) return { ...prev, step: 1, old1: lngLat };
        if (prev.step === 1) return { ...prev, step: 2, new1: lngLat };
        if (prev.step === 2) return { ...prev, step: 3, old2: lngLat };

        if (prev.old1 && prev.new1 && prev.old2) {
          const curQuad = transformQuad(activePhoto.quad, activeAlignment);
          const snapped = computeTwoPointSnapQuad(
            curQuad,
            prev.old1,
            prev.new1,
            prev.old2,
            lngLat
          );
          if (snapped) {
            handleCommitCustomQuad(snapped);
            showToast('✅ 已依 2 組地標自動完成對位！可點「同任務批次套用」一次套用整條航線');
          } else {
            showToast('⚠️ 兩組地標距離過近，請選擇距離較遠的地標重試');
          }
        }
        return INITIAL_GCP;
      });
    },
    [activePhoto, activeAlignment, handleCommitCustomQuad, showToast]
  );

  const handleExportAlignments = useCallback(() => {
    const blob = new Blob([JSON.stringify(savedAlignments, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'taiwan-aerial-alignments.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [savedAlignments]);

  const handleImportAlignments = useCallback(
    (jsonText: string) => {
      try {
        const merged = importAlignmentsJson(jsonText);
        setSavedAlignments({ ...merged });
        showToast('✅ 已成功匯入對位校正檔');
      } catch {
        showToast('⚠️ 匯入失敗：JSON 格式不正確');
      }
    },
    [showToast]
  );

  const handleShareLink = useCallback(() => {
    writeUrlState({
      mode,
      fid: mode === 'single' ? activeFid || undefined : undefined,
      mosaic: mode === 'mosaic' ? activeMosaicId : undefined,
      modern: modernBasemap,
      swipe: swipePercent,
      orient: orientation,
      lng: mapCenter[0],
      lat: mapCenter[1],
      zoom: mapZoom,
    });
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2000);
  }, [
    mode,
    activeFid,
    activeMosaicId,
    modernBasemap,
    swipePercent,
    orientation,
    mapCenter,
    mapZoom,
  ]);

  useEffect(() => {
    const t = setTimeout(() => {
      writeUrlState({
        mode,
        fid: mode === 'single' ? activeFid || undefined : undefined,
        mosaic: mode === 'mosaic' ? activeMosaicId : undefined,
        modern: modernBasemap,
        swipe: swipePercent,
        orient: orientation,
        lng: mapCenter[0],
        lat: mapCenter[1],
        zoom: mapZoom,
      });
    }, 450);
    return () => clearTimeout(t);
  }, [
    mode,
    activeFid,
    activeMosaicId,
    modernBasemap,
    swipePercent,
    orientation,
    mapCenter,
    mapZoom,
  ]);

  // Keyboard shortcuts: [ / ] for timeline or flight strip, Arrows in alignMode, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (gcpState.active) setGcpState(INITIAL_GCP);
        else if (alignMode) setAlignMode(false);
        return;
      }

      if (mode === 'single' && alignMode && activePhoto && !gcpState.active) {
        const delta = e.shiftKey ? 0.002 : 0.0002;
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleChangeAlignment({
            ...activeAlignment,
            offsetLat: Number((activeAlignment.offsetLat + delta).toFixed(6)),
          });
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleChangeAlignment({
            ...activeAlignment,
            offsetLat: Number((activeAlignment.offsetLat - delta).toFixed(6)),
          });
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleChangeAlignment({
            ...activeAlignment,
            offsetLng: Number((activeAlignment.offsetLng - delta).toFixed(6)),
          });
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleChangeAlignment({
            ...activeAlignment,
            offsetLng: Number((activeAlignment.offsetLng + delta).toFixed(6)),
          });
          return;
        }
      }

      if (mode === 'mosaic' && viewportMosaics.length > 1) {
        const idx = viewportMosaics.findIndex((m) => m.id === activeMosaicId);
        if (e.key === '[' && idx > 0) {
          handleSelectMosaic(viewportMosaics[idx - 1], true);
        } else if (e.key === ']' && idx >= 0 && idx < viewportMosaics.length - 1) {
          handleSelectMosaic(viewportMosaics[idx + 1], true);
        }
        return;
      }

      if (mode === 'single' && activePhoto && missionPhotos.length > 1) {
        const idx = missionPhotos.findIndex((p) => p.fid === activePhoto.fid);
        if (idx < 0) return;
        if (e.key === '[' && idx > 0) handleSelectPhoto(missionPhotos[idx - 1]);
        else if (e.key === ']' && idx < missionPhotos.length - 1) {
          handleSelectPhoto(missionPhotos[idx + 1]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    alignMode,
    gcpState.active,
    activePhoto,
    activeAlignment,
    activeMosaicId,
    viewportMosaics,
    missionPhotos,
    handleSelectMosaic,
    handleSelectPhoto,
    handleChangeAlignment,
  ]);

  const handleImageStatusChange = useCallback(
    (
      status: 'idle' | 'loading' | 'loaded' | 'error',
      dims: { w: number; h: number } | null
    ) => {
      setImageStatus(status);
      setImageDimensions(dims);
    },
    []
  );

  if (loadError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-center">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-6">
          <div className="text-base font-bold text-rose-300">索引載入失敗</div>
          <p className="mt-2 text-xs text-slate-400">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!catalog || !mosaicCatalog) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 gap-3 text-slate-300">
        <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
        <div className="text-sm font-medium">
          正在載入全臺 99 組正射歷史航照與 3,707 筆舊航照索引…
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-[100dvh] w-full overflow-hidden bg-slate-950">
      {/* Left Fast Lookup Sidebar */}
      {sidebarOpen && (
        <SearchSidebar
          catalog={catalog}
          mosaicCatalog={mosaicCatalog}
          mode={mode}
          onChangeMode={(nextMode) => {
            setMode(nextMode);
            if (nextMode === 'mosaic') {
              setAlignMode(false);
              setGcpState(INITIAL_GCP);
            }
          }}
          activeMosaicId={activeMosaicId}
          viewportMosaics={viewportMosaics}
          onSelectMosaic={handleSelectMosaic}
          filters={filters}
          onChangeFilters={setFilters}
          filteredPhotos={filteredPhotos}
          activePhoto={activePhoto}
          savedAlignments={savedAlignments}
          showFootprints={showFootprints}
          onToggleFootprints={() => setShowFootprints((v) => !v)}
          onSelectPhoto={handleSelectPhoto}
          onHoverPhoto={setHoveredFid}
          onFlyTo={handleFlyTo}
          onOpenStats={() => setStatsOpen(true)}
          onCollapse={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Map Swipe Comparison Canvas */}
      <main className="relative flex-1 min-w-0 h-full">
        <SwipeMapView
          mode={mode}
          modernBasemap={modernBasemap}
          activeMosaic={activeMosaic}
          filteredPhotos={filteredPhotos}
          activePhoto={activePhoto}
          hoveredFid={hoveredFid}
          pinnedPoint={filters.pinnedPoint}
          showFootprints={showFootprints}
          alignment={activeAlignment}
          alignMode={alignMode}
          alignOpacity={alignOpacity}
          alignPreviewSwipe={alignPreviewSwipe}
          peekModern={peekModern}
          gcpState={gcpState}
          quality={quality}
          swipePercent={swipePercent}
          orientation={orientation}
          initialCenter={mapCenter}
          initialZoom={mapZoom}
          flyRequest={flyRequest}
          onSwipeChange={setSwipePercent}
          onMapClickPoint={handleMapClickPoint}
          onGcpMapClick={handleGcpMapClick}
          onCancelGcp={() => setGcpState(INITIAL_GCP)}
          onCommitCustomQuad={handleCommitCustomQuad}
          onViewportChange={handleViewportChange}
          onImageStatusChange={handleImageStatusChange}
        />

        {/* Status Toast */}
        {statusToast && (
          <div className="pointer-events-none absolute left-1/2 bottom-28 z-50 -translate-x-1/2 rounded-xl border border-emerald-400/50 bg-slate-950/95 px-4 py-2 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur max-w-[90%] text-center">
            {statusToast}
          </div>
        )}

        {/* Top-left floating bar */}
        <div className="pointer-events-none absolute left-2 top-2 right-2 sm:left-3 sm:top-3 sm:right-3 z-30 flex flex-wrap items-start justify-between gap-1.5 sm:gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 sm:gap-1.5">
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/92 hover:bg-slate-800 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-sky-300 shadow-xl backdrop-blur cursor-pointer"
              >
                <PanelLeftOpen className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">選單</span>
                <span className="hidden sm:inline">
                  {mode === 'mosaic'
                    ? `正射航照 (${viewportMosaics.length} 組可用)`
                    : `原始單張 (${filteredPhotos.length.toLocaleString()})`}
                </span>
              </button>
            )}

            {/* Swipe Mode Selector */}
            <div className="flex items-center rounded-xl border border-slate-700/80 bg-slate-900/90 p-0.5 sm:p-1 shadow-xl backdrop-blur">
              <button
                onClick={() => {
                  setOrientation('horizontal');
                  if (alignMode) setAlignPreviewSwipe(true);
                }}
                title="左右拖曳捲簾比對"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  orientation === 'horizontal'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">左右捲簾</span>
              </button>
              <button
                onClick={() => {
                  setOrientation('vertical');
                  if (alignMode) setAlignPreviewSwipe(true);
                }}
                title="上下拖曳捲簾比對"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  orientation === 'vertical'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Rows2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">上下</span>
              </button>
              <button
                onClick={() => {
                  setOrientation('opacity');
                  if (alignMode) setAlignPreviewSwipe(false);
                }}
                title="透明度疊合比對"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  orientation === 'opacity'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Blend className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">透明度</span>
              </button>
            </div>

            {orientation === 'opacity' && !alignMode && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 text-xs shadow-xl backdrop-blur">
                <span className="text-slate-400 text-[11px]">濃度</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(swipePercent)}
                  onChange={(e) => setSwipePercent(Number(e.target.value))}
                  className="w-20 sm:w-24 accent-amber-400 cursor-pointer"
                />
                <span className="w-7 font-mono-code text-[11px] text-amber-300">
                  {Math.round(swipePercent)}%
                </span>
              </div>
            )}

            {/* Mobile Modern Basemap compact dropdown (< sm) */}
            <select
              aria-label="切換現代衛星空拍底圖"
              value={modernBasemap}
              onChange={(e) => setModernBasemap(e.target.value as ModernBasemapId)}
              className="sm:hidden rounded-xl border border-slate-700/80 bg-slate-900/92 px-2 py-1.5 text-[11px] font-semibold text-sky-300 shadow-xl backdrop-blur focus:border-sky-400 focus:outline-none"
            >
              {MODERN_BASEMAPS.map((b) => (
                <option key={b.id} value={b.id} className="bg-slate-900 text-slate-100">
                  {b.shortName}
                </option>
              ))}
            </select>

            {/* Desktop Modern Basemap Switcher (>= sm) */}
            <div className="hidden sm:flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/90 p-1 shadow-xl backdrop-blur">
              <MapIcon className="ml-1.5 h-3.5 w-3.5 text-sky-400 hidden md:block" />
              {MODERN_BASEMAPS.map((b) => (
                <button
                  key={b.id}
                  onClick={() => setModernBasemap(b.id)}
                  title={b.description}
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                    modernBasemap === b.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {b.shortName}
                </button>
              ))}
            </div>

            {/* Share button */}
            <button
              onClick={handleShareLink}
              title="複製目前古今比對視角分享連結"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/90 hover:bg-slate-800 px-2 sm:px-2.5 py-1.5 text-[11px] font-medium text-slate-200 shadow-xl backdrop-blur transition cursor-pointer"
            >
              {copiedToast ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300 hidden sm:inline">已複製</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-slate-300" />
                  <span className="hidden md:inline">分享</span>
                </>
              )}
            </button>
          </div>

          {/* Top-right Alignment Studio Toolbar (in single photo mode) */}
          {mode === 'single' && activePhoto && (
            <AlignmentToolbar
              photo={activePhoto}
              missionCount={missionPhotos.length}
              alignment={activeAlignment}
              alignMode={alignMode}
              alignOpacity={alignOpacity}
              alignPreviewSwipe={alignPreviewSwipe}
              gcpState={gcpState}
              canUndo={activeUndoStack.length > 0}
              autoAlignLoading={autoAlignLoading}
              autoAlignResult={activeAutoResult}
              quality={quality}
              imageStatus={imageStatus}
              imageDimensions={imageDimensions}
              onToggleAlignMode={() => {
                setAlignMode((v) => {
                  const next = !v;
                  if (!next) {
                    setGcpState(INITIAL_GCP);
                    setPeekModern(false);
                  } else {
                    setAlignPreviewSwipe(false);
                  }
                  return next;
                });
              }}
              onChangeAlignOpacity={setAlignOpacity}
              onToggleAlignPreviewSwipe={() =>
                setAlignPreviewSwipe((v) => !v)
              }
              onPeekModernChange={setPeekModern}
              onStartGcp={() => {
                setAlignMode(true);
                setAlignPreviewSwipe(false);
                setGcpState({
                  active: true,
                  step: 0,
                  old1: null,
                  new1: null,
                  old2: null,
                });
              }}
              onCancelGcp={() => setGcpState(INITIAL_GCP)}
              onRunAutoAlign={handleRunAutoAlign}
              onApplyAutoCandidate={handleApplyAutoCandidate}
              onPropagateMission={handlePropagateMission}
              onUndo={handleUndoAlignment}
              onChangeAlignment={handleChangeAlignment}
              onChangeQuality={setQuality}
              onExportAlignments={handleExportAlignments}
              onImportAlignments={handleImportAlignments}
            />
          )}
        </div>

        {/* Bottom-center Smart Historic Year Timeline (in Mosaic mode) */}
        {mode === 'mosaic' && viewportMosaics.length > 0 && (
          <div className="pointer-events-none absolute inset-x-2 sm:inset-x-3 bottom-2 sm:bottom-3 pb-[env(safe-area-inset-bottom)] z-20">
            <MosaicTimelineBar
              availableMosaics={viewportMosaics}
              activeMosaicId={activeMosaicId}
              onSelectMosaic={handleSelectMosaic}
            />
          </div>
        )}

        {/* Bottom-center Flight Strip Filmstrip (in Single Photo mode) */}
        {mode === 'single' &&
          activePhoto &&
          missionPhotos.length > 1 &&
          !alignMode && (
            <div className="pointer-events-none absolute inset-x-2 sm:inset-x-3 bottom-2 sm:bottom-3 pb-[env(safe-area-inset-bottom)] z-20">
              <FlightFilmstrip
                missionPhotos={missionPhotos}
                activeFid={activePhoto.fid}
                onSelectPhoto={handleSelectPhoto}
                onHoverPhoto={setHoveredFid}
              />
            </div>
          )}
      </main>

      {/* Statistics Dashboard Modal */}
      {statsOpen && (
        <StatsModal
          catalog={catalog}
          onClose={() => setStatsOpen(false)}
          onSelectYear={(yr) => {
            setMode('single');
            setAlignMode(false);
            setFilters((prev) => ({
              ...prev,
              years: [yr],
              pinnedPoint: null,
            }));
            setSidebarOpen(true);
          }}
          onSelectCounty={(county) => {
            setMode('single');
            setAlignMode(false);
            setFilters((prev) => ({
              ...prev,
              county,
              town: '',
              pinnedPoint: null,
            }));
            if (catalog.countyCenters[county]) {
              handleFlyTo(catalog.countyCenters[county], 11.3);
            }
            setSidebarOpen(true);
          }}
        />
      )}
    </div>
  );
}

export default App;
