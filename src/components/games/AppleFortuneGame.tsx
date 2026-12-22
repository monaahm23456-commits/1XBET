import { useEffect, useState } from 'react';
import { ArrowRight, Info, Volume2, VolumeX, Plus } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { formatEgp } from '../../utils/format';
import { APPLE_COLS, APPLE_MULTIPLIERS, APPLE_ROWS } from '../../game/rules';
import { isSoundMuted, setSoundMuted, sfx } from '../../game/sound';
import { ScriptButton } from '../ScriptButton';
import { ScriptModal } from '../ScriptModal';
import type { PublicUser, ScriptOutcome } from '../../types';

function FreshAppleSvg({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <svg
      viewBox="0 0 36 36"
      className={size === 'sm' ? 'w-5 h-5' : 'w-7 h-7 drop-shadow-[0_2px_6px_rgba(248,113,113,0.55)]'}
    >
      <defs>
        <radialGradient id="appleRed" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#fca5a5" />
          <stop offset="35%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#991b1b" />
        </radialGradient>
      </defs>
      <path d="M18 10 C18 6, 20 4, 22 4" stroke="#78350f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M19 8 C23 4, 28 6, 26 11 C23 12, 20 11, 19 8Z" fill="#4ade80" stroke="#166534" strokeWidth="0.9" />
      <path
        d="M18 12 C13 9, 6 13, 7 21 C8 28, 13 32, 18 29 C23 32, 28 28, 29 21 C30 13, 23 9, 18 12Z"
        fill="url(#appleRed)"
      />
      <ellipse cx="13" cy="17" rx="2.6" ry="4" transform="rotate(-18 13 17)" fill="#fef2f2" opacity="0.55" />
    </svg>
  );
}

function RottenAppleSvg() {
  return (
    <svg viewBox="0 0 36 36" className="w-7 h-7">
      <path d="M18 10 C18 6, 20 4, 22 4" stroke="#57534e" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path
        d="M18 12 C13 9, 6 13, 7 21 C8 28, 13 32, 18 29 C23 32, 28 28, 29 21 C30 13, 23 9, 18 12Z"
        fill="#573b2f"
        stroke="#291b14"
        strokeWidth="1"
      />
      <circle cx="24" cy="18" r="5.5" fill="#2a0a0a" />
      <circle cx="14" cy="21" r="2.2" fill="#3a1c14" />
      <circle cx="19" cy="24" r="1.5" fill="#3a1c14" />
    </svg>
  );
}

