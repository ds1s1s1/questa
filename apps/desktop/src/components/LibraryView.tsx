import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  CalendarPlus,
  Check,
  Clock,
  EyeOff,
  Filter,
  HardDrive,
  Library,
  ListOrdered,
  Play,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getPlayedHours,
  getRemainingHours,
  isGameInSchedule,
  isNearFinish,
  type CompletionStyle,
  type GameItem,
  type LanguageCode,
} from '@khatma/shared';
import { GameCover } from './GameCover.js';
import { QuestaSelect, type QuestaSelectOption } from './QuestaSelect.js';

interface Props {
  games: GameItem[];
  language: LanguageCode;
  defaultStyle?: CompletionStyle;
  onToggleSchedule: (gameId: string) => void;
  onBatchSchedule: (gameIds: string[], inSchedule: boolean) => void;
  onSuggestStarterPlan: () => void;
  onOpenSchedule: () => void;
  onLaunchSteam: (appId: number) => void;
  onInspectGame: (game: GameItem) => void;
  onHideGames?: (targets: GameItem[]) => void;
}

type QuickFilter = 'all' | 'in_schedule' | 'not_scheduled' | 'installed' | 'unplayed';
type LengthFilter = 'all' | 'short' | 'medium' | 'long';
type LibrarySort = 'installed' | 'most_played' | 'shortest' | 'alpha';

const WINDOW_PAGE_SIZE = 60;

