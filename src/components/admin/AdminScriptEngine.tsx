import { useEffect, useState } from 'react';
import { RefreshCw, Save, Loader2, Bomb, Diamond, Apple } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import type {
  GameSlug,
  ScriptOutcome,
  ScriptOutcomeApple,
  ScriptOutcomeCrash,
  ScriptOutcomeDice,
  ScriptOutcomeGems,
} from '../../types';

interface ScriptRow {
  gameSlug: GameSlug;
  isEnabled: boolean;
  nextOutcome: ScriptOutcome;
  updatedAt: string;
}

interface AdminScriptEngineProps {
  onChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const LABELS: Record<GameSlug, string> = {
  crash: 'Crash (الطيارة)',
  gems: 'Gems Mines (الجواهر)',
  dice: 'Dice (النرد)',
  apple: 'Apple Of Fortune (التفاحة)',
};

export function AdminScriptEngine({ onChanged, onNotify }: AdminScriptEngineProps) {
  const [rows, setRows] = useState<ScriptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySlug, setBusySlug] = useState<string>('');

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ScriptRow[]>('/api/admin/scripts');
      setRows(data);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateLocal = (slug: GameSlug, patch: Partial<ScriptRow>) => {
    setRows((prev) => prev.map((r) => (r.gameSlug === slug ? { ...r, ...patch } : r)));
  };

  const saveRow = async (row: ScriptRow) => {
    setBusySlug(row.gameSlug);
    try {
      await apiRequest(`/api/admin/scripts/${row.gameSlug}`, {
        method: 'PUT',
        body: JSON.stringify({ isEnabled: row.isEnabled, nextOutcome: row.nextOutcome }),
      });
      onNotify('success', `تم حفظ SCRIPT للعبة ${LABELS[row.gameSlug]}.`);
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusySlug('');
    }
  };

