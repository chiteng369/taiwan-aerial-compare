import { useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Filter,
  Globe2,
  Images,
  Layers,
  MapPin,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getYearColor,
  QUICK_LANDMARKS,
  type QuickLandmark,
} from '../data/basemaps';
import type {
  AerialPhotoRecord,
  CompareLayerMode,
  FilterState,
  HistoricMosaicRecord,
  LngLat,
  MosaicCatalog,
  PhotoCatalog,
} from '../types/aerial';
import { buildThumbUrl } from '../utils/iiif';
import type { AlignmentMap } from '../utils/storage';

interface SearchSidebarProps {
  catalog: PhotoCatalog;
  mosaicCatalog: MosaicCatalog;
  mode: CompareLayerMode;
  onChangeMode: (mode: CompareLayerMode) => void;
  activeMosaicId: string;
  viewportMosaics: HistoricMosaicRecord[];
  onSelectMosaic: (mosaic: HistoricMosaicRecord, keepView?: boolean) => void;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  filteredPhotos: AerialPhotoRecord[];
  activePhoto: AerialPhotoRecord | null;
  savedAlignments: AlignmentMap;
  showFootprints: boolean;
  onToggleFootprints: () => void;
  onSelectPhoto: (photo: AerialPhotoRecord) => void;
  onHoverPhoto: (fid: number | null) => void;
  onFlyTo: (center: LngLat, zoom: number) => void;
  onOpenStats: () => void;
  onCollapse: () => void;
}

const MOSAIC_QUICK_CITIES: Array<{ name: string; region: string; center: LngLat; zoom: number }> = [
  { name: '臺北', region: '臺北市', center: [121.522, 25.042], zoom: 13.6 },
  { name: '桃園', region: '桃園市', center: [121.23, 25.03], zoom: 12.8 },
  { name: '新竹', region: '新竹', center: [120.97, 24.80], zoom: 13.2 },
  { name: '臺中', region: '臺中市', center: [120.675, 24.145], zoom: 13.4 },
  { name: '彰化', region: '彰化縣', center: [120.54, 24.07], zoom: 12.8 },
  { name: '臺南', region: '臺南市', center: [120.205, 22.995], zoom: 13.4 },
  { name: '高雄', region: '高雄市', center: [120.295, 22.625], zoom: 13.2 },
  { name: '花蓮', region: '花蓮縣', center: [121.43, 23.70], zoom: 13.0 },
  { name: '宜蘭', region: '宜蘭縣', center: [121.75, 24.75], zoom: 13.4 },
  { name: '澎湖', region: '澎湖縣', center: [119.57, 23.56], zoom: 13.4 },
  { name: '金門', region: '金門縣', center: [118.33, 24.44], zoom: 12.8 },
];

