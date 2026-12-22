import { useEffect, useState } from 'react';
import { ArrowRight, Volume2, VolumeX, Plus, RotateCw } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { formatEgp } from '../../utils/format';
import { DICE_MULTIPLIERS, type DiceBetChoice } from '../../game/rules';
import { isSoundMuted, setSoundMuted, sfx } from '../../game/sound';
import { ScriptButton } from '../ScriptButton';
import { ScriptModal } from '../ScriptModal';
import type { PublicUser, ScriptOutcome } from '../../types';

interface DiceGameProps {
  user: PublicUser | null;
  scriptEnabled: boolean;
  onBack: () => void;
  onOpenAuth: () => void;
  onOpenDeposit: () => void;
  onBalanceChange: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface DiceHistoryRow {
  id: number;
  won?: boolean;
  outcome: string;
  details: { die1?: number; die2?: number; total?: number };
  payoutAmount: number;
}

function IvoryDie({ value, rolling }: { value: number; rolling: boolean }) {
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
    <div
      className={`w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-gradient-to-br from-white via-[#f1f5f9] to-[#cbd5e1] border-2 border-white shadow-[0_14px_30px_rgba(0,0,0,0.45),inset_0_-4px_8px_rgba(15,23,42,0.18)] grid grid-cols-3 grid-rows-3 p-4 gap-2 ${
        rolling ? 'animate-dice-tumble' : ''
      }`}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`rounded-full ${
            active.includes(idx)
              ? 'bg-gradient-to-br from-[#0f172a] to-[#334155] shadow-inner'
              : 'bg-transparent'
          }`}
        />
      ))}
    </div>
  );
}

