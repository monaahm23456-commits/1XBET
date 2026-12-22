import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Volume2,
  VolumeX,
  Info,
  Play,
  Bomb,
  Diamond,
  Coins,
  Plus,
} from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { formatEgp } from '../../utils/format';
import { calculateGemsMultiplier } from '../../game/rules';
import { isSoundMuted, setSoundMuted, sfx } from '../../game/sound';
import { ScriptButton } from '../ScriptButton';
import { ScriptModal } from '../ScriptModal';
import type { PublicUser, ScriptOutcome } from '../../types';

interface GemsMinesGameProps {
  user: PublicUser | null;
  scriptEnabled: boolean;
  onBack: () => void;
  onOpenAuth: () => void;
  onOpenDeposit: () => void;
  onBalanceChange: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

function GemSvg() {
  return (
    <svg viewBox="0 0 36 36" className="w-8 h-8 drop-shadow-[0_2px_6px_rgba(52,211,153,0.55)]">
      <defs>
        <linearGradient id="gemTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a7f3d0" />
          <stop offset="100%" stopColor="#2dd4bf" />
        </linearGradient>
        <linearGradient id="gemSide" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
      </defs>
      <polygon points="10,6 26,6 32,14 18,31 4,14" fill="url(#gemSide)" stroke="#99f6e4" strokeWidth="1.2" />
      <polygon points="10,6 26,6 22,14 14,14" fill="url(#gemTop)" />
      <polygon points="14,14 22,14 18,31" fill="#5eead4" opacity="0.7" />
      <polygon points="4,14 14,14 18,31" fill="#0d9488" opacity="0.55" />
      <circle cx="15" cy="9.5" r="1.6" fill="#ffffff" opacity="0.85" />
    </svg>
  );
}

function BombSvg() {
  return (
    <svg viewBox="0 0 36 36" className="w-8 h-8 drop-shadow-[0_2px_6px_rgba(239,68,68,0.55)]">
      <defs>
        <radialGradient id="bombBody" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#f87171" />
          <stop offset="55%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#450a0a" />
        </radialGradient>
      </defs>
      <path d="M21 10 C22 6, 26 5, 29 7" stroke="#fde047" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="29.5" cy="7" r="2.8" fill="#fbbf24" />
      <circle cx="29.5" cy="7" r="1.3" fill="#fffbeb" />
      <rect x="15" y="9" width="6" height="4" rx="1" fill="#991b1b" />
      <circle cx="17" cy="21" r="10.5" fill="url(#bombBody)" stroke="#fca5a5" strokeWidth="1" />
      <ellipse cx="13.5" cy="17.5" rx="3" ry="1.8" transform="rotate(-25 13.5 17.5)" fill="#fecaca" opacity="0.75" />
    </svg>
  );
}

export function GemsMinesGame({
  user,
  scriptEnabled,
  onBack,
  onOpenAuth,
  onOpenDeposit,
  onBalanceChange,
  onNotify,
}: GemsMinesGameProps) {
  const [betAmount, setBetAmount] = useState('20');
  const [mineCount, setMineCount] = useState(3);
  const [muted, setMuted] = useState(isSoundMuted());
  const [showInfo, setShowInfo] = useState(false);

  const [sessionId, setSessionId] = useState<number | null>(null);
  const [phase, setPhase] = useState<'idle' | 'playing' | 'won' | 'lost'>('idle');
  const [revealed, setRevealed] = useState<number[]>([]);
  const [mines, setMines] = useState<number[]>([]);
  const [multiplier, setMultiplier] = useState(1);
  const [payout, setPayout] = useState(0);
  const [busy, setBusy] = useState(false);

  const [scriptOpen, setScriptOpen] = useState(false);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [scriptError, setScriptError] = useState('');
  const [scriptOutcome, setScriptOutcome] = useState<ScriptOutcome | null>(null);

  // Resume active round if user reloaded
  useEffect(() => {
    if (!user) return;
    apiRequest<{
      active: null | {
        sessionId: number;
        betAmount: number;
        mineCount: number;
        revealed: number[];
        multiplier: number;
      };
    }>('/api/games/gems/active')
      .then((res) => {
        if (res.active) {
          setSessionId(res.active.sessionId);
          setBetAmount(String(res.active.betAmount));
          setMineCount(res.active.mineCount);
          setRevealed(res.active.revealed);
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
      const res = await apiRequest<{ outcome: ScriptOutcome }>('/api/games/gems/script');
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
      const res = await apiRequest<{ sessionId: number; mineCount: number }>('/api/games/gems/start', {
        method: 'POST',
        body: JSON.stringify({ betAmount: amt, mineCount }),
      });
      sfx.click();
      setSessionId(res.sessionId);
      setMineCount(res.mineCount);
      setRevealed([]);
      setMines([]);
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

  const handlePick = async (idx: number) => {
    if (phase !== 'playing' || !sessionId || revealed.includes(idx) || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{
        hitMine: boolean;
        revealed: number[];
        mines?: number[];
        multiplier?: number;
        payout?: number;
        status: 'playing' | 'won' | 'lost';
      }>('/api/games/gems/pick', {
        method: 'POST',
        body: JSON.stringify({ sessionId, index: idx }),
      });
      setRevealed(res.revealed);
      if (res.status === 'lost') {
        sfx.lose();
        setMines(res.mines || [idx]);
        setPhase('lost');
        setSessionId(null);
        onBalanceChange();
      } else if (res.status === 'won') {
        sfx.cashout();
        setMines(res.mines || []);
        setMultiplier(res.multiplier || 1);
        setPayout(res.payout || 0);
        setPhase('won');
        setSessionId(null);
        onBalanceChange();
        onNotify('success', `فوز كامل! +${formatEgp(res.payout || 0)} ج.م`);
      } else {
        sfx.gem(res.revealed.length);
        setMultiplier(res.multiplier || 1);
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCashout = async () => {
    if (!sessionId || phase !== 'playing' || revealed.length === 0 || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ mines: number[]; multiplier: number; payout: number }>(
        '/api/games/gems/cashout',
        { method: 'POST', body: JSON.stringify({ sessionId }) }
      );
      sfx.cashout();
      setMines(res.mines);
      setMultiplier(res.multiplier);
      setPayout(res.payout);
      setPhase('won');
      setSessionId(null);
      onBalanceChange();
      onNotify('success', `تم السحب بنجاح: +${formatEgp(res.payout)} ج.م`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const riskPercent =
    phase === 'playing'
      ? Math.round((mineCount / Math.max(1, 25 - revealed.length)) * 100)
      : 0;
  const potentialWin = Number(betAmount || 0) * multiplier;

  return (
    <div className="min-h-[100dvh] bg-gradient-to-b from-[#041428] via-[#062244] to-[#04101f] text-white pb-20 lg:pb-8">
      {/* Sticky Top Bar */}
      <div className="sticky top-0 z-20 bg-white text-[#0c2d52] border-b border-[#d8e3f0]">
        <div className="max-w-3xl mx-auto px-3 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="العودة للألعاب"
              className="w-9 h-9 rounded-xl bg-[#eef3f9] hover:bg-[#e1eaf4] flex items-center justify-center shrink-0"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <span className="font-black text-base truncate" dir="ltr">Gems Mines</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {scriptEnabled && (
              <ScriptButton
                onClick={() => {
                  setScriptOpen(true);
                  fetchScript();
                }}
                variant="light"
              />
            )}
            <button
              type="button"
              onClick={user ? onOpenDeposit : onOpenAuth}
              className="flex items-center gap-1.5 bg-[#eef3f9] px-2.5 h-9 rounded-xl text-xs font-extrabold tabular"
            >
              <span className="w-5 h-5 rounded-md bg-[#31b854] text-white flex items-center justify-center">
                <Plus className="w-3.5 h-3.5" />
              </span>
              <span>{user ? `${formatEgp(user.balance)} ج.م` : 'دخول'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Ornate Crystal Gems Mines Frame matching screenshot */}
      <div className="max-w-[440px] mx-auto px-3 pt-4">
        {/* Title Emblem */}
        <div className="relative flex items-center justify-center mb-3">
          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            aria-label="معلومات اللعبة"
            className="absolute right-0 w-10 h-10 rounded-full bg-[#1a3456] border-2 border-[#67a7df] flex items-center justify-center text-white hover:bg-[#234775]"
          >
            <Info className="w-5 h-5" />
          </button>

          <div className="px-7 py-2 rounded-xl bg-gradient-to-b from-[#0b4b7a] to-[#06243d] border-2 border-[#d4af37] shadow-[0_0_24px_rgba(34,211,238,0.35)]">
            <h1
              className="text-xl sm:text-2xl font-black tracking-widest text-[#67e8f9] drop-shadow"
              style={{ fontFamily: '"Chakra Petch", sans-serif' }}
              dir="ltr"
            >
              GEMS MINES
            </h1>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setSoundMuted(next);
            }}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="absolute left-0 w-10 h-10 rounded-full bg-[#1a3456] border-2 border-[#67a7df] flex items-center justify-center text-white hover:bg-[#234775]"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </div>

        {showInfo && (
          <div className="mb-3 p-3 rounded-xl bg-[#0b2a4d] border border-[#38bdf8]/40 text-xs text-[#e0f2fe] text-center">
            افتح المربعات للعثور على الجواهر المضيئة وتفادي الألغام. كل جوهرة ترفع معامل الربح، ويمكنك السحب في أي وقت.
          </div>
        )}

        {/* Main Ornate Grid */}
        <div className="rounded-2xl p-2.5 bg-gradient-to-b from-[#0f6fb8] via-[#0c5694] to-[#093d6c] border-2 border-[#60a5fa] shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
          <div className="relative bg-[#072645] rounded-xl p-2.5 border border-[#1d4ed8]/40">
            <div className="grid grid-cols-5 gap-2" dir="ltr">
              {Array.from({ length: 25 }).map((_, idx) => {
                const isRevealed = revealed.includes(idx);
                const isMine = mines.includes(idx);
                const showMine = isMine && (phase === 'lost' || phase === 'won');
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={phase !== 'playing' || isRevealed || busy}
                    onClick={() => handlePick(idx)}
                    aria-label={`خلية ${idx + 1}`}
                    className={`aspect-square rounded-xl border-2 flex items-center justify-center transition-all relative overflow-hidden ${
                      showMine
                        ? 'bg-gradient-to-b from-[#7f1d1d] to-[#3b0707] border-[#f87171] animate-tile-pop shadow-[0_0_12px_rgba(239,68,68,0.45)]'
                        : isRevealed
                        ? 'bg-gradient-to-b from-[#065f46] to-[#022c22] border-[#34d399] shadow-[0_0_14px_rgba(52,211,153,0.45)] animate-tile-pop'
                        : phase === 'playing'
                        ? 'bg-gradient-to-b from-[#134e85] to-[#082442] border-[#38bdf8]/55 hover:border-[#7dd3fc] hover:from-[#1b64a8] hover:scale-[1.03] active:scale-95 cursor-pointer shadow-[inset_0_2px_4px_rgba(255,255,255,0.16)]'
                        : 'bg-gradient-to-b from-[#0d3157] to-[#071c33] border-[#255280]/70 shadow-[inset_0_2px_4px_rgba(255,255,255,0.08)] cursor-default'
                    }`}
                  >
                    {showMine ? (
                      <BombSvg />
                    ) : isRevealed ? (
                      <GemSvg />
                    ) : (
                      <span className="w-3 h-3 rounded-sm rotate-45 bg-[#38bdf8]/20 border border-[#7dd3fc]/25" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Compact non-blocking result banner */}
            {phase === 'won' && (
              <div className="pointer-events-none absolute inset-x-4 bottom-3 flex justify-center">
                <div className="px-6 py-2 rounded-xl bg-[#065f46]/95 border-2 border-[#34d399] shadow-2xl text-center">
                  <p className="text-[11px] font-bold text-[#a7f3d0]">فوز x{multiplier.toFixed(2)}</p>
                  <p className="text-lg font-black text-white tabular">+{formatEgp(payout)} ج.م</p>
                </div>
              </div>
            )}
            {phase === 'lost' && (
              <div className="pointer-events-none absolute inset-x-4 bottom-3 flex justify-center">
                <div className="px-6 py-2 rounded-xl bg-[#7f1d1d]/95 border-2 border-[#f87171] shadow-2xl text-center">
                  <p className="text-sm font-black text-white">انفجر لغم! ابدأ جولة جديدة</p>
                </div>
              </div>
            )}
          </div>

          {/* Ornate Bottom Console matching screenshot */}
          <div className="mt-2.5 rounded-xl bg-[#062b4d] border border-[#38bdf8]/40 p-3 space-y-2.5">
            <div className="h-10 rounded-lg bg-[#04182b] border border-[#38bdf8]/40 flex items-center justify-center gap-2 text-xs sm:text-sm font-black tabular px-2">
              {phase === 'playing' ? (
                <>
                  <span className="text-[#4ade80]">x{multiplier.toFixed(2)} ({formatEgp(potentialWin)} ج.م)</span>
                  <span className="text-white/35">·</span>
                  <span className="text-[#7dd3fc]">
                    التالي x{calculateGemsMultiplier(mineCount, revealed.length + 1).toFixed(2)}
                  </span>
                </>
              ) : (
                <span className="text-[#bae6fd]">
                  أول جوهرة x{calculateGemsMultiplier(mineCount, 1).toFixed(2)} · اختر رهانك وابدأ
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs font-extrabold tabular">
              <div className="bg-[#04182b] py-1.5 rounded-lg border border-[#1e4973]" dir="ltr">
                {revealed.length} / 25
              </div>
              <div className="bg-[#04182b] py-1.5 rounded-lg border border-[#1e4973] text-[#38bdf8] flex items-center justify-center gap-1">
                <Diamond className="w-3.5 h-3.5" />
                <span>{revealed.length}</span>
              </div>
              <div className="bg-[#04182b] py-1.5 rounded-lg border border-[#1e4973] text-[#f87171]">
                {riskPercent}%
              </div>
            </div>

            <div className="bg-[#04182b] rounded-lg px-2.5 py-2 border border-[#1e4973] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-[#fca5a5] flex items-center gap-1">
                  <Bomb className="w-3.5 h-3.5" /> عدد الألغام
                </span>
                <span className="text-[#7dd3fc] tabular">
                  فرصة الأمان {Math.round(((25 - mineCount) / 25) * 100)}%
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 3, 5, 7, 10].map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={phase === 'playing'}
                    onClick={() => setMineCount(n)}
                    className={`h-8 rounded-lg text-xs font-black tabular transition-colors disabled:opacity-45 ${
                      mineCount === n
                        ? 'bg-[#ef4444] text-white shadow'
                        : 'bg-[#0b335c] hover:bg-[#134a82] text-[#fecaca]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#04182b] rounded-lg px-2.5 py-2 border border-[#1e4973] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] text-[#7dd3fc] font-bold flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5" /> مبلغ الرهان (ج.م)
                </label>
                <div className="flex items-center gap-1.5 bg-[#0b335c] border border-[#1e4973] rounded-md px-2 py-1 focus-within:ring-1 focus-within:ring-[#38bdf8]">
                  <input
                    type="number"
                    min="1"
                    disabled={phase === 'playing'}
                    value={betAmount}
                    onChange={(e) => setBetAmount(e.target.value)}
                    className="w-16 bg-transparent text-sm font-black text-white text-center tabular focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <span className="text-[11px] font-bold text-[#7dd3fc] shrink-0">ج.م</span>
                </div>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[10, 20, 50, 100, 200].map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={phase === 'playing'}
                    onClick={() => setBetAmount(String(v))}
                    className={`h-8 rounded-lg text-xs font-extrabold tabular transition-colors disabled:opacity-45 ${
                      Number(betAmount) === v
                        ? 'bg-[#0ea5e9] text-white'
                        : 'bg-[#0b335c] hover:bg-[#134a82] text-[#e0f2fe]'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={phase === 'playing'}
                onClick={() => setBetAmount((v) => String(Math.max(1, Math.round(Number(v || 20) / 2))))}
                className="w-12 h-12 rounded-xl bg-[#4c5c8a] hover:bg-[#5c70a6] disabled:opacity-50 text-xs font-black"
              >
                X/2
              </button>

              {phase === 'playing' ? (
                <button
                  type="button"
                  disabled={revealed.length === 0 || busy}
                  onClick={handleCashout}
                  className="flex-1 h-12 rounded-xl bg-gradient-to-b from-[#34d399] to-[#059669] border-2 border-[#a7f3d0] text-white font-black text-sm shadow-lg disabled:opacity-50"
                >
                  سحب {formatEgp(potentialWin)} ج.م
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStart}
                  className="flex-1 h-12 rounded-xl bg-gradient-to-b from-[#4ade80] to-[#16a34a] border-2 border-[#bbf7d0] text-white font-black text-base flex items-center justify-center gap-2 shadow-lg hover:brightness-110 active:scale-[0.98]"
                >
                  <Play className="w-5 h-5 fill-white" />
                  <span>ابدأ الجولة</span>
                </button>
              )}

              <button
                type="button"
                disabled={phase === 'playing'}
                onClick={() => setBetAmount((v) => String(Math.min(10000, Math.round(Number(v || 20) * 2))))}
                className="w-12 h-12 rounded-xl bg-[#4c5c8a] hover:bg-[#5c70a6] disabled:opacity-50 text-xs font-black"
              >
                X2
              </button>
            </div>
          </div>
        </div>
      </div>

      <ScriptModal
        open={scriptOpen}
        gameTitle="Gems Mines"
        outcome={scriptOutcome}
        loading={scriptLoading}
        error={scriptError}
        onRefresh={fetchScript}
        onClose={() => setScriptOpen(false)}
      />
    </div>
  );
}
