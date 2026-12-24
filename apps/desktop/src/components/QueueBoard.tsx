import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpToLine,
  Calendar,
  Check,
  CheckCircle2,
  Columns3,
  EyeOff,
  GripVertical,
  HardDrive,
  LayoutGrid,
  Library,
  List,
  MinusCircle,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  applyAntiBurnoutOrder,
  applyVisibleOrder,
  checkFranchiseChainViolations,
  checkPreDownloadAlerts,
  formatDisplayDate,
  generateScheduleIcs,
  getPlayedHours,
  getProgressPercent,
  getRemainingHours,
  getTargetHours,
  isGameInSchedule,
  isNearFinish,
  type CompletionStyle,
  type GameItem,
  type GameStatus,
  type LanguageCode,
  type ScheduledGameEntry,
  type Season,
} from '@khatma/shared';
import { GameCover } from './GameCover.js';
import { NumberField } from './NumberField.js';
import { QuestaSelect, type QuestaSelectOption } from './QuestaSelect.js';

interface Props {
  games: GameItem[];
  schedule: ScheduledGameEntry[];
  seasons: Season[];
  language: LanguageCode;
  defaultStyle?: CompletionStyle;
  onSaveGames: (next: GameItem[]) => void;
  onSaveSeason: (season: Season) => void;
  onLaunchSteam: (appId: number) => void;
  onExportIcs: (ics: string) => void;
  onCompleteGame: (game: GameItem) => void;
  onInspectGame: (game: GameItem) => void;
  onHideGames?: (targets: GameItem[]) => void;
  onRemoveFromSchedule?: (gameIds: string[]) => void;
  onOpenLibrary?: () => void;
  onSuggestStarterPlan?: () => void;
  totalLibraryCount?: number;
}

type SortKey =
  | 'custom'
  | 'closest'
  | 'shortest'
  | 'most_played'
  | 'installed'
  | 'anti_burnout'
  | 'alpha';

const STATUS_OPTIONS = [
  { value: 'playing', ar: 'ألعبها الآن', en: 'Playing now' },
  { value: 'side', ar: 'جانبية', en: 'Side game' },
  { value: 'up_next', ar: 'التالي', en: 'Up next' },
  { value: 'on_hold', ar: 'مؤجلة', en: 'On hold' },
  { value: 'completed', ar: 'مختمة', en: 'Completed' },
  { value: 'dropped', ar: 'متروكة', en: 'Dropped' },
];

const SORT_OPTIONS = [
  { value: 'custom', ar: 'ترتيبي اليدوي (سحب بالماوس)', en: 'My order (drag to change)' },
  { value: 'closest', ar: 'الأقرب للتختيم (المتبقي)', en: 'Closest to finished' },
  { value: 'shortest', ar: 'الأقصر للتختيم أولاً', en: 'Shortest first' },
  { value: 'most_played', ar: 'الأكثر لعباً', en: 'Most played' },
  { value: 'installed', ar: 'المثبتة على الجهاز أولاً', en: 'Installed first' },
  { value: 'anti_burnout', ar: 'التنويع الذكي (Anti-Burnout)', en: 'Smart mix (Anti-Burnout)' },
  { value: 'alpha', ar: 'أبجدي (A-Z)', en: 'A-Z' },
];

const inLanguage = (
  options: Array<{ value: string; ar: string; en: string }>,
  isAr: boolean
): QuestaSelectOption[] => options.map((o) => ({ value: o.value, label: isAr ? o.ar : o.en }));

const WINDOW_PAGE_SIZE = 60;

