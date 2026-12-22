import { useEffect, useState } from 'react';
import { Loader2, Send, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { formatDateTime, statusLabelAr } from '../../utils/format';
import type { SupportTicket } from '../../types';

interface PasswordResetRow {
  id: number;
  phone: string;
  note: string;
  status: string;
  created_at: string;
}

interface AdminSupportProps {
  onChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AdminSupport({ onChanged, onNotify }: AdminSupportProps) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [resets, setResets] = useState<PasswordResetRow[]>([]);
  const [replies, setReplies] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [t, r] = await Promise.all([
        apiRequest<SupportTicket[]>('/api/admin/support'),
        apiRequest<PasswordResetRow[]>('/api/admin/password-resets'),
      ]);
      setTickets(t);
      setResets(r);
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

  const handleReply = async (id: number, status: 'answered' | 'closed') => {
    try {
      await apiRequest(`/api/admin/support/${id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ reply: replies[id] || '', status }),
      });
      onNotify('success', status === 'closed' ? 'تم إغلاق التذكرة.' : 'تم إرسال الرد.');
      setReplies((prev) => ({ ...prev, [id]: '' }));
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const resolveReset = async (id: number) => {
    try {
      await apiRequest(`/api/admin/password-resets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'resolved' }),
      });
      onNotify('success', 'تم تحديث طلب الاستعادة.');
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">الدعم الفني</h1>
        <p className="text-sm text-[#647b96] mt-0.5">الرد على تذاكر العملاء ومراجعة طلبات استعادة كلمة المرور.</p>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1484d0]" />
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-3">
            <h2 className="text-base font-extrabold text-[#0c2d52]">تذاكر الدعم</h2>
            {tickets.length === 0 ? (
              <p className="text-sm text-[#647b96]">لا توجد تذاكر دعم.</p>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="p-4 rounded-xl border border-[#dce6f2] bg-[#f8fbff] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-[#0c2d52]">{t.subject}</p>
                      <p className="text-xs text-[#647b96]">
                        {t.userName} ({t.userPhone}) · {formatDateTime(t.createdAt)}
                      </p>
                    </div>
                    <span className="text-xs font-extrabold text-[#1484d0]">{statusLabelAr(t.status)}</span>
                  </div>
                  <p className="text-xs text-[#35506d] leading-relaxed">{t.message}</p>
                  {t.adminReply && (
                    <div className="p-2.5 rounded-lg bg-[#ecfdf5] text-[#065f46] text-xs font-semibold">
                      الرد السابق: {t.adminReply}
                    </div>
                  )}
                  {t.status !== 'closed' && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={replies[t.id] || ''}
                        onChange={(e) => setReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                        placeholder="اكتب الرد..."
                        className="flex-1 h-9 px-3 rounded-lg border border-[#cfdbe9] bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleReply(t.id, 'answered')}
                        className="px-3.5 h-9 rounded-lg bg-[#0e3c6e] text-white text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>رد</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReply(t.id, 'closed')}
                        className="px-3.5 h-9 rounded-lg bg-[#eef3f9] text-[#35506d] text-xs font-bold"
                      >
                        إغلاق
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-3">
            <h2 className="text-base font-extrabold text-[#0c2d52]">طلبات استعادة كلمة المرور</h2>
            {resets.length === 0 ? (
              <p className="text-sm text-[#647b96]">لا توجد طلبات استعادة.</p>
            ) : (
              resets.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#f8fbff] border border-[#e5edf6]">
                  <div>
                    <p className="text-sm font-extrabold text-[#0c2d52] tabular" dir="ltr">{r.phone}</p>
                    <p className="text-xs text-[#647b96]">{r.note || 'بدون ملاحظة'} · {formatDateTime(r.created_at)}</p>
                  </div>
                  {r.status === 'pending' ? (
                    <button
                      type="button"
                      onClick={() => resolveReset(r.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#31b854] text-white text-xs font-bold flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>تمت المراجعة</span>
                    </button>
                  ) : (
                    <span className="text-xs font-bold text-[#047857]">مكتمل</span>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
