import { useEffect, useState } from 'react';
import { Loader2, Upload, Power, Save } from 'lucide-react';
import { apiRequest, fileToDataUrl } from '../../utils/api';
import type { GameItem } from '../../types';

interface AdminGamesProps {
  onChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AdminGames({ onChanged, onNotify }: AdminGamesProps) {
  const [games, setGames] = useState<GameItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<number, Partial<GameItem> & { imageDataUrl?: string }>>({});
  const [savingId, setSavingId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<GameItem[]>('/api/admin/games');
      setGames(data);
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

  const updateDraft = (id: number, patch: Partial<GameItem> & { imageDataUrl?: string }) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), ...patch } }));
  };

  const handleSave = async (g: GameItem) => {
    const patch = drafts[g.id] || {};
    setSavingId(g.id);
    try {
      await apiRequest(`/api/admin/games/${g.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: patch.name ?? g.name,
          subtitle: patch.subtitle ?? g.subtitle,
          maxMultiplierLabel: patch.maxMultiplierLabel ?? g.maxMultiplierLabel,
          sortOrder: patch.sortOrder ?? g.sortOrder,
          isActive: patch.isActive ?? g.isActive,
          isPopular: patch.isPopular ?? g.isPopular,
          isNew: patch.isNew ?? g.isNew,
          imageDataUrl: patch.imageDataUrl,
        }),
      });
      onNotify('success', `تم حفظ بيانات اللعبة ${g.name}.`);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[g.id];
        return next;
      });
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">إدارة الألعاب</h1>
        <p className="text-sm text-[#647b96] mt-0.5">تعديل أسماء الألعاب وترتيبها وصورها وتفعيلها أو إيقافها.</p>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1484d0]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {games.map((g) => {
            const d = drafts[g.id] || {};
            const activeVal = d.isActive ?? g.isActive;
            return (
              <div key={g.id} className="bg-white rounded-2xl border border-[#dce6f2] p-4 shadow-sm space-y-3">
                <div className="flex items-start gap-3">
                  <img
                    src={d.imageDataUrl || g.imageUrl}
                    alt={g.name}
                    referrerPolicy="no-referrer"
                    className="w-24 h-16 rounded-xl object-cover bg-[#0a2342] shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-2">
                    <input
                      type="text"
                      value={d.name ?? g.name}
                      onChange={(e) => updateDraft(g.id, { name: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-[#cfdbe9] text-sm font-extrabold"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={d.subtitle ?? g.subtitle}
                        onChange={(e) => updateDraft(g.id, { subtitle: e.target.value })}
                        placeholder="الاسم العربي"
                        className="h-9 px-3 rounded-lg border border-[#cfdbe9] text-xs font-semibold"
                      />
                      <input
                        type="text"
                        value={d.maxMultiplierLabel ?? g.maxMultiplierLabel}
                        onChange={(e) => updateDraft(g.id, { maxMultiplierLabel: e.target.value })}
                        placeholder="x350"
                        dir="ltr"
                        className="h-9 px-3 rounded-lg border border-[#cfdbe9] text-xs font-bold tabular text-center"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-[#35506d]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={d.isPopular ?? g.isPopular}
                      onChange={(e) => updateDraft(g.id, { isPopular: e.target.checked })}
                      className="accent-[#1484d0]"
                    />
                    الأكثر شعبية
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={d.isNew ?? g.isNew}
                      onChange={(e) => updateDraft(g.id, { isNew: e.target.checked })}
                      className="accent-[#31b854]"
                    />
                    جديدة
                  </label>
                  <label className="flex items-center gap-1.5 mr-auto">
                    <span>الترتيب:</span>
                    <input
                      type="number"
                      value={d.sortOrder ?? g.sortOrder}
                      onChange={(e) => updateDraft(g.id, { sortOrder: Number(e.target.value) })}
                      className="w-14 h-7 px-2 rounded-lg border border-[#cfdbe9] text-center tabular"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#ebf1f7]">
                  <label className="h-9 rounded-xl bg-[#eef4fb] hover:bg-[#dce8f5] text-[#0e3c6e] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>تغيير الصورة</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(f.type)) {
                          onNotify('error', 'يُسمح فقط بصور PNG أو JPG أو WEBP.');
                          return;
                        }
                        if (f.size > 5 * 1024 * 1024) {
                          onNotify('error', 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت.');
                          return;
                        }
                        updateDraft(g.id, { imageDataUrl: await fileToDataUrl(f) });
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => updateDraft(g.id, { isActive: !activeVal })}
                    className={`h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1 ${
                      activeVal ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-[#fef2f2] text-[#b91c1c]'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>{activeVal ? 'فعالة' : 'متوقفة'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingId === g.id}
                    onClick={() => handleSave(g)}
                    className="h-9 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] text-white text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>حفظ</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
