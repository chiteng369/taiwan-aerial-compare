import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Film } from 'lucide-react';
import type { AerialPhotoRecord } from '../types/aerial';
import { buildThumbUrl } from '../utils/iiif';

interface FlightFilmstripProps {
  missionPhotos: AerialPhotoRecord[];
  activeFid: number;
  onSelectPhoto: (photo: AerialPhotoRecord) => void;
  onHoverPhoto: (fid: number | null) => void;
}

export function FlightFilmstrip({
  missionPhotos,
  activeFid,
  onSelectPhoto,
  onHoverPhoto,
}: FlightFilmstripProps) {
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 640
  );
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const activeIdx = missionPhotos.findIndex((p) => p.fid === activeFid);
  const activePhoto = activeIdx >= 0 ? missionPhotos[activeIdx] : null;

  useEffect(() => {
    if (!collapsed && activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activeFid, collapsed]);

  if (!activePhoto || missionPhotos.length <= 1) return null;

  const prevPhoto = activeIdx > 0 ? missionPhotos[activeIdx - 1] : null;
  const nextPhoto =
    activeIdx < missionPhotos.length - 1 ? missionPhotos[activeIdx + 1] : null;

  return (
    <div className="pointer-events-auto mx-auto w-full sm:max-w-[min(92vw,860px)] rounded-2xl border border-slate-700/80 bg-slate-900/92 shadow-2xl backdrop-blur-md overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2 text-xs">
          <Film className="h-3.5 w-3.5 text-amber-400" />
          <span className="font-semibold text-slate-200">
            同航線連拍膠捲
          </span>
          <span className="font-mono-code text-[11px] text-amber-300/90">
            {activePhoto.misNo}
          </span>
          <span className="text-[11px] text-slate-400">
            第 {activeIdx + 1} / {missionPhotos.length} 張
            <span className="hidden sm:inline">（快捷鍵 [ / ] 切換）</span>
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            disabled={!prevPhoto}
            onClick={() => prevPhoto && onSelectPhoto(prevPhoto)}
            className="rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 p-1 text-slate-200 cursor-pointer disabled:cursor-not-allowed"
            title="上一張同航線相片 ( [ )"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            disabled={!nextPhoto}
            onClick={() => nextPhoto && onSelectPhoto(nextPhoto)}
            className="rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 p-1 text-slate-200 cursor-pointer disabled:cursor-not-allowed"
            title="下一張同航線相片 ( ] )"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="ml-1 rounded-md bg-slate-800 hover:bg-slate-700 p-1 text-slate-300 cursor-pointer"
            title={collapsed ? '展開航線膠捲' : '收合航線膠捲'}
          >
            {collapsed ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="flex items-center gap-2 overflow-x-auto px-3 py-2">
          {missionPhotos.map((p) => {
            const isActive = p.fid === activeFid;
            return (
              <button
                key={p.fid}
                ref={isActive ? activeRef : null}
                onClick={() => onSelectPhoto(p)}
                onMouseEnter={() => onHoverPhoto(p.fid)}
                onMouseLeave={() => onHoverPhoto(null)}
                className={`group relative shrink-0 w-20 rounded-lg overflow-hidden border-2 transition cursor-pointer ${
                  isActive
                    ? 'border-amber-400 ring-2 ring-amber-400/30 scale-[1.03]'
                    : 'border-slate-700/80 opacity-80 hover:opacity-100 hover:border-slate-500'
                }`}
              >
                <div className="aspect-square bg-slate-800">
                  <img
                    src={buildThumbUrl(p)}
                    alt={`${p.misNo}-${p.photoNo}`}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div
                  className={`px-1 py-0.5 text-center font-mono-code text-[10px] truncate ${
                    isActive
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : 'bg-slate-950/90 text-slate-300'
                  }`}
                >
                  #{p.photoNo}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
