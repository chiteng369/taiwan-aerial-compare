import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  GripHorizontal,
  GripVertical,
  Loader2,
  X,
} from 'lucide-react';
import {
  getYearColor,
  GOOGLE_SAT_PURE_TILES,
  MODERN_BASEMAPS,
} from '../data/basemaps';
import type {
  AerialPhotoRecord,
  BBox,
  CompareLayerMode,
  GcpCalibrationState,
  HistoricMosaicRecord,
  ImageQualityTier,
  LngLat,
  ModernBasemapId,
  PhotoAlignment,
  QuadCoords,
  SwipeOrientation,
} from '../types/aerial';
import {
  getRotationHandlePos,
  quadCentroid,
  rotateQuadAroundCenter,
  transformQuad,
  translateQuad,
} from '../utils/geometry';
import { buildOverlayUrl, buildSinicaViewerUrl } from '../utils/iiif';

interface SwipeMapViewProps {
  mode: CompareLayerMode;
  modernBasemap: ModernBasemapId;
  activeMosaic: HistoricMosaicRecord | null;
  filteredPhotos: AerialPhotoRecord[];
  activePhoto: AerialPhotoRecord | null;
  hoveredFid: number | null;
  pinnedPoint: LngLat | null;
  showFootprints: boolean;
  alignment: PhotoAlignment;
  alignMode: boolean;
  alignOpacity: number;
  alignPreviewSwipe: boolean;
  peekModern: boolean;
  gcpState: GcpCalibrationState;
  quality: ImageQualityTier;
  swipePercent: number;
  orientation: SwipeOrientation;
  initialCenter: LngLat;
  initialZoom: number;
  flyRequest: { center: LngLat; zoom: number; seq: number } | null;
  onSwipeChange: (pct: number) => void;
  onMapClickPoint: (lngLat: LngLat) => void;
  onGcpMapClick: (lngLat: LngLat) => void;
  onCancelGcp: () => void;
  onCommitCustomQuad: (quad: QuadCoords) => void;
  onViewportChange: (bbox: BBox, center: LngLat, zoom: number) => void;
  onImageStatusChange: (
    status: 'idle' | 'loading' | 'loaded' | 'error',
    dims: { w: number; h: number } | null
  ) => void;
}

function makeRasterStyle(
  sourceId: string,
  tiles: string[],
  attribution: string,
  maxzoom: number
): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      [sourceId]: {
        type: 'raster',
        tiles,
        tileSize: 256,
        attribution,
        maxzoom,
      },
    },
    layers: [
      {
        id: `${sourceId}-layer`,
        type: 'raster',
        source: sourceId,
        paint: { 'raster-fade-duration': 120 },
      },
    ],
  };
}

function createCornerHandleEl(label: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'align-handle-marker group flex flex-col items-center cursor-grab active:cursor-grabbing';
  el.title = `拖曳調整 ${label} 角點（可拉伸與校正透視變形）`;
  el.innerHTML = `
    <div style="
      width: 22px; height: 22px; border-radius: 9999px;
      background: rgba(245, 158, 11, 0.95);
      border: 2.5px solid #fffbeb;
      box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.65), 0 4px 12px rgba(0,0,0,0.55);
      display: flex; align-items: center; justify-content: center;
      font-size: 9px; font-weight: 800; color: #0f172a;
      font-family: 'JetBrains Mono', monospace;
    ">${label}</div>
  `;
  return el;
}

function createCenterHandleEl(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'align-handle-marker cursor-move';
  el.title = '拖曳移動整張舊航照位置';
  el.innerHTML = `
    <div style="
      height: 30px; padding: 0 10px; border-radius: 9999px;
      background: rgba(14, 165, 233, 0.95);
      border: 2px solid #f0f9ff;
      box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.65), 0 6px 18px rgba(0,0,0,0.55);
      display: flex; align-items: center; gap: 4px;
      font-size: 11px; font-weight: 700; color: #082f49;
      white-space: nowrap;
    ">✥ 拖曳移動</div>
  `;
  return el;
}

function createRotateHandleEl(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'align-handle-marker cursor-grab active:cursor-grabbing';
  el.title = '拖曳 360° 自由旋轉舊航照';
  el.innerHTML = `
    <div style="
      height: 26px; padding: 0 8px; border-radius: 9999px;
      background: rgba(168, 85, 247, 0.95);
      border: 2px solid #faf5ff;
      box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.65), 0 4px 14px rgba(0,0,0,0.55);
      display: flex; align-items: center; gap: 3px;
      font-size: 10px; font-weight: 700; color: #ffffff;
      white-space: nowrap;
    ">↻ 旋轉</div>
  `;
  return el;
}

function createGcpPinEl(label: string, color: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'gcp-pin-marker pointer-events-none';
  el.innerHTML = `
    <div style="
      padding: 2px 7px; border-radius: 9999px;
      background: ${color}; border: 2px solid #ffffff;
      color: #0f172a; font-size: 11px; font-weight: 800;
      box-shadow: 0 3px 10px rgba(0,0,0,0.55);
      white-space: nowrap;
    ">${label}</div>
  `;
  return el;
}

