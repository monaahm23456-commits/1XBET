import { X, RefreshCw, Diamond, Bomb, Apple, Code2 } from 'lucide-react';
import { APPLE_MULTIPLIERS } from '../game/rules';
import type { ScriptOutcome } from '../types';

interface ScriptModalProps {
  open: boolean;
  gameTitle: string;
  outcome: ScriptOutcome | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onClose: () => void;
}

function DiceFaceMini({ value }: { value: number }) {
  const pips: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const active = pips[value] || [4];
  return (
    <div className="w-18 h-18 rounded-2xl bg-gradient-to-br from-white via-[#f8fafc] to-[#cbd5e1] border-2 border-white shadow-[0_10px_24px_rgba(0,0,0,0.45),inset_0_-3px_6px_rgba(15,23,42,0.2)] grid grid-cols-3 grid-rows-3 p-2.5 gap-1.5">
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`rounded-full ${
            active.includes(idx)
              ? 'bg-gradient-to-br from-[#0c2d52] to-[#1e3a8a]'
              : 'bg-transparent'
          }`}
        />
      ))}
    </div>
  );
}

/**
 * Single-purpose SCRIPT overlay: shows ONLY the locked upcoming round result visually.
 * Zero analytics, zero tips, zero stats, zero history, zero extra controls.
 */
