import { useEffect, useState } from 'react';
import {
  Check,
  X,
  Copy,
  Image as ImageIcon,
  Loader2,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { copyText, formatDateTime, formatEgp, statusLabelAr } from '../../utils/format';
import type { DepositRequest, WithdrawalRequest } from '../../types';

interface AdminRequestsProps {
  onChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AdminRequests({ onChanged, onNotify }: AdminRequestsProps) {
  const [subTab, setSubTab] = useState<'deposits' | 'withdrawals'>('deposits');
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [d, w] = await Promise.all([
        apiRequest<DepositRequest[]>('/api/admin/deposits'),
        apiRequest<WithdrawalRequest[]>('/api/admin/withdrawals'),
      ]);
      setDeposits(d);
      setWithdrawals(w);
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

  const handleCopy = async (val: string) => {
    if (await copyText(val)) onNotify('success', `تم نسخ: ${val}`);
  };

  const reviewDeposit = async (id: number, decision: 'approved' | 'rejected') => {
    const key = `dep-${id}`;
    setBusyKey(key);
    try {
      await apiRequest(`/api/admin/deposits/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, adminNote: notes[key] || '' }),
      });
      onNotify('success', decision === 'approved' ? 'تم قبول الإيداع وإضافة الرصيد.' : 'تم رفض طلب الإيداع.');
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusyKey('');
    }
  };

  const reviewWithdrawal = async (id: number, decision: 'approved' | 'rejected') => {
    const key = `wd-${id}`;
    setBusyKey(key);
    try {
      await apiRequest(`/api/admin/withdrawals/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, adminNote: notes[key] || '' }),
      });
      onNotify('success', decision === 'approved' ? 'تم تأكيد السحب.' : 'تم رفض السحب واسترداد المبلغ للعميل.');
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusyKey('');
    }
  };

  const pendingDepCount = deposits.filter((d) => d.status === 'pending').length;
  const pendingWdCount = withdrawals.filter((w) => w.status === 'pending').length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">طلبات الإيداع والسحب</h1>
        <p className="text-sm text-[#647b96] mt-0.5">
          بطاقات واضحة لمراجعة الإيصالات والأرقام وقبول أو رفض الطلبات بضغطة زر.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 p-1 bg-white border border-[#dce6f2] rounded-2xl max-w-md shadow-sm">
        <button
          type="button"
          onClick={() => setSubTab('deposits')}
          className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-colors ${
            subTab === 'deposits' ? 'bg-[#0e3c6e] text-white' : 'text-[#4f6985]'
          }`}
        >
          <ArrowDownLeft className="w-4 h-4" />
          <span>الإيداعات ({pendingDepCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('withdrawals')}
          className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-colors ${
            subTab === 'withdrawals' ? 'bg-[#0e3c6e] text-white' : 'text-[#4f6985]'
          }`}
        >
          <ArrowUpRight className="w-4 h-4" />
          <span>السحوبات ({pendingWdCount})</span>
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1484d0]" />
        </div>
      ) : subTab === 'deposits' ? (
        deposits.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#dce6f2] p-8 text-center text-sm font-bold text-[#647b96]">
            لا توجد طلبات إيداع حالياً.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {deposits.map((d) => {
              const key = `dep-${d.id}`;
              return (
                <div key={d.id} className="bg-white rounded-2xl border border-[#dce6f2] p-4 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-black text-[#0c2d52] tabular">
                        #{d.id} · {formatEgp(d.amount)} ج.م
                      </p>
                      <p className="text-xs font-bold text-[#1484d0]">{d.paymentMethodName}</p>
                    </div>
                    <span
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-lg ${
                        d.status === 'approved'
                          ? 'bg-[#ecfdf5] text-[#047857]'
                          : d.status === 'rejected'
                          ? 'bg-[#fef2f2] text-[#b91c1c]'
                          : 'bg-[#fef9c3] text-[#854d0e]'
                      }`}
                    >
                      {statusLabelAr(d.status)}
                    </span>
                  </div>

                  <div className="bg-[#f8fbff] rounded-xl p-3 text-xs space-y-1.5 border border-[#e5edf6]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#647b96]">العميل:</span>
                      <span className="font-bold text-[#0c2d52]">{d.userName} ({d.userPhone})</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#647b96]">الرقم المحوّل منه:</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(d.senderPhone)}
                        className="inline-flex items-center gap-1 font-extrabold text-[#0e3c6e] tabular"
                        dir="ltr"
                      >
                        {d.senderPhone} <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#647b96]">الرقم المحوّل إليه:</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(d.destinationNumber)}
                        className="inline-flex items-center gap-1 font-extrabold text-[#1484d0] tabular"
                        dir="ltr"
                      >
                        {d.destinationNumber} <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#647b96]">التاريخ:</span>
                      <span className="font-semibold text-[#546d8a]">{formatDateTime(d.createdAt)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPreviewUrl(`/api/wallet/receipt/${d.receiptPath}`)}
                    className="w-full h-10 rounded-xl bg-[#eef4fb] hover:bg-[#dce8f5] text-[#0e3c6e] text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>معاينة صورة التحويل</span>
                  </button>

                  {d.status === 'pending' ? (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        value={notes[key] || ''}
                        onChange={(e) => setNotes((prev) => ({ ...prev, [key]: e.target.value }))}
                        placeholder="ملاحظة اختيارية للعميل..."
                        className="w-full h-9 px-3 rounded-lg border border-[#cfdbe9] text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={busyKey === key}
                          onClick={() => reviewDeposit(d.id, 'approved')}
                          className="h-10 rounded-xl bg-[#31b854] hover:bg-[#28a048] text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          <span>قبول وإضافة الرصيد</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === key}
                          onClick={() => reviewDeposit(d.id, 'rejected')}
                          className="h-10 rounded-xl bg-[#ef4444] hover:bg-[#dc2626] text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                        >
                          <X className="w-4 h-4" />
                          <span>رفض</span>
                        </button>
                      </div>
                    </div>
                  ) : d.adminNote ? (
                    <p className="text-xs text-[#546d8a]">ملاحظة الإدارة: {d.adminNote}</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        )
      ) : withdrawals.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-8 text-center text-sm font-bold text-[#647b96]">
          لا توجد طلبات سحب حالياً.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {withdrawals.map((w) => {
            const key = `wd-${w.id}`;
            return (
              <div key={w.id} className="bg-white rounded-2xl border border-[#dce6f2] p-4 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-black text-[#0c2d52] tabular">
                      #{w.id} · {formatEgp(w.amount)} ج.م
                    </p>
                    <p className="text-xs font-bold text-[#1484d0]">{w.methodName}</p>
                  </div>
                  <span
                    className={`text-xs font-extrabold px-2.5 py-1 rounded-lg ${
                      w.status === 'approved'
                        ? 'bg-[#ecfdf5] text-[#047857]'
                        : w.status === 'rejected'
                        ? 'bg-[#fef2f2] text-[#b91c1c]'
                        : 'bg-[#fef9c3] text-[#854d0e]'
                    }`}
                  >
                    {statusLabelAr(w.status)}
                  </span>
                </div>

                <div className="bg-[#f8fbff] rounded-xl p-3 text-xs space-y-1.5 border border-[#e5edf6]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#647b96]">العميل:</span>
                    <span className="font-bold text-[#0c2d52]">{w.userName} ({w.userPhone})</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#647b96]">الرقم المستلم:</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(w.destinationPhone)}
                      className="inline-flex items-center gap-1 font-extrabold text-[#0e3c6e] tabular"
                      dir="ltr"
                    >
                      {w.destinationPhone} <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#647b96]">التاريخ:</span>
                    <span className="font-semibold text-[#546d8a]">{formatDateTime(w.createdAt)}</span>
                  </div>
                </div>

                {w.status === 'pending' && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={notes[key] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [key]: e.target.value }))}
                      placeholder="ملاحظة اختيارية..."
                      className="w-full h-9 px-3 rounded-lg border border-[#cfdbe9] text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busyKey === key}
                        onClick={() => reviewWithdrawal(w.id, 'approved')}
                        className="h-10 rounded-xl bg-[#31b854] hover:bg-[#28a048] text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                      >
                        <Check className="w-4 h-4" />
                        <span>تم التحويل</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === key}
                        onClick={() => reviewWithdrawal(w.id, 'rejected')}
                        className="h-10 rounded-xl bg-[#ef4444] hover:bg-[#dc2626] text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                      >
                        <X className="w-4 h-4" />
                        <span>رفض وإرجاع الرصيد</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Enlarged Receipt Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/80" onClick={() => setPreviewUrl(null)}>
          <div className="relative max-w-2xl w-full bg-white rounded-2xl p-3" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              aria-label="إغلاق المعاينة"
              className="absolute top-3 left-3 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
            <img src={previewUrl} alt="صورة إيصال التحويل" className="max-h-[80vh] mx-auto rounded-xl object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
