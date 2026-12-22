import { useState, type FormEvent } from 'react';
import { X, Phone, Lock, User, Eye, EyeOff, Loader2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { apiRequest } from '../utils/api';
import type { PublicUser } from '../types';

interface AuthModalProps {
  open: boolean;
  mode: 'login' | 'register' | 'forgot';
  brandName: string;
  logoUrl: string | null;
  onClose: () => void;
  onSwitchMode: (mode: 'login' | 'register' | 'forgot') => void;
  onSuccess: (user: PublicUser) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AuthModal({
  open,
  mode,
  brandName,
  logoUrl,
  onClose,
  onSwitchMode,
  onSuccess,
  onNotify,
}: AuthModalProps) {
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [note, setNote] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const resetMessages = () => setError('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ user: PublicUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ phone, password }),
        });
        onNotify('success', `أهلاً بك، ${res.user.fullName}`);
        onSuccess(res.user);
        onClose();
        setPassword('');
      } else if (mode === 'register') {
        const res = await apiRequest<{ user: PublicUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ fullName, phone, password, confirmPassword }),
        });
        onNotify('success', 'تم إنشاء حسابك بنجاح.');
        onSuccess(res.user);
        onClose();
        setPassword('');
        setConfirmPassword('');
      } else {
        const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/forgot', {
          method: 'POST',
          body: JSON.stringify({ phone, note }),
        });
        onNotify('success', res.message);
        setNote('');
        onSwitchMode('login');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-[#081c33]/60" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="relative z-10 w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#d8e3f0] overflow-hidden animate-slide-up"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#e5edf6] bg-[#f8fbff]">
          <BrandLogo brandName={brandName} logoUrl={logoUrl} size="sm" />
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#5c738f] hover:bg-[#e8f0f9]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#eef3f9] rounded-xl mb-5">
            <button
              type="button"
              onClick={() => {
                resetMessages();
                onSwitchMode('login');
              }}
              className={`py-2.5 text-sm font-bold rounded-lg transition-colors ${
                mode === 'login' ? 'bg-white text-[#0e3c6e] shadow-sm' : 'text-[#5b728e] hover:text-[#0e3c6e]'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                onSwitchMode('register');
              }}
              className={`py-2.5 text-sm font-bold rounded-lg transition-colors ${
                mode === 'register' ? 'bg-white text-[#0e3c6e] shadow-sm' : 'text-[#5b728e] hover:text-[#0e3c6e]'
              }`}
            >
              إنشاء حساب
            </button>
          </div>

          <h2 id="auth-modal-title" className="text-lg font-extrabold text-[#0c2d52] mb-1">
            {mode === 'login'
              ? 'تسجيل الدخول برقم الهاتف'
              : mode === 'register'
              ? 'فتح حساب جديد'
              : 'استعادة كلمة المرور'}
          </h2>
          <p className="text-xs text-[#647b96] mb-4">
            {mode === 'forgot'
              ? 'أدخل رقم هاتفك المسجل لإرسال طلب استعادة كلمة المرور.'
              : 'أدخل بيانات حسابك للمتابعة بأمان.'}
          </p>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-xs font-bold">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="auth-name">
                  الاسم الكامل
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#7a90a8] absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="أدخل اسمك"
                    className="w-full h-11 pr-10 pl-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-medium focus:outline-none focus:border-[#1484d0] focus:bg-white"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="auth-phone">
                رقم الهاتف
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#7a90a8] absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-phone"
                  type="tel"
                  required
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full h-11 pr-10 pl-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-semibold text-right tabular focus:outline-none focus:border-[#1484d0] focus:bg-white"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="auth-password">
                  كلمة المرور
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7a90a8] absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type={showPass ? 'text' : 'password'}
                    required
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full h-11 pr-10 pl-10 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-medium text-right focus:outline-none focus:border-[#1484d0] focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7a90a8] hover:text-[#0e3c6e]"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="auth-confirm">
                  تأكيد كلمة المرور
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7a90a8] absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-confirm"
                    type={showPass ? 'text' : 'password'}
                    required
                    dir="ltr"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور"
                    className="w-full h-11 pr-10 pl-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-medium text-right focus:outline-none focus:border-[#1484d0] focus:bg-white"
                  />
                </div>
              </div>
            )}

            {mode === 'forgot' && (
              <div>
                <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="auth-note">
                  ملاحظة إضافية (اختياري)
                </label>
                <textarea
                  id="auth-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="أدخل الاسم أو آخر عملية للتأكيد"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm focus:outline-none focus:border-[#1484d0] focus:bg-white"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors mt-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {mode === 'login'
                  ? 'دخول'
                  : mode === 'register'
                  ? 'إنشاء الحساب'
                  : 'إرسال طلب الاستعادة'}
              </span>
            </button>
          </form>

          <div className="mt-4 text-center">
            {mode === 'login' ? (
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  onSwitchMode('forgot');
                }}
                className="text-xs font-bold text-[#1484d0] hover:underline"
              >
                نسيت كلمة المرور؟
              </button>
            ) : mode === 'forgot' ? (
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  onSwitchMode('login');
                }}
                className="text-xs font-bold text-[#1484d0] hover:underline"
              >
                العودة لتسجيل الدخول
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