export function ScriptModal({
  open,
  gameTitle,
  outcome,
  loading,
  error,
  onRefresh,
  onClose,
}: ScriptModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-[#041021]/80"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`SCRIPT - ${gameTitle}`}
        className="relative z-10 w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#0b2547] to-[#071933] border border-[#38bdf8]/45 text-white shadow-[0_24px_60px_rgba(0,0,0,0.65),0_0_32px_rgba(14,165,233,0.2)] overflow-hidden animate-slide-up"
      >
        {/* Top Accent Strip */}
        <div className="h-1 w-full bg-gradient-to-l from-[#38bdf8] via-[#0ea5e9] to-[#fbbf24]" />

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#061830]/90 border-b border-[#1d446e]/80">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-[#0ea5e9]/20 border border-[#38bdf8]/40 flex items-center justify-center">
              <Code2 className="w-4 h-4 text-[#7dd3fc]" />
            </span>
            <span className="font-mono font-black text-sm tracking-wider text-[#7dd3fc]" dir="ltr">
              SCRIPT
            </span>
            <span className="text-xs font-bold text-white/60" dir="ltr">
              · {gameTitle}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="تحديث النتيجة"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Single-purpose Result Area */}
        <div className="p-5 flex flex-col items-center justify-center min-h-[210px]">
          {loading && !outcome ? (
            <div className="flex flex-col items-center gap-2.5 text-[#7dd3fc]">
              <RefreshCw className="w-8 h-8 animate-spin" />
            </div>
          ) : error ? (
            <p className="text-sm font-bold text-[#fca5a5] text-center bg-[#7f1d1d]/30 border border-[#ef4444]/40 rounded-xl px-4 py-3">
              {error}
            </p>
          ) : outcome?.gameSlug === 'crash' ? (
            <div className="text-center py-4 w-full">
              <p className="text-xs font-bold text-[#93c5fd] mb-2">نتيجة الجولة القادمة</p>
              <div className="mx-auto w-fit px-8 py-5 rounded-2xl bg-[#051226] border-2 border-[#fbbf24]/60 shadow-[0_0_28px_rgba(251,191,36,0.25)]">
                <div
                  className="text-6xl font-black text-[#fbbf24] tabular tracking-tight drop-shadow-[0_4px_16px_rgba(251,191,36,0.35)]"
                  style={{ fontFamily: '"Chakra Petch", sans-serif' }}
                  dir="ltr"
                >
                  {Number(outcome.crashPoint).toFixed(2)}x
                </div>
              </div>
              {outcome.roundCode && (
                <p className="text-[11px] font-mono text-white/45 mt-3" dir="ltr">
                  #{outcome.roundCode}
                </p>
              )}
            </div>
          ) : outcome?.gameSlug === 'dice' ? (
            <div className="flex flex-col items-center gap-4 py-2 w-full">
              <p className="text-xs font-bold text-[#93c5fd]">نتيجة النرد القادمة</p>
              <div className="flex items-center gap-4" dir="ltr">
                <DiceFaceMini value={outcome.die1} />
                <span className="text-2xl font-black text-[#7dd3fc]/70">+</span>
                <DiceFaceMini value={outcome.die2} />
              </div>
              <div className="px-7 py-2 rounded-2xl bg-[#051226] border border-[#38bdf8]/50 text-4xl font-black text-[#38bdf8] tabular shadow-inner">
                {outcome.total}
              </div>
              {outcome.roundCode && (
                <p className="text-[11px] font-mono text-white/45" dir="ltr">
                  #{outcome.roundCode}
                </p>
              )}
            </div>
          ) : outcome?.gameSlug === 'gems' ? (
            <div className="w-full">
              <div className="flex items-center justify-center gap-3 mb-3 text-xs font-extrabold">
                <span className="flex items-center gap-1 text-[#34d399] bg-[#064e3b]/60 border border-[#10b981]/50 px-2.5 py-1 rounded-lg tabular">
                  <Diamond className="w-3.5 h-3.5" />
                  {25 - outcome.mines.length}
                </span>
                <span className="flex items-center gap-1 text-[#fca5a5] bg-[#7f1d1d]/60 border border-[#ef4444]/50 px-2.5 py-1 rounded-lg tabular">
                  <Bomb className="w-3.5 h-3.5" />
                  {outcome.mines.length}
                </span>
              </div>
              <div
                className="grid grid-cols-5 gap-1.5 max-w-[260px] mx-auto bg-[#041021] p-2 rounded-2xl border border-[#1d446e]"
                dir="ltr"
              >
                {Array.from({ length: 25 }).map((_, idx) => {
                  const isMine = outcome.mines.includes(idx);
                  return (
                    <div
                      key={idx}
                      className={`aspect-square rounded-lg flex items-center justify-center border ${
                        isMine
                          ? 'bg-gradient-to-b from-[#7f1d1d] to-[#450a0a] border-[#ef4444]'
                          : 'bg-gradient-to-b from-[#065f46] to-[#022c22] border-[#10b981] shadow-[0_0_8px_rgba(16,185,129,0.28)]'
                      }`}
                    >
                      {isMine ? (
                        <Bomb className="w-5 h-5 text-[#fca5a5]" />
                      ) : (
                        <Diamond className="w-5 h-5 text-[#5eead4] fill-[#14b8a6]" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : outcome?.gameSlug === 'apple' ? (
            <div className="w-full">
              <p className="text-xs font-bold text-[#93c5fd] text-center mb-2.5">
                التفاحات السليمة القادمة (من الأسفل للأعلى)
              </p>
              <div
                className="flex flex-col gap-1 max-w-[268px] mx-auto bg-[#041021] p-2 rounded-2xl border border-[#1d446e]"
                dir="ltr"
              >
                {[...outcome.badColsByRow]
                  .map((badCols, rowIdx) => ({ badCols, rowIdx }))
                  .reverse()
                  .map(({ badCols, rowIdx }) => {
                    const mult = APPLE_MULTIPLIERS[rowIdx];
                    return (
                      <div key={rowIdx} className="grid grid-cols-6 gap-1 items-center">
                        <span className="text-[10px] font-black text-[#86efac]/90 text-center tabular">
                          x{mult >= 10 ? Math.round(mult) : mult.toFixed(1)}
                        </span>
                        {Array.from({ length: 5 }).map((_, colIdx) => {
                          const isBad = badCols.includes(colIdx);
                          return (
                            <div
                              key={colIdx}
                              className={`h-6.5 rounded-md flex items-center justify-center border ${
                                isBad
                                  ? 'bg-[#3b1515] border-[#7f1d1d]/70 opacity-45'
                                  : 'bg-[#14532d] border-[#22c55e] shadow-[0_0_6px_rgba(34,197,94,0.28)]'
                              }`}
                            >
                              {!isBad && (
                                <Apple className="w-3.5 h-3.5 text-[#f87171] fill-[#ef4444]" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