export function DiceGame({
  user,
  scriptEnabled,
  onBack,
  onOpenAuth,
  onOpenDeposit,
  onBalanceChange,
  onNotify,
}: DiceGameProps) {
  const [betAmount, setBetAmount] = useState('20');
  const [choice, setChoice] = useState<DiceBetChoice>('over7');
  const [die1, setDie1] = useState(5);
  const [die2, setDie2] = useState(3);
  const [rolling, setRolling] = useState(false);
  const [lastResult, setLastResult] = useState<{ won: boolean; total: number; payout: number } | null>(null);
  const [history, setHistory] = useState<DiceHistoryRow[]>([]);
  const [muted, setMuted] = useState(isSoundMuted());

  const [scriptOpen, setScriptOpen] = useState(false);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [scriptError, setScriptError] = useState('');
  const [scriptOutcome, setScriptOutcome] = useState<ScriptOutcome | null>(null);

  const loadHistory = () => {
    if (!user) return;
    apiRequest<DiceHistoryRow[]>('/api/games/dice/history')
      .then((rows) => setHistory(rows))
      .catch(() => {});
  };

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const fetchScript = async () => {
    setScriptLoading(true);
    setScriptError('');
    try {
      const res = await apiRequest<{ outcome: ScriptOutcome }>('/api/games/dice/script');
      setScriptOutcome(res.outcome);
    } catch (err) {
      setScriptError((err as Error).message);
    } finally {
      setScriptLoading(false);
    }
  };

  const handleRoll = async () => {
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

    setRolling(true);
    setLastResult(null);
    sfx.diceRoll();

    try {
      const res = await apiRequest<{
        die1: number;
        die2: number;
        total: number;
        won: boolean;
        payout: number;
      }>('/api/games/dice/roll', {
        method: 'POST',
        body: JSON.stringify({ betAmount: amt, choice }),
      });

      setTimeout(() => {
        setDie1(res.die1);
        setDie2(res.die2);
        setRolling(false);
        setLastResult({ won: res.won, total: res.total, payout: res.payout });
        if (res.won) {
          sfx.win();
          onNotify('success', `مبروك! مجموع النرد ${res.total} — ربحت ${formatEgp(res.payout)} ج.م`);
        } else {
          sfx.lose();
        }
        onBalanceChange();
        loadHistory();
      }, 720);
    } catch (err) {
      setRolling(false);
      onNotify('error', (err as Error).message);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gradient-to-b from-[#032449] via-[#043466] to-[#021933] text-white pb-20 lg:pb-8">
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
            <span className="font-black text-base truncate" dir="ltr">Dice</span>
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
              onClick={() => {
                const next = !muted;
                setMuted(next);
                setSoundMuted(next);
              }}
              aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="w-9 h-9 rounded-xl bg-[#eef3f9] flex items-center justify-center text-[#0e3c6e]"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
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

      <div className="max-w-lg mx-auto px-3 pt-5 space-y-4">
        {/* Dice Arena */}
        <div className="relative overflow-hidden rounded-3xl bg-[radial-gradient(circle_at_center,#0d6dc2_0%,#052f5e_62%,#031d3d_100%)] border-2 border-[#38bdf8]/45 p-6 sm:p-8 shadow-2xl flex flex-col items-center">
          <div className="flex flex-col items-center gap-3 my-1" dir="ltr">
            <div className="flex items-center gap-7">
              <IvoryDie value={die1} rolling={rolling} />
              <IvoryDie value={die2} rolling={rolling} />
            </div>
            <div className="flex items-center gap-7">
              <span className="w-20 h-3 rounded-full bg-black/35 blur-sm" />
              <span className="w-20 h-3 rounded-full bg-black/35 blur-sm" />
            </div>
          </div>

          <div className="mt-3 text-center min-h-[58px]">
            <p className="text-sm font-bold text-[#bae6fd] tabular">
              المجموع: <span className="text-3xl font-black text-white">{rolling ? '—' : die1 + die2}</span>
            </p>
            {lastResult ? (
              <p
                className={`inline-block text-sm font-black mt-1.5 px-3.5 py-0.5 rounded-full tabular ${
                  lastResult.won
                    ? 'bg-[#065f46]/80 text-[#4ade80] border border-[#34d399]/50'
                    : 'bg-[#7f1d1d]/70 text-[#fca5a5] border border-[#ef4444]/40'
                }`}
              >
                {lastResult.won ? `ربح +${formatEgp(lastResult.payout)} ج.م` : 'حظ أوفر في الجولة القادمة'}
              </p>
            ) : (
              <p className="text-xs font-bold text-[#fde047]/90 mt-1.5 tabular">
                الربح المتوقع: {formatEgp(Math.max(0, Number(betAmount) || 0) * DICE_MULTIPLIERS[choice])} ج.م
              </p>
            )}
          </div>
        </div>

        {/* Choice Buttons (Under 7 / Equal 7 x5.8 / Over 7) */}
        <div className="grid grid-cols-3 gap-2.5">
          {[
            { id: 'under7' as const, label: 'أقل من 7', mult: DICE_MULTIPLIERS.under7 },
            { id: 'equal7' as const, label: 'يساوي 7', mult: DICE_MULTIPLIERS.equal7 },
            { id: 'over7' as const, label: 'أكبر من 7', mult: DICE_MULTIPLIERS.over7 },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={rolling}
              onClick={() => setChoice(opt.id)}
              className={`py-3.5 px-2 rounded-2xl border-2 font-extrabold transition-all flex flex-col items-center gap-0.5 ${
                choice === opt.id
                  ? 'bg-[#1484d0] border-[#7dd3fc] text-white shadow-[0_0_20px_rgba(56,189,248,0.45)]'
                  : 'bg-[#082b52] border-[#1f4d82] text-white/80 hover:border-[#38bdf8]/60'
              }`}
            >
              <span className="text-sm">{opt.label}</span>
              <span className="text-xs text-[#fde047] font-black tabular" dir="ltr">
                x{opt.mult}
              </span>
            </button>
          ))}
        </div>

        {/* Controls */}
        <div className="bg-[#082b52] border border-[#1f4d82] rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              step="1"
              disabled={rolling}
              value={betAmount}
              onChange={(e) => setBetAmount(e.target.value)}
              aria-label="مبلغ الرهان"
              className="flex-1 h-11 px-4 rounded-xl bg-[#041a33] border border-[#2b629e] text-white text-base font-black tabular focus:outline-none focus:border-[#38bdf8]"
            />
            <button
              type="button"
              onClick={() => setBetAmount((v) => String(Math.max(1, Math.round(Number(v || 20) / 2))))}
              className="px-3.5 h-11 rounded-xl bg-[#104178] hover:bg-[#175599] text-xs font-black"
            >
              X/2
            </button>
            <button
              type="button"
              onClick={() => setBetAmount((v) => String(Math.min(10000, Math.round(Number(v || 20) * 2))))}
              className="px-3.5 h-11 rounded-xl bg-[#104178] hover:bg-[#175599] text-xs font-black"
            >
              X2
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {[10, 20, 50, 100, 200].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setBetAmount(String(v))}
                className="h-8 rounded-lg bg-[#0d3866] hover:bg-[#144c8a] text-xs font-bold tabular"
              >
                {v}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={rolling}
            onClick={handleRoll}
            className="w-full h-12 rounded-xl bg-[#31b854] hover:bg-[#28a048] disabled:opacity-60 text-white font-black text-base flex items-center justify-center gap-2 shadow-lg"
          >
            <RotateCw className={`w-5 h-5 ${rolling ? 'animate-spin' : ''}`} />
            <span>{rolling ? 'جارٍ الدوران...' : 'ارمِ النرد'}</span>
          </button>
        </div>

        {/* History */}
        {history.length > 0 && (
          <div className="bg-[#082b52] border border-[#1f4d82] rounded-2xl p-3.5">
            <p className="text-xs font-bold text-[#bae6fd] mb-2">آخر النتائج</p>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar" dir="ltr">
              {history.map((h) => (
                <div
                  key={h.id}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black tabular shrink-0 border ${
                    h.outcome === 'win'
                      ? 'bg-[#065f46]/70 border-[#34d399] text-[#a7f3d0]'
                      : 'bg-[#7f1d1d]/60 border-[#ef4444]/60 text-[#fecaca]'
                  }`}
                >
                  {h.details?.die1}+{h.details?.die2}={h.details?.total}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ScriptModal
        open={scriptOpen}
        gameTitle="Dice"
        outcome={scriptOutcome}
        loading={scriptLoading}
        error={scriptError}
        onRefresh={fetchScript}
        onClose={() => setScriptOpen(false)}
      />
    </div>
  );
}