const GCP_STEPS = [
  '步驟 1/4：請點擊【舊航照】上的第 1 個明顯地標（如橋頭、河道轉彎、大路口）',
  '步驟 2/4：舊圖已淡出 — 請點擊【現代衛星】上對應的第 1 個地標位置',
  '步驟 3/4：請點擊【舊航照】上的第 2 個明顯地標（建議距離第 1 點遠一些）',
  '步驟 4/4：舊圖已淡出 — 請點擊【現代衛星】上對應的第 2 個地標位置（點完立即自動對齊！）',
];

export function SwipeMapView({
  mode,
  modernBasemap,
  activeMosaic,
  filteredPhotos,
  activePhoto,
  hoveredFid,
  pinnedPoint,
  showFootprints,
  alignment,
  alignMode,
  alignOpacity,
  alignPreviewSwipe,
  peekModern,
  gcpState,
  quality,
  swipePercent,
  orientation,
  initialCenter,
  initialZoom,
  flyRequest,
  onSwipeChange,
  onMapClickPoint,
  onGcpMapClick,
  onCancelGcp,
  onCommitCustomQuad,
  onViewportChange,
  onImageStatusChange,
}: SwipeMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const modernContainerRef = useRef<HTMLDivElement | null>(null);
  const historicContainerRef = useRef<HTMLDivElement | null>(null);

  const modernMapRef = useRef<maplibregl.Map | null>(null);
  const historicMapRef = useRef<maplibregl.Map | null>(null);
  const [mapsReady, setMapsReady] = useState(false);

  const [dragging, setDragging] = useState(false);
  const [imgStatus, setImgStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const loadedUrlRef = useRef<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Live refs for zero-lag event handlers
  const onMapClickRef = useRef(onMapClickPoint);
  const onGcpClickRef = useRef(onGcpMapClick);
  const onViewportRef = useRef(onViewportChange);
  const onCommitQuadRef = useRef(onCommitCustomQuad);
  const alignModeRef = useRef(alignMode);
  const gcpActiveRef = useRef(gcpState.active);
  onMapClickRef.current = onMapClickPoint;
  onGcpClickRef.current = onGcpMapClick;
  onViewportRef.current = onViewportChange;
  onCommitQuadRef.current = onCommitCustomQuad;
  alignModeRef.current = alignMode;
  gcpActiveRef.current = gcpState.active;

  const modernConfig = useMemo(
    () => MODERN_BASEMAPS.find((b) => b.id === modernBasemap) || MODERN_BASEMAPS[0],
    [modernBasemap]
  );

  // Use pure orthophoto/satellite (no road labels) as subtle underlay behind historical overlays
  const historicUnderlayConfig = useMemo(() => {
    if (modernBasemap === 'nlsc-hybrid') {
      return MODERN_BASEMAPS.find((b) => b.id === 'nlsc-ortho') || modernConfig;
    }
    if (modernBasemap === 'google-hybrid') {
      return {
        ...modernConfig,
        tiles: GOOGLE_SAT_PURE_TILES,
      };
    }
    return modernConfig;
  }, [modernBasemap, modernConfig]);

  const transformedQuad = useMemo(() => {
    if (!activePhoto) return null;
    return transformQuad(activePhoto.quad, alignment);
  }, [activePhoto, alignment]);

  const liveQuadRef = useRef<QuadCoords | null>(null);
  liveQuadRef.current = transformedQuad;

  // Helper to update WebGL image + dashed outline live during drag at 60fps
  const applyLiveQuadToMaps = useCallback((quad: QuadCoords) => {
    liveQuadRef.current = quad;
    const hMap = historicMapRef.current;
    const mMap = modernMapRef.current;
    if (hMap) {
      const imgSrc = hMap.getSource('historic-photo') as
        | maplibregl.ImageSource
        | undefined;
      imgSrc?.setCoordinates(quad);
      const outlineSrc = hMap.getSource('historic-active-outline') as
        | maplibregl.GeoJSONSource
        | undefined;
      outlineSrc?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [[quad[0], quad[1], quad[2], quad[3], quad[0]]],
            },
          },
        ],
      });
    }
    if (mMap) {
      const guideSrc = mMap.getSource('align-guide') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (guideSrc) {
        const rotPos = getRotationHandlePos(quad);
        const topMid: LngLat = [
          (quad[0][0] + quad[1][0]) / 2,
          (quad[0][1] + quad[1][1]) / 2,
        ];
        guideSrc.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { kind: 'quad' },
              geometry: {
                type: 'LineString',
                coordinates: [quad[0], quad[1], quad[2], quad[3], quad[0]],
              },
            },
            {
              type: 'Feature',
              properties: { kind: 'stem' },
              geometry: {
                type: 'LineString',
                coordinates: [topMid, rotPos],
              },
            },
          ],
        });
      }
    }
  }, []);

  // 1. Initialize synchronized dual MapLibre GL JS instances once
  useEffect(() => {
    if (!modernContainerRef.current || !historicContainerRef.current) return;

    const initialModern =
      MODERN_BASEMAPS.find((b) => b.id === modernBasemap) || MODERN_BASEMAPS[0];

    const modernMap = new maplibregl.Map({
      container: modernContainerRef.current,
      style: makeRasterStyle(
        'modern-base',
        initialModern.tiles,
        initialModern.attribution,
        initialModern.maxzoom
      ),
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 6.5,
      maxZoom: 19,
      attributionControl: { compact: true },
    });

    const historicMap = new maplibregl.Map({
      container: historicContainerRef.current,
      style: makeRasterStyle(
        'historic-underlay',
        historicUnderlayConfig.tiles,
        '',
        historicUnderlayConfig.maxzoom
      ),
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 6.5,
      maxZoom: 19,
      interactive: false,
      attributionControl: false,
    });

    modernMap.addControl(
      new maplibregl.NavigationControl({ showCompass: true }),
      'bottom-right'
    );
    modernMap.addControl(
      new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }),
      'bottom-left'
    );

    const syncCamera = () => {
      historicMap.jumpTo({
        center: modernMap.getCenter(),
        zoom: modernMap.getZoom(),
        bearing: modernMap.getBearing(),
        pitch: modernMap.getPitch(),
      });
    };

    const emitViewport = () => {
      const b = modernMap.getBounds();
      const c = modernMap.getCenter();
      onViewportRef.current(
        [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
        [c.lng, c.lat],
        modernMap.getZoom()
      );
    };

    modernMap.on('move', syncCamera);
    modernMap.on('moveend', emitViewport);

    modernMap.on('click', (e) => {
      const pt: LngLat = [e.lngLat.lng, e.lngLat.lat];
      if (gcpActiveRef.current) {
        onGcpClickRef.current(pt);
        return;
      }
      // In alignment mode (non-GCP), don't accidentally switch photos when clicking around
      if (alignModeRef.current) return;
      onMapClickRef.current(pt);
    });

    let loadedCount = 0;
    const onBothLoaded = () => {
      loadedCount += 1;
      if (loadedCount === 2) {
        // Footprints GeoJSON sources/layers on modernMap
        modernMap.addSource('footprints', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        modernMap.addLayer({
          id: 'footprints-fill',
          type: 'fill',
          source: 'footprints',
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': [
              'case',
              ['boolean', ['get', 'isActive'], false],
              0.03,
              ['boolean', ['get', 'isHovered'], false],
              0.24,
              0.05,
            ],
          },
        });
        modernMap.addLayer({
          id: 'footprints-outline',
          type: 'line',
          source: 'footprints',
          paint: {
            'line-color': [
              'case',
              ['boolean', ['get', 'isActive'], false],
              '#fbbf24',
              ['boolean', ['get', 'isHovered'], false],
              '#38bdf8',
              ['get', 'color'],
            ],
            'line-width': [
              'case',
              ['boolean', ['get', 'isActive'], false],
              2.6,
              ['boolean', ['get', 'isHovered'], false],
              2.2,
              0.9,
            ],
            'line-opacity': [
              'case',
              ['boolean', ['get', 'isActive'], false],
              0.95,
              ['boolean', ['get', 'isHovered'], false],
              0.95,
              0.55,
            ],
          },
        });

        // Interactive alignment wireframe guide on modernMap
        modernMap.addSource('align-guide', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        modernMap.addLayer({
          id: 'align-guide-line',
          type: 'line',
          source: 'align-guide',
          paint: {
            'line-color': [
              'match',
              ['get', 'kind'],
              'stem',
              '#c084fc',
              '#fbbf24',
            ],
            'line-width': 2.5,
            'line-dasharray': [4, 2],
          },
        });

        // Pinned point source & layer
        modernMap.addSource('pinned-point', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        modernMap.addLayer({
          id: 'pinned-point-halo',
          type: 'circle',
          source: 'pinned-point',
          paint: {
            'circle-radius': 11,
            'circle-color': '#f59e0b',
            'circle-opacity': 0.28,
            'circle-stroke-width': 2,
            'circle-stroke-color': '#fbbf24',
          },
        });
        modernMap.addLayer({
          id: 'pinned-point-dot',
          type: 'circle',
          source: 'pinned-point',
          paint: {
            'circle-radius': 4,
            'circle-color': '#fffbeb',
          },
        });

        // Active quad outline on historicMap
        historicMap.addSource('historic-active-outline', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        historicMap.addLayer({
          id: 'historic-active-outline-line',
          type: 'line',
          source: 'historic-active-outline',
          paint: {
            'line-color': '#fbbf24',
            'line-width': 1.5,
            'line-opacity': 0.75,
            'line-dasharray': [3, 2],
          },
        });

        emitViewport();
        setMapsReady(true);
      }
    };

    modernMap.on('load', onBothLoaded);
    historicMap.on('load', onBothLoaded);

    modernMapRef.current = modernMap;
    historicMapRef.current = historicMap;

    const resizeObserver = new ResizeObserver(() => {
      modernMap.resize();
      historicMap.resize();
    });
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver.disconnect();
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
      modernMap.remove();
      historicMap.remove();
      modernMapRef.current = null;
      historicMapRef.current = null;
      loadedUrlRef.current = null;
      setMapsReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Swap modern satellite basemap cleanly on both maps without destroying layers
  useEffect(() => {
    if (!mapsReady || !modernMapRef.current || !historicMapRef.current) return;

    const updateRaster = (
      map: maplibregl.Map,
      sourceId: string,
      layerId: string,
      cfg: typeof modernConfig,
      withAttribution: boolean,
      beforeId?: string
    ) => {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      map.addSource(sourceId, {
        type: 'raster',
        tiles: cfg.tiles,
        tileSize: 256,
        attribution: withAttribution ? cfg.attribution : '',
        maxzoom: cfg.maxzoom,
      });
      map.addLayer(
        {
          id: layerId,
          type: 'raster',
          source: sourceId,
          paint: { 'raster-fade-duration': 100 },
        },
        beforeId && map.getLayer(beforeId) ? beforeId : undefined
      );
    };

    updateRaster(
      modernMapRef.current,
      'modern-base',
      'modern-base-layer',
      modernConfig,
      true,
      'footprints-fill'
    );
    const firstHistoricOverlay = historicMapRef.current.getLayer('historic-mosaic-layer')
      ? 'historic-mosaic-layer'
      : historicMapRef.current.getLayer('historic-photo-layer')
        ? 'historic-photo-layer'
        : 'historic-active-outline-line';
    updateRaster(
      historicMapRef.current,
      'historic-underlay',
      'historic-underlay-layer',
      historicUnderlayConfig,
      false,
      firstHistoricOverlay
    );
  }, [mapsReady, modernConfig, historicUnderlayConfig]);

  // Hide historic underlay when in semi-transparent alignment overlay mode so
  // the user sees directly through the old photo onto the modern satellite below!
  const isTransparentAlignView =
    mode === 'single' && alignMode && (!alignPreviewSwipe || gcpState.active);

  useEffect(() => {
    if (!mapsReady || !historicMapRef.current) return;
    const hMap = historicMapRef.current;
    if (hMap.getLayer('historic-underlay-layer')) {
      hMap.setLayoutProperty(
        'historic-underlay-layer',
        'visibility',
        isTransparentAlignView ? 'none' : 'visible'
      );
    }
  }, [mapsReady, isTransparentAlignView]);

  // 3. Update footprints GeoJSON & visibility on modernMap
  useEffect(() => {
    if (!mapsReady || !modernMapRef.current) return;
    const map = modernMapRef.current;
    const src = map.getSource('footprints') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    const visible = mode === 'single' && showFootprints && !alignMode;
    map.setLayoutProperty('footprints-fill', 'visibility', visible ? 'visible' : 'none');
    map.setLayoutProperty('footprints-outline', 'visibility', visible ? 'visible' : 'none');

    if (!visible) return;

    const features: GeoJSON.Feature<GeoJSON.Polygon>[] = filteredPhotos.map((p) => {
      const isActive = activePhoto?.fid === p.fid;
      const quad = isActive && transformedQuad ? transformedQuad : p.quad;
      return {
        type: 'Feature',
        properties: {
          fid: p.fid,
          year: p.year,
          color: getYearColor(p.year),
          isActive,
          isHovered: hoveredFid === p.fid,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [[quad[0], quad[1], quad[2], quad[3], quad[0]]],
        },
      };
    });

    src.setData({ type: 'FeatureCollection', features });
  }, [
    mapsReady,
    mode,
    showFootprints,
    alignMode,
    filteredPhotos,
    activePhoto,
    hoveredFid,
    transformedQuad,
  ]);

  // 4. Update pinned point marker
  useEffect(() => {
    if (!mapsReady || !modernMapRef.current) return;
    const src = modernMapRef.current.getSource('pinned-point') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;
    if (!pinnedPoint || mode !== 'single' || alignMode) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    src.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: pinnedPoint },
        },
      ],
    });
  }, [mapsReady, pinnedPoint, mode, alignMode]);

  // 5. Manage Historic Mosaic WMTS layer on historicMap (supports all 99 Sinica regional layers)
  useEffect(() => {
    if (!mapsReady || !historicMapRef.current) return;
    const map = historicMapRef.current;

    if (map.getLayer('historic-mosaic-layer')) map.removeLayer('historic-mosaic-layer');
    if (map.getSource('historic-mosaic')) map.removeSource('historic-mosaic');

    if (mode !== 'mosaic' || !activeMosaic) return;

    map.addSource('historic-mosaic', {
      type: 'raster',
      tiles: [activeMosaic.tileUrl],
      tileSize: 256,
      attribution: activeMosaic.attribution,
      maxzoom: activeMosaic.maxzoom,
    });
    map.addLayer(
      {
        id: 'historic-mosaic-layer',
        type: 'raster',
        source: 'historic-mosaic',
        paint: { 'raster-fade-duration': 100 },
      },
      'historic-active-outline-line'
    );
  }, [mapsReady, mode, activeMosaic]);

  // 6. Manage Single Historical Photo WebGL ImageSource (Blob URL single fetch)
  const overlayUrl = useMemo(() => {
    if (mode !== 'single' || !activePhoto) return null;
    return buildOverlayUrl(
      activePhoto,
      quality,
      alignment.cropBorder,
      alignment.cropPct ?? 4.5
    );
  }, [mode, activePhoto, quality, alignment.cropBorder, alignment.cropPct]);

  useEffect(() => {
    if (!mapsReady || !historicMapRef.current) return;
    const map = historicMapRef.current;

    const clearSinglePhoto = () => {
      if (map.getLayer('historic-photo-layer')) map.removeLayer('historic-photo-layer');
      if (map.getSource('historic-photo')) map.removeSource('historic-photo');
      loadedUrlRef.current = null;
      const outlineSrc = map.getSource('historic-active-outline') as
        | maplibregl.GeoJSONSource
        | undefined;
      outlineSrc?.setData({ type: 'FeatureCollection', features: [] });
    };

    if (mode !== 'single' || !activePhoto || !overlayUrl || !transformedQuad) {
      clearSinglePhoto();
      setImgStatus('idle');
      onImageStatusChange('idle', null);
      return;
    }

    // Update dashed outline immediately
    const outlineSrc = map.getSource('historic-active-outline') as
      | maplibregl.GeoJSONSource
      | undefined;
    outlineSrc?.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                transformedQuad[0],
                transformedQuad[1],
                transformedQuad[2],
                transformedQuad[3],
                transformedQuad[0],
              ],
            ],
          },
        },
      ],
    });

    // If URL is unchanged, just update WebGL coordinates instantaneously (<1ms)!
    if (loadedUrlRef.current === overlayUrl && map.getSource('historic-photo')) {
      const imgSrc = map.getSource('historic-photo') as maplibregl.ImageSource;
      imgSrc.setCoordinates(transformedQuad);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    setImgStatus('loading');
    onImageStatusChange('loading', null);

    (async () => {
      try {
        const res = await fetch(overlayUrl, {
          mode: 'cors',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled || !historicMapRef.current) return;

        const objectUrl = URL.createObjectURL(blob);
        const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
          const probe = new Image();
          probe.onload = () => resolve({ w: probe.naturalWidth, h: probe.naturalHeight });
          probe.onerror = () => reject(new Error('Image decode failed'));
          probe.src = objectUrl;
        });

        if (cancelled || !historicMapRef.current) {
          URL.revokeObjectURL(objectUrl);
          return;
        }

        const prevBlob = blobUrlRef.current;
        blobUrlRef.current = objectUrl;

        const hMap = historicMapRef.current;
        const existing = hMap.getSource('historic-photo') as
          | maplibregl.ImageSource
          | undefined;

        const quadNow = liveQuadRef.current || transformedQuad;
        if (existing) {
          existing.updateImage({ url: objectUrl, coordinates: quadNow });
        } else {
          hMap.addSource('historic-photo', {
            type: 'image',
            url: objectUrl,
            coordinates: quadNow,
          });
          hMap.addLayer(
            {
              id: 'historic-photo-layer',
              type: 'raster',
              source: 'historic-photo',
              paint: {
                'raster-fade-duration': 0,
                'raster-resampling': 'linear',
                'raster-opacity': 1,
              },
            },
            'historic-active-outline-line'
          );
        }

        if (prevBlob) {
          setTimeout(() => URL.revokeObjectURL(prevBlob), 2000);
        }

        loadedUrlRef.current = overlayUrl;
        setImgStatus('loaded');
        onImageStatusChange('loaded', dims);
        hMap.triggerRepaint();
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        clearSinglePhoto();
        setImgStatus('error');
        onImageStatusChange('error', null);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [mapsReady, mode, activePhoto, overlayUrl, transformedQuad, onImageStatusChange]);

  // 7. Interactive 4-Corner + Center + Rotation Draggable MapLibre Handles
  useEffect(() => {
    if (!mapsReady || !modernMapRef.current) return;
    const mMap = modernMapRef.current;
    const guideSrc = mMap.getSource('align-guide') as
      | maplibregl.GeoJSONSource
      | undefined;

    if (mode !== 'single' || !alignMode || !transformedQuad || gcpState.active) {
      guideSrc?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    // Draw initial guide wireframe
    applyLiveQuadToMaps(transformedQuad);

    const cornerLabels = ['TL', 'TR', 'BR', 'BL'];
    const cornerMarkers: maplibregl.Marker[] = [];

    const centerMarker = new maplibregl.Marker({
      element: createCenterHandleEl(),
      draggable: true,
    })
      .setLngLat(quadCentroid(transformedQuad))
      .addTo(mMap);

    const rotateMarker = new maplibregl.Marker({
      element: createRotateHandleEl(),
      draggable: true,
    })
      .setLngLat(getRotationHandlePos(transformedQuad))
      .addTo(mMap);

    const syncAuxiliaryHandles = (q: QuadCoords) => {
      centerMarker.setLngLat(quadCentroid(q));
      rotateMarker.setLngLat(getRotationHandlePos(q));
    };

    // 4 Corner Drag Handles (individual perspective / rubber-sheet stretch)
    for (let i = 0; i < 4; i++) {
      const marker = new maplibregl.Marker({
        element: createCornerHandleEl(cornerLabels[i]),
        draggable: true,
      })
        .setLngLat(transformedQuad[i])
        .addTo(mMap);

      marker.on('drag', () => {
        const cur = liveQuadRef.current;
        if (!cur) return;
        const pos = marker.getLngLat();
        const next: QuadCoords = [cur[0], cur[1], cur[2], cur[3]];
        next[i] = [pos.lng, pos.lat];
        applyLiveQuadToMaps(next);
        syncAuxiliaryHandles(next);
      });

      marker.on('dragend', () => {
        if (liveQuadRef.current) {
          onCommitQuadRef.current(liveQuadRef.current);
        }
      });

      cornerMarkers.push(marker);
    }

    // Center Drag Handle (move entire photo)
    let moveStartQuad: QuadCoords | null = null;
    let moveStartCenter: LngLat | null = null;
    centerMarker.on('dragstart', () => {
      moveStartQuad = liveQuadRef.current
        ? ([...liveQuadRef.current] as QuadCoords)
        : null;
      const p = centerMarker.getLngLat();
      moveStartCenter = [p.lng, p.lat];
    });
    centerMarker.on('drag', () => {
      if (!moveStartQuad || !moveStartCenter) return;
      const p = centerMarker.getLngLat();
      const dLng = p.lng - moveStartCenter[0];
      const dLat = p.lat - moveStartCenter[1];
      const next = translateQuad(moveStartQuad, dLng, dLat);
      applyLiveQuadToMaps(next);
      for (let i = 0; i < 4; i++) cornerMarkers[i].setLngLat(next[i]);
      rotateMarker.setLngLat(getRotationHandlePos(next));
    });
    centerMarker.on('dragend', () => {
      moveStartQuad = null;
      moveStartCenter = null;
      if (liveQuadRef.current) {
        onCommitQuadRef.current(liveQuadRef.current);
      }
    });

    // Rotation Drag Handle (360° free rotation around centroid)
    let rotStartQuad: QuadCoords | null = null;
    let rotStartAngle = 0;
    let rotCenter: LngLat = [0, 0];
    rotateMarker.on('dragstart', () => {
      if (!liveQuadRef.current) return;
      rotStartQuad = [...liveQuadRef.current] as QuadCoords;
      rotCenter = quadCentroid(rotStartQuad);
      const p = rotateMarker.getLngLat();
      const cosLat = Math.cos((rotCenter[1] * Math.PI) / 180);
      rotStartAngle = Math.atan2(
        p.lat - rotCenter[1],
        (p.lng - rotCenter[0]) * cosLat
      );
    });
    rotateMarker.on('drag', () => {
      if (!rotStartQuad) return;
      const p = rotateMarker.getLngLat();
      const cosLat = Math.cos((rotCenter[1] * Math.PI) / 180);
      const curAngle = Math.atan2(
        p.lat - rotCenter[1],
        (p.lng - rotCenter[0]) * cosLat
      );
      // Positive deltaDeg = clockwise on screen
      const deltaDeg = ((rotStartAngle - curAngle) * 180) / Math.PI;
      const next = rotateQuadAroundCenter(rotStartQuad, deltaDeg);
      applyLiveQuadToMaps(next);
      for (let i = 0; i < 4; i++) cornerMarkers[i].setLngLat(next[i]);
      centerMarker.setLngLat(quadCentroid(next));
    });
    rotateMarker.on('dragend', () => {
      rotStartQuad = null;
      if (liveQuadRef.current) {
        rotateMarker.setLngLat(getRotationHandlePos(liveQuadRef.current));
        onCommitQuadRef.current(liveQuadRef.current);
      }
    });

    return () => {
      for (const m of cornerMarkers) m.remove();
      centerMarker.remove();
      rotateMarker.remove();
      guideSrc?.setData({ type: 'FeatureCollection', features: [] });
    };
  }, [mapsReady, mode, alignMode, gcpState.active, transformedQuad, applyLiveQuadToMaps]);

  // 8. 2-Point GCP Markers & Crosshair Cursor
  useEffect(() => {
    if (!mapsReady || !modernMapRef.current) return;
    const mMap = modernMapRef.current;
    mMap.getCanvas().style.cursor = gcpState.active ? 'crosshair' : '';

    if (!gcpState.active) return;

    const pins: maplibregl.Marker[] = [];
    if (gcpState.old1) {
      pins.push(
        new maplibregl.Marker({ element: createGcpPinEl('舊1', '#fbbf24') })
          .setLngLat(gcpState.old1)
          .addTo(mMap)
      );
    }
    if (gcpState.new1) {
      pins.push(
        new maplibregl.Marker({ element: createGcpPinEl('新1', '#38bdf8') })
          .setLngLat(gcpState.new1)
          .addTo(mMap)
      );
    }
    if (gcpState.old2) {
      pins.push(
        new maplibregl.Marker({ element: createGcpPinEl('舊2', '#fbbf24') })
          .setLngLat(gcpState.old2)
          .addTo(mMap)
      );
    }

    return () => {
      mMap.getCanvas().style.cursor = '';
      for (const p of pins) p.remove();
    };
  }, [mapsReady, gcpState]);

  // 9. Handle flyTo requests from sidebar / landmarks / active photo selection
  useEffect(() => {
    if (!mapsReady || !modernMapRef.current || !flyRequest) return;
    modernMapRef.current.flyTo({
      center: flyRequest.center,
      zoom: flyRequest.zoom,
      duration: 650,
      essential: true,
    });
  }, [mapsReady, flyRequest]);

  // 10. Smooth pointer drag handling for swipe divider
  const updateSwipeFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (orientation === 'vertical') {
        const pct = ((clientY - rect.top) / rect.height) * 100;
        onSwipeChange(Math.max(0, Math.min(100, pct)));
      } else {
        const pct = ((clientX - rect.left) / rect.width) * 100;
        onSwipeChange(Math.max(0, Math.min(100, pct)));
      }
    },
    [orientation, onSwipeChange]
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      e.preventDefault();
      updateSwipeFromPointer(e.clientX, e.clientY);
    };
    const onUp = () => setDragging(false);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragging, updateSwipeFromPointer]);

  // Compute CSS clip-path / opacity for historic map layer
  const historicOverlayStyle: React.CSSProperties = useMemo(() => {
    if (peekModern) {
      return { opacity: 0 };
    }
    if (gcpState.active) {
      // Auto-emphasize old photo on step 0/2, auto-fade to 18% on step 1/3
      const autoOp = gcpState.step === 0 || gcpState.step === 2 ? 0.85 : 0.18;
      return { opacity: autoOp };
    }
    if (isTransparentAlignView) {
      return { opacity: alignOpacity / 100 };
    }
    if (orientation === 'opacity') {
      return { opacity: swipePercent / 100 };
    }
    if (orientation === 'vertical') {
      return { clipPath: `inset(0 0 ${100 - swipePercent}% 0)` };
    }
    return { clipPath: `inset(0 ${100 - swipePercent}% 0 0)` };
  }, [
    peekModern,
    gcpState.active,
    gcpState.step,
    isTransparentAlignView,
    alignOpacity,
    orientation,
    swipePercent,
  ]);

  const showSwipeDivider =
    !isTransparentAlignView && !gcpState.active && !peekModern;

  const historicLabel =
    mode === 'mosaic'
      ? activeMosaic
        ? `${activeMosaic.title}（${activeMosaic.region}・正射無偏差）`
        : '請從左側選擇正射歷史航照'
      : activePhoto
        ? `${activePhoto.year} 舊航照 · ${activePhoto.county}${activePhoto.town} (#${activePhoto.photoNo})`
        : '請從左側點選舊航照，或直接點擊地圖查詢';

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-slate-950 select-none"
    >
      {/* Bottom Layer: Modern Satellite + Interactive Footprints & Alignment Handles */}
      <div className="absolute inset-0 h-full w-full">
        <div ref={modernContainerRef} className="h-full w-full" />
      </div>

      {/* Top Layer: Historical Aerial Overlay (clipped by swipe curtain or transparent during alignment) */}
      <div
        style={historicOverlayStyle}
        className="pointer-events-none absolute inset-0 h-full w-full will-change-[clip-path,opacity]"
      >
        <div ref={historicContainerRef} className="h-full w-full" />
      </div>

      {/* 2-Point GCP Calibration Step Banner */}
      {gcpState.active && (
        <div className="pointer-events-auto absolute left-1/2 top-16 z-40 -translate-x-1/2 flex items-center gap-3 rounded-2xl border border-amber-400/70 bg-slate-950/95 px-4 py-2.5 text-xs text-amber-100 shadow-2xl backdrop-blur max-w-[92%]">
          <Crosshair className="h-4 w-4 shrink-0 text-amber-400 animate-pulse" />
          <span className="font-medium leading-snug">
            {GCP_STEPS[gcpState.step]}
          </span>
          <button
            onClick={onCancelGcp}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[11px] text-slate-200 cursor-pointer"
          >
            <X className="h-3 w-3" />
            取消
          </button>
        </div>
      )}

      {/* Side comparison floating badges (lifted cleanly above bottom timeline/filmstrip) */}
      <div className="pointer-events-none absolute left-2.5 sm:left-3 bottom-[118px] md:bottom-32 z-20 flex items-center gap-2 max-w-[calc(100vw-68px)] sm:max-w-[65%]">
        <div className="truncate rounded-lg border border-amber-400/40 bg-slate-950/85 px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-amber-200 shadow-lg backdrop-blur">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-400" />
          {isTransparentAlignView
            ? `對位 (${alignOpacity}%)：`
            : orientation === 'vertical'
              ? '上：'
              : orientation === 'opacity'
                ? '疊：'
                : '左：'}
          {historicLabel}
        </div>
      </div>

      <div className="pointer-events-none absolute right-14 bottom-32 z-20 hidden sm:flex items-center gap-2">
        <div className="rounded-lg border border-sky-400/40 bg-slate-950/85 px-2.5 py-1 text-[11px] font-medium text-sky-200 shadow-lg backdrop-blur">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sky-400" />
          {isTransparentAlignView
            ? '底圖：'
            : orientation === 'vertical'
              ? '下方：'
              : orientation === 'opacity'
                ? '底圖：'
                : '右側：'}
          {modernConfig.shortName}
        </div>
      </div>

      {/* Loading / Error overlay badge for IIIF image */}
      {mode === 'single' && imgStatus === 'loading' && (
        <div className="pointer-events-none absolute left-1/2 bottom-44 z-30 -translate-x-1/2 flex items-center gap-2 rounded-full border border-amber-400/50 bg-slate-950/92 px-4 py-1.5 text-xs text-amber-200 shadow-2xl backdrop-blur">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
          <span>載入中研院 IIIF 歷史航照中…</span>
        </div>
      )}

      {mode === 'single' && imgStatus === 'error' && activePhoto && (
        <div className="pointer-events-auto absolute left-1/2 bottom-44 z-30 -translate-x-1/2 flex items-center gap-3 rounded-xl border border-rose-500/50 bg-slate-950/95 px-4 py-2.5 text-xs text-rose-200 shadow-2xl backdrop-blur">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <div className="font-semibold">
              此張相片影像檔暫無法讀取（{activePhoto.client}-{activePhoto.image}）
            </div>
            <div className="text-[11px] text-rose-300/80">
              可能為原資料庫標記缺檔或伺服器暫時繁忙
            </div>
          </div>
          <a
            href={buildSinicaViewerUrl(activePhoto)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 text-[11px] text-rose-100"
          >
            檢視原站 <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}

      {/* Draggable Swipe Divider (Horizontal or Vertical) */}
      {showSwipeDivider && orientation === 'horizontal' && (
        <div
          style={{ left: `${swipePercent}%` }}
          className="pointer-events-none absolute inset-y-0 z-20 -translate-x-1/2 flex flex-col items-center justify-center"
        >
          <div className="h-full w-[2px] bg-amber-300/90 shadow-[0_0_12px_rgba(251,191,36,0.85)]" />
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              setDragging(true);
            }}
            onDoubleClick={() => onSwipeChange(50)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') onSwipeChange(Math.max(0, swipePercent - 2));
              if (e.key === 'ArrowRight') onSwipeChange(Math.min(100, swipePercent + 2));
            }}
            aria-label="左右拖曳捲簾分隔線（雙擊重設為 50%）"
            title="左右拖曳改變古今對比畫面（雙擊回 50%）"
            className={`pointer-events-auto touch-none absolute top-1/2 -translate-y-1/2 flex h-12 w-12 items-center justify-center rounded-full border-2 border-amber-300 bg-slate-950/90 text-amber-300 shadow-[0_0_24px_rgba(0,0,0,0.65)] backdrop-blur transition-transform cursor-ew-resize ${
              dragging ? 'scale-110 bg-amber-400 text-slate-950' : 'hover:scale-105'
            }`}
          >
            <GripVertical className="h-5 w-5" />
          </button>
        </div>
      )}

      {showSwipeDivider && orientation === 'vertical' && (
        <div
          style={{ top: `${swipePercent}%` }}
          className="pointer-events-none absolute inset-x-0 z-20 -translate-y-1/2 flex items-center justify-center"
        >
          <div className="w-full h-[2px] bg-amber-300/90 shadow-[0_0_12px_rgba(251,191,36,0.85)]" />
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              setDragging(true);
            }}
            onDoubleClick={() => onSwipeChange(50)}
            aria-label="上下拖曳捲簾分隔線（雙擊重設為 50%）"
            title="上下拖曳改變古今對比畫面（雙擊回 50%）"
            className={`pointer-events-auto touch-none absolute left-1/2 -translate-x-1/2 flex h-12 w-12 items-center justify-center rounded-full border-2 border-amber-300 bg-slate-950/90 text-amber-300 shadow-[0_0_24px_rgba(0,0,0,0.65)] backdrop-blur transition-transform cursor-ns-resize ${
              dragging ? 'scale-110 bg-amber-400 text-slate-950' : 'hover:scale-105'
            }`}
          >
            <GripHorizontal className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
