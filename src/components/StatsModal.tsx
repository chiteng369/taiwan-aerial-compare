import { BarChart3, Calendar, MapPin, X } from 'lucide-react';
import { getYearColor } from '../data/basemaps';
import type { PhotoCatalog } from '../types/aerial';

interface StatsModalProps {
  catalog: PhotoCatalog;
  onClose: () => void;
  onSelectYear: (year: string) => void;
  onSelectCounty: (county: string) => void;
}

export function StatsModal({
  catalog,
  onClose,
  onSelectYear,
  onSelectCounty,
}: StatsModalProps) {
  const years = Object.entries(catalog.yearCounts).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const maxYearCount = Math.max(...years.map(([, c]) => c), 1);

  const counties = Object.entries(catalog.countyCounts).sort(
    ([, a], [, b]) => b - a
  );
  const maxCountyCount = Math.max(...counties.map(([, c]) => c), 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-800 bg-slate-900/95 px-6 py-4 backdrop-blur">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                臺灣早期舊航照可比對相片統計總覽
              </h2>
              <p className="text-xs text-slate-400">
                資料來源：中研院人社中心 GIS 專題中心（webgis.sinica.edu.tw/website/aerialphoto/）
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition cursor-pointer"
            aria-label="關閉統計視窗"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* KPI cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div className="text-xs text-amber-300/90">可定位比對相片總數</div>
              <div className="mt-1 text-2xl font-bold font-mono-code text-amber-300">
                {catalog.totalCount.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-amber-200/70">
                典藏說明 3,747 張｜實收圖框 3,707 筆
              </div>
            </div>
            <div className="rounded-xl border border-slate-700/70 bg-slate-800/60 p-4">
              <div className="text-xs text-slate-400">涵蓋拍攝年代</div>
              <div className="mt-1 text-2xl font-bold font-mono-code text-sky-300">
                1947–1970
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                共 {years.length} 個拍攝年份
              </div>
            </div>
            <div className="rounded-xl border border-slate-700/70 bg-slate-800/60 p-4">
              <div className="text-xs text-slate-400">涵蓋臺灣縣市</div>
              <div className="mt-1 text-2xl font-bold font-mono-code text-emerald-300">
                {counties.length} 縣市
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                臺灣本島及澎湖群島
              </div>
            </div>
            <div className="rounded-xl border border-slate-700/70 bg-slate-800/60 p-4">
              <div className="text-xs text-slate-400">航攝任務批次</div>
              <div className="mt-1 text-2xl font-bold font-mono-code text-violet-300">
                {catalog.missionCount} 任務
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                美軍／國軍戰後航拍・476 航線
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* By Year */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <Calendar className="h-4 w-4 text-amber-400" />
                  依年份分布（點擊可快速篩選）
                </h3>
                <span className="text-[11px] text-slate-500">單位：張</span>
              </div>
              <div className="space-y-2">
                {years.map(([yr, count]) => (
                  <button
                    key={yr}
                    onClick={() => {
                      onSelectYear(yr);
                      onClose();
                    }}
                    className="group w-full flex items-center gap-3 text-left hover:bg-slate-800/60 rounded-lg px-2 py-1 transition cursor-pointer"
                  >
                    <span className="w-11 text-xs font-mono-code font-semibold text-slate-300 group-hover:text-amber-300">
                      {yr}
                    </span>
                    <div className="flex-1 h-4 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max((count / maxYearCount) * 100, 2)}%`,
                          backgroundColor: getYearColor(yr),
                        }}
                      />
                    </div>
                    <span className="w-12 text-right text-xs font-mono-code text-slate-300">
                      {count.toLocaleString()}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* By County */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <MapPin className="h-4 w-4 text-sky-400" />
                  依縣市分布（點擊可立即定位）
                </h3>
                <span className="text-[11px] text-slate-500">共 19 縣市</span>
              </div>
              <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                {counties.map(([county, count]) => (
                  <button
                    key={county}
                    onClick={() => {
                      onSelectCounty(county);
                      onClose();
                    }}
                    className="group w-full flex items-center gap-3 text-left hover:bg-slate-800/60 rounded-lg px-2 py-1 transition cursor-pointer"
                  >
                    <span className="w-14 text-xs font-medium text-slate-300 group-hover:text-sky-300">
                      {county}
                    </span>
                    <div className="flex-1 h-3.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-300"
                        style={{
                          width: `${Math.max((count / maxCountyCount) * 100, 2)}%`,
                        }}
                      />
                    </div>
                    <span className="w-10 text-right text-xs font-mono-code text-slate-300">
                      {count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed border-t border-slate-800 pt-3">
            說明：本批歷史空照原為經濟部礦務局典藏、工研院能資所／綠能所移交，由中研院人社中心 GIS
            專題中心數位化並以 IIIF 影像協定公開供非商業研究使用。另有 6 組中研院已正射校正之全區歷史航照／衛星
            WMTS 鑲嵌底圖（1966/1969 Corona 全臺、1947/1980/2003 臺北）可於左側面板直接切換比對。
          </p>
        </div>
      </div>
    </div>
  );
}
