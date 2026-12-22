import { useEffect, useState } from 'react';
import { Search, Loader2, Wallet, KeyRound, Ban, CheckCircle } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { formatDateTime, formatEgp, statusLabelAr } from '../../utils/format';

interface AdminUserRow {
  id: number;
  accountNumber: string;
  phone: string;
  fullName: string;
  status: 'active' | 'disabled';
  balance: number;
  adminRole: string | null;
  createdAt: string;
}

interface AdminUsersProps {
  onChanged?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const BALANCE_PRESETS = [0, 100, 200, 500, 1000, 5000];

export function AdminUsers({ onChanged, onNotify }: AdminUsersProps) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AdminUserRow | null>(null);

  const [mode, setMode] = useState<'set' | 'add' | 'deduct'>('set');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [newPass, setNewPass] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (query = q) => {
    setLoading(true);
    try {
      const data = await apiRequest<AdminUserRow[]>(`/api/admin/users?q=${encodeURIComponent(query)}`);
      setUsers(data);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleStatus = async (u: AdminUserRow) => {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: u.status === 'active' ? 'disabled' : 'active' }),
      });
      onNotify('success', u.status === 'active' ? 'تم تعطيل الحساب.' : 'تم تفعيل الحساب.');
      await load();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const openManage = (u: AdminUserRow, initialMode: 'set' | 'add' | 'deduct' = 'set') => {
    setSelected(u);
    setMode(initialMode);
    setAmount(initialMode === 'set' ? String(u.balance) : '');
    setReason('');
    setNewPass('');
  };

  const handleAdjustBalance = async () => {
    if (!selected) return;
    const num = Number(amount);
    if (amount === '' || !Number.isFinite(num) || (mode === 'set' ? num < 0 : num <= 0)) {
      onNotify('error', mode === 'set' ? 'أدخل رصيداً صحيحاً (0 أو أكثر).' : 'أدخل مبلغاً أكبر من 0.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; balance: number }>(
        `/api/admin/users/${selected.id}/balance`,
        {
          method: 'POST',
          body: JSON.stringify({ mode, amount: num, reason }),
        }
      );
      onNotify(
        'success',
        `تم تحديث رصيد ${selected.fullName} إلى ${formatEgp(res.balance)} ج.م.`
      );
      setAmount('');
      setReason('');
      setSelected(null);
      await load();
      onChanged?.();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const previewBalance = (() => {
    if (!selected || amount === '') return null;
    const num = Number(amount);
    if (!Number.isFinite(num)) return null;
    if (mode === 'set') return Math.max(0, num);
    if (mode === 'add') return selected.balance + Math.max(0, num);
    return Math.max(0, selected.balance - Math.max(0, num));
  })();

  const handleResetPassword = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await apiRequest(`/api/admin/users/${selected.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: newPass }),
      });
      onNotify('success', 'تم إعادة تعيين كلمة المرور.');
      setNewPass('');
      setSelected(null);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">إدارة المستخدمين والأرصدة</h1>
          <p className="text-sm text-[#647b96] mt-0.5">
            أي حساب جديد يبدأ برصيد <strong className="text-[#0e3c6e]">0 ج.م</strong>، ومن هنا يمكنك تحديد رصيد أي مستخدم أو إضافته أو خصمه للعب مباشرةً.
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(q);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="w-4 h-4 text-[#7a90a8] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث بالهاتف أو الاسم..."
              className="h-10 pr-9 pl-3 rounded-xl border border-[#cfdbe9] bg-white text-sm w-56"
            />
          </div>
          <button type="submit" className="h-10 px-4 rounded-xl bg-[#0e3c6e] text-white text-xs font-bold">
            بحث
          </button>
        </form>
      </div>

      {selected && (
        <div className="bg-white rounded-2xl border-2 border-[#1484d0]/40 p-5 shadow-md space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#0c2d52]">
                {selected.fullName} · <span className="tabular" dir="ltr">{selected.phone}</span>
              </h2>
              <p className="text-xs text-[#647b96] tabular">
                الرصيد الحالي: <strong className="text-[#0e3c6e]">{formatEgp(selected.balance)} ج.م</strong>
              </p>
            </div>
            <button type="button" onClick={() => setSelected(null)} className="text-xs font-bold text-[#647b96]">
              إغلاق
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#ebf1f7]">
            <div className="space-y-2.5">
              <p className="text-xs font-extrabold text-[#0e3c6e] flex items-center gap-1.5">
                <Wallet className="w-4 h-4" /> تحديد أو تعديل الرصيد
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('set');
                    setAmount(String(selected.balance));
                  }}
                  className={`h-9 rounded-lg text-xs font-bold ${mode === 'set' ? 'bg-[#0e3c6e] text-white' : 'bg-[#eef3f9] text-[#35506d]'}`}
                >
                  تحديد الرصيد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('add');
                    setAmount('');
                  }}
                  className={`h-9 rounded-lg text-xs font-bold ${mode === 'add' ? 'bg-[#31b854] text-white' : 'bg-[#eef3f9] text-[#35506d]'}`}
                >
                  إضافة +
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('deduct');
                    setAmount('');
                  }}
                  className={`h-9 rounded-lg text-xs font-bold ${mode === 'deduct' ? 'bg-[#ef4444] text-white' : 'bg-[#eef3f9] text-[#35506d]'}`}
                >
                  خصم -
                </button>
              </div>
              <input
                type="number"
                min={mode === 'set' ? '0' : '1'}
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={mode === 'set' ? 'الرصيد الجديد (مثال: 500)' : 'المبلغ (ج.م)'}
                className="w-full h-10 px-3 rounded-xl border border-[#cfdbe9] text-sm font-black tabular focus:outline-none focus:border-[#1484d0]"
              />
              <div className="flex flex-wrap gap-1.5">
                {(mode === 'set' ? BALANCE_PRESETS : [50, 100, 200, 500, 1000]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmount(String(v))}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold tabular transition-colors ${
                      amount !== '' && Number(amount) === v
                        ? 'bg-[#1484d0] text-white'
                        : 'bg-[#eef3f9] hover:bg-[#dce8f5] text-[#0e3c6e]'
                    }`}
                  >
                    {v} ج.م
                  </button>
                ))}
              </div>
              {previewBalance !== null && (
                <p className="text-xs font-bold text-[#15803d] bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg px-3 py-1.5 tabular">
                  الرصيد الجديد بعد الحفظ: {formatEgp(previewBalance)} ج.م
                </p>
              )}
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="ملاحظة (اختياري)"
                className="w-full h-10 px-3 rounded-xl border border-[#cfdbe9] text-sm"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleAdjustBalance}
                className="w-full h-10 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{mode === 'set' ? 'حفظ الرصيد الجديد' : mode === 'add' ? 'إضافة الرصيد' : 'خصم الرصيد'}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-extrabold text-[#0e3c6e] flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" /> إعادة تعيين كلمة المرور
              </p>
              <input
                type="text"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="كلمة مرور جديدة (6 أحرف على الأقل)"
                className="w-full h-10 px-3 rounded-xl border border-[#cfdbe9] text-sm"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleResetPassword}
                className="w-full h-10 rounded-xl bg-[#1484d0] text-white text-xs font-bold"
              >
                حفظ كلمة المرور الجديدة
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1484d0]" />
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#dce6f2] shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead>
              <tr className="bg-[#f8fbff] border-b border-[#e5edf6] text-xs font-extrabold text-[#546d8a]">
                <th className="py-3 px-4">الاسم</th>
                <th className="py-3 px-4">رقم الهاتف</th>
                <th className="py-3 px-4">الرصيد</th>
                <th className="py-3 px-4">الحالة</th>
                <th className="py-3 px-4">التسجيل</th>
                <th className="py-3 px-4">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ebf1f7]">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[#f8fbff]">
                  <td className="py-3 px-4 font-extrabold text-[#0c2d52] whitespace-nowrap">
                    {u.fullName}
                    {u.adminRole === 'super_admin' && (
                      <span className="mr-1.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-[#0e3c6e] text-white">
                        رئيسي
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <span className="tabular text-[#35506d] inline-block" dir="ltr">{u.phone}</span>
                  </td>
                  <td className="py-3 px-4 tabular font-black text-[#0e3c6e]">{formatEgp(u.balance)} ج.م</td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                        u.status === 'active' ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-[#fef2f2] text-[#b91c1c]'
                      }`}
                    >
                      {statusLabelAr(u.status)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#647b96] whitespace-nowrap">{formatDateTime(u.createdAt)}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openManage(u, 'set')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0e3c6e] hover:bg-[#144c8a] text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>تحديد الرصيد</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(u)}
                        aria-label={u.status === 'active' ? 'تعطيل الحساب' : 'تفعيل الحساب'}
                        className="p-1.5 rounded-lg bg-[#f8fbff] border border-[#dce6f2] hover:bg-[#fee2e2]"
                      >
                        {u.status === 'active' ? (
                          <Ban className="w-4 h-4 text-[#b91c1c]" />
                        ) : (
                          <CheckCircle className="w-4 h-4 text-[#15803d]" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
