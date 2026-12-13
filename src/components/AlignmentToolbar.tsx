import { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  CopyCheck,
  Crop,
  Crosshair,
  Download,
  Eye,
  ExternalLink,
  FlipHorizontal2,
  Layers,
  Loader2,
  Lock,
  Move,
  RotateCcw,
  RotateCw,
  Undo2,
  Unlock,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_ALIGNMENT,
  type AerialPhotoRecord,
  type AutoAlignCandidate,
  type AutoAlignResult,
  type GcpCalibrationState,
  type ImageQualityTier,
  type PhotoAlignment,
  type QuarterRotation,
} from '../types/aerial';
import { buildSinicaViewerUrl, buildThumbUrl } from '../utils/iiif';
import { isCustomAlignment } from '../utils/storage';

interface AlignmentToolbarProps {
  photo: AerialPhotoRecord;
  missionCount: number;
  alignment: PhotoAlignment;
  alignMode: boolean;
  alignOpacity: number;
  alignPreviewSwipe: boolean;
  gcpState: GcpCalibrationState;
  canUndo: boolean;
  autoAlignLoading: boolean;
  autoAlignResult: AutoAlignResult | null;
  quality: ImageQualityTier;
  imageStatus: 'idle' | 'loading' | 'loaded' | 'error';
  imageDimensions: { w: number; h: number } | null;
  onToggleAlignMode: () => void;
  onChangeAlignOpacity: (val: number) => void;
  onToggleAlignPreviewSwipe: () => void;
  onPeekModernChange: (peeking: boolean) => void;
  onStartGcp: () => void;
  onCancelGcp: () => void;
  onRunAutoAlign: () => void;
  onApplyAutoCandidate: (candidate: AutoAlignCandidate) => void;
  onPropagateMission: (includeOffset: boolean) => void;
  onUndo: () => void;
  onChangeAlignment: (next: PhotoAlignment, recordUndo?: boolean) => void;
  onChangeQuality: (next: ImageQualityTier) => void;
  onExportAlignments: () => void;
  onImportAlignments: (jsonText: string) => void;
}

type NudgeStepKey = 'coarse' | 'medium' | 'fine';

const NUDGE_STEPS: Record<NudgeStepKey, { label: string; deg: number }> = {
  coarse: { label: '粗 500m', deg: 0.005 },
  medium: { label: '中 100m', deg: 0.001 },
  fine: { label: '細 20m', deg: 0.0002 },
};