export function SearchSidebar({
  catalog,
  mosaicCatalog,
  mode,
  onChangeMode,
  activeMosaicId,
  viewportMosaics,
  onSelectMosaic,
  filters,
  onChangeFilters,
  filteredPhotos,
  activePhoto,
  savedAlignments,
  showFootprints,
  onToggleFootprints,
  onSelectPhoto,
  onHoverPhoto,
  onFlyTo,
  onOpenStats,
  onCollapse,
}: SearchSidebarProps) {
  const [visibleCount, setVisibleCount] = useState(40);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  // Mosaic tab filter states
  const [mosaicRegion, setMosaicRegion] = useState<string>('__viewport__');
  const [mosaicQuery, setMosaicQuery] = useState('');

  const allYears = useMemo(
    () => Object.keys(catalog.yearCounts).sort(),
    [catalog.yearCounts]
  );

  const sortedCounties = useMemo(
    () =>
      Object.entries(catalog.countyCounts).sort(([, a], [, b]) => b - a),
    [catalog.countyCounts]
  );

  const townsForCounty = useMemo(() => {
    if (!filters.county) return [];
    const map = catalog.townsByCounty[filters.county] || {};
    return Object.entries(map).sort(([, a], [, b]) => b - a);
  }, [catalog.townsByCounty, filters.county]);

  const mosaicRegions = useMemo(() => {
    const entries = Object.entries(mosaicCatalog.regionCounts);
    return entries;
  }, [mosaicCatalog.regionCounts]);

  const filteredMosaics = useMemo(() => {
    const base =
      mosaicRegion === '__viewport__'
        ? viewportMosaics
        : mosaicRegion === ''
          ? mosaicCatalog.mosaics
          : mosaicCatalog.mosaics.filter((m) => m.region === mosaicRegion);

    const q = mosaicQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((m) =>
      `${m.title} ${m.year} ${m.region} ${m.layerId}`.toLowerCase().includes(q)
    );
  }, [mosaicRegion, mosaicQuery, viewportMosaics, mosaicCatalog.mosaics]);

  const hasActiveFilters =
    Boolean(filters.county) ||
    Boolean(filters.town) ||
    filters.years.length > 0 ||
    Boolean(filters.query.trim()) ||
    filters.viewportOnly ||
    Boolean(filters.pinnedPoint);

  const resetFilters = () => {
    setVisibleCount(40);
    setGeoMessage(null);
    onChangeFilters({
      county: '',
      town: '',
      years: [],
      query: '',
      viewportOnly: false,
      pinnedPoint: null,
    });
  };

  const toggleYear = (yr: string) => {
    setVisibleCount(40);
    const exists = filters.years.includes(yr);
    const nextYears = exists
      ? filters.years.filter((y) => y !== yr)
      : [...filters.years, yr];
    onChangeFilters({ ...filters, years: nextYears });
  };

  const handleCountyChange = (county: string) => {
    setVisibleCount(40);
    onChangeFilters({ ...filters, county, town: '', pinnedPoint: null });
    if (county && catalog.countyCenters[county]) {
      onFlyTo(catalog.countyCenters[county], 11.3);
    }
  };

  const handleLandmarkClick = (lm: QuickLandmark) => {
    setVisibleCount(40);
    setGeoMessage(null);
    onFlyTo(lm.center, lm.zoom);
    if (mode === 'single') {
      onChangeFilters({
        ...filters,
        county: lm.county || '',
        town: '',
        pinnedPoint: null,
        viewportOnly: true,
      });
    }
  };

  const handleGeocodeJump = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    setGeoLoading(true);
    setGeoMessage(null);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=tw&limit=1&q=${encodeURIComponent(
        q
      )}`;
      const res = await fetch(url, {
        headers: { 'Accept-Language': 'zh-TW,zh;q=0.9' },
      });
      const data = (await res.json()) as Array<{
        lon: string;
        lat: string;
        display_name: string;
      }>;
      if (data && data.length > 0) {
        const lng = Number(data[0].lon);
        const lat = Number(data[0].lat);
        onFlyTo([lng, lat], 13.4);
        if (mode === 'single') {
          onChangeFilters({
            ...filters,
            query: '',
            pinnedPoint: [lng, lat],
          });
        } else {
          setMosaicRegion('__viewport__');
          setMosaicQuery('');
        }
        setGeoMessage(`已定位：${data[0].display_name.split(',')[0]}`);
      } else {
        setGeoMessage('找不到該臺灣地名，請改用縣市或關鍵字篩選');
      }
    } catch {
      setGeoMessage('地名定位服務暫時無法連線');
    } finally {
      setGeoLoading(false);
    }
  };

  const shownPhotos = filteredPhotos.slice(0, visibleCount);

  return (
    <aside className="fixed inset-0 z-40 flex h-[100dvh] w-full flex-col border-r border-slate-800/90 bg-slate-950/98 text-slate-100 backdrop-blur-xl md:static md:z-20 md:h-full md:w-[376px] md:shrink-0 md:bg-slate-950/95">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800/90 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-amber-400 text-slate-950 font-bold text-xs shadow">
              空
            </span>
            <h1 className="truncate text-sm font-bold tracking-tight text-slate-100">
              臺灣古今航照捲簾比對
            </h1>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            中研院 99 組正射空照 ＋ 3,707 張原始舊航照
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onOpenStats}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 px-2 py-1 text-[11px] font-medium text-amber-300 transition cursor-pointer"
            title="檢視 3,707 張舊航照與 99 組正射圖層統計"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span className="font-mono-code">統計</span>
          </button>
          <button
            onClick={onCollapse}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition cursor-pointer"
            title="收合側邊欄（全螢幕比對）"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mode Switcher: Orthorectified Mosaics (99, Zero-Offset) FIRST! */}
      <div className="grid grid-cols-2 gap-1.5 border-b border-slate-800/80 p-2.5 bg-slate-900/50">
        <button
          onClick={() => onChangeMode('mosaic')}
          className={`flex flex-col items-center justify-center rounded-xl py-1.5 px-2 text-xs font-semibold transition cursor-pointer ${
            mode === 'mosaic'
              ? 'bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/25'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
          }`}
        >
          <span className="flex items-center gap-1">
            <Globe2 className="h-3.5 w-3.5" />
            <span>正射歷史航照 ({mosaicCatalog.totalCount})</span>
          </span>
          <span
            className={`text-[9px] mt-0.5 ${
              mode === 'mosaic' ? 'text-slate-900 font-bold' : 'text-emerald-400'
            }`}
          >
            免校正・像素級零誤差
          </span>
        </button>

        <button
          onClick={() => onChangeMode('single')}
          className={`flex flex-col items-center justify-center rounded-xl py-1.5 px-2 text-xs font-semibold transition cursor-pointer ${
            mode === 'single'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
          }`}
        >
          <span className="flex items-center gap-1">
            <Images className="h-3.5 w-3.5" />
            <span>原始單張 ({catalog.totalCount.toLocaleString()})</span>
          </span>
          <span
            className={`text-[9px] mt-0.5 ${
              mode === 'single' ? 'text-slate-900 font-bold' : 'text-slate-400'
            }`}
          >
            未正射原片・可自動／批次對位
          </span>
        </button>
      </div>

      {mode === 'mosaic' ? (
        /* 99 Orthorectified WMTS Layers Panel */
        <div className="flex flex-1 flex-col min-h-0">
          <div className="shrink-0 space-y-2.5 border-b border-slate-800/90 p-3 bg-slate-900/40">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-200/95 leading-relaxed">
              <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                全臺 15 區專業正射歷史空照（1943–2017）
              </div>
              已由中研院完成正射糾正拼接，無須手動校正！移動地圖或搜尋地名，會自動篩選出該地點所有歷史年份。
            </div>

            {/* Place Jump / Filter */}
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={mosaicQuery}
                  onChange={(e) => setMosaicQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && mosaicQuery.trim()) {
                      handleGeocodeJump(mosaicQuery);
                    }
                  }}
                  placeholder="搜尋年份/圖層，或輸入地名按 Enter 飛往"
                  className="w-full rounded-lg border border-slate-700/80 bg-slate-950/90 py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
                {mosaicQuery && (
                  <button
                    onClick={() => setMosaicQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                onClick={() => handleGeocodeJump(mosaicQuery)}
                disabled={geoLoading || !mosaicQuery.trim()}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 text-[11px] font-medium text-slate-200 transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Compass className="h-3.5 w-3.5 text-sky-400" />
                <span>{geoLoading ? '搜尋…' : '定位'}</span>
              </button>
            </div>

            {geoMessage && (
              <div className="rounded-lg bg-slate-800/80 px-2.5 py-1 text-[11px] text-sky-300">
                {geoMessage}
              </div>
            )}

            {/* Quick City Jump Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="shrink-0 text-[10px] font-medium text-slate-500">
                直飛：
              </span>
              {MOSAIC_QUICK_CITIES.map((c) => (
                <button
                  key={c.name}
                  onClick={() => {
                    setGeoMessage(null);
                    setMosaicRegion(c.region);
                    onFlyTo(c.center, c.zoom);
                    const bestForCity = mosaicCatalog.mosaics.find(
                      (m) => m.region === c.region && !m.isWideCoverage
                    );
                    if (bestForCity) {
                      onSelectMosaic(bestForCity, true);
                    }
                  }}
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                    mosaicRegion === c.region
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200 font-semibold'
                      : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:border-sky-500/60 hover:text-sky-300'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>

            {/* Region Filter Dropdown */}
            <div className="flex items-center gap-2">
              <select
                value={mosaicRegion}
                onChange={(e) => setMosaicRegion(e.target.value)}
                className="flex-1 rounded-lg border border-slate-700/80 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none cursor-pointer"
              >
                <option value="__viewport__">
                  ✨ 目前地圖位置涵蓋的歷史空照 ({viewportMosaics.length} 組)
                </option>
                <option value="">
                  全臺全部正射歷史空照 ({mosaicCatalog.totalCount} 組)
                </option>
                {mosaicRegions.map(([reg, cnt]) => (
                  <option key={reg} value={reg}>
                    {reg} ({cnt} 組)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Mosaic Layer Cards */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {filteredMosaics.length === 0 ? (
              <div className="py-10 text-center px-4">
                <div className="text-sm font-medium text-slate-300">
                  此範圍無符合的正射圖層
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  可切換上方選單查看全臺 99 組正射空照，或切換「原始單張 (3,707)」查閱山區／離島底片。
                </p>
              </div>
            ) : (
              filteredMosaics.map((m) => {
                const active = m.id === activeMosaicId;
                return (
                  <button
                    key={m.id}
                    onClick={() =>
                      onSelectMosaic(m, mosaicRegion === '__viewport__')
                    }
                    className={`w-full text-left rounded-xl border p-2.5 transition cursor-pointer ${
                      active
                        ? 'border-sky-400 bg-sky-500/15 shadow-lg shadow-sky-500/10'
                        : 'border-slate-800 bg-slate-900/65 hover:border-slate-600 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="shrink-0 rounded-md bg-sky-500/20 px-1.5 py-0.5 font-mono-code text-[11px] font-bold text-sky-300">
                          {m.year}
                        </span>
                        <span className="truncate font-semibold text-xs text-slate-100">
                          {m.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {m.isAiColor && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                            <Sparkles className="h-2.5 w-2.5" />
                            AI彩
                          </span>
                        )}
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {m.region}
                        </span>
                      </div>
                    </div>
                    {active && (
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-sky-300">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Check className="h-3 w-3" />
                          比對中（左右拖曳捲簾檢視古今變化）
                        </span>
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            onFlyTo(m.center, m.defaultZoom);
                          }}
                          className="underline hover:text-sky-200 cursor-pointer"
                        >
                          飛至圖層中心
                        </span>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
          {/* Compact Data Attribution Footer */}
          <div className="shrink-0 border-t border-slate-800/80 bg-slate-950/90 px-3 py-1.5 text-[10px] text-slate-500 leading-snug">
            圖資來源：中研院人社中心 GIS 專題中心（非商業研究用途）・內政部國土測繪中心（NLSC）
          </div>
        </div>
      ) : (
        /* Single Historical Photos (3,707) Fast Lookup Panel */
        <div className="flex flex-1 flex-col min-h-0">
          {/* Fast Filter Controls */}
          <div className="shrink-0 space-y-2.5 border-b border-slate-800/90 p-3 bg-slate-900/40">
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={filters.query}
                  onChange={(e) => {
                    setVisibleCount(40);
                    onChangeFilters({ ...filters, query: e.target.value });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && filters.query.trim()) {
                      handleGeocodeJump(filters.query);
                    }
                  }}
                  placeholder="搜尋編號/任務/鄉鎮，或輸入地名按 Enter 飛往"
                  className="w-full rounded-lg border border-slate-700/80 bg-slate-950/90 py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                {filters.query && (
                  <button
                    onClick={() => onChangeFilters({ ...filters, query: '' })}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                onClick={() => handleGeocodeJump(filters.query)}
                disabled={geoLoading || !filters.query.trim()}
                title="以臺灣地名定位並列出涵蓋該處之舊航照"
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 text-[11px] font-medium text-slate-200 transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Compass className="h-3.5 w-3.5 text-amber-400" />
                <span>{geoLoading ? '搜尋…' : '定位'}</span>
              </button>
            </div>

            {geoMessage && (
              <div className="rounded-lg bg-slate-800/80 px-2.5 py-1 text-[11px] text-amber-300">
                {geoMessage}
              </div>
            )}

            {/* Quick Landmark Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="shrink-0 text-[10px] font-medium text-slate-500">
                快選：
              </span>
              {QUICK_LANDMARKS.map((lm) => (
                <button
                  key={lm.name}
                  onClick={() => handleLandmarkClick(lm)}
                  className="shrink-0 rounded-full border border-slate-700/80 bg-slate-900 hover:border-amber-500/60 hover:text-amber-300 px-2.5 py-0.5 text-[11px] text-slate-300 transition cursor-pointer"
                  title={lm.subtitle}
                >
                  {lm.name.split('・')[0]}
                </button>
              ))}
            </div>

            {/* County & Town dropdowns */}
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={filters.county}
                onChange={(e) => handleCountyChange(e.target.value)}
                className="rounded-lg border border-slate-700/80 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-200 focus:border-amber-400 focus:outline-none cursor-pointer"
              >
                <option value="">全臺 19 縣市 ({catalog.totalCount})</option>
                {sortedCounties.map(([c, cnt]) => (
                  <option key={c} value={c}>
                    {c} ({cnt})
                  </option>
                ))}
              </select>

              <select
                value={filters.town}
                disabled={!filters.county}
                onChange={(e) => {
                  setVisibleCount(40);
                  onChangeFilters({ ...filters, town: e.target.value });
                }}
                className="rounded-lg border border-slate-700/80 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-200 disabled:opacity-45 focus:border-amber-400 focus:outline-none cursor-pointer"
              >
                <option value="">
                  {filters.county ? `全部鄉鎮 (${townsForCounty.length})` : '請先選縣市'}
                </option>
                {townsForCounty.map(([t, cnt]) => (
                  <option key={t} value={t}>
                    {t} ({cnt})
                  </option>
                ))}
              </select>
            </div>

            {/* 12 Year Pills */}
            <div className="flex flex-wrap gap-1">
              {allYears.map((yr) => {
                const selected = filters.years.includes(yr);
                const color = getYearColor(yr);
                return (
                  <button
                    key={yr}
                    onClick={() => toggleYear(yr)}
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono-code text-[10px] font-medium transition cursor-pointer border ${
                      selected
                        ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                        : 'border-slate-800 bg-slate-900/90 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                    title={`${yr} 年共 ${catalog.yearCounts[yr]} 張`}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    {yr}
                  </button>
                );
              })}
            </div>

            {/* Spatial toggles + footprints visibility */}
            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setVisibleCount(40);
                    onChangeFilters({
                      ...filters,
                      viewportOnly: !filters.viewportOnly,
                    });
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition cursor-pointer border ${
                    filters.viewportOnly
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Crosshair className="h-3 w-3" />
                  <span>視野內</span>
                </button>

                <button
                  onClick={onToggleFootprints}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition cursor-pointer border ${
                    showFootprints
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {showFootprints ? (
                    <Eye className="h-3 w-3" />
                  ) : (
                    <EyeOff className="h-3 w-3" />
                  )}
                  <span>圖框</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-mono-code text-[11px] text-slate-300">
                  <strong className="text-amber-300">
                    {filteredPhotos.length.toLocaleString()}
                  </strong>{' '}
                  張
                </span>
                {hasActiveFilters && (
                  <button
                    onClick={resetFilters}
                    className="inline-flex items-center gap-0.5 rounded-md bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 cursor-pointer"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    重設
                  </button>
                )}
              </div>
            </div>

            {filters.pinnedPoint && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-200">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span className="truncate">
                    點地查圖 ({filters.pinnedPoint[1].toFixed(4)},{' '}
                    {filters.pinnedPoint[0].toFixed(4)})
                  </span>
                </div>
                <button
                  onClick={() =>
                    onChangeFilters({ ...filters, pinnedPoint: null })
                  }
                  className="shrink-0 rounded bg-amber-500/20 hover:bg-amber-500/35 px-1.5 py-0.5 text-[10px] text-amber-100 cursor-pointer"
                >
                  取消鎖定
                </button>
              </div>
            )}
          </div>

          <div className="shrink-0 border-b border-slate-800/60 bg-slate-950 px-3 py-1.5 text-[10px] text-slate-400 flex items-center gap-1.5">
            <Filter className="h-3 w-3 text-amber-400 shrink-0" />
            <span>
              原片未正射，點「精細對位」可一鍵自動偵測方位並批次套用至同航線
            </span>
          </div>

          {/* Photo Card List */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {shownPhotos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center px-4">
                <div className="text-sm font-medium text-slate-300">
                  此條件下沒有符合的舊航照
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  可放寬年份條件，或切換「正射歷史航照」直接比對全臺 99 組已正射圖層。
                </p>
                {hasActiveFilters && (
                  <button
                    onClick={resetFilters}
                    className="mt-3 rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 cursor-pointer"
                  >
                    重設全部篩選
                  </button>
                )}
              </div>
            ) : (
              <>
                {shownPhotos.map((photo) => {
                  const isActive = activePhoto?.fid === photo.fid;
                  const hasCustomAlign = Boolean(savedAlignments[photo.fid]);
                  const yrColor = getYearColor(photo.year);
                  return (
                    <button
                      key={photo.fid}
                      onClick={() => onSelectPhoto(photo)}
                      onMouseEnter={() => onHoverPhoto(photo.fid)}
                      onMouseLeave={() => onHoverPhoto(null)}
                      className={`group flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition cursor-pointer ${
                        isActive
                          ? 'border-amber-400 bg-amber-500/15 shadow-lg shadow-amber-500/10'
                          : 'border-slate-800/90 bg-slate-900/60 hover:border-slate-600 hover:bg-slate-900'
                      }`}
                    >
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-800 border border-slate-700/60">
                        <img
                          src={buildThumbUrl(photo)}
                          alt={`${photo.year} ${photo.county} ${photo.town} #${photo.photoNo}`}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        <span
                          className="absolute left-1 top-1 rounded px-1 py-0.5 font-mono-code text-[9px] font-bold text-slate-950 shadow"
                          style={{ backgroundColor: yrColor }}
                        >
                          {photo.year}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-semibold text-slate-100">
                            {photo.county} {photo.town}
                          </span>
                          {hasCustomAlign && (
                            <span
                              title="已儲存對位校正"
                              className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] text-emerald-300"
                            >
                              <Sliders className="h-2.5 w-2.5" />
                              已校正
                            </span>
                          )}
                        </div>
                        <div className="font-mono-code text-[11px] text-amber-300/90 truncate">
                          {photo.misNo} · #{photo.photoNo}
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>{photo.date || `${photo.year} 年`}</span>
                          {photo.missingHint && (
                            <span className="text-rose-400">原註缺檔</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {visibleCount < filteredPhotos.length && (
                  <button
                    onClick={() => setVisibleCount((c) => c + 60)}
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-900 hover:bg-slate-800 py-2 text-xs font-medium text-slate-300 transition cursor-pointer"
                  >
                    載入更多相片（已顯示 {shownPhotos.length} /{' '}
                    {filteredPhotos.length.toLocaleString()} 張）
                  </button>
                )}
              </>
            )}
          </div>

          <div className="shrink-0 border-t border-slate-800/80 bg-slate-950/90 px-3 py-1.5 text-[10px] text-slate-500 leading-snug">
            圖資來源：中研院人社中心 GIS 專題中心・經濟部礦務局／工研院能資所（非商業用途）・NLSC
          </div>
        </div>
      )}
    </aside>
  );
}
