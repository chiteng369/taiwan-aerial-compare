import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Clock, Sparkles } from 'lucide-react';
import type { HistoricMosaicRecord } from '../types/aerial';

interface MosaicTimelineBarProps {
  availableMosaics: HistoricMosaicRecord[];
  activeMosaicId: string;
  onSelectMosaic: (mosaic: HistoricMosaicRecord, keepView: boolean) => void;
}

export function MosaicTimelineBar({
  availableMosaics,
  activeMosaicId,
  onSelectMosaic,
}: MosaicTimelineBarProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const activeIdx = availableMosaics.findIndex((m) => m.id === activeMosaicId);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activeMosaicId]);

  if (availableMosaics.length === 0) return null;

  const prevMosaic = activeIdx > 0 ? availableMosaics[activeIdx - 1] : null;
  const nextMosaic =
    activeIdx >= 0 && activeIdx < availableMosaics.length - 1
      ? availableMosaics[activeIdx + 1]
      : null;

  return (
    <div className="pointer-events-auto mx-auto w-full sm:max-w-[min(92vw,880px)] rounded-2xl border border-sky-500/35 bg-slate-900/93 shadow-2xl backdrop-blur-md overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <Clock className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="font-semibold text-slate-100 shrink-0">
            此地點可用正射歷史年份
          </span>
          <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 shrink-0">
            {availableMosaics.length} 組零偏差
          </span>
          <span className="text-[11px] text-slate-400 truncate hidden sm:inline">
            點擊年份原地切換，支援鍵盤 [ / ] 時光穿梭
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            disabled={!prevMosaic}
            onClick={() => prevMosaic && onSelectMosaic(prevMosaic, true)}
            className="rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 p-1 text-slate-200 cursor-pointer disabled:cursor-not-allowed"
            title="切換上一個歷史年份 ( [ )"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            disabled={!nextMosaic}
            onClick={() => nextMosaic && onSelectMosaic(nextMosaic, true)}
            className="rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 p-1 text-slate-200 cursor-pointer disabled:cursor-not-allowed"
            title="切換下一個歷史年份 ( ] )"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2">
        {availableMosaics.map((m) => {
          const isActive = m.id === activeMosaicId;
          return (
            <button
              key={m.id}
              ref={isActive ? activeRef : null}
              onClick={() => onSelectMosaic(m, true)}
              title={`${m.title}（${m.region}）`}
              className={`shrink-0 flex flex-col items-start rounded-xl border px-2.5 py-1.5 text-left transition cursor-pointer ${
                isActive
                  ? 'border-sky-400 bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/25'
                  : 'border-slate-700/80 bg-slate-950/80 text-slate-200 hover:border-sky-500/60 hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-1">
                <span className="font-mono-code text-xs font-bold">
                  {m.year}
                </span>
                {m.isAiColor && (
                  <Sparkles
                    className={`h-3 w-3 ${isActive ? 'text-slate-900' : 'text-amber-400'}`}
                  />
                )}
              </div>
              <span
                className={`max-w-[116px] truncate text-[10px] ${
                  isActive ? 'text-slate-900 font-medium' : 'text-slate-400'
                }`}
              >
                {m.isWideCoverage ? `${m.region}廣域` : m.title.replace(/^\d{4}[-_年]*/, '')}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