export const LibraryView: React.FC<Props> = ({
  games,
  language,
  defaultStyle,
  onToggleSchedule,
  onBatchSchedule,
  onSuggestStarterPlan,
  onOpenSchedule,
  onLaunchSteam,
  onInspectGame,
  onHideGames,
}) => {
  const isAr = language === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 150);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [lengthFilter, setLengthFilter] = useState<LengthFilter>('all');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<LibrarySort>('installed');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(WINDOW_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const scheduledCount = useMemo(
    () => games.filter((g) => isGameInSchedule(g)).length,
    [games]
  );

  const genreOptions: QuestaSelectOption[] = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of games) {
      for (const genre of g.genres ?? []) {
        const clean = genre.trim();
        if (!clean || clean === 'Steam') continue;
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 18);
    return [
      { value: 'all', label: isAr ? 'كل التصنيفات' : 'All Genres' },
      ...sorted.map(([g, c]) => ({ value: g, label: `${g} (${c})` })),
    ];
  }, [games, isAr]);

  const lengthOptions: QuestaSelectOption[] = useMemo(
    () => [
      { value: 'all', label: isAr ? 'كل المدد' : 'Any Length' },
      { value: 'short', label: isAr ? 'قصيرة (أقل من 5 س)' : 'Short (< 5h)' },
      { value: 'medium', label: isAr ? 'متوسطة (5 - 20 س)' : 'Medium (5–20h)' },
      { value: 'long', label: isAr ? 'طويلة (+20 س)' : 'Long (20h+)' },
    ],
    [isAr]
  );

  const sortOptions: QuestaSelectOption[] = useMemo(
    () => [
      { value: 'installed', label: isAr ? 'المثبتة على الجهاز أولاً' : 'Installed First' },
      { value: 'most_played', label: isAr ? 'الأكثر لعباً' : 'Most Played' },
      { value: 'shortest', label: isAr ? 'الأقصر للتختيم' : 'Shortest First' },
      { value: 'alpha', label: isAr ? 'أبجدي (A-Z)' : 'Alphabetical (A-Z)' },
    ],
    [isAr]
  );

  const filteredGames = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const list = games.filter((g) => {
      if (q && !g.title.toLowerCase().includes(q)) return false;
      const inSched = isGameInSchedule(g);
      if (quickFilter === 'in_schedule' && !inSched) return false;
      if (quickFilter === 'not_scheduled' && (inSched || g.status === 'completed')) return false;
      if (quickFilter === 'installed' && !g.isInstalled) return false;
      if (quickFilter === 'unplayed' && g.playtimeMinutes > 0) return false;

      if (genreFilter !== 'all' && !(g.genres ?? []).includes(genreFilter)) return false;

      if (lengthFilter !== 'all') {
        const rem = getRemainingHours(g, defaultStyle);
        if (lengthFilter === 'short' && rem >= 5) return false;
        if (lengthFilter === 'medium' && (rem < 5 || rem > 20)) return false;
        if (lengthFilter === 'long' && rem <= 20) return false;
      }

      return true;
    });

    return list.slice().sort((a, b) => {
      if (sortBy === 'installed') {
        if (a.isInstalled !== b.isInstalled) return a.isInstalled ? -1 : 1;
        return b.playtimeMinutes - a.playtimeMinutes || a.title.localeCompare(b.title);
      }
      if (sortBy === 'most_played') {
        return b.playtimeMinutes - a.playtimeMinutes || a.title.localeCompare(b.title);
      }
      if (sortBy === 'shortest') {
        return getRemainingHours(a, defaultStyle) - getRemainingHours(b, defaultStyle);
      }
      return a.title.localeCompare(b.title);
    });
  }, [games, debouncedSearch, quickFilter, genreFilter, lengthFilter, sortBy, defaultStyle]);

  useEffect(() => {
    setVisibleCount(WINDOW_PAGE_SIZE);
  }, [debouncedSearch, quickFilter, genreFilter, lengthFilter, sortBy]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || visibleCount >= filteredGames.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(filteredGames.length, prev + WINDOW_PAGE_SIZE));
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visibleCount, filteredGames.length]);

  const windowedGames = useMemo(
    () => filteredGames.slice(0, visibleCount),
    [filteredGames, visibleCount]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchAdd = () => {
    if (selectedIds.size === 0) return;
    onBatchSchedule(Array.from(selectedIds), true);
    setSelectedIds(new Set());
  };

  const handleBatchRemove = () => {
    if (selectedIds.size === 0) return;
    onBatchSchedule(Array.from(selectedIds), false);
    setSelectedIds(new Set());
  };

  const handleBatchHide = () => {
    if (!onHideGames || selectedIds.size === 0) return;
    const targets = games.filter((g) => selectedIds.has(g.id));
    onHideGames(targets);
    setSelectedIds(new Set());
  };

  return (
    <section className="space-y-4">
      {/* Header Banner */}
      <div className="khatma-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Library className="h-5 w-5" style={{ color: 'var(--khatma-accent)' }} />
            <h1 className="font-display text-xl font-black text-white">
              {isAr ? 'مكتبة الألعاب' : 'Games Library'}
            </h1>
            <span className="rounded-lg bg-white/[0.07] px-2.5 py-0.5 text-xs font-black text-slate-200 tabular-nums">
              {games.length}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {isAr
              ? `كامل مكتبة Steam الخاصة بك — اختر الألعاب التي تريد إضافتها إلى جدول التختيم (${scheduledCount} في الجدول حالياً).`
              : `Your full Steam catalog — pick games to add to your Completion Schedule (${scheduledCount} scheduled).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSuggestStarterPlan}
            className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs font-bold text-slate-100 hover:border-white/25 hover:bg-white/[0.09]"
          >
            <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
            {isAr ? 'اقترح لي خطة من 5 ألعاب' : 'Suggest 5-Game Plan'}
          </button>

          <button
            type="button"
            onClick={onOpenSchedule}
            className="pressable inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black"
            style={{
              backgroundColor: 'var(--khatma-accent)',
              color: 'var(--khatma-accent-fg)',
            }}
          >
            <ListOrdered className="h-3.5 w-3.5" />
            {isAr ? `جدول التختيم (${scheduledCount})` : `Schedule (${scheduledCount})`}
          </button>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="khatma-glass space-y-3 rounded-2xl p-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', isAr ? 'الكل' : 'All'],
                ['not_scheduled', isAr ? 'خارج الجدول' : 'Not Scheduled'],
                ['in_schedule', isAr ? 'في الجدول' : 'In Schedule'],
                ['installed', isAr ? 'مثبتة' : 'Installed'],
                ['unplayed', isAr ? 'لم تُلعب' : 'Unplayed'],
              ] as const
            ).map(([key, label]) => {
              const active = quickFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setQuickFilter(key)}
                  className={`pressable rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                    active ? '' : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]'
                  }`}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--khatma-accent)',
                          color: 'var(--khatma-accent-fg)',
                        }
                      : undefined
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0b0d14] px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'ابحث في مكتبتك...' : 'Search library...'}
                className="w-40 bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={isAr ? 'مسح البحث' : 'Clear search'}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <QuestaSelect
              value={lengthFilter}
              options={lengthOptions}
              ariaLabel={isAr ? 'فلترة حسب المدة' : 'Filter by length'}
              icon={<Clock className="h-3.5 w-3.5 text-slate-400" />}
              onChange={(val) => setLengthFilter(val as LengthFilter)}
              className="min-w-[140px]"
            />

            {genreOptions.length > 1 && (
              <QuestaSelect
                value={genreFilter}
                options={genreOptions}
                ariaLabel={isAr ? 'فلترة حسب التصنيف' : 'Filter by genre'}
                icon={<Filter className="h-3.5 w-3.5 text-slate-400" />}
                onChange={setGenreFilter}
                className="min-w-[130px]"
              />
            )}

            <QuestaSelect
              value={sortBy}
              options={sortOptions}
              ariaLabel={isAr ? 'ترتيب المكتبة' : 'Sort library'}
              icon={<ArrowUpDown className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />}
              onChange={(val) => setSortBy(val as LibrarySort)}
              className="min-w-[155px]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] text-slate-400">
          <span className="tabular-nums">
            {isAr
              ? `عرض ${windowedGames.length} من أصل ${filteredGames.length} لعبة مطابقة`
              : `Showing ${windowedGames.length} of ${filteredGames.length} matching games`}
          </span>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="font-bold text-slate-300 hover:text-white"
            >
              {isAr ? 'إلغاء تحديد الكل' : 'Clear selection'}
            </button>
          )}
        </div>
      </div>

      {/* Multi-Select Batch Action Floating Bar */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="khatma-glass sticky bottom-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[var(--khatma-accent)] px-4 py-2.5 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <span
                className="rounded-lg px-2 py-0.5 font-black tabular-nums"
                style={{
                  backgroundColor: 'var(--khatma-accent)',
                  color: 'var(--khatma-accent-fg)',
                }}
              >
                {selectedIds.size}
              </span>
              {isAr ? 'ألعاب محددة' : 'selected'}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={handleBatchAdd}
                className="pressable inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 font-black"
                style={{
                  backgroundColor: 'var(--khatma-accent)',
                  color: 'var(--khatma-accent-fg)',
                }}
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                {isAr ? 'أضف المحدد لجدول التختيم' : 'Add Selected to Schedule'}
              </button>

              <button
                type="button"
                onClick={handleBatchRemove}
                className="pressable inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 font-bold text-slate-200 hover:bg-white/[0.1]"
              >
                {isAr ? 'إزالة من الجدول' : 'Remove from Schedule'}
              </button>

              {onHideGames && (
                <button
                  type="button"
                  onClick={handleBatchHide}
                  className="pressable inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 font-bold text-rose-200 hover:bg-rose-500/25"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  {isAr ? 'إخفاء من المكتبة' : 'Hide from Library'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label={isAr ? 'إلغاء التحديد' : 'Cancel selection'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Virtualized Poster Grid */}
      {windowedGames.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {windowedGames.map((game) => {
            const inSched = isGameInSchedule(game);
            const isCompleted = game.status === 'completed';
            const selected = selectedIds.has(game.id);
            const rem = getRemainingHours(game, defaultStyle);
            const near = isNearFinish(game, defaultStyle);
            const played = getPlayedHours(game);
            const isEst = game.hltbSource === 'heuristic';

            return (
              <div
                key={game.id}
                className={`khatma-glass group relative flex flex-col overflow-hidden rounded-2xl transition-colors ${
                  selected ? 'ring-2 ring-[var(--khatma-accent)]' : 'hover:border-white/25'
                }`}
              >
                {/* Clean Poster Artwork — zero duplicate time pills */}
                <div className="on-dark relative aspect-[2/3] w-full overflow-hidden bg-[#0b0d14]">
                  <button
                    type="button"
                    onClick={() => onInspectGame(game)}
                    className="block h-full w-full text-start"
                  >
                    <GameCover
                      appId={game.appId}
                      src={game.coverUrl}
                      alt={game.title}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                    />
                  </button>

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#090a0e] via-[#090a0e]/60 to-transparent" />

                  <div className="absolute inset-x-2 top-2 flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(game.id);
                      }}
                      aria-label={`${isAr ? 'تحديد' : 'Select'} ${game.title}`}
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                        selected
                          ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent)] text-[var(--khatma-accent-fg)]'
                          : 'border-white/25 bg-[#090a0e]/85 text-transparent hover:border-white/50'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </button>

                    <div className="flex items-center gap-1">
                      {game.isInstalled && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-950/90 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          <HardDrive className="h-2.5 w-2.5" />
                          {isAr ? 'مثبتة' : 'Installed'}
                        </span>
                      )}
                      {isCompleted && (
                        <span className="rounded-lg border border-amber-400/25 bg-amber-950/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          {isAr ? 'مختمة' : 'Completed'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Subtle Hover Actions (Launch & Hide) */}
                  <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                    {game.appId ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onLaunchSteam(game.appId!);
                        }}
                        className="pressable rounded-lg p-1.5 shadow-lg"
                        style={{
                          backgroundColor: 'var(--khatma-accent)',
                          color: 'var(--khatma-accent-fg)',
                        }}
                        title={isAr ? 'تشغيل في Steam' : 'Launch in Steam'}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    ) : (
                      <span />
                    )}
                    {onHideGames && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onHideGames([game]);
                        }}
                        className="rounded-lg bg-[#090a0e]/90 p-1.5 text-slate-300 hover:text-rose-300"
                        title={isAr ? 'إخفاء من المكتبة' : 'Hide from Library'}
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Clean Card Footer: Title + Single Remaining Time + 1-Click Schedule Toggle */}
                <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                  <button
                    type="button"
                    onClick={() => onInspectGame(game)}
                    className="space-y-1 text-start"
                  >
                    <h3 className="truncate text-sm font-bold text-white" dir="auto">{game.title}</h3>
                    <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
                      <span className={near ? 'font-bold text-emerald-400' : 'text-slate-300'}>
                        {isCompleted
                          ? isAr
                            ? 'مختمة'
                            : 'Completed'
                          : near
                            ? isAr
                              ? 'قريب من النهاية'
                              : 'Near finish'
                            : isAr
                              ? `باقي ~${rem} س`
                              : `~${rem}h left`}
                        {isEst && !isCompleted && (
                          <span className="ms-1 text-[9px] text-slate-400">
                            {isAr ? 'تقديري' : 'Est.'}
                          </span>
                        )}
                      </span>
                      {played > 0 && (
                        <span className="text-[10px] text-slate-400">
                          {played} {isAr ? 'س لعب' : 'h played'}
                        </span>
                      )}
                    </div>
                  </button>

                  {!isCompleted && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSchedule(game.id);
                      }}
                      className={`pressable flex w-full items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-black transition-colors ${
                        inSched
                          ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          : 'border border-white/10 bg-white/[0.05] text-slate-100 hover:border-[var(--khatma-accent)] hover:text-white'
                      }`}
                    >
                      {inSched ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          {isAr ? 'في الجدول' : 'In Schedule'}
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                          {isAr ? 'أضف لجدول التختيم' : 'Add to Schedule'}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center text-xs text-slate-400">
          {games.length === 0
            ? isAr
              ? 'مكتبتك فارغة. اضغط «مسح محلي» أو «مزامنة API» لجلب ألعابك من Steam.'
              : 'Your library is empty. Use "Scan" or "Sync API" to bring in your Steam games.'
            : isAr
              ? 'لا توجد ألعاب مطابقة لخيارات الفلترة الحالية في مكتبتك.'
              : 'No games in your library match the current filters.'}
        </div>
      )}

      {visibleCount < filteredGames.length && (
        <div ref={loadMoreRef} className="flex justify-center py-4">
          <button
            type="button"
            onClick={() =>
              setVisibleCount((prev) => Math.min(filteredGames.length, prev + WINDOW_PAGE_SIZE))
            }
            className="pressable rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-300 hover:border-white/25"
          >
            {isAr
              ? `عرض المزيد (${filteredGames.length - visibleCount} متبقية)`
              : `Load more (${filteredGames.length - visibleCount} remaining)`}
          </button>
        </div>
      )}
    </section>
  );
};
