import { useEffect, useRef, useState } from 'react';
import { apiRequest } from './utils/api';
import { Header, type AppView } from './components/Header';
import { SidebarDrawer } from './components/SidebarDrawer';
import { BottomNav } from './components/BottomNav';
import { AuthModal } from './components/AuthModal';
import { ToastStack, type ToastItem } from './components/Toast';
import { LobbyView } from './components/LobbyView';
import { WalletView } from './components/WalletView';
import { AccountView } from './components/AccountView';
import { CrashGame } from './components/games/CrashGame';
import { GemsMinesGame } from './components/games/GemsMinesGame';
import { DiceGame } from './components/games/DiceGame';
import { AppleFortuneGame } from './components/games/AppleFortuneGame';
import { AdminDashboard } from './components/admin/AdminDashboard';
import type { GameItem, NotificationItem, PlatformBrand, PublicUser } from './types';

export default function App() {
  const [brand, setBrand] = useState<PlatformBrand>({
    brandName: 'JOBET',
    logoUrl: null,
    supportNote: '',
    minDeposit: 200,
    minWithdraw: 100,
    announcements: [],
  });
  const [games, setGames] = useState<GameItem[]>([]);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Navigation
  const [view, setView] = useState<AppView>('lobby');
  const [activeGameSlug, setActiveGameSlug] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [walletTab, setWalletTab] = useState<'deposit' | 'withdraw' | 'history'>('deposit');
  const [accountSection, setAccountSection] = useState<'profile' | 'rounds' | 'notifications' | 'support'>('profile');
  const [adminPreviewClient, setAdminPreviewClient] = useState(false);
  const [pendingNav, setPendingNav] = useState<{
    view: AppView;
    opts?: { filter?: string; walletTab?: 'deposit' | 'withdraw' | 'history' };
  } | null>(null);

  // Overlays
  const [menuOpen, setMenuOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastIdRef = useRef(1);

  const notify = (type: 'success' | 'error' | 'info', message: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  };

  const loadPublic = async () => {
    try {
      const [cfg, gms] = await Promise.all([
        apiRequest<PlatformBrand>('/api/public/config'),
        apiRequest<GameItem[]>('/api/public/games'),
      ]);
      setBrand(cfg);
      setGames(gms);
      document.title = `${cfg.brandName} — منصة الألعاب الإلكترونية`;
    } catch {
      // ignore initial transient error
    }
  };

  const loadMe = async () => {
    try {
      const res = await apiRequest<{ user: PublicUser | null }>('/api/auth/me');
      setUser(res.user);
      if (res.user) {
        const [favs, notifs] = await Promise.all([
          apiRequest<string[]>('/api/favorites').catch(() => []),
          apiRequest<NotificationItem[]>('/api/notifications').catch(() => []),
        ]);
        setFavorites(favs);
        setUnreadCount(notifs.filter((n) => !n.isRead && n.userId !== null).length);
      } else {
        setFavorites([]);
        setUnreadCount(0);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthLoaded(true);
    }
  };

  useEffect(() => {
    loadPublic();
    loadMe();
  }, []);

  const refreshNotificationsCount = async () => {
    if (!user) return;
    try {
      const notifs = await apiRequest<NotificationItem[]>('/api/notifications');
      setUnreadCount(notifs.filter((n) => !n.isRead && n.userId !== null).length);
    } catch {
      // ignore
    }
  };

  const handleOpenAuth = (mode: 'login' | 'register' | 'forgot') => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  const handleAuthSuccess = (loggedUser: PublicUser) => {
    setUser(loggedUser);
    setAdminPreviewClient(false);
    const next = pendingNav;
    setPendingNav(null);
    if (!loggedUser.isAdmin && next) {
      if (next.view === 'support') {
        setAccountSection('support');
        setView('account');
        setActiveGameSlug(null);
      } else {
        if (next.view === 'account') setAccountSection('profile');
        if (next.opts?.filter) setActiveFilter(next.opts.filter);
        if (next.opts?.walletTab) setWalletTab(next.opts.walletTab);
        setView(next.view);
        if (next.view !== 'game') setActiveGameSlug(null);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    loadMe();
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    setFavorites([]);
    setUnreadCount(0);
    setAdminPreviewClient(false);
    setView('lobby');
    setActiveGameSlug(null);
    notify('info', 'تم تسجيل الخروج.');
  };

  const handleNavigate = (
    nextView: AppView,
    opts?: { filter?: string; walletTab?: 'deposit' | 'withdraw' | 'history' }
  ) => {
    if ((nextView === 'wallet' || nextView === 'account' || nextView === 'support') && !user) {
      setPendingNav({ view: nextView, opts });
      handleOpenAuth('login');
      return;
    }
    if (nextView === 'support') {
      setAccountSection('support');
      setView('account');
      setActiveGameSlug(null);
      return;
    }
    if (nextView === 'account') {
      setAccountSection('profile');
    }
    if (opts?.filter) setActiveFilter(opts.filter);
    if (opts?.walletTab) setWalletTab(opts.walletTab);
    setView(nextView);
    if (nextView !== 'game') setActiveGameSlug(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenGame = (slug: string) => {
    setActiveGameSlug(slug);
    setView('game');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleFavorite = async (slug: string) => {
    if (!user) {
      handleOpenAuth('login');
      return;
    }
    try {
      const res = await apiRequest<{ favorited: boolean }>(`/api/favorites/${slug}`, { method: 'POST' });
      setFavorites((prev) =>
        res.favorited ? [...new Set([...prev, slug])] : prev.filter((x) => x !== slug)
      );
    } catch (err) {
      notify('error', (err as Error).message);
    }
  };

  const handleFocusSearch = () => {
    setView('lobby');
    setActiveGameSlug(null);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
  };

  const currentGameItem = games.find((g) => g.slug === activeGameSlug);

  // If authenticated Admin enters via normal Login, route directly to Admin Dashboard
  if (authLoaded && user?.isAdmin && !adminPreviewClient) {
    return (
      <>
        <AdminDashboard
          user={user}
          brand={brand}
          onRefreshPublic={loadPublic}
          onRefreshUser={loadMe}
          onOpenPlatform={() => {
            setAdminPreviewClient(true);
            loadMe();
          }}
          onLogout={handleLogout}
          onNotify={notify}
        />
        <ToastStack items={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#eef3f9] text-[#0c2d52]">
      {user?.isAdmin && adminPreviewClient && (
        <button
          type="button"
          onClick={() => setAdminPreviewClient(false)}
          className="fixed bottom-19 lg:bottom-5 left-3 lg:left-4 z-[90] px-3 sm:px-4 h-8 sm:h-10 rounded-full bg-[#09213c]/95 hover:bg-[#144c8a] text-white text-[11px] sm:text-xs font-extrabold shadow-lg border border-white/25"
        >
          العودة إلى لوحة التحكم
        </button>
      )}
      {view !== 'game' && (
        <Header
          brandName={brand.brandName}
          logoUrl={brand.logoUrl}
          user={user}
          activeView={view}
          unreadCount={unreadCount}
          onNavigate={(v) => handleNavigate(v)}
          onOpenMenu={() => setMenuOpen(true)}
          onOpenAuth={(m) => handleOpenAuth(m)}
          onOpenDeposit={() => handleNavigate('wallet', { walletTab: 'deposit' })}
          onFocusSearch={handleFocusSearch}
        />
      )}

      <main className="flex-1">
        {view === 'lobby' && (
          <LobbyView
            games={games}
            announcements={brand.announcements}
            favorites={favorites}
            activeFilter={activeFilter}
            searchQuery={searchQuery}
            searchInputRef={searchInputRef}
            onFilterChange={setActiveFilter}
            onSearchChange={setSearchQuery}
            onToggleFavorite={handleToggleFavorite}
            onOpenGame={handleOpenGame}
          />
        )}

        {view === 'wallet' && user && (
          <WalletView
            user={user}
            initialTab={walletTab}
            onBack={() => handleNavigate('lobby')}
            onOpenSupport={() => {
              setAccountSection('support');
              setView('account');
            }}
            onBalanceChange={loadMe}
            onNotify={notify}
          />
        )}

        {view === 'account' && user && (
          <AccountView
            user={user}
            initialSection={accountSection}
            onBack={() => handleNavigate('lobby')}
            onUserUpdated={(u) => setUser(u)}
            onNotificationsChanged={refreshNotificationsCount}
            onLogout={handleLogout}
            onNotify={notify}
          />
        )}

        {view === 'game' && activeGameSlug === 'crash' && (
          <CrashGame
            user={user}
            scriptEnabled={currentGameItem?.scriptEnabled ?? true}
            onBack={() => handleNavigate('lobby')}
            onOpenAuth={() => handleOpenAuth('login')}
            onOpenDeposit={() => handleNavigate('wallet', { walletTab: 'deposit' })}
            onBalanceChange={loadMe}
            onNotify={notify}
          />
        )}

        {view === 'game' && activeGameSlug === 'gems' && (
          <GemsMinesGame
            user={user}
            scriptEnabled={currentGameItem?.scriptEnabled ?? true}
            onBack={() => handleNavigate('lobby')}
            onOpenAuth={() => handleOpenAuth('login')}
            onOpenDeposit={() => handleNavigate('wallet', { walletTab: 'deposit' })}
            onBalanceChange={loadMe}
            onNotify={notify}
          />
        )}

        {view === 'game' && activeGameSlug === 'dice' && (
          <DiceGame
            user={user}
            scriptEnabled={currentGameItem?.scriptEnabled ?? true}
            onBack={() => handleNavigate('lobby')}
            onOpenAuth={() => handleOpenAuth('login')}
            onOpenDeposit={() => handleNavigate('wallet', { walletTab: 'deposit' })}
            onBalanceChange={loadMe}
            onNotify={notify}
          />
        )}

        {view === 'game' && activeGameSlug === 'apple' && (
          <AppleFortuneGame
            user={user}
            scriptEnabled={currentGameItem?.scriptEnabled ?? true}
            onBack={() => handleNavigate('lobby')}
            onOpenAuth={() => handleOpenAuth('login')}
            onOpenDeposit={() => handleNavigate('wallet', { walletTab: 'deposit' })}
            onBalanceChange={loadMe}
            onNotify={notify}
          />
        )}
      </main>

      {view !== 'game' && (
        <footer className="hidden lg:block bg-white border-t border-[#d8e3f0] py-4 px-5">
          <div className="max-w-7xl mx-auto flex items-center justify-between text-xs text-[#647b96]">
            <span>© {new Date().getFullYear()} {brand.brandName}. جميع الحقوق محفوظة.</span>
            <span>{brand.supportNote}</span>
          </div>
        </footer>
      )}

      {view !== 'game' && (
        <BottomNav
          activeView={view}
          activeFilter={activeFilter}
          onSelect={(v, filter) => handleNavigate(v, { filter })}
        />
      )}

      <SidebarDrawer
        open={menuOpen}
        brandName={brand.brandName}
        logoUrl={brand.logoUrl}
        user={user}
        onClose={() => setMenuOpen(false)}
        onNavigate={(v, opts) => handleNavigate(v, opts)}
        onOpenAuth={(m) => handleOpenAuth(m)}
        onLogout={handleLogout}
      />

      <AuthModal
        open={authOpen}
        mode={authMode}
        brandName={brand.brandName}
        logoUrl={brand.logoUrl}
        onClose={() => setAuthOpen(false)}
        onSwitchMode={setAuthMode}
        onSuccess={handleAuthSuccess}
        onNotify={notify}
      />

      {/* Quiet floating button ONLY when an authenticated admin is previewing the client view */}
      {user?.isAdmin && adminPreviewClient && (
        <button
          type="button"
          onClick={() => setAdminPreviewClient(false)}
          className="fixed bottom-20 lg:bottom-5 left-4 z-50 px-4 h-10 rounded-xl bg-[#09213c] text-white text-xs font-extrabold shadow-xl border border-white/15"
        >
          العودة للوحة التحكم
        </button>
      )}

      <ToastStack items={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </div>
  );
}
