import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  CreditCard,
  ArrowLeftRight,
  Users,
  Gamepad2,
  Code2,
  Headphones,
  Palette,
  Shield,
  LogOut,
  ExternalLink,
  Menu,
  X,
} from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import { apiRequest } from '../../utils/api';
import { AdminOverview, type AdminOverviewData } from './AdminOverview';
import { AdminPaymentMethods } from './AdminPaymentMethods';
import { AdminRequests } from './AdminRequests';
import { AdminUsers } from './AdminUsers';
import { AdminGames } from './AdminGames';
import { AdminScriptEngine } from './AdminScriptEngine';
import { AdminSupport } from './AdminSupport';
import { AdminContent } from './AdminContent';
import { AdminRoles } from './AdminRoles';
import type { PlatformBrand, PublicUser } from '../../types';

interface AdminDashboardProps {
  user: PublicUser;
  brand: PlatformBrand;
  onRefreshPublic: () => void;
  onRefreshUser?: () => void;
  onOpenPlatform: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AdminDashboard({
  user,
  brand,
  onRefreshPublic,
  onRefreshUser,
  onOpenPlatform,
  onLogout,
  onNotify,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<string>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadOverview = async () => {
    try {
      const data = await apiRequest<AdminOverviewData>('/api/admin/overview');
      setOverview(data);
    } catch {
      // ignore if limited role
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const can = (perm?: string) => {
    if (!perm || user.adminRole === 'super_admin') return true;
    return (user.adminPermissions || []).includes(perm);
  };

  const navItems = [
    { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
    { id: 'payments', label: 'وسائل الدفع والإيداع', icon: CreditCard, perm: 'manage_payments' },
    {
      id: 'requests',
      label: 'طلبات الإيداع والسحب',
      icon: ArrowLeftRight,
      perm: 'manage_wallet',
      badge: (overview?.pendingDeposits ?? 0) + (overview?.pendingWithdrawals ?? 0),
    },
    { id: 'users', label: 'المستخدمون', icon: Users, perm: 'manage_users' },
    { id: 'games', label: 'الألعاب', icon: Gamepad2, perm: 'manage_games' },
    { id: 'script', label: 'إدارة SCRIPT', icon: Code2, perm: 'manage_script' },
    {
      id: 'support',
      label: 'الدعم الفني',
      icon: Headphones,
      perm: 'manage_support',
      badge: overview?.openTickets ?? 0,
    },
    { id: 'content', label: 'المحتوى والماركة', icon: Palette, perm: 'manage_content' },
    { id: 'roles', label: 'الصلاحيات والسجل', icon: Shield, perm: 'manage_admins' },
  ].filter((item) => can(item.perm));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#09213c] text-white">
      <div className="flex items-center justify-between px-4 h-16 border-b border-white/10">
        <BrandLogo brandName={brand.brandName} logoUrl={brand.logoUrl} size="md" light />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="إغلاق القائمة"
          className="lg:hidden w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-white/10">
        <p className="text-xs font-extrabold text-white truncate">{user.fullName}</p>
        <p className="text-[11px] text-[#7dd3fc] tabular" dir="ltr">{user.phone}</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                active
                  ? 'bg-[#1484d0] text-white shadow'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#ef4444] text-white text-[11px] font-black flex items-center justify-center tabular">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-2">
        <button
          type="button"
          onClick={onOpenPlatform}
          className="w-full h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center gap-2"
        >
          <ExternalLink className="w-4 h-4" />
          <span>عرض واجهة العملاء</span>
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="w-full h-10 rounded-xl bg-[#ef4444]/20 hover:bg-[#ef4444]/35 text-[#fecaca] text-xs font-bold flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#eef3f9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[100] lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 h-14 bg-[#09213c] text-white px-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="فتح قائمة التحكم"
            className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
          >
            <Menu className="w-5 h-5" />
          </button>
          <BrandLogo brandName={brand.brandName} logoUrl={brand.logoUrl} size="sm" light />
          <button
            type="button"
            onClick={onLogout}
            aria-label="خروج"
            className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {tab === 'overview' && <AdminOverview data={overview} onNavigate={setTab} />}
          {tab === 'payments' && (
            <AdminPaymentMethods
              onChanged={() => {
                loadOverview();
                onRefreshPublic();
              }}
              onNotify={onNotify}
            />
          )}
          {tab === 'requests' && (
            <AdminRequests
              onChanged={() => {
                loadOverview();
                onRefreshUser?.();
              }}
              onNotify={onNotify}
            />
          )}
          {tab === 'users' && (
            <AdminUsers
              onChanged={() => {
                loadOverview();
                onRefreshUser?.();
              }}
              onNotify={onNotify}
            />
          )}
          {tab === 'games' && (
            <AdminGames
              onChanged={() => {
                loadOverview();
                onRefreshPublic();
              }}
              onNotify={onNotify}
            />
          )}
          {tab === 'script' && (
            <AdminScriptEngine onChanged={onRefreshPublic} onNotify={onNotify} />
          )}
          {tab === 'support' && (
            <AdminSupport onChanged={loadOverview} onNotify={onNotify} />
          )}
          {tab === 'content' && (
            <AdminContent brand={brand} onChanged={onRefreshPublic} onNotify={onNotify} />
          )}
          {tab === 'roles' && <AdminRoles onNotify={onNotify} />}
        </main>
      </div>
    </div>
  );
}
