import { Gamepad2, Star, Wallet, User } from 'lucide-react';
import type { AppView } from './Header';

interface BottomNavProps {
  activeView: AppView;
  activeFilter: string;
  onSelect: (view: AppView, filter?: string) => void;
}

export function BottomNav({ activeView, activeFilter, onSelect }: BottomNavProps) {
  const isFav = activeView === 'lobby' && activeFilter === 'favorites';
  const isAll = activeView === 'lobby' && activeFilter !== 'favorites';

  return (
    <nav
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#d8e3f0] shadow-[0_-2px_10px_rgba(12,45,82,0.06)]"
      aria-label="التنقل السفلي"
    >
      <div className="grid grid-cols-4 h-16">
        <button
          type="button"
          onClick={() => onSelect('lobby', 'all')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
            isAll ? 'text-[#1484d0]' : 'text-[#6c829b]'
          }`}
        >
          <Gamepad2 className="w-5 h-5" />
          <span>كل الألعاب</span>
        </button>

        <button
          type="button"
          onClick={() => onSelect('lobby', 'favorites')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
            isFav ? 'text-[#1484d0]' : 'text-[#6c829b]'
          }`}
        >
          <Star className="w-5 h-5" />
          <span>المفضلة</span>
        </button>

        <button
          type="button"
          onClick={() => onSelect('wallet')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
            activeView === 'wallet' ? 'text-[#1484d0]' : 'text-[#6c829b]'
          }`}
        >
          <Wallet className="w-5 h-5" />
          <span>المحفظة</span>
        </button>

        <button
          type="button"
          onClick={() => onSelect('account')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
            activeView === 'account' || activeView === 'support' ? 'text-[#1484d0]' : 'text-[#6c829b]'
          }`}
        >
          <User className="w-5 h-5" />
          <span>حسابي</span>
        </button>
      </div>
    </nav>
  );
}
