import { Search, Star, Play, Flame, Sparkles, Megaphone } from 'lucide-react';
import type { AnnouncementItem, GameItem } from '../types';

interface LobbyViewProps {
  games: GameItem[];
  announcements: AnnouncementItem[];
  favorites: string[];
  activeFilter: string;
  searchQuery: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onFilterChange: (filter: string) => void;
  onSearchChange: (q: string) => void;
  onToggleFavorite: (slug: string) => void;
  onOpenGame: (slug: string) => void;
}

const FILTERS = [
  { id: 'all', label: 'الكل' },
  { id: 'popular', label: 'الأفضل' },
  { id: 'new', label: 'جديد' },
  { id: 'favorites', label: 'المفضلة' },
];

export function LobbyView({
  games,
  announcements,
  favorites,
  activeFilter,
  searchQuery,
  searchInputRef,
  onFilterChange,
  onSearchChange,
  onToggleFavorite,
  onOpenGame,
}: LobbyViewProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredGames = games.filter((g) => {
    if (activeFilter === 'favorites' && !favorites.includes(g.slug)) return false;
    if (activeFilter === 'popular' && !g.isPopular) return false;
    if (activeFilter === 'new' && !g.isNew) return false;
    if (normalizedQuery) {
      const hay = `${g.name} ${g.subtitle} ${g.categoryName}`.toLowerCase();
      return hay.includes(normalizedQuery);
    }
    return true;
  });

  const popularGames = games.filter((g) => g.isPopular);
  const newGames = games.filter((g) => g.isNew);

  const renderCard = (game: GameItem) => {
    const isFav = favorites.includes(game.slug);
    return (
      <article
        key={game.slug}
        className="group bg-white rounded-2xl overflow-hidden shadow-[0_3px_14px_rgba(12,45,82,0.08)] border border-[#e2eaf3] hover:border-[#1484d0]/50 hover:shadow-[0_10px_24px_rgba(12,45,82,0.12)] transition-all flex flex-col"
      >
        <button
          type="button"
          onClick={() => onOpenGame(game.slug)}
          aria-label={`تشغيل لعبة ${game.name}`}
          className="relative block w-full aspect-[3/2] bg-[#0a2342] overflow-hidden text-right"
        >
          <img
            src={game.imageUrl}
            alt={game.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center group-hover:scale-[1.04] transition-transform duration-300"
          />
          <div className="absolute inset-0 bg-[#071a30]/0 group-hover:bg-[#071a30]/35 transition-colors flex items-center justify-center">
            <span className="opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all w-12 h-12 rounded-full bg-[#31b854] text-white flex items-center justify-center shadow-lg">
              <Play className="w-6 h-6 fill-white translate-x-[-1px]" />
            </span>
          </div>
        </button>

        <div className="px-2.5 sm:px-3.5 py-2.5 sm:py-3 flex items-center justify-between gap-1.5 sm:gap-2 bg-white">
          <button
            type="button"
            onClick={() => onOpenGame(game.slug)}
            className="text-right min-w-0 flex-1"
          >
            <h3 className="text-[13px] sm:text-[15px] font-extrabold text-[#0c2d52] truncate leading-tight" dir="ltr">
              {game.name}
            </h3>
            <p className="text-[11px] sm:text-xs font-semibold text-[#647b96] truncate mt-0.5">
              {game.subtitle} · {game.maxMultiplierLabel}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(game.slug)}
            aria-label={isFav ? `إزالة ${game.name} من المفضلة` : `إضافة ${game.name} للمفضلة`}
            className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[#eef3f9] transition-colors shrink-0"
          >
            <Star
              className={`w-5 h-5 transition-colors ${
                isFav ? 'text-[#f59e0b] fill-[#f59e0b]' : 'text-[#3989cf]'
              }`}
            />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-5 py-4 sm:py-6 pb-24 lg:pb-12">
      {/* Admin-managed Announcements (shown only if admin created any) */}
      {announcements.length > 0 && (
        <div className="mb-4 space-y-2">
          {announcements.slice(0, 2).map((ann) => (
            <div
              key={ann.id}
              className="flex items-start gap-3 bg-white border border-[#d6e4f2] rounded-2xl px-4 py-3 shadow-sm"
            >
              <Megaphone className="w-5 h-5 text-[#1484d0] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#0c2d52]">{ann.title}</p>
                <p className="text-xs text-[#546d8a] mt-0.5">{ann.body}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filter Bar & Search matching the clean white/blue lobby style */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
          {FILTERS.map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onFilterChange(f.id)}
                className={`px-5 h-10 rounded-full text-sm font-bold whitespace-nowrap shrink-0 transition-colors border ${
                  active
                    ? 'bg-[#2a93dc] border-[#2a93dc] text-white shadow-sm'
                    : 'bg-white border-[#dce6f2] text-[#17395f] hover:border-[#2a93dc]/50'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#6d849f] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="ابحث عن لعبة..."
            aria-label="ابحث عن لعبة"
            className="w-full h-10 pr-10 pl-3.5 rounded-full bg-white border border-[#dce6f2] text-sm font-medium text-[#0c2d52] focus:outline-none focus:border-[#2a93dc] shadow-sm"
          />
        </div>
      </div>

      {/* Main Games Grid */}
      <section aria-labelledby="main-games-heading">
        <div className="flex items-center justify-between mb-3.5">
          <h1 id="main-games-heading" className="text-lg sm:text-xl font-extrabold text-[#0c2d52]">
            {activeFilter === 'favorites'
              ? 'الألعاب المفضلة'
              : activeFilter === 'popular'
              ? 'الألعاب الأكثر شعبية'
              : activeFilter === 'new'
              ? 'الألعاب الجديدة'
              : 'الألعاب الرئيسية'}
          </h1>
          <span className="text-xs font-bold text-[#647b96] tabular">
            {filteredGames.length} ألعاب
          </span>
        </div>

        {filteredGames.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 text-center">
            <p className="text-sm font-bold text-[#3f5875]">
              {activeFilter === 'favorites'
                ? 'لم تضف أي لعبة إلى المفضلة بعد. اضغط على النجمة لحفظ ألعابك المفضلة.'
                : 'لا توجد ألعاب مطابقة للبحث الحالي.'}
            </p>
            <button
              type="button"
              onClick={() => {
                onFilterChange('all');
                onSearchChange('');
              }}
              className="mt-4 px-5 py-2.5 rounded-xl bg-[#2a93dc] text-white text-sm font-bold"
            >
              عرض كل الألعاب
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
            {filteredGames.map(renderCard)}
          </div>
        )}
      </section>

      {/* Popular & New quick rows (when showing all without search) */}
      {activeFilter === 'all' && !normalizedQuery && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
          {popularGames.length > 0 && (
            <section className="bg-white rounded-2xl border border-[#dce6f2] p-4 sm:p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <Flame className="w-5 h-5 text-[#f97316]" />
                <h2 className="text-base font-extrabold text-[#0c2d52]">الأكثر شعبية</h2>
              </div>
              <div className="divide-y divide-[#ecf2f8]">
                {popularGames.map((g) => (
                  <button
                    key={g.slug}
                    type="button"
                    onClick={() => onOpenGame(g.slug)}
                    className="w-full py-2.5 flex items-center gap-3 hover:bg-[#f6f9fd] px-2 -mx-2 rounded-xl transition-colors text-right"
                  >
                    <img
                      src={g.imageUrl}
                      alt={g.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-11 rounded-lg object-cover shrink-0 bg-[#0a2342]"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-extrabold text-sm text-[#0c2d52] truncate" dir="ltr">
                        {g.name}
                      </p>
                      <p className="text-xs text-[#647b96]">{g.subtitle} · حتى {g.maxMultiplierLabel}</p>
                    </div>
                    <span className="px-3 py-1.5 rounded-lg bg-[#eef4fb] text-[#1484d0] text-xs font-bold shrink-0">
                      لعب
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {newGames.length > 0 && (
            <section className="bg-white rounded-2xl border border-[#dce6f2] p-4 sm:p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="w-5 h-5 text-[#1484d0]" />
                <h2 className="text-base font-extrabold text-[#0c2d52]">الألعاب الجديدة</h2>
              </div>
              <div className="divide-y divide-[#ecf2f8]">
                {newGames.map((g) => (
                  <button
                    key={g.slug}
                    type="button"
                    onClick={() => onOpenGame(g.slug)}
                    className="w-full py-2.5 flex items-center gap-3 hover:bg-[#f6f9fd] px-2 -mx-2 rounded-xl transition-colors text-right"
                  >
                    <img
                      src={g.imageUrl}
                      alt={g.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-11 rounded-lg object-cover shrink-0 bg-[#0a2342]"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-extrabold text-sm text-[#0c2d52] truncate" dir="ltr">
                        {g.name}
                      </p>
                      <p className="text-xs text-[#647b96]">{g.subtitle} · حتى {g.maxMultiplierLabel}</p>
                    </div>
                    <span className="px-3 py-1.5 rounded-lg bg-[#ecfdf5] text-[#15803d] text-xs font-bold shrink-0">
                      دخول
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