interface AppleFortuneGameProps {
  user: PublicUser | null;
  scriptEnabled: boolean;
  onBack: () => void;
  onOpenAuth: () => void;
  onOpenDeposit: () => void;
  onBalanceChange: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface PickRecord {
  row: number;
  col: number;
  badCols: number[];
  safe: boolean;
}

export function AppleFortuneGame({
  user,
  scriptEnabled,
  onBack,
  onOpenAuth,
  onOpenDeposit,
  onBalanceChange,
  onNotify,
}: AppleFortuneGameProps) {
  const [betAmount, setBetAmount] = useState('20');
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [phase, setPhase] = useState<'idle' | 'playing' | 'won' | 'lost'>('idle');
  const [currentRow, setCurrentRow] = useState(0);
  const [picks, setPicks] = useState<PickRecord[]>([]);
  const [fullBadCols, setFullBadCols] = useState<number[][] | null>(null);
  const [multiplier, setMultiplier] = useState(1);
  const [payout, setPayout] = useState(0);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(isSoundMuted());
  const [showInfo, setShowInfo] = useState(false);

  const [scriptOpen, setScriptOpen] = useState(false);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [scriptError, setScriptError] = useState('');
  const [scriptOutcome, setScriptOutcome] = useState<ScriptOutcome | null>(null);

  useEffect(() => {
    if (!user) return;
    apiRequest<{
      active: null | {
        sessionId: number;
        betAmount: number;
        currentRow: number;
        picks: PickRecord[];
        multiplier: number;
      };
    }>('/api/games/apple/active')
      .then((res) => {
        if (res.active) {
          setSessionId(res.active.sessionId);
          setBetAmount(String(res.active.betAmount));
          setCurrentRow(res.active.currentRow);
          setPicks(res.active.picks);
          setMultiplier(res.active.multiplier);
          setPhase('playing');
        }
      })
      .catch(() => {});
  }, [user]);

  const fetchScript = async () => {
    setScriptLoading(true);
    setScriptError('');
    try {
      const res = await apiRequest<{ outcome: ScriptOutcome }>('/api/games/apple/script');
      setScriptOutcome(res.outcome);
    } catch (err) {
      setScriptError((err as Error).message);
    } finally {
      setScriptLoading(false);
    }
  };

  const handleStart = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    const amt = Number(betAmount);
    if (!Number.isFinite(amt) || amt < 1) {
      onNotify('error', 'الحد الأدنى للرهان هو 1 ج.م.');
      return;
    }
    if (user.balance < amt) {
      onNotify('error', 'رصيدك غير كافٍ. قم بالإيداع للمتابعة.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ sessionId: number }>('/api/games/apple/start', {
        method: 'POST',
        body: JSON.stringify({ betAmount: amt }),
      });
      sfx.click();
      setSessionId(res.sessionId);
      setCurrentRow(0);
      setPicks([]);
      setFullBadCols(null);
      setMultiplier(1);
      setPayout(0);
      setPhase('playing');
      onBalanceChange();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePick = async (rowIdx: number, colIdx: number) => {
    if (phase !== 'playing' || !sessionId || rowIdx !== currentRow || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{
        status: 'playing' | 'won' | 'lost';
        currentRow?: number;
        picks: PickRecord[];
        badColsByRow?: number[][];
        multiplier?: number;
        payout?: number;
      }>('/api/games/apple/pick', {
        method: 'POST',
        body: JSON.stringify({ sessionId, col: colIdx }),
      });
      setPicks(res.picks);
      if (res.status === 'lost') {
        sfx.lose();
        setFullBadCols(res.badColsByRow || null);
        setPhase('lost');
        setSessionId(null);
        onBalanceChange();
      } else if (res.status === 'won') {
        sfx.cashout();
        setCurrentRow(res.currentRow || APPLE_ROWS);
        setMultiplier(res.multiplier || 1);
        setPayout(res.payout || 0);
        setPhase('won');
        setSessionId(null);
        onBalanceChange();
        onNotify('success', `وصلت للقمة! +${formatEgp(res.payout || 0)} ج.م`);
      } else {
        sfx.apple((res.currentRow || 1));
        setCurrentRow(res.currentRow || currentRow + 1);
        setMultiplier(res.multiplier || 1);
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCashout = async () => {
    if (!sessionId || phase !== 'playing' || currentRow <= 0 || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ multiplier: number; payout: number; badColsByRow: number[][] }>(
        '/api/games/apple/cashout',
        { method: 'POST', body: JSON.stringify({ sessionId }) }
      );
      sfx.cashout();
      setMultiplier(res.multiplier);
      setPayout(res.payout);
      setFullBadCols(res.badColsByRow);
      setPhase('won');
      setSessionId(null);
      onBalanceChange();
      onNotify('success', `تم السحب بربح ${formatEgp(res.payout)} ج.م`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const potentialWin = Number(betAmount || 0) * multiplier;

  return (
    <div className="min-h-[100dvh] bg-[radial-gradient(ellipse_at_top,#1f6f4c_0%,#0e422f_45%,#062118_100%)] text-white pb-20 lg:pb-8">
      {/* Sticky Top Bar */}
      <div className="sticky top-0 z-20 bg-[#08241b] border-b border-white/10">
        <div className="max-w-lg mx-auto px-3 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onBack}
              aria-label="العودة للألعاب"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <span className="hidden sm:inline font-black text-sm text-white/95 truncate px-1" dir="ltr">
              Apple Of Fortune
            </span>
            <button
              type="button"
              onClick={() => setShowInfo((v) => !v)}
              aria-label="معلومات اللعبة"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              <Info className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                setSoundMuted(next);
              }}
              aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {scriptEnabled && (
              <ScriptButton
                onClick={() => {
                  setScriptOpen(true);
                  fetchScript();
                }}
                variant="dark"
              />
            )}
            <button
              type="button"
              onClick={user ? onOpenDeposit : onOpenAuth}
              className="flex items-center gap-1.5 bg-[#061812]/90 border border-white/15 px-2.5 h-9 rounded-full text-xs font-extrabold tabular"
            >
              <span className="w-5 h-5 rounded-full bg-[#31b854] text-white flex items-center justify-center">
                <Plus className="w-3.5 h-3.5" />
              </span>
              <span>{user ? `${formatEgp(user.balance)} ج.م` : 'دخول'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-md mx-auto px-3 pt-3">
        <h1 className="text-center text-sm font-black tracking-widest text-white/95 mb-2" dir="ltr">
          APPLE OF FORTUNE
        </h1>

        {showInfo && (
          <div className="mb-2.5 p-2.5 rounded-xl bg-[#07241a]/90 border border-[#34d399]/40 text-xs text-center text-[#d1fae5]">
            اختر تفاحة سليمة في كل صف للصعود حتى ×349.68، أو اسحب ربحك في أي صف بعد الفوز الأول.
          </div>
        )}

        {/* 10x5 Wooden Discs Grid matching Apple screenshot */}
        <div className="space-y-1.5" dir="ltr">
          {Array.from({ length: APPLE_ROWS })
            .map((_, i) => APPLE_ROWS - 1 - i)
            .map((rowIdx) => {
              const isActive = phase === 'playing' && rowIdx === currentRow;
              const isIdleBottom = phase === 'idle' && rowIdx === 0;
              const pick = picks.find((p) => p.row === rowIdx);
              const badCols = pick?.badCols || (fullBadCols ? fullBadCols[rowIdx] : null);
              const mult = APPLE_MULTIPLIERS[rowIdx];

              return (
                <div key={rowIdx} className="grid grid-cols-6 gap-1.5 items-center">
                  {/* Left multiplier pill matching screenshot */}
                  <div
                    className={`h-9 rounded-full flex items-center justify-center text-[11px] font-black tabular transition-all ${
                      isActive || isIdleBottom
                        ? 'bg-gradient-to-l from-[#4ea832] to-[#77c947] text-white border border-[#bbf7d0]/70 shadow-[0_0_12px_rgba(119,201,71,0.45)]'
                        : pick?.safe
                        ? 'bg-[#22c55e]/85 text-white border border-[#86efac]/40'
                        : 'bg-[#08291f]/80 text-white/60 border border-white/5'
                    }`}
                  >
                    x{mult >= 10 ? Math.round(mult) : mult.toFixed(2)}
                  </div>

                  {/* 5 carved wooden discs */}
                  {Array.from({ length: APPLE_COLS }).map((_, colIdx) => {
                    const isPicked = pick?.col === colIdx;
                    const isBadReveal = badCols && badCols.includes(colIdx);
                    const isGoodReveal = badCols && !badCols.includes(colIdx);

                    return (
                      <button
                        key={colIdx}
                        type="button"
                        disabled={!isActive || busy}
                        onClick={() => handlePick(rowIdx, colIdx)}
                        aria-label={`صف ${rowIdx + 1} عمود ${colIdx + 1}`}
                        className={`w-11 h-11 sm:w-12 sm:h-12 aspect-square justify-self-center rounded-full border-2 flex items-center justify-center transition-all relative ${
                          isPicked && pick?.safe
                            ? 'bg-gradient-to-b from-[#14532d] to-[#052e16] border-[#4ade80] shadow-[0_0_12px_rgba(74,222,128,0.5)] animate-tile-pop'
                            : isPicked && !pick?.safe
                            ? 'bg-gradient-to-b from-[#7f1d1d] to-[#450a0a] border-[#f87171] animate-tile-pop'
                            : isActive || isIdleBottom
                            ? 'bg-[radial-gradient(circle_at_35%_30%,#e6943c_0%,#a85520_65%,#69310f_100%)] border-[#f59e0b] hover:scale-105 cursor-pointer shadow-[inset_0_2px_4px_rgba(255,255,255,0.28)]'
                            : rowIdx <= currentRow + 2
                            ? 'bg-[radial-gradient(circle_at_35%_30%,#a96134_0%,#713615_75%)] border-[#783f1d] opacity-85'
                            : 'bg-[radial-gradient(circle_at_35%_30%,#6e4933_0%,#412718_75%)] border-[#513422] opacity-55'
                        }`}
                      >
                        {isPicked && pick?.safe ? (
                          <FreshAppleSvg />
                        ) : isPicked && !pick?.safe ? (
                          <RottenAppleSvg />
                        ) : fullBadCols && (isBadReveal || isGoodReveal) ? (
                          isBadReveal ? (
                            <span className="w-3 h-3 rounded-full bg-[#ef4444]/85 border border-[#fca5a5]/50" />
                          ) : (
                            <FreshAppleSvg size="sm" />
                          )
                        ) : isActive || isIdleBottom ? (
                          <span className="w-6.5 h-6.5 rounded-full bg-gradient-to-b from-[#fde68a]/60 to-[#d97706]/50 border border-[#fef08a]/80 flex items-center justify-center">
                            <span className="w-2 h-2 rounded-full bg-[#fffbeb]/90" />
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })}
        </div>

        {/* Status Toast for Won/Lost */}
        {(phase === 'won' || phase === 'lost') && (
          <div
            className={`mt-3 p-3 rounded-xl text-center font-black text-sm border ${
              phase === 'won'
                ? 'bg-[#065f46]/90 border-[#34d399] text-[#a7f3d0]'
                : 'bg-[#7f1d1d]/90 border-[#f87171] text-[#fecaca]'
            }`}
          >
            {phase === 'won'
              ? `مبروك! ربحت ${formatEgp(payout)} ج.م (x${multiplier.toFixed(2)})`
              : 'للأسف تفاحة فاسدة! ابدأ جولة جديدة'}
          </div>
        )}

        {/* Bottom Dark Navy Control Console */}
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-5 gap-1.5">
            {[10, 20, 50, 100, 200].map((v) => (
              <button
                key={v}
                type="button"
                disabled={phase === 'playing'}
                onClick={() => setBetAmount(String(v))}
                className={`h-8 rounded-lg text-xs font-extrabold tabular transition-colors disabled:opacity-45 ${
                  Number(betAmount) === v
                    ? 'bg-[#69b546] text-white shadow'
                    : 'bg-[#123c2c] hover:bg-[#19533e] text-[#d1fae5] border border-white/10'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              disabled={phase === 'playing'}
              onClick={() => setBetAmount('1000')}
              className="h-9 rounded-lg bg-[#2e6f9e]/80 hover:bg-[#3a86bd] disabled:opacity-50 text-xs font-extrabold"
            >
              أقصى
            </button>
            <button
              type="button"
              disabled={phase === 'playing'}
              onClick={() => setBetAmount((v) => String(Math.max(1, Math.round(Number(v || 20) / 2))))}
              className="h-9 rounded-lg bg-[#3c8ce0] hover:bg-[#4c9bef] disabled:opacity-50 text-xs font-extrabold"
            >
              X/2
            </button>
            <button
              type="button"
              disabled={phase === 'playing'}
              onClick={() => setBetAmount((v) => String(Math.min(10000, Math.round(Number(v || 20) * 2))))}
              className="h-9 rounded-lg bg-[#2e6f9e]/80 hover:bg-[#3a86bd] disabled:opacity-50 text-xs font-extrabold"
            >
              X2
            </button>
            <button
              type="button"
              disabled={phase === 'playing'}
              onClick={() => setBetAmount('1')}
              className="h-9 rounded-lg bg-[#3c8ce0] hover:bg-[#4c9bef] disabled:opacity-50 text-xs font-extrabold"
            >
              أدنى
            </button>
          </div>

          <div className="rounded-2xl bg-[#102642]/95 border border-[#2a4d7a] p-3 flex items-center gap-3">
            {phase === 'playing' ? (
              <button
                type="button"
                disabled={currentRow <= 0 || busy}
                onClick={handleCashout}
                className="px-5 h-12 rounded-xl bg-gradient-to-b from-[#4ade80] to-[#16a34a] hover:brightness-110 disabled:opacity-50 text-white font-black text-xs sm:text-sm whitespace-nowrap shrink-0 shadow"
              >
                سحب {formatEgp(potentialWin)} ج.م
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleStart}
                className="px-7 h-12 rounded-xl bg-gradient-to-b from-[#60a5fa] to-[#2563eb] hover:brightness-110 text-white font-black text-sm whitespace-nowrap shrink-0 shadow"
              >
                ابدأ الجولة
              </button>
            )}

            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-1.5 border-b border-white/25 pb-1 focus-within:border-[#4b91e2]">
                <input
                  type="number"
                  min="1"
                  step="1"
                  disabled={phase === 'playing'}
                  value={betAmount}
                  onChange={(e) => setBetAmount(e.target.value)}
                  aria-label="مبلغ الرهان"
                  className="w-full bg-transparent text-lg font-black text-white tabular text-right focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <span className="text-xs font-extrabold text-[#93c5fd] shrink-0">ج.م</span>
              </div>
              <p className="text-[11px] text-white/60 mt-1 tabular text-right" dir="ltr">
                min 1 ج.م - max 10000 ج.م
              </p>
            </div>
          </div>
        </div>
      </div>

      <ScriptModal
        open={scriptOpen}
        gameTitle="Apple Of Fortune"
        outcome={scriptOutcome}
        loading={scriptLoading}
        error={scriptError}
        onRefresh={fetchScript}
        onClose={() => setScriptOpen(false)}
      />
    </div>
  );
}
