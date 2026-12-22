import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Copy,
  Check,
  User,
  Lock,
  Bell,
  Gamepad2,
  Headphones,
  LogOut,
  Loader2,
  Upload,
} from 'lucide-react';
import { apiRequest, fileToDataUrl } from '../utils/api';
import { copyText, formatDateTime, formatEgp, statusLabelAr } from '../utils/format';
import type { GameRoundRecord, NotificationItem, PublicUser, SupportTicket } from '../types';

interface AccountViewProps {
  user: PublicUser;
  initialSection?: 'profile' | 'rounds' | 'notifications' | 'support';
  onBack: () => void;
  onUserUpdated: (user: PublicUser) => void;
  onNotificationsChanged: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AccountView({
  user,
  initialSection = 'profile',
  onBack,
  onUserUpdated,
  onNotificationsChanged,
  onLogout,
  onNotify,
}: AccountViewProps) {
  const [section, setSection] = useState<'profile' | 'rounds' | 'notifications' | 'support'>(initialSection);
  const [fullName, setFullName] = useState(user.fullName);
  const [avatarDataUrl, setAvatarDataUrl] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [copied, setCopied] = useState(false);

  // Change password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  // Data tabs
  const [rounds, setRounds] = useState<GameRoundRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sendingTicket, setSendingTicket] = useState(false);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setFullName(user.fullName);
  }, [user.fullName]);

  const loadSectionData = async () => {
    try {
      const [r, n, t] = await Promise.all([
        apiRequest<GameRoundRecord[]>('/api/account/rounds'),
        apiRequest<NotificationItem[]>('/api/notifications'),
        apiRequest<SupportTicket[]>('/api/support'),
      ]);
      setRounds(r);
      setNotifications(n);
      setTickets(t);
    } catch {
      // ignore background error
    }
  };

  useEffect(() => {
    loadSectionData();
  }, []);

  const handleCopyId = async () => {
    if (await copyText(user.accountNumber)) {
      setCopied(true);
      onNotify('success', 'تم نسخ رقم الحساب.');
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleAvatarFile = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setAvatarDataUrl(dataUrl);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: PublicUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName, avatarDataUrl: avatarDataUrl || undefined }),
      });
      onUserUpdated(res.user);
      setAvatarDataUrl('');
      onNotify('success', 'تم حفظ بيانات الحساب.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      onNotify('success', res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSavingPass(false);
    }
  };

  const handleMarkRead = async (id: number) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      onNotificationsChanged();
    } catch {
      // ignore
    }
  };

  const handleSendTicket = async (e: FormEvent) => {
    e.preventDefault();
    setSendingTicket(true);
    try {
      await apiRequest('/api/support', {
        method: 'POST',
        body: JSON.stringify({ subject, message }),
      });
      onNotify('success', 'تم إرسال رسالتك إلى فريق الدعم.');
      setSubject('');
      setMessage('');
      await loadSectionData();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSendingTicket(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-5 py-4 sm:py-6 pb-24 lg:pb-12">
      <div className="bg-white rounded-2xl border border-[#dce6f2] p-4 sm:p-5 shadow-sm mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="w-9 h-9 rounded-xl bg-[#eef3f9] hover:bg-[#e1eaf4] flex items-center justify-center text-[#0e3c6e]"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <div className="w-12 h-12 rounded-2xl bg-[#0e3c6e] text-white overflow-hidden flex items-center justify-center shrink-0">
              {avatarDataUrl || user.avatarUrl ? (
                <img
                  src={avatarDataUrl || user.avatarUrl || ''}
                  alt={user.fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-6 h-6" />
              )}
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-[#0c2d52]">{user.fullName}</h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#647b96] tabular">
                <span dir="ltr">{user.phone}</span>
                <span>·</span>
                <button type="button" onClick={handleCopyId} className="inline-flex items-center gap-1 text-[#1484d0] font-bold">
                  <span dir="ltr">ID: {user.accountNumber}</span>
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#fef2f2] hover:bg-[#fee2e2] text-[#b91c1c] text-xs font-bold"
          >
            <LogOut className="w-4 h-4" />
            <span>خروج</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 p-1 bg-[#eef3f9] rounded-xl">
          {[
            { id: 'profile', label: 'البيانات والأمان', icon: User },
            { id: 'rounds', label: 'سجل الجولات', icon: Gamepad2 },
            { id: 'notifications', label: 'الإشعارات', icon: Bell },
            { id: 'support', label: 'الدعم الفني', icon: Headphones },
          ].map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id as typeof section)}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg text-xs font-bold transition-colors ${
                  active ? 'bg-white text-[#0e3c6e] shadow-sm' : 'text-[#5b728e]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {section === 'profile' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-4"
          >
            <h2 className="text-base font-extrabold text-[#0c2d52]">تعديل الملف الشخصي</h2>
            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="acc-name">
                الاسم الكامل
              </label>
              <input
                id="acc-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-bold focus:outline-none focus:border-[#1484d0]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1.5">الصورة الشخصية</label>
              <label className="flex items-center gap-2 justify-center h-11 px-4 rounded-xl border border-dashed border-[#b9cde3] bg-[#f8fbff] text-xs font-bold text-[#0e3c6e] cursor-pointer hover:border-[#1484d0]">
                <Upload className="w-4 h-4" />
                <span>{avatarDataUrl ? 'تم اختيار صورة جديدة' : 'رفع صورة جديدة'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => handleAvatarFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div className="text-xs text-[#647b96] bg-[#f4f8fc] p-3 rounded-xl flex justify-between tabular">
              <span>الرصيد الحالي:</span>
              <span className="font-extrabold text-[#0e3c6e]">{formatEgp(user.balance)} ج.م</span>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full h-11 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>حفظ التعديلات</span>
            </button>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0e3c6e]" />
              <h2 className="text-base font-extrabold text-[#0c2d52]">تغيير كلمة المرور</h2>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="cur-pass">
                كلمة المرور الحالية
              </label>
              <input
                id="cur-pass"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm focus:outline-none focus:border-[#1484d0]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="new-pass">
                كلمة المرور الجديدة
              </label>
              <input
                id="new-pass"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm focus:outline-none focus:border-[#1484d0]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="cfm-pass">
                تأكيد كلمة المرور الجديدة
              </label>
              <input
                id="cfm-pass"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm focus:outline-none focus:border-[#1484d0]"
              />
            </div>

            <button
              type="submit"
              disabled={savingPass}
              className="w-full h-11 rounded-xl bg-[#31b854] hover:bg-[#28a048] text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              {savingPass && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>تحديث كلمة المرور</span>
            </button>
          </form>
        </div>
      )}

      {section === 'rounds' && (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm">
          <h2 className="text-base font-extrabold text-[#0c2d52] mb-3">سجل الجولات</h2>
          {rounds.length === 0 ? (
            <p className="text-sm text-[#647b96]">لا توجد جولات مسجلة بعد.</p>
          ) : (
            <div className="divide-y divide-[#ebf1f7]">
              {rounds.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-extrabold text-[#0c2d52]">
                      {r.gameName} · <span className="text-xs text-[#647b96] font-semibold">{r.summary}</span>
                    </p>
                    <p className="text-[11px] text-[#647b96] tabular">
                      رهان: {formatEgp(r.betAmount)} ج.م · {formatDateTime(r.createdAt)}
                    </p>
                  </div>
                  <div className="text-left tabular">
                    <span
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-lg ${
                        r.payoutAmount > 0 ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-[#fef2f2] text-[#b91c1c]'
                      }`}
                    >
                      {r.payoutAmount > 0 ? `+${formatEgp(r.payoutAmount)} ج.م` : statusLabelAr(r.outcome)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'notifications' && (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm">
          <h2 className="text-base font-extrabold text-[#0c2d52] mb-3">الإشعارات</h2>
          {notifications.length === 0 ? (
            <p className="text-sm text-[#647b96]">لا توجد إشعارات جديدة.</p>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3.5 rounded-xl border ${
                    n.isRead ? 'bg-[#f8fbff] border-[#e5edf6]' : 'bg-[#eff6ff] border-[#bfdbfe]'
                  } flex items-start justify-between gap-3`}
                >
                  <div>
                    <p className="text-sm font-extrabold text-[#0c2d52]">{n.title}</p>
                    <p className="text-xs text-[#3f5875] mt-0.5">{n.body}</p>
                    <p className="text-[11px] text-[#6d849f] mt-1">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {!n.isRead && n.userId !== null && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="text-xs font-bold text-[#1484d0] whitespace-nowrap shrink-0"
                    >
                      تحديد كمقروء
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'support' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSendTicket}
            className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-3.5"
          >
            <h2 className="text-base font-extrabold text-[#0c2d52]">إرسال تذكرة دعم جديدة</h2>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="عنوان الرسالة (مثال: استفسار عن إيداع)"
              className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-semibold focus:outline-none focus:border-[#1484d0]"
            />
            <textarea
              required
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="اكتب تفاصيل رسالتك بوضوح..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm focus:outline-none focus:border-[#1484d0]"
            />
            <button
              type="submit"
              disabled={sendingTicket}
              className="px-6 h-11 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] text-white text-sm font-bold flex items-center gap-2"
            >
              {sendingTicket && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>إرسال للدعم</span>
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm">
            <h2 className="text-base font-extrabold text-[#0c2d52] mb-3">تذاكر الدعم السابقة</h2>
            {tickets.length === 0 ? (
              <p className="text-sm text-[#647b96]">لا توجد تذاكر مرسلة.</p>
            ) : (
              <div className="space-y-3">
                {tickets.map((t) => (
                  <div key={t.id} className="p-4 rounded-xl border border-[#dce6f2] bg-[#f8fbff]">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <p className="text-sm font-extrabold text-[#0c2d52]">{t.subject}</p>
                      <span className="text-xs font-bold text-[#1484d0]">{statusLabelAr(t.status)}</span>
                    </div>
                    <p className="text-xs text-[#3f5875]">{t.message}</p>
                    {t.adminReply && (
                      <div className="mt-2.5 p-3 rounded-lg bg-[#ecfdf5] border border-[#a7f3d0] text-xs font-semibold text-[#065f46]">
                        الرد: {t.adminReply}
                      </div>
                    )}
                    <p className="text-[11px] text-[#7a90a8] mt-2">{formatDateTime(t.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