const SortableRow: React.FC<{
  game: GameItem;
  rankLabel: string;
  etaDate?: string;
  isAr: boolean;
  defaultStyle?: CompletionStyle;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onStatusChange: (id: string, status: GameStatus) => void;
  onLaunchSteam: (appId: number) => void;
  onCompleteGame: (game: GameItem) => void;
  onInspect: (game: GameItem) => void;
  onHide?: (game: GameItem) => void;
  onRemoveFromSchedule?: (gameId: string) => void;
}> = React.memo(
  ({
    game,
    rankLabel,
    etaDate,
    isAr,
    defaultStyle,
    selected,
    onToggleSelect,
    onStatusChange,
    onLaunchSteam,
    onCompleteGame,
    onInspect,
    onHide,
    onRemoveFromSchedule,
  }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
      id: game.id,
    });

    const style: React.CSSProperties = {
      transform: CSS.Transform.toString(transform),
      transition,
      opacity: isDragging ? 0.35 : 1,
    };

    const pct = getProgressPercent(game, defaultStyle);
    const rem = getRemainingHours(game, defaultStyle);
    const near = isNearFinish(game, defaultStyle);
    const played = getPlayedHours(game);
    const target = getTargetHours(game, defaultStyle);

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`queue-row-opt khatma-glass group flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 transition-colors ${
          selected
            ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)]'
            : 'hover:border-white/20'
        }`}
      >
        <div className="flex min-w-[240px] flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={() => onToggleSelect(game.id)}
            aria-pressed={selected}
              aria-label={isAr ? `تحديد ${game.title}` : `Select ${game.title}`}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
              selected
                ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent)] text-[var(--khatma-accent-fg)]'
                : 'border-white/15 bg-black/40 text-transparent hover:border-white/35'
            }`}
          >
            <Check className="h-3 w-3 stroke-[3]" />
          </button>

          <button
            type="button"
            {...attributes}
            {...listeners}
            className="cursor-grab rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-slate-200 active:cursor-grabbing"
            aria-label={isAr ? 'اسحب بالماوس لتغيير الترتيب' : 'Move: drag, or press Space and then the arrow keys'}
            title={isAr ? 'اسحب بالماوس لتغيير الترتيب' : 'Move: drag, or press Space and then the arrow keys'}
          >
            <GripVertical className="h-4 w-4" />
          </button>

          <span
            className="w-8 text-center font-display text-xs font-black tabular-nums"
            style={{ color: 'var(--khatma-accent)' }}
          >
            {rankLabel}
          </span>

          <button
            type="button"
            onClick={() => onInspect(game)}
            className="flex min-w-0 flex-1 items-center gap-3 text-start"
          >
            <GameCover
              appId={game.appId}
              src={game.coverUrl}
              alt={game.title}
              className="aspect-[2/3] w-10 shrink-0 rounded-lg"
            />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h4 className="truncate text-sm font-bold text-white" dir="auto">{game.title}</h4>
                {game.isInstalled && (
                  <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {isAr ? 'مثبتة' : 'Installed'}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-400 tabular-nums">
                <span
                  className={`font-bold ${near ? 'text-emerald-400' : 'text-slate-200'}`}
                >
                  {near
                    ? isAr
                      ? 'قريب جداً من النهاية'
                      : 'Almost done'
                    : isAr
                      ? `باقي ~${rem} س`
                      : `~${rem} h left`}
                  {game.hltbSource === 'heuristic' && (
                    <span className="ms-1 text-[9px] font-medium text-slate-400">{isAr ? 'تقديري' : 'est.'}</span>
                  )}
                </span>
                <span>
                  ({played}/{target} {isAr ? 'س' : 'h'} • {pct}%)
                </span>
                {etaDate && <span className="text-amber-300">{isAr ? 'تنتهي' : 'Done by'} {etaDate}</span>}
              </div>
              <div className="mt-1.5 h-1 max-w-[220px] overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: near ? '#10b981' : 'var(--khatma-accent)',
                  }}
                />
              </div>
              {game.whereLeftOff && (
                <p className="mt-0.5 truncate text-[11px] text-slate-400" dir="auto">{game.whereLeftOff}</p>
              )}
            </div>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <QuestaSelect
            value={game.status}
            options={inLanguage(STATUS_OPTIONS, isAr)}
            ariaLabel={isAr ? 'حالة اللعبة' : 'Game status'}
            onChange={(val) => onStatusChange(game.id, val as GameStatus)}
            className="min-w-[106px]"
          />

          {onRemoveFromSchedule && game.status !== 'completed' && game.status !== 'dropped' && (
            <button
              type="button"
              onClick={() => onRemoveFromSchedule(game.id)}
              title={isAr ? 'إزالة من جدول التختيم (تبقى في المكتبة)' : 'Remove from the schedule (stays in the library)'}
              aria-label={isAr ? `إزالة ${game.title} من الجدول` : `Remove ${game.title} from the schedule`}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-2 text-slate-400 opacity-75 transition-opacity hover:border-amber-400/50 hover:text-amber-300 group-hover:opacity-100"
            >
              <MinusCircle className="h-3.5 w-3.5" />
            </button>
          )}

          {onHide && (
            <button
              type="button"
              onClick={() => onHide(game)}
              title={isAr ? 'إخفاء اللعبة من الجدول' : 'Hide this game'}
              aria-label={isAr ? `إخفاء ${game.title}` : `Hide ${game.title}`}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-2 text-slate-400 opacity-75 transition-opacity hover:border-rose-400/50 hover:text-rose-300 group-hover:opacity-100"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onInspect(game)}
            aria-label={isAr ? `تخصيص ${game.title}` : `Edit ${game.title}`}
            className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 hover:border-white/30 hover:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          {game.appId && (
            <button
              type="button"
              onClick={() => onLaunchSteam(game.appId!)}
              className="pressable rounded-xl bg-white/[0.06] p-2 transition-colors hover:bg-[var(--khatma-accent)] hover:text-[var(--khatma-accent-fg)]"
              style={{ color: 'var(--khatma-accent)' }}
              title={isAr ? 'تشغيل في Steam' : 'Play on Steam'}
              aria-label={isAr ? `تشغيل ${game.title}` : `Launch ${game.title}`}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
            </button>
          )}

          {game.status !== 'completed' && (
            <button
              type="button"
              onClick={() => onCompleteGame(game)}
              className="pressable rounded-xl bg-amber-400/15 px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400 hover:text-slate-950"
            >
              {isAr ? 'ختمتها' : 'I finished it'}
            </button>
          )}
        </div>
      </div>
    );
  }
);
SortableRow.displayName = 'SortableRow';

const SortableGridCard: React.FC<{
  game: GameItem;
  rankLabel: string;
  etaDate?: string;
  isAr: boolean;
  defaultStyle?: CompletionStyle;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onLaunchSteam: (appId: number) => void;
  onCompleteGame: (game: GameItem) => void;
  onInspect: (game: GameItem) => void;
  onHide?: (game: GameItem) => void;
  onRemoveFromSchedule?: (gameId: string) => void;
}> = React.memo(
  ({
    game,
    rankLabel,
    etaDate,
    isAr,
    defaultStyle,
    selected,
    onToggleSelect,
    onLaunchSteam,
    onCompleteGame,
    onInspect,
    onHide,
    onRemoveFromSchedule,
  }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
      id: game.id,
    });

    const style: React.CSSProperties = {
      transform: CSS.Transform.toString(transform),
      transition,
      opacity: isDragging ? 0.35 : 1,
    };

    const pct = getProgressPercent(game, defaultStyle);
    const rem = getRemainingHours(game, defaultStyle);
    const near = isNearFinish(game, defaultStyle);

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`khatma-glass group relative flex flex-col overflow-hidden rounded-2xl transition-colors ${
          selected ? 'ring-2 ring-[var(--khatma-accent)]' : 'hover:border-white/25'
        }`}
      >
        <div className="on-dark relative aspect-[2/3] w-full overflow-hidden bg-[#0b0d14]">
          <button
            type="button"
            onClick={() => onInspect(game)}
            className="block h-full w-full text-start"
          >
            <GameCover
              appId={game.appId}
              src={game.coverUrl}
              alt={game.title}
              className="h-full w-full transition-transform duration-300 group-hover:scale-105"
            />
          </button>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#090a0e] via-[#090a0e]/75 to-transparent" />

          {/* Top Controls */}
          <div className="absolute inset-x-2 top-2 flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect(game.id);
              }}
              aria-pressed={selected}
              aria-label={isAr ? `تحديد ${game.title}` : `Select ${game.title}`}
              className={`flex h-6 w-6 items-center justify-center rounded-lg border transition-colors ${
                selected
                  ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent)] text-[var(--khatma-accent-fg)]'
                  : 'border-white/25 bg-[#090a0e]/85 text-transparent hover:border-white/50'
              }`}
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </button>

            <div className="flex items-center gap-1">
              <span
                className="rounded-lg bg-[#090a0e]/90 px-2 py-0.5 font-display text-[11px] font-black tabular-nums"
                style={{ color: 'var(--khatma-accent)' }}
              >
                {rankLabel}
              </span>
              <button
                type="button"
                {...attributes}
                {...listeners}
                onClick={(e) => e.stopPropagation()}
                className="cursor-grab rounded-lg bg-[#090a0e]/85 p-1 text-slate-200 hover:bg-black active:cursor-grabbing"
                aria-label={isAr ? 'اسحب للترتيب' : 'Move: drag, or press Space and then the arrow keys'}
              >
                <GripVertical className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Clean Poster Bottom: Only subtle Installed badge (Remaining time shown ONCE in card footer) */}
          {game.isInstalled && (
            <div className="pointer-events-none absolute right-2 bottom-2 left-2 flex items-center justify-end gap-1 transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0 pointer-coarse:opacity-0">
              <span className="rounded-lg border border-emerald-400/25 bg-emerald-950/90 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                {isAr ? 'مثبتة' : 'Installed'}
              </span>
            </div>
          )}

          {/* Hover Quick Actions */}
          <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1 opacity-0 transition-opacity duration-200 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
            <div className="flex items-center gap-1">
              {game.appId && (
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
                  title={isAr ? 'تشغيل في Steam' : 'Play on Steam'}
                  aria-label={isAr ? `تشغيل ${game.title}` : `Launch ${game.title}`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                </button>
              )}
              {game.status !== 'completed' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCompleteGame(game);
                  }}
                  className="pressable rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-black text-slate-950 shadow-lg hover:bg-amber-300"
                >
                  {isAr ? 'ختمتها' : 'I finished it'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1">
              {onRemoveFromSchedule && game.status !== 'completed' && game.status !== 'dropped' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveFromSchedule(game.id);
                  }}
                  title={isAr ? 'إزالة من جدول التختيم (تبقى في المكتبة)' : 'Remove from the schedule (stays in the library)'}
                  aria-label={isAr ? `إزالة ${game.title} من الجدول` : `Remove ${game.title} from the schedule`}
                  className="rounded-lg bg-[#090a0e]/90 p-1.5 text-slate-300 hover:text-amber-300"
                >
                  <MinusCircle className="h-3.5 w-3.5" />
                </button>
              )}

              {onHide && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onHide(game);
                  }}
                  className="rounded-lg bg-[#090a0e]/90 p-1.5 text-slate-300 hover:text-rose-300"
                  title={isAr ? 'إخفاء من المكتبة' : 'Hide from the library'}
                  aria-label={isAr ? `إخفاء ${game.title}` : `Hide ${game.title}`}
                >
                  <EyeOff className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onInspect(game)}
          className="space-y-1.5 p-3 text-start"
        >
          <h4 className="truncate text-sm font-bold text-white" dir="auto">{game.title}</h4>
          <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
            <span>{pct}%</span>
            <span className={near ? 'font-bold text-emerald-400' : 'text-slate-200'}>
              {near
                ? isAr
                  ? 'جاهز للختم'
                  : 'Almost done'
                : isAr
                  ? `باقي ~${rem} س`
                  : `~${rem} h left`}
              {game.hltbSource === 'heuristic' && (
                <span className="ms-1 text-[9px] text-slate-400">{isAr ? 'تقديري' : 'est.'}</span>
              )}
            </span>
          </div>
          {etaDate && <p className="text-[10px] font-semibold text-amber-300">{isAr ? 'تنتهي' : 'Done by'} {etaDate}</p>}
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full"
              style={{
                width: `${pct}%`,
                backgroundColor: near ? '#10b981' : 'var(--khatma-accent)',
              }}
            />
          </div>
        </button>
      </div>
    );
  }
);
SortableGridCard.displayName = 'SortableGridCard';

export const QueueBoard: React.FC<Props> = ({
  games,
  schedule,
  seasons,
  language,
  defaultStyle,
  onSaveGames,
  onSaveSeason,
  onLaunchSteam,
  onExportIcs,
  onCompleteGame,
  onInspectGame,
  onHideGames,
  onRemoveFromSchedule,
  onOpenLibrary,
  onSuggestStarterPlan,
  totalLibraryCount,
}) => {
  const isAr = language === 'ar';
  const [filterStatus, setFilterStatus] = useState<'active' | GameStatus>('active');
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [installedOnly, setInstalledOnly] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 150);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [sortBy, setSortBy] = useState<SortKey>('custom');
  const [viewMode, setViewMode] = useState<'list' | 'grid' | 'kanban'>('grid');
  const [undoSnapshot, setUndoSnapshot] = useState<GameItem[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(WINDOW_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [showSeasonDrawer, setShowSeasonDrawer] = useState(false);
  const [newGameTitle, setNewGameTitle] = useState('');
  const [newGameHours, setNewGameHours] = useState(12);
  const [newSeasonName, setNewSeasonName] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const scheduleById = useMemo(() => {
    const map = new Map<string, ScheduledGameEntry>();
    for (const s of schedule) map.set(s.game.id, s);
    return map;
  }, [schedule]);

  const franchiseWarnings = useMemo(() => checkFranchiseChainViolations(games), [games]);
  const diskAdvice = useMemo(() => checkPreDownloadAlerts(games), [games]);

  const seasonFilterOptions: QuestaSelectOption[] = useMemo(
    () => [
      { value: 'all', label: isAr ? 'كل المواسم' : 'All seasons' },
      ...seasons.map((s) => ({ value: s.id, label: s.name })),
    ],
    [seasons, isAr]
  );

  const batchSeasonOptions: QuestaSelectOption[] = useMemo(
    () => [
      { value: '', label: isAr ? 'نقل إلى موسم...' : 'Move to season...' },
      ...seasons.map((s) => ({ value: s.id, label: s.name })),
    ],
    [seasons, isAr]
  );

  const scheduledActiveCount = useMemo(
    () => games.filter((g) => isGameInSchedule(g)).length,
    [games]
  );

  const visibleGames = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const filtered = games.filter((g) => {
      if (filterStatus === 'active' && !isGameInSchedule(g)) return false;
      if (filterStatus === 'up_next' && (g.status !== 'up_next' || g.inSchedule === false)) return false;
      if (filterStatus === 'on_hold' && (g.status !== 'on_hold' || g.inSchedule === false)) return false;
      if (
        (filterStatus === 'completed' || filterStatus === 'dropped' || filterStatus === 'playing' || filterStatus === 'side') &&
        g.status !== filterStatus
      ) {
        return false;
      }
      if (installedOnly && !g.isInstalled) return false;
      if (q && !g.title.toLowerCase().includes(q)) return false;
      if (selectedSeasonId !== 'all') {
        const season = seasons.find((s) => s.id === selectedSeasonId);
        if (season && !season.gameIds.includes(g.id) && g.seasonId !== season.id) {
          return false;
        }
      }
      return true;
    });

    if (sortBy === 'anti_burnout') {
      return applyAntiBurnoutOrder(filtered);
    }

    return filtered.slice().sort((a, b) => {
      if (sortBy === 'closest') {
        return (
          getProgressPercent(b, defaultStyle) - getProgressPercent(a, defaultStyle) ||
          getRemainingHours(a, defaultStyle) - getRemainingHours(b, defaultStyle)
        );
      }
      if (sortBy === 'shortest') {
        return getRemainingHours(a, defaultStyle) - getRemainingHours(b, defaultStyle);
      }
      if (sortBy === 'most_played') {
        return b.playtimeMinutes - a.playtimeMinutes;
      }
      if (sortBy === 'installed') {
        if (a.isInstalled !== b.isInstalled) return a.isInstalled ? -1 : 1;
        return a.order - b.order;
      }
      if (sortBy === 'alpha') {
        return a.title.localeCompare(b.title);
      }
      return a.order - b.order;
    });
  }, [games, filterStatus, installedOnly, debouncedSearch, selectedSeasonId, seasons, sortBy, defaultStyle]);

  // Reset window size when filter/sort changes
  useEffect(() => {
    setVisibleCount(WINDOW_PAGE_SIZE);
  }, [filterStatus, installedOnly, debouncedSearch, selectedSeasonId, sortBy, viewMode]);

  // Viewport progressive virtualization sentinel for 500–2,000+ games
  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || visibleCount >= visibleGames.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(visibleGames.length, prev + WINDOW_PAGE_SIZE));
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visibleCount, visibleGames.length]);

  const windowedGames = useMemo(
    () => visibleGames.slice(0, visibleCount),
    [visibleGames, visibleCount]
  );

  const activeDragGame = useMemo(
    () => (activeDragId ? games.find((g) => g.id === activeDragId) ?? null : null),
    [activeDragId, games]
  );

  const commitVisibleOrder = (reorderedVisible: GameItem[]) => {
    setUndoSnapshot(games);
    onSaveGames(applyVisibleOrder(games, reorderedVisible));
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIdx = visibleGames.findIndex((g) => g.id === active.id);
    const newIdx = visibleGames.findIndex((g) => g.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;

    const reorderedVisible = arrayMove(visibleGames, oldIdx, newIdx);
    commitVisibleOrder(reorderedVisible);
    if (sortBy !== 'custom') setSortBy('custom');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const updateGameStatus = (id: string, status: GameStatus) => {
    const next = games.map((g) => {
      if (g.id === id) {
        return {
          ...g,
          status,
          completedAt: status === 'completed' ? new Date().toISOString() : g.completedAt,
          updatedAt: new Date().toISOString(),
        };
      }
      if ((status === 'playing' || status === 'side') && g.status === status) {
        return { ...g, status: 'up_next' as GameStatus, updatedAt: new Date().toISOString() };
      }
      return g;
    });
    onSaveGames(next);
  };

  const handleBatchPromoteTop = () => {
    const all = games.slice().sort((a, b) => a.order - b.order);
    commitVisibleOrder([
      ...all.filter((g) => selectedIds.has(g.id)),
      ...all.filter((g) => !selectedIds.has(g.id)),
    ]);
    setSortBy('custom');
    setSelectedIds(new Set());
  };

  const handleBatchComplete = () => {
    const now = new Date().toISOString();
    setUndoSnapshot(games);
    onSaveGames(
      games.map((g) =>
        selectedIds.has(g.id)
          ? { ...g, status: 'completed' as GameStatus, completedAt: now, updatedAt: now }
          : g
      )
    );
    setSelectedIds(new Set());
  };

  const handleBatchAssignSeason = (seasonId: string) => {
    if (!seasonId) return;
    const now = new Date().toISOString();
    onSaveGames(
      games.map((g) => (selectedIds.has(g.id) ? { ...g, seasonId, updatedAt: now } : g))
    );
    setSelectedIds(new Set());
  };

  const handleBatchHide = () => {
    if (!onHideGames) return;
    const targets = games.filter((g) => selectedIds.has(g.id));
    onHideGames(targets);
    setSelectedIds(new Set());
  };

  const handleAddManualGame = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newGameTitle.trim();
    if (!title) return;
    const maxOrder = games.reduce((m, g) => Math.max(m, g.order), 0);
    const item: GameItem = {
      id: `custom-${Date.now()}`,
      title,
      status: 'up_next',
      inSchedule: true,
      order: maxOrder + 1,
      playtimeMinutes: 0,
      estimatedHours: Math.max(1, newGameHours),
      completionStyle: defaultStyle || 'main',
      genres: ['Custom'],
      tags: [],
      coverUrl: '',
      isInstalled: false,
      sizeOnDiskBytes: 0,
      whereLeftOff: '',
      seasonId: selectedSeasonId !== 'all' ? selectedSeasonId : undefined,
      source: 'manual',
      updatedAt: new Date().toISOString(),
    };
    onSaveGames([...games, item]);
    setNewGameTitle('');
    setShowAddDrawer(false);
  };

  const handleCreateSeason = () => {
    const name = newSeasonName.trim();
    if (!name) return;
    const now = new Date().toISOString();
    onSaveSeason({
      id: `season-${Date.now()}`,
      name,
      description: '',
      color: '#e5a93c',
      gameIds: visibleGames.slice(0, 5).map((g) => g.id),
      createdAt: now,
      updatedAt: now,
    });
    setNewSeasonName('');
    setShowSeasonDrawer(false);
  };

  const kanbanColumns: Array<{
    key: 'active_now' | 'up_next' | 'on_hold';
    label: string;
    items: GameItem[];
  }> = [
    {
      key: 'active_now',
      label: isAr ? 'ألعبها حالياً' : 'Playing now',
      items: games
        .filter((g) => g.status === 'playing' || g.status === 'side')
        .sort((a, b) => a.order - b.order),
    },
    {
      key: 'up_next',
      label: isAr ? 'التالي في الجدول' : 'Next in schedule',
      items: games
        .filter((g) => g.status === 'up_next' && g.inSchedule !== false)
        .sort((a, b) => a.order - b.order),
    },
    {
      key: 'on_hold',
      label: isAr ? 'مؤجلة لاحقاً' : 'On hold',
      items: games
        .filter((g) => g.status === 'on_hold' && g.inSchedule !== false)
        .sort((a, b) => a.order - b.order),
    },
  ];

  return (
    <section className="space-y-4">
      {franchiseWarnings.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-bold">{isAr ? 'تنبيه ترتيب السلاسل' : 'Series order'}</p>
            <p className="mt-0.5 text-amber-100/90">
              {isAr ? 'رتبت' : 'You placed'}{' '}
              <span className="font-bold" dir="auto">{franchiseWarnings[0].laterGame.title}</span>{' '}
              {isAr ? 'قبل الجزء السابق' : 'before the earlier game'}{' '}
              <span className="font-bold" dir="auto">{franchiseWarnings[0].earlierGame.title}</span>.
            </p>
          </div>
        </div>
      )}

      {diskAdvice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-3 text-xs text-slate-200">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-4 w-4 shrink-0" style={{ color: 'var(--khatma-accent)' }} />
            <span>
              {isAr ? 'أوشكت على إنهاء' : 'You are close to finishing'} <b>{diskAdvice.nearingCompletionGame.title}</b> ({diskAdvice.progressPercent}%)!
              {diskAdvice.nextGame && (
                <>
                  {' '}
                  {isAr ? 'جهّز تحميل' : 'Download next:'} <b>{diskAdvice.nextGame.title}</b>
                  {diskAdvice.nextGameSizeGb > 0 ? ` (${diskAdvice.nextGameSizeGb} GB)` : ''}.
                </>
              )}
              {diskAdvice.totalReclaimableGb > 0 && (
                <>
                  {' '}
                  {isAr
                    ? `يمكنك توفير ${diskAdvice.totalReclaimableGb} GB بحذف ألعاب مختمة مثبتة.`
                    : `You can free ${diskAdvice.totalReclaimableGb} GB by uninstalling games you finished.`}
                </>
              )}
            </span>
          </div>
        </div>
      )}

      {/* Main Queue Studio Toolbar */}
      <div className="khatma-glass space-y-3 rounded-2xl p-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['active', isAr ? 'الجدول النشط' : 'Active schedule'],
                ['up_next', isAr ? 'التالي' : 'Up next'],
                ['on_hold', isAr ? 'مؤجلة' : 'On hold'],
                ['completed', isAr ? 'مختمة' : 'Completed'],
                ['dropped', isAr ? 'متروكة' : 'Dropped'],
              ] as const
            ).map(([key, label]) => {
              const active = filterStatus === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterStatus(key)}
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
                placeholder={isAr ? 'ابحث بالاسم...' : 'Search by name...'}
                className="w-32 bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            <QuestaSelect
              value={sortBy}
              options={inLanguage(SORT_OPTIONS, isAr)}
              ariaLabel={isAr ? 'طريقة ترتيب التختيمات' : 'Sort order'}
              icon={<ArrowUpDown className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />}
              onChange={(val) => setSortBy(val as SortKey)}
              className="min-w-[180px]"
            />

            {sortBy !== 'custom' && visibleGames.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  commitVisibleOrder(visibleGames);
                  setSortBy('custom');
                }}
                className="pressable rounded-xl px-3 py-1.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--khatma-accent-soft)',
                  color: 'var(--khatma-accent)',
                }}
              >
                {isAr ? 'تثبيت الترتيب الآن' : 'Keep this order'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setInstalledOnly((v) => !v)}
              className={`pressable rounded-xl px-2.5 py-1.5 text-xs font-bold transition-colors ${
                installedOnly
                  ? 'bg-emerald-400 text-slate-950'
                  : 'border border-white/10 bg-[#0b0d14] text-slate-300'
              }`}
            >
              {isAr ? 'المثبتة فقط' : 'Installed only'}
            </button>

            <QuestaSelect
              value={selectedSeasonId}
              options={seasonFilterOptions}
              ariaLabel={isAr ? 'فلترة بالموسم' : 'Filter by season'}
              onChange={setSelectedSeasonId}
              className="min-w-[116px]"
            />

            {undoSnapshot && (
              <button
                type="button"
                onClick={() => {
                  // Only what the action changed: play time and notes may be newer than the snapshot
                  const before = new Map(undoSnapshot.map((g) => [g.id, g]));
                  onSaveGames(
                    games.map((g) => {
                      const old = before.get(g.id);
                      return old
                        ? { ...g, order: old.order, status: old.status, completedAt: old.completedAt }
                        : g;
                    })
                  );
                  setUndoSnapshot(null);
                }}
                className="pressable inline-flex items-center gap-1 rounded-xl border border-amber-400/40 px-2.5 py-1.5 text-xs font-bold text-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isAr ? 'تراجع' : 'Undo'}
              </button>
            )}

            <div className="flex rounded-xl border border-white/10 bg-[#0b0d14] p-0.5">
              {(
                [
                  ['list', isAr ? 'عرض قائمة' : 'List', <List className="h-3.5 w-3.5" key="l" />],
                  ['grid', isAr ? 'شبكة أغلفة' : 'Cover grid', <LayoutGrid className="h-3.5 w-3.5" key="g" />],
                  ['kanban', isAr ? 'لوحة المراحل' : 'Stages board', <Columns3 className="h-3.5 w-3.5" key="k" />],
                ] as const
              ).map(([mode, label, icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  aria-label={label}
                  title={label}
                  className="rounded-lg p-1.5 transition-colors"
                  style={
                    viewMode === mode
                      ? {
                          backgroundColor: 'var(--khatma-accent)',
                          color: 'var(--khatma-accent-fg)',
                        }
                      : { color: '#94a3b8' }
                  }
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Secondary compact strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setUndoSnapshot(games);
                onSaveGames(applyAntiBurnoutOrder(games));
                setSortBy('custom');
              }}
              className="pressable inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 py-1.5 font-bold hover:bg-white/[0.1]"
              style={{ color: 'var(--khatma-accent)' }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isAr ? 'تنويع ذكي (Anti-Burnout)' : 'Smart mix (Anti-Burnout)'}
            </button>

            <button
              type="button"
              onClick={() => setShowAddDrawer((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-1.5 font-semibold text-slate-200 hover:border-white/30"
            >
              <Plus className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
              {isAr ? 'لعبة يدوية' : 'Add a game'}
            </button>

            <button
              type="button"
              onClick={() => setShowSeasonDrawer((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-1.5 font-semibold text-slate-200 hover:border-white/30"
            >
              <Tag className="h-3.5 w-3.5 text-amber-400" />
              {isAr ? 'موسم تحدي جديد' : 'New challenge season'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 tabular-nums">
              {isAr ? `${visibleGames.length} لعبة` : `${visibleGames.length} games`}
            </span>
            <button
              type="button"
              onClick={() => onExportIcs(generateScheduleIcs(schedule))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-1.5 font-semibold text-slate-200 hover:border-white/30"
            >
              <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
              {isAr ? 'تصدير التقويم (.ics)' : 'Export calendar (.ics)'}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {(showAddDrawer || showSeasonDrawer) && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="grid gap-3 pt-1 md:grid-cols-2"
            >
              {showAddDrawer && (
                <form
                  onSubmit={handleAddManualGame}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0b0d14] p-2"
                >
                  <input
                    type="text"
                    value={newGameTitle}
                    onChange={(e) => setNewGameTitle(e.target.value)}
                    placeholder={isAr ? 'اسم اللعبة (خارج Steam أو يدوية)...' : 'Game name (outside Steam)...'}
                    className="flex-1 bg-transparent px-2 text-xs text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  <NumberField
                    min={1}
                    max={300}
                    value={newGameHours}
                    onCommit={setNewGameHours}
                    className="w-14 rounded-lg border border-white/10 bg-[#12151f] px-2 py-1 text-center text-xs text-white tabular-nums"
                    title={isAr ? 'ساعات التختيم المقدرة' : 'Estimated hours to finish'}
                  />
                  <button
                    type="submit"
                    className="rounded-lg px-3 py-1.5 text-xs font-black"
                    style={{
                      backgroundColor: 'var(--khatma-accent)',
                      color: 'var(--khatma-accent-fg)',
                    }}
                  >
                    {isAr ? 'إضافة' : 'Add'}
                  </button>
                </form>
              )}

              {showSeasonDrawer && (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0b0d14] p-2">
                  <input
                    type="text"
                    value={newSeasonName}
                    onChange={(e) => setNewSeasonName(e.target.value)}
                    placeholder={isAr ? 'اسم الموسم (مثال: موسم ألعاب السولز)...' : 'Season name (e.g. Souls season)...'}
                    className="flex-1 bg-transparent px-2 text-xs text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCreateSeason}
                    className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    {isAr ? 'حفظ الموسم' : 'Save season'}
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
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
              {isAr ? 'ألعاب محددة' : 'games selected'}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={handleBatchPromoteTop}
                className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-black"
                style={{
                  backgroundColor: 'var(--khatma-accent)',
                  color: 'var(--khatma-accent-fg)',
                }}
              >
                <ArrowUpToLine className="h-3.5 w-3.5" />
                {isAr ? 'رفع للأعلى' : 'Move to top'}
              </button>

              <button
                type="button"
                onClick={handleBatchComplete}
                className="pressable inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 font-black text-slate-950 hover:bg-amber-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isAr ? 'ختم المحدد' : 'Mark completed'}
              </button>

              {seasons.length > 0 && (
                <QuestaSelect
                  value=""
                  options={batchSeasonOptions}
                  ariaLabel={isAr ? 'نقل لموسم' : 'Move to season'}
                  onChange={handleBatchAssignSeason}
                  className="min-w-[140px]"
                />
              )}

              {onRemoveFromSchedule && (
                <button
                  type="button"
                  onClick={() => {
                    onRemoveFromSchedule(Array.from(selectedIds));
                    setSelectedIds(new Set());
                  }}
                  className="pressable inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 font-bold text-amber-200 hover:bg-amber-400/20"
                >
                  <MinusCircle className="h-3.5 w-3.5" />
                  {isAr ? 'إزالة من الجدول' : 'Remove from schedule'}
                </button>
              )}

              {onHideGames && (
                <button
                  type="button"
                  onClick={handleBatchHide}
                  className="pressable inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 font-bold text-rose-200 hover:bg-rose-500/25"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  {isAr ? 'إخفاء المحدد' : 'Hide selected'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label={isAr ? 'إلغاء التحديد' : 'Clear selection'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Queue Views */}
      {viewMode === 'kanban' ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {kanbanColumns.map((col) => (
            <div key={col.key} className="khatma-glass flex flex-col gap-3 rounded-2xl p-3.5">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <h3 className="text-xs font-black text-white">{col.label}</h3>
                <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-slate-300 tabular-nums">
                  {col.items.length}
                </span>
              </div>
              <div className="max-h-[560px] space-y-2.5 overflow-y-auto pl-1">
                {col.items.slice(0, 80).map((game) => {
                  const sched = scheduleById.get(game.id);
                  const rem = getRemainingHours(game, defaultStyle);
                  return (
                    <div
                      key={game.id}
                      className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#0b0d14] p-2.5 transition-colors hover:border-white/20"
                    >
                      <button
                        type="button"
                        onClick={() => onInspectGame(game)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                      >
                        <GameCover
                          appId={game.appId}
                          src={game.coverUrl}
                          alt={game.title}
                          className="aspect-[2/3] w-10 shrink-0 rounded-lg"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-white" dir="auto">{game.title}</p>
                          <p className="text-[10px] text-slate-400 tabular-nums">
                            {sched ? `${sched.rank} • ` : ''}
                            {isAr ? `باقي ~${rem} س` : `~${rem} h left`}
                          </p>
                        </div>
                      </button>

                      <div className="flex flex-col gap-1">
                        {col.key !== 'active_now' && (
                          <button
                            type="button"
                            onClick={() => updateGameStatus(game.id, 'playing')}
                            className="rounded-md px-2 py-1 text-[10px] font-bold"
                            style={{
                              backgroundColor: 'var(--khatma-accent-soft)',
                              color: 'var(--khatma-accent)',
                            }}
                          >
                            {isAr ? 'ابدأها الآن' : 'Start now'}
                          </button>
                        )}
                        {col.key !== 'on_hold' && (
                          <button
                            type="button"
                            onClick={() => updateGameStatus(game.id, 'on_hold')}
                            className="rounded-md bg-white/[0.05] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/10"
                          >
                            {isAr ? 'تأجيل' : 'Put on hold'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {col.items.length === 0 && (
                  <p className="py-6 text-center text-[11px] text-slate-400">{isAr ? 'لا توجد ألعاب هنا' : 'No games here'}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveDragId(null)}
        >
          <SortableContext
            items={windowedGames.map((g) => g.id)}
            strategy={viewMode === 'grid' ? rectSortingStrategy : verticalListSortingStrategy}
          >
            {viewMode === 'grid' ? (
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {windowedGames.map((game) => {
                  const sched = scheduleById.get(game.id);
                  return (
                    <SortableGridCard
                      key={game.id}
                      game={game}
                      rankLabel={sched ? `${sched.rank}` : '—'}
                      etaDate={sched ? formatDisplayDate(sched.projectedEndDate, language) : undefined}
                      isAr={isAr}
                      defaultStyle={defaultStyle}
                      selected={selectedIds.has(game.id)}
                      onToggleSelect={toggleSelect}
                      onLaunchSteam={onLaunchSteam}
                      onCompleteGame={onCompleteGame}
                      onInspect={onInspectGame}
                      onHide={onHideGames ? (target) => onHideGames([target]) : undefined}
                      onRemoveFromSchedule={
                        onRemoveFromSchedule ? (id) => onRemoveFromSchedule([id]) : undefined
                      }
                    />
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {windowedGames.map((game) => {
                  const sched = scheduleById.get(game.id);
                  const rankLabel = sched ? `${sched.rank}` : '—';
                  return (
                    <SortableRow
                      key={game.id}
                      game={game}
                      rankLabel={rankLabel}
                      etaDate={sched ? formatDisplayDate(sched.projectedEndDate, language) : undefined}
                      isAr={isAr}
                      defaultStyle={defaultStyle}
                      selected={selectedIds.has(game.id)}
                      onToggleSelect={toggleSelect}
                      onStatusChange={updateGameStatus}
                      onLaunchSteam={onLaunchSteam}
                      onCompleteGame={onCompleteGame}
                      onInspect={onInspectGame}
                      onHide={onHideGames ? (target) => onHideGames([target]) : undefined}
                      onRemoveFromSchedule={
                        onRemoveFromSchedule ? (id) => onRemoveFromSchedule([id]) : undefined
                      }
                    />
                  );
                })}
              </div>
            )}

            {visibleCount < visibleGames.length && (
              <div ref={loadMoreRef} className="flex justify-center py-4">
                <button
                  type="button"
                  onClick={() =>
                    setVisibleCount((prev) => Math.min(visibleGames.length, prev + WINDOW_PAGE_SIZE))
                  }
                  className="pressable rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-300 hover:border-white/25"
                >
                  {isAr
                    ? `عرض المزيد (${visibleGames.length - visibleCount} متبقية)`
                    : `Show more (${visibleGames.length - visibleCount} left)`}
                </button>
              </div>
            )}

            {visibleGames.length === 0 && (
              filterStatus === 'active' && scheduledActiveCount === 0 && onOpenLibrary && onSuggestStarterPlan ? (
                <div className="khatma-glass flex flex-col items-center gap-4 rounded-2xl border border-dashed border-white/15 p-10 text-center">
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-2xl"
                    style={{
                      backgroundColor: 'var(--khatma-accent-soft)',
                      color: 'var(--khatma-accent)',
                    }}
                  >
                    <Library className="h-6 w-6" />
                  </div>
                  <div className="max-w-md space-y-1.5">
                    <h3 className="text-base font-black text-white">
                      {isAr
                        ? 'جدول التختيم نظيف وجاهز لاختياراتك'
                        : 'Your Completion Schedule is clean and ready'}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-400">
                      {isAr
                        ? `كل ألعابك${totalLibraryCount ? ` (${totalLibraryCount} لعبة)` : ''} محفوظة في قسم «مكتبة الألعاب». اختر ما تريد تختيمه الآن أو ابدأ بخطة ذكية من 5 ألعاب.`
                        : `All your games${totalLibraryCount ? ` (${totalLibraryCount})` : ''} live in Games Library. Pick titles to play next or generate a smart 5-game starter plan.`}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={onOpenLibrary}
                      className="pressable inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black"
                      style={{
                        backgroundColor: 'var(--khatma-accent)',
                        color: 'var(--khatma-accent-fg)',
                      }}
                    >
                      <Library className="h-4 w-4" />
                      {isAr ? 'اختيار ألعاب من مكتبتي' : 'Pick from My Library'}
                    </button>
                    <button
                      type="button"
                      onClick={onSuggestStarterPlan}
                      className="pressable inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-bold text-white hover:border-white/30"
                    >
                      <Sparkles className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />
                      {isAr ? 'اقترح لي خطة من 5 ألعاب' : 'Suggest a 5-Game Plan'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-xs text-slate-400">
                  {isAr ? 'لا توجد ألعاب مطابقة لخيارات الفلترة الحالية.' : 'No games match these filters.'}
                </div>
              )
            )}
          </SortableContext>

          <DragOverlay>
            {activeDragGame ? (
              <div className="khatma-glass flex items-center gap-3 rounded-2xl border-2 border-[var(--khatma-accent)] p-3 shadow-2xl">
                <GameCover
                  appId={activeDragGame.appId}
                  src={activeDragGame.coverUrl}
                  alt={activeDragGame.title}
                  className="aspect-[2/3] w-10 rounded-lg"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-white" dir="auto">{activeDragGame.title}</p>
                  <p
                    className="text-[11px] font-bold tabular-nums"
                    style={{ color: 'var(--khatma-accent)' }}
                  >
                    {isAr
                      ? `باقي ~${getRemainingHours(activeDragGame, defaultStyle)} ساعة`
                      : `~${getRemainingHours(activeDragGame, defaultStyle)} h left`}
                  </p>
                </div>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
    </section>
  );
};
