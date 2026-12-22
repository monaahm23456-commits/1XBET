import {
  X,
  Gamepad2,
  Star,
  Wallet,
  User,
  Headphones,
  LogOut,
  LogIn,
  UserPlus,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { formatEgp } from '../utils/format';
import type { PublicUser } from '../types';
import type { AppView } from './Header';

interface SidebarDrawerProps {
  open: boolean;
  brandName: string;
  logoUrl: string | null;
  user: PublicUser | null;
  onClose: () => void;
  onNavigate: (view: AppView, opts?: { filter?: string; walletTab?: 'deposit' | 'withdraw' | 'history' }) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onLogout: () => void;
}

export function SidebarDrawer({
  open,
  brandName,
  logoUrl,
  user,
  onClose,
  onNavigate,
  onOpenAuth,
  onLogout,
}: SidebarDrawerProps) {
  if (!open) return null;

  const go = (view: AppView, opts?: { filter?: string; walletTab?: 'deposit' | 'withdraw' | 'history' }) => {
    onNavigate(view, opts);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[90] flex">
      <div
        className="fixed inset-0 bg-[#081c33]/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-[290px] max-w-[86vw] bg-white h-full shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-4 h-16 border-b border-[#e2ebf5]">
          <BrandLogo brandName={brandName} logoUrl={logoUrl} size="md" />
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق القائمة"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#4f6985] hover:bg-[#eef3f9]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {user ? (
          <div className="mx-3 mt-3 p-3.5 rounded-2xl bg-[#0e3c6e] text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-sm truncate">{user.fullName}</p>
                <p className="text-[12px] text-white/75 tabular" dir="ltr">
                  ID: {user.accountNumber}
                </p>
              </div>
              <div className="text-left shrink-0">
                <p className="text-[11px] text-white/70">الرصيد</p>
                <p className="font-extrabold text-base tabular">
                  {formatEgp(user.balance)} <span className="text-[11px] font-semibold">ج.م</span>
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button
                type="button"
                onClick={() => go('wallet', { walletTab: 'deposit' })}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#31b854] hover:bg-[#28a048] text-white text-xs font-bold"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>إيداع</span>
              </button>
              <button
                type="button"
                onClick={() => go('wallet', { walletTab: 'withdraw' })}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>سحب</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mx-3 mt-3 p-3.5 rounded-2xl bg-[#eef3f9] flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth('login');
              }}
              className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#0e3c6e] text-white text-sm font-bold"
            >
              <LogIn className="w-4 h-4" />
              <span>تسجيل الدخول</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth('register');
              }}
              className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#31b854] text-white text-sm font-bold"
            >
              <UserPlus className="w-4 h-4" />
              <span>إنشاء حساب جديد</span>
            </button>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => go('lobby', { filter: 'all' })}
            className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-bold text-[#0c2d52] hover:bg-[#eef3f9] transition-colors"
          >
            <Gamepad2 className="w-5 h-5 text-[#1484d0]" />
            <span>جميع الألعاب</span>
          </button>
          <button
            type="button"
            onClick={() => go('lobby', { filter: 'favorites' })}
            className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-bold text-[#0c2d52] hover:bg-[#eef3f9] transition-colors"
          >
            <Star className="w-5 h-5 text-[#f59e0b]" />
            <span>المفضلة</span>
          </button>
          <button
            type="button"
            onClick={() => go('wallet', { walletTab: 'deposit' })}
            className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-bold text-[#0c2d52] hover:bg-[#eef3f9] transition-colors"
          >
            <Wallet className="w-5 h-5 text-[#31b854]" />
            <span>المحفظة والإيداع</span>
          </button>
          <button
            type="button"
            onClick={() => go('account')}
            className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-bold text-[#0c2d52] hover:bg-[#eef3f9] transition-colors"
          >
            <User className="w-5 h-5 text-[#0e3c6e]" />
            <span>حسابي</span>
          </button>
          <button
            type="button"
            onClick={() => go('support')}
            className="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-bold text-[#0c2d52] hover:bg-[#eef3f9] transition-colors"
          >
            <Headphones className="w-5 h-5 text-[#1484d0]" />
            <span>الدعم الفني</span>
          </button>
        </nav>

        {user && (
          <div className="p-3 border-t border-[#e2ebf5]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#fef2f2] hover:bg-[#fee2e2] text-[#b91c1c] text-sm font-bold transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