export function AlignmentToolbar({
  photo,
  missionCount,
  alignment,
  alignMode,
  alignOpacity,
  alignPreviewSwipe,
  gcpState,
  canUndo,
  autoAlignLoading,
  autoAlignResult,
  quality,
  imageStatus,
  imageDimensions,
  onToggleAlignMode,
  onChangeAlignOpacity,
  onToggleAlignPreviewSwipe,
  onPeekModernChange,
  onStartGcp,
  onCancelGcp,
  onRunAutoAlign,
  onApplyAutoCandidate,
  onPropagateMission,
  onUndo,
  onChangeAlignment,
  onChangeQuality,
  onExportAlignments,
  onImportAlignments,
}: AlignmentToolbarProps) {
  const [panelHidden, setPanelHidden] = useState(false);
  const [showNumeric, setShowNumeric] = useState(false);
  const [lockAspect, setLockAspect] = useState(true);
  const [nudgeStep, setNudgeStep] = useState<NudgeStepKey>('medium');

  const isModified = isCustomAlignment(alignment);
  const scaleX = alignment.scaleX ?? 1;
  const scaleY = alignment.scaleY ?? 1;
  const cropPct = alignment.cropPct ?? 4.5;
  const thumbUrl = buildThumbUrl(photo);

  const rotateCw = () => {
    const next = ((alignment.rotateQuarter + 1) % 4) as QuarterRotation;
    onChangeAlignment({ ...alignment, rotateQuarter: next }, true);
  };

  const rotate180 = () => {
    const next = ((alignment.rotateQuarter + 2) % 4) as QuarterRotation;
    onChangeAlignment({ ...alignment, rotateQuarter: next }, true);
  };

  const nudge = (dLng: number, dLat: number) => {
    onChangeAlignment(
      {
        ...alignment,
        offsetLng: Number((alignment.offsetLng + dLng).toFixed(6)),
        offsetLat: Number((alignment.offsetLat + dLat).toFixed(6)),
      },
      true
    );
  };

  const stepDeg = NUDGE_STEPS[nudgeStep].deg;

  const candidateByQuarter = (q: QuarterRotation): AutoAlignCandidate | undefined =>
    autoAlignResult?.candidates.find((c) => c.rotateQuarter === q);

  return (
    <div className="pointer-events-auto relative z-40 flex flex-col items-end max-w-full">
      {/* Compact floating pill */}
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/92 px-2 sm:px-2.5 py-1 sm:py-1.5 shadow-xl backdrop-blur-md max-w-full">
        <div className="flex items-center gap-1.5 sm:gap-2 pr-1.5 border-r border-slate-700/80 min-w-0">
          <span className="inline-flex items-center rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] sm:text-[11px] font-bold font-mono-code text-amber-300 shrink-0">
            {photo.year}
          </span>
          <div className="text-[11px] sm:text-xs leading-tight min-w-0">
            <div className="font-semibold text-slate-100 flex items-center gap-1 truncate">
              <span className="truncate">
                {photo.county} {photo.town}
              </span>
              {isModified && (
                <span className="shrink-0 rounded bg-emerald-500/20 px-1 py-0.2 text-[9px] font-medium text-emerald-300">
                  已校正
                </span>
              )}
            </div>
            <div className="text-[10px] font-mono-code text-slate-400 hidden sm:block">
              {photo.misNo} #{photo.photoNo}
              {photo.date ? ` · ${photo.date}` : ''}
            </div>
          </div>
        </div>

        {/* Main toggle: Interactive Georeferencing / Alignment Studio */}
        <button
          onClick={() => {
            setPanelHidden(false);
            onToggleAlignMode();
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
            alignMode
              ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-400'
              : 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400'
          }`}
          title="開啟自動方位偵測、地圖拖曳對位、兩點對標與同任務批次套用"
        >
          {alignMode ? (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>完成對位</span>
            </>
          ) : (
            <>
              <Move className="h-3.5 w-3.5" />
              <span>精細對位</span>
            </>
          )}
        </button>

        <button
          onClick={rotateCw}
          title="順時針旋轉 90°"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 px-2 py-1 text-xs text-slate-200 transition cursor-pointer"
        >
          <RotateCw className="h-3.5 w-3.5 text-amber-400" />
          <span>90°</span>
        </button>

        <button
          onClick={rotate180}
          title="旋轉 180°（反航向底片一鍵翻正）"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 px-2 py-1 text-xs text-slate-200 transition cursor-pointer"
        >
          <FlipHorizontal2 className="h-3.5 w-3.5 text-sky-400" />
          <span>180°</span>
        </button>

        <button
          onClick={() =>
            onChangeAlignment(
              { ...alignment, cropBorder: !alignment.cropBorder },
              true
            )
          }
          title="透過 IIIF 伺服器端即時裁切底片四周黑邊"
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition cursor-pointer ${
            alignment.cropBorder
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-slate-800/90 text-slate-400 hover:bg-slate-700'
          }`}
        >
          <Crop className="h-3.5 w-3.5" />
          <span>去黑邊</span>
        </button>

        {alignMode && (
          <button
            onClick={() => setPanelHidden((v) => !v)}
            className="inline-flex items-center gap-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-1 text-xs text-slate-300 cursor-pointer"
            title={panelHidden ? '展開對位控制面板' : '暫時收合面板方便拖曳地圖'}
          >
            {panelHidden ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
            <span>面板</span>
          </button>
        )}

        <a
          href={buildSinicaViewerUrl(photo)}
          target="_blank"
          rel="noreferrer"
          title="開啟中研院 IIIF 完整原圖檢視頁"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 px-2 py-1 text-xs text-slate-300 transition"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">原圖</span>
        </a>
      </div>

      {/* Interactive Alignment Studio Drawer: bottom-sheet on mobile, floating panel on desktop */}
      {alignMode && !panelHidden && (
        <div className="fixed inset-x-2 bottom-2 z-50 max-h-[52dvh] overflow-y-auto rounded-2xl border border-emerald-500/45 bg-slate-900/97 p-3.5 shadow-2xl backdrop-blur-md space-y-3 text-xs sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[352px] sm:max-h-[calc(100vh-140px)]">
          {/* Header & Undo/Reset */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div>
              <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                <Move className="h-3.5 w-3.5" />
                互動式精細對位校正
              </div>
              <div className="text-[10px] text-slate-400">
                可自動偵測、兩點對標、拖曳角點，並批次套用至同航線
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={onUndo}
                disabled={!canUndo}
                title="復原上一步對位動作"
                className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 px-2 py-1 text-[11px] text-slate-200 cursor-pointer disabled:cursor-not-allowed"
              >
                <Undo2 className="h-3 w-3" />
                復原
              </button>
              <button
                onClick={() =>
                  onChangeAlignment({ ...DEFAULT_ALIGNMENT }, true)
                }
                title="重設回中研院原始估算圖框"
                className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-rose-500/20 hover:text-rose-200 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                重設
              </button>
            </div>
          </div>

          {/* 1. Primary Smart Calibration Tools: Auto-Align + 2-Point Snap + Hold Peek */}
          <button
            onClick={onRunAutoAlign}
            disabled={autoAlignLoading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-500 hover:brightness-110 disabled:opacity-60 py-2 px-3 text-xs font-bold text-slate-950 shadow-lg transition cursor-pointer disabled:cursor-wait"
            title="比對現代正射底圖與舊航照輪廓，自動判斷 0°/90°/180°/270° 方位並估算粗位移"
          >
            {autoAlignLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>分析 4 象限輪廓與位移中…</span>
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                <span>一鍵自動偵測方位與粗對位（Auto-Align）</span>
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={gcpState.active ? onCancelGcp : onStartGcp}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-2.5 text-xs font-semibold transition cursor-pointer ${
                gcpState.active
                  ? 'bg-rose-500/25 border border-rose-400 text-rose-200'
                  : 'bg-amber-500 text-slate-950 shadow hover:bg-amber-400'
              }`}
              title="在地圖上點選 2 組古今對應地標，自動計算位移、角度與縮放！"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>{gcpState.active ? '取消兩點對標' : '兩點地標對齊'}</span>
            </button>

            <button
              type="button"
              onPointerDown={() => onPeekModernChange(true)}
              onPointerUp={() => onPeekModernChange(false)}
              onPointerLeave={() => onPeekModernChange(false)}
              onPointerCancel={() => onPeekModernChange(false)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 active:bg-sky-500 active:text-slate-950 py-2 px-2.5 text-xs font-semibold text-sky-200 transition cursor-pointer select-none"
              title="按住不放暫時隱藏舊圖，快速確認底層現代道路與河流位置"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>按住偷看底圖</span>
            </button>
          </div>

          {/* 2. 4-Quadrant Visual Orientation Quick Picker (with Auto-Align scores if available) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-300">
                4 象限方位快選（點一下秒轉正）
              </span>
              {autoAlignResult && (
                <span className="font-mono-code text-[10px] text-fuchsia-300">
                  耗時 {autoAlignResult.elapsedMs}ms
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {([0, 1, 2, 3] as QuarterRotation[]).map((q) => {
                const cand = candidateByQuarter(q);
                const isBest = autoAlignResult?.best.rotateQuarter === q;
                const isSelected = !alignment.customQuad && alignment.rotateQuarter === q;
                return (
                  <button
                    key={q}
                    onClick={() => {
                      if (cand) {
                        onApplyAutoCandidate(cand);
                      } else {
                        onChangeAlignment(
                          { ...alignment, customQuad: null, rotateQuarter: q },
                          true
                        );
                      }
                    }}
                    className={`group flex flex-col items-center rounded-lg border p-1 transition cursor-pointer ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/20'
                        : isBest
                          ? 'border-fuchsia-400/70 bg-fuchsia-500/10 hover:border-fuchsia-300'
                          : 'border-slate-800 bg-slate-900 hover:border-slate-600'
                    }`}
                  >
                    <div className="h-12 w-12 overflow-hidden rounded bg-slate-800">
                      <img
                        src={thumbUrl}
                        alt={`旋轉 ${q * 90}°`}
                        style={{ transform: `rotate(${q * 90}deg)` }}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="mt-1 font-mono-code text-[10px] font-bold text-slate-200">
                      {q * 90}°{isBest ? '★' : ''}
                    </div>
                    {cand && (
                      <div className="font-mono-code text-[9px] text-slate-400">
                        {Math.round(Math.max(0, cand.score) * 100)}%
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Batch Mission Propagate (Apply to all N photos in same MIS_NO!) */}
          {missionCount > 1 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-amber-200 flex items-center gap-1">
                  <CopyCheck className="h-3.5 w-3.5 text-amber-400" />
                  同任務批次套用（{photo.misNo} 共 {missionCount} 張）
                </span>
              </div>
              <p className="text-[10px] text-amber-100/75 leading-snug">
                調好這一張後，一鍵將旋轉方向、縮放比例與黑邊設定套用到同航線全部 {missionCount} 張，免逐張重調！
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button
                  onClick={() => onPropagateMission(false)}
                  className="rounded-lg bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/50 py-1.5 px-2 text-[10px] font-semibold text-amber-100 transition cursor-pointer"
                  title="套用旋轉角、長寬縮放與黑邊裁切至同任務全部相片（保留各張原始中心）"
                >
                  套用方位＋縮放＋黑邊
                </button>
                <button
                  onClick={() => onPropagateMission(true)}
                  className="rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 py-1.5 px-2 text-[10px] font-semibold text-slate-200 transition cursor-pointer"
                  title="連同此張的平移偏移量 (Δlng/Δlat) 一併套用到同任務全部相片"
                >
                  連同偏移向量套用
                </button>
              </div>
            </div>
          )}

          {/* Overlay Opacity & Preview Swipe switch */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300 font-medium">對位檢視方式</span>
              <div className="flex rounded-lg bg-slate-900 p-0.5 border border-slate-800">
                <button
                  onClick={() => alignPreviewSwipe && onToggleAlignPreviewSwipe()}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] cursor-pointer ${
                    !alignPreviewSwipe
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  半透明疊圖
                </button>
                <button
                  onClick={() => !alignPreviewSwipe && onToggleAlignPreviewSwipe()}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] cursor-pointer ${
                    alignPreviewSwipe
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Columns2 className="h-3 w-3" />
                  捲簾預覽
                </button>
              </div>
            </div>

            {!alignPreviewSwipe && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400 shrink-0">
                  舊圖濃度
                </span>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  value={alignOpacity}
                  onChange={(e) => onChangeAlignOpacity(Number(e.target.value))}
                  className="flex-1 accent-emerald-400 cursor-pointer"
                />
                <span className="w-9 text-right font-mono-code text-[11px] text-emerald-300">
                  {alignOpacity}%
                </span>
              </div>
            )}
          </div>

          {/* Numeric Fine Controls Collapsible */}
          <div className="border-t border-slate-800 pt-2 space-y-2.5">
            <button
              onClick={() => setShowNumeric((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] font-semibold text-slate-300 hover:text-slate-100 cursor-pointer"
            >
              <span>數值精調（旋轉／長寬比例／步距位移／黑邊／解析度）</span>
              {showNumeric ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {showNumeric && (
              <div className="space-y-3 pt-0.5">
                <div className="space-y-1">
                  <div className="flex justify-between text-slate-300">
                    <span>精細旋轉（±180°）</span>
                    <span className="font-mono-code text-amber-300">
                      {alignment.fineAngleDeg > 0 ? '+' : ''}
                      {alignment.fineAngleDeg.toFixed(1)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={0.5}
                    value={alignment.fineAngleDeg}
                    onChange={(e) =>
                      onChangeAlignment({
                        ...alignment,
                        fineAngleDeg: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">圖幅縮放比例</span>
                    <button
                      onClick={() => setLockAspect((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] cursor-pointer ${
                        lockAspect
                          ? 'bg-slate-800 text-sky-300'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {lockAspect ? (
                        <>
                          <Lock className="h-2.5 w-2.5" /> 等比例
                        </>
                      ) : (
                        <>
                          <Unlock className="h-2.5 w-2.5" /> 獨立 X/Y
                        </>
                      )}
                    </button>
                  </div>

                  {lockAspect ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0.4}
                        max={2.0}
                        step={0.01}
                        value={alignment.scale}
                        onChange={(e) =>
                          onChangeAlignment({
                            ...alignment,
                            scale: Number(e.target.value),
                          })
                        }
                        className="flex-1 accent-sky-400 cursor-pointer"
                      />
                      <span className="w-10 text-right font-mono-code text-sky-300">
                        {Math.round(alignment.scale * 100)}%
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-[10px] text-slate-400">
                          寬度 X
                        </span>
                        <input
                          type="range"
                          min={0.4}
                          max={2.0}
                          step={0.01}
                          value={scaleX}
                          onChange={(e) =>
                            onChangeAlignment({
                              ...alignment,
                              scaleX: Number(e.target.value),
                            })
                          }
                          className="flex-1 accent-sky-400 cursor-pointer"
                        />
                        <span className="w-10 text-right font-mono-code text-sky-300">
                          {Math.round(scaleX * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-[10px] text-slate-400">
                          高度 Y
                        </span>
                        <input
                          type="range"
                          min={0.4}
                          max={2.0}
                          step={0.01}
                          value={scaleY}
                          onChange={(e) =>
                            onChangeAlignment({
                              ...alignment,
                              scaleY: Number(e.target.value),
                            })
                          }
                          className="flex-1 accent-violet-400 cursor-pointer"
                        />
                        <span className="w-10 text-right font-mono-code text-violet-300">
                          {Math.round(scaleY * 100)}%
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="space-y-1.5">
                    <div className="text-slate-300">步距平移（或按方向鍵）</div>
                    <div className="flex gap-1">
                      {(Object.keys(NUDGE_STEPS) as NudgeStepKey[]).map((k) => (
                        <button
                          key={k}
                          onClick={() => setNudgeStep(k)}
                          className={`rounded px-1.5 py-0.5 text-[10px] cursor-pointer ${
                            nudgeStep === k
                              ? 'bg-sky-500 text-slate-950 font-bold'
                              : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {NUDGE_STEPS[k].label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1 w-24 shrink-0">
                    <div />
                    <button
                      onClick={() => nudge(0, stepDeg)}
                      className="flex h-7 items-center justify-center rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                      aria-label="微移向北"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <div />
                    <button
                      onClick={() => nudge(-stepDeg, 0)}
                      className="flex h-7 items-center justify-center rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                      aria-label="微移向西"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        onChangeAlignment(
                          { ...alignment, offsetLng: 0, offsetLat: 0 },
                          true
                        )
                      }
                      className="flex h-7 items-center justify-center rounded bg-slate-800/60 hover:bg-slate-700 text-[10px] text-slate-400 cursor-pointer"
                    >
                      ●
                    </button>
                    <button
                      onClick={() => nudge(stepDeg, 0)}
                      className="flex h-7 items-center justify-center rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                      aria-label="微移向東"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <div />
                    <button
                      onClick={() => nudge(0, -stepDeg)}
                      className="flex h-7 items-center justify-center rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                      aria-label="微移向南"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <div />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-slate-300">
                    <span>底片黑邊裁切比例</span>
                    <span className="font-mono-code text-emerald-300">
                      {alignment.cropBorder ? `${cropPct.toFixed(1)}%` : '關閉'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={0.5}
                    value={alignment.cropBorder ? cropPct : 0}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onChangeAlignment({
                        ...alignment,
                        cropBorder: val > 0,
                        cropPct: val,
                      });
                    }}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-slate-300">
                    <span>IIIF 影像解析度</span>
                    <span className="font-mono-code text-[10px] text-slate-400">
                      {imageStatus === 'loading'
                        ? '載入中…'
                        : imageDimensions
                          ? `${imageDimensions.w}×${imageDimensions.h}px`
                          : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([1037, 2074, 4148] as ImageQualityTier[]).map((tier) => (
                      <button
                        key={tier}
                        onClick={() => onChangeQuality(tier)}
                        className={`rounded-lg py-1 font-mono-code text-[11px] transition cursor-pointer ${
                          quality === tier
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {tier === 1037
                          ? '標準 1K'
                          : tier === 2074
                            ? '高畫質 2K'
                            : '超清 4K'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Export / Import JSON */}
          <div className="flex items-center gap-2 border-t border-slate-800 pt-2.5">
            <button
              onClick={onExportAlignments}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 py-1.5 text-[11px] text-slate-200 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              匯出對位 JSON
            </button>
            <label className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 py-1.5 text-[11px] text-slate-200 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              匯入對位
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then(onImportAlignments).catch(() => {});
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