  const randomize = async (slug: GameSlug) => {
    setBusySlug(slug);
    try {
      const res = await apiRequest<{ nextOutcome: ScriptOutcome }>(`/api/admin/scripts/${slug}/randomize`, {
        method: 'POST',
      });
      updateLocal(slug, { nextOutcome: res.nextOutcome });
      onNotify('success', 'تم توليد نتيجة جولة جديدة.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusySlug('');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">إدارة SCRIPT</h1>
        <p className="text-sm text-[#647b96] mt-0.5">
          فعّل أو عطّل زر SCRIPT وحدد نتيجة الجولة القادمة بسهولة بأزرار بصرية مباشرة.
        </p>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1484d0]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {rows.map((row) => (
            <div key={row.gameSlug} className="bg-white rounded-2xl border border-[#dce6f2] p-4 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ebf1f7]">
                <h2 className="text-base font-extrabold text-[#0c2d52]">{LABELS[row.gameSlug]}</h2>
                <label className="flex items-center gap-2 text-xs font-extrabold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={row.isEnabled}
                    onChange={(e) => updateLocal(row.gameSlug, { isEnabled: e.target.checked })}
                    className="w-4 h-4 accent-[#31b854]"
                  />
                  <span className={row.isEnabled ? 'text-[#047857]' : 'text-[#b91c1c]'}>
                    {row.isEnabled ? 'الزر ظاهر' : 'الزر مخفي'}
                  </span>
                </label>
              </div>

              {/* Visual Simple Editors per game */}
              {row.gameSlug === 'crash' && (
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-[#546d8a]">معامل انفجار الجولة القادمة (x)</label>
                  <input
                    type="number"
                    min="1.05"
                    step="0.05"
                    value={(row.nextOutcome as ScriptOutcomeCrash).crashPoint}
                    onChange={(e) =>
                      updateLocal('crash', {
                        nextOutcome: {
                          ...(row.nextOutcome as ScriptOutcomeCrash),
                          crashPoint: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full h-12 px-4 rounded-xl border-2 border-[#bdd6f0] text-2xl font-black text-[#0e3c6e] text-center tabular"
                    dir="ltr"
                  />
                  <div className="flex flex-wrap gap-1.5" dir="ltr">
                    {[1.25, 1.85, 2.5, 4.2, 7.5, 15.0].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          updateLocal('crash', {
                            nextOutcome: { ...(row.nextOutcome as ScriptOutcomeCrash), crashPoint: v },
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#eef4fb] hover:bg-[#dce8f5] text-xs font-extrabold text-[#0e3c6e] tabular"
                      >
                        {v}x
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {row.gameSlug === 'dice' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3" dir="ltr">
                    <div>
                      <p className="text-xs font-bold text-[#546d8a] text-center mb-1.5">النرد الأول</p>
                      <div className="grid grid-cols-3 gap-1">
                        {[1, 2, 3, 4, 5, 6].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => {
                              const cur = row.nextOutcome as ScriptOutcomeDice;
                              updateLocal('dice', { nextOutcome: { ...cur, die1: v, total: v + cur.die2 } });
                            }}
                            className={`h-9 rounded-lg text-sm font-black ${
                              (row.nextOutcome as ScriptOutcomeDice).die1 === v
                                ? 'bg-[#0e3c6e] text-white'
                                : 'bg-[#eef3f9] text-[#0c2d52]'
                            }`}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#546d8a] text-center mb-1.5">النرد الثاني</p>
                      <div className="grid grid-cols-3 gap-1">
                        {[1, 2, 3, 4, 5, 6].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => {
                              const cur = row.nextOutcome as ScriptOutcomeDice;
                              updateLocal('dice', { nextOutcome: { ...cur, die2: v, total: cur.die1 + v } });
                            }}
                            className={`h-9 rounded-lg text-sm font-black ${
                              (row.nextOutcome as ScriptOutcomeDice).die2 === v
                                ? 'bg-[#0e3c6e] text-white'
                                : 'bg-[#eef3f9] text-[#0c2d52]'
                            }`}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <p className="text-center text-sm font-black text-[#1484d0] tabular">
                    المجموع القادم: {(row.nextOutcome as ScriptOutcomeDice).die1 + (row.nextOutcome as ScriptOutcomeDice).die2}
                  </p>
                </div>
              )}

              {row.gameSlug === 'gems' && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-[#546d8a] text-center">
                    اضغط على أي مربع لتحويله بين جوهرة ولغم (الألغام: {(row.nextOutcome as ScriptOutcomeGems).mines.length})
                  </p>
                  <div className="grid grid-cols-5 gap-1.5 max-w-[230px] mx-auto" dir="ltr">
                    {Array.from({ length: 25 }).map((_, idx) => {
                      const cur = row.nextOutcome as ScriptOutcomeGems;
                      const isMine = cur.mines.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            const nextMines = isMine
                              ? cur.mines.filter((m) => m !== idx)
                              : [...cur.mines, idx].sort((a, b) => a - b);
                            if (nextMines.length === 0 || nextMines.length > 20) return;
                            updateLocal('gems', {
                              nextOutcome: { ...cur, mines: nextMines, mineCount: nextMines.length },
                            });
                          }}
                          className={`aspect-square rounded-lg border flex items-center justify-center ${
                            isMine ? 'bg-[#fef2f2] border-[#ef4444]' : 'bg-[#ecfdf5] border-[#10b981]'
                          }`}
                        >
                          {isMine ? (
                            <Bomb className="w-4 h-4 text-[#dc2626]" />
                          ) : (
                            <Diamond className="w-4 h-4 text-[#059669]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {row.gameSlug === 'apple' && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#546d8a] text-center mb-1">
                    اضغط على التفاحة لتغيير حالتها في كل صف (من 1 إلى 10)
                  </p>
                  <div className="space-y-1 max-w-[240px] mx-auto" dir="ltr">
                    {[...(row.nextOutcome as ScriptOutcomeApple).badColsByRow]
                      .map((badCols, rIdx) => ({ badCols, rIdx }))
                      .reverse()
                      .map(({ badCols, rIdx }) => (
                        <div key={rIdx} className="grid grid-cols-6 gap-1 items-center">
                          <span className="text-[11px] font-bold text-center text-[#647b96] tabular">{rIdx + 1}</span>
                          {Array.from({ length: 5 }).map((_, cIdx) => {
                            const isBad = badCols.includes(cIdx);
                            return (
                              <button
                                key={cIdx}
                                type="button"
                                onClick={() => {
                                  const cur = row.nextOutcome as ScriptOutcomeApple;
                                  const nextRows = cur.badColsByRow.map((arr, i) => {
                                    if (i !== rIdx) return arr;
                                    const updated = isBad ? arr.filter((x) => x !== cIdx) : [...arr, cIdx].sort((a, b) => a - b);
                                    if (updated.length === 0 || updated.length >= 5) return arr;
                                    return updated;
                                  });
                                  updateLocal('apple', { nextOutcome: { ...cur, badColsByRow: nextRows } });
                                }}
                                className={`h-6 rounded-md border flex items-center justify-center ${
                                  isBad ? 'bg-[#fef2f2] border-[#fca5a5]' : 'bg-[#ecfdf5] border-[#4ade80]'
                                }`}
                              >
                                {!isBad && <Apple className="w-3.5 h-3.5 text-[#dc2626] fill-[#ef4444]" />}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#ebf1f7]">
                <button
                  type="button"
                  disabled={busySlug === row.gameSlug}
                  onClick={() => randomize(row.gameSlug)}
                  className="h-10 rounded-xl bg-[#eef4fb] hover:bg-[#dce8f5] text-[#0e3c6e] text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>نتيجة عشوائية جديدة</span>
                </button>
                <button
                  type="button"
                  disabled={busySlug === row.gameSlug}
                  onClick={() => saveRow(row)}
                  className="h-10 rounded-xl bg-[#31b854] hover:bg-[#28a048] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
