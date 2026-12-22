import { Bell, Menu, Plus, Search, User, LogIn } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { formatEgp } from '../utils/format';
import type { PublicUser } from '../types';

export type AppView = 'lobby' | 'wallet' | 'account' | 'support' | 'game';

interface HeaderProps {
  brandName: string;
  logoUrl: string | null;
  user: PublicUser | null;
  activeView: AppView;
  unreadCount: number;
  onNavigate: (view: AppView) => void;
  onOpenMenu: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenDeposit: () => void;
  onFocusSearch: () => void;
}

export function Header({
  brandName,
  logoUrl,
  user,
  activeView,
  unreadCount,
  onNavigate,
  onOpenMenu,
  onOpenAuth,
  onOpenDeposit,
  onFocusSearch,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#d8e3f0] shadow-[0_2px_10px_rgba(12,45,82,0.05)]">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 h-15 flex items-center justify-between gap-3">
        {/* Right Zone (Start in RTL): Menu + Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="فتح القائمة الجانبية"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[#0e3c6e] hover:bg-[#eef3f9] transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('lobby')}
            aria-label={brandName}
            className="py-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1484d0]"
          >
            <BrandLogo brandName={brandName} logoUrl={logoUrl} size="md" />
          </button>
        </div>

        {/* Center Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-7 text-sm font-bold text-[#3f5875]" aria-label="التنقل الرئيسي">
          <button
            type="button"
            onClick={() => onNavigate('lobby')}
            className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
              activeView === 'lobby'
                ? 'text-[#0e3c6e] border-[#1484d0]'
                : 'border-transparent hover:text-[#0e3c6e]'
            }`}
          >
            كل الألعاب
          </button>
          <button
            type="button"
            onClick={() => onNavigate('wallet')}
            className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
              activeView === 'wallet'
                ? 'text-[#0e3c6e] border-[#1484d0]'
                : 'border-transparent hover:text-[#0e3c6e]'
            }`}
          >
            المحفظة
          </button>
          <button
            type="button"
            onClick={() => onNavigate('account')}
            className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
              activeView === 'account'
                ? 'text-[#0e3c6e] border-[#1484d0]'
                : 'border-transparent hover:text-[#0e3c6e]'
            }`}
          >
            حسابي
          </button>
          <button
            type="button"
            onClick={() => onNavigate('support')}
            className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
              activeView === 'support'
                ? 'text-[#0e3c6e] border-[#1484d0]'
                : 'border-transparent hover:text-[#0e3c6e]'
            }`}
          >
            الدعم الفني
          </button>
        </nav>

        {/* Left Zone (End in RTL): Actions / Balance */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onFocusSearch}
            aria-label="بحث في الألعاب"
            className="hidden sm:flex w-10 h-10 rounded-xl items-center justify-center text-[#4f6985] hover:bg-[#eef3f9] transition-colors shrink-0"
          >
            <Search className="w-5 h-5" />
          </button>

          {user ? (
            <>
              <button
                type="button"
                onClick={onOpenDeposit}
                className="flex items-center gap-1.5 bg-[#31b854] hover:bg-[#28a048] text-white font-bold text-xs sm:text-sm px-3 sm:px-4 h-10 rounded-xl transition-colors whitespace-nowrap shrink-0 shadow-sm"
              >
                <Plus className="w-4 h-4 stroke-[2.6]" />
                <span>إيداع</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                aria-label="عرض الرصيد والمحفظة"
                className="flex items-center gap-1.5 bg-[#eef3f9] hover:bg-[#e1eaf4] border border-[#d0dceb] text-[#0c2d52] font-bold text-xs sm:text-sm px-3 h-10 rounded-xl transition-colors whitespace-nowrap shrink-0 tabular"
              >
                <span>{formatEgp(user.balance)}</span>
                <span className="text-[#4f6985] text-[11px]">ج.م</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('account')}
                aria-label="الإشعارات والحساب"
                className="relative w-10 h-10 rounded-xl flex items-center justify-center text-[#0e3c6e] hover:bg-[#eef3f9] transition-colors shrink-0"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e11d48] text-white text-[10px] font-bold flex items-center justify-center tabular">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('account')}
                aria-label="حسابي"
                className="hidden sm:flex w-10 h-10 rounded-xl items-center justify-center bg-[#0e3c6e] text-white hover:bg-[#144c8a] transition-colors shrink-0"
              >
                <User className="w-5 h-5" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="flex items-center gap-1.5 bg-[#eef3f9] hover:bg-[#dfeaf5] text-[#0e3c6e] font-bold text-xs sm:text-sm px-3 sm:px-4 h-10 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4 hidden sm:block" />
                <span>دخول</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="flex items-center gap-1.5 bg-[#31b854] hover:bg-[#28a048] text-white font-bold text-xs sm:text-sm px-3 sm:px-4 h-10 rounded-xl transition-colors whitespace-nowrap shrink-0 shadow-sm"
              >
                <span>تسجيل</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
