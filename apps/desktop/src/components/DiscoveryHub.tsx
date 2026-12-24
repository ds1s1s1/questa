import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  Dices,
  EyeOff,
  Flame,
  Ghost,
  Layers,
  ListPlus,
  RotateCcw,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  applySwipeTriageAction,
  createTournament,
  detectDustCollectors,
  detectQuickWins,
  getCurrentMatch,
  getProgressPercent,
  getRemainingHours,
  pickTournamentWinner,
  type CompletionStyle,
  type GameItem,
  type LanguageCode,
  type SwipeTriageDirection,
  type TournamentState,
} from '@khatma/shared';
import { GameCover } from './GameCover.js';

interface Props {
  games: GameItem[];
  language: LanguageCode;
  defaultStyle?: CompletionStyle;
  onMoveToTop: (gameId: string) => void;
  onApplyRankedOrder: (ranked: GameItem[]) => void;
  onApplySwipeResult?: (nextGames: GameItem[], hiddenAppId?: number, shownAppId?: number) => void;
}

type MoodFilter = 'all' | 'weekend' | 'story' | 'chill' | 'challenge';

const WHEEL_COLORS = ['#0891b2', '#4f46e5', '#d97706', '#059669', '#9333ea', '#e11d48'];

export const DiscoveryHub: React.FC<Props> = ({
  games,
  language,
  defaultStyle,
  onMoveToTop,
  onApplyRankedOrder,
  onApplySwipeResult,
}) => {
  const isAr = language === 'ar';
  const hoursLeft = (g: GameItem) =>
    isAr ? `باقي ~${getRemainingHours(g, defaultStyle)} ساعة` : `~${getRemainingHours(g, defaultStyle)} h left`;
  const [mood, setMood] = useState<MoodFilter>('all');
  const [roulettePick, setRoulettePick] = useState<GameItem | null>(null);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [tournament, setTournament] = useState<TournamentState | null>(null);

  // Swipe Triage state
  const [triageModeOpen, setTriageModeOpen] = useState(true);
  const [triageSkipped, setTriageSkipped] = useState<Set<string>>(new Set());
  const [triageUndoStack, setTriageUndoStack] = useState<GameItem[]>([]);

  const quickWins = useMemo(() => detectQuickWins(games), [games]);
  const dustCollectors = useMemo(() => detectDustCollectors(games), [games]);

  const triageDeck = useMemo(
    () =>
      games
        .filter(
          (g) =>
            (g.status === 'up_next' || g.status === 'on_hold') &&
            !triageSkipped.has(g.id)
        )
        .sort((a, b) => a.playtimeMinutes - b.playtimeMinutes || a.order - b.order),
    [games, triageSkipped]
  );

  const activeTriageCard = triageDeck[0] ?? null;

  const handleSwipe = (direction: SwipeTriageDirection) => {
    if (!activeTriageCard || !onApplySwipeResult) return;
    setTriageUndoStack((prev) => [...prev.slice(-9), activeTriageCard]);
    const result = applySwipeTriageAction(games, activeTriageCard.id, direction);
    setTriageSkipped((prev) => new Set(prev).add(activeTriageCard.id));
    onApplySwipeResult(result.games, result.hiddenAppId);
  };

  const handleUndoSwipe = () => {
    if (triageUndoStack.length === 0 || !onApplySwipeResult) return;
    // Put back this one card only: other games may have new play time since the swipe
    const card = triageUndoStack[triageUndoStack.length - 1];
    setTriageUndoStack((prev) => prev.slice(0, -1));
    setTriageSkipped((prev) => {
      const next = new Set(prev);
      next.delete(card.id);
      return next;
    });
    onApplySwipeResult(
      games.some((g) => g.id === card.id)
        ? games.map((g) => (g.id === card.id ? card : g))
        : [...games, card],
      undefined,
      card.appId
    );
  };

  // Arabic-layout-safe Arrow keyboard shortcuts for Swipe Triage via e.code
  useEffect(() => {
    if (!triageModeOpen || !activeTriageCard || !onApplySwipeResult) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('[role="dialog"]')) return;
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleSwipe('right');
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        handleSwipe('up');
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        handleSwipe('down');
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleSwipe('left');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triageModeOpen, activeTriageCard, games]);

  const backlogCandidates = useMemo(
    () =>
      games
        .filter((g) => g.status !== 'completed' && g.status !== 'dropped')
        .filter((g) => {
          const rem = getRemainingHours(g, defaultStyle);
          const text = [...g.genres, ...g.tags].join(' ').toLowerCase();
          if (mood === 'weekend') return rem <= 9;
          if (mood === 'story') return /rpg|story|adventure|puzzle/.test(text);
          if (mood === 'chill') return /indie|puzzle|sim|casual|platformer/.test(text);
          if (mood === 'challenge') return /souls|roguelike|action|metroidvania/.test(text);
          return true;
        }),
    [games, mood, defaultStyle]
  );

  const wheelPool = useMemo(() => backlogCandidates.slice(0, 6), [backlogCandidates]);

  const spinRoulette = () => {
    if (wheelPool.length === 0 || spinning) return;
    setSpinning(true);
    const chosenIdx = Math.floor(Math.random() * wheelPool.length);
    const sliceDeg = 360 / wheelPool.length;
    const targetSliceCenter = chosenIdx * sliceDeg + sliceDeg / 2;
    const extraSpins = 360 * 5;
    const nextAngle =
      wheelRotation + extraSpins + (360 - (wheelRotation % 360)) + (360 - targetSliceCenter);
    setWheelRotation(nextAngle);

    setTimeout(() => {
      setRoulettePick(wheelPool[chosenIdx]);
      setSpinning(false);
    }, 1850);
  };

  const startTournament = () => {
    const pool = games
      .filter((g) => g.status === 'up_next' || g.status === 'on_hold')
      .slice(0, 8);
    if (pool.length < 2) return;
    setTournament(createTournament(pool));
  };

  const currentMatch = tournament ? getCurrentMatch(tournament) : null;

  return (
    <section className="space-y-6">
      {/* Smart Backlog Swipe Triage */}
      {onApplySwipeResult && (
        <div className="khatma-glass rounded-3xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Layers className="h-5 w-5" style={{ color: 'var(--khatma-accent)' }} />
              <div>
                <h2 className="text-base font-extrabold text-white">
                  {isAr ? 'فرز سريع للباك لوق (Swipe Triage)' : 'Swipe triage for your backlog'}
                </h2>
                <p className="text-xs text-slate-400">
                  {isAr ? 'اسحب البطاقة أو استخدم الأسهم: يمين = جدول التختيم • أعلى = مختمة • أسفل = مؤجلة • يسار = إخفاء.' : 'Drag the card or use the arrow keys: right = schedule • up = completed • down = on hold • left = hide.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {triageUndoStack.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndoSwipe}
                  className="pressable inline-flex items-center gap-1 rounded-xl border border-amber-400/40 px-3 py-1.5 text-xs font-bold text-amber-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isAr ? 'تراجع' : 'Undo'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setTriageModeOpen((v) => !v)}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-bold text-slate-300"
              >
                {triageModeOpen ? isAr ? 'إخفاء البطاقة' : 'Hide the card' : isAr ? 'فتح الفرز السريع' : 'Open swipe triage'}
              </button>
            </div>
          </div>

          {triageModeOpen && (
            <div className="mt-5">
              {activeTriageCard ? (
                <div className="grid items-center gap-5 md:grid-cols-[240px_1fr]">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeTriageCard.id}
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.92 }}
                      drag
                      dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
                      dragElastic={0.4}
                      onDragEnd={(_e, info) => {
                        if (info.offset.x > 85) handleSwipe('right');
                        else if (info.offset.x < -85) handleSwipe('left');
                        else if (info.offset.y < -70) handleSwipe('up');
                        else if (info.offset.y > 70) handleSwipe('down');
                      }}
                      className="mx-auto w-full max-w-[220px] cursor-grab overflow-hidden rounded-2xl border border-white/15 bg-[#0b0d14] shadow-2xl active:cursor-grabbing"
                    >
                      <GameCover
                        appId={activeTriageCard.appId}
                        src={activeTriageCard.coverUrl}
                        alt={activeTriageCard.title}
                        className="aspect-[2/3] w-full"
                      />
                    </motion.div>
                  </AnimatePresence>

                  <div className="space-y-4">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                        {isAr ? `متبقي في الفرز: ${triageDeck.length} لعبة` : `Left to sort: ${triageDeck.length}`}
                      </span>
                      <h3 className="mt-1 text-2xl font-black text-white" dir="auto">
                        {activeTriageCard.title}
                      </h3>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300 tabular-nums">
                        <span
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold"
                          style={{
                            backgroundColor: 'var(--khatma-accent-soft)',
                            color: 'var(--khatma-accent)',
                          }}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          {hoursLeft(activeTriageCard)}
                        </span>
                        {activeTriageCard.genres.slice(0, 3).map((g) => (
                          <span
                            key={g}
                            className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-slate-300"
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => handleSwipe('right')}
                        className="pressable flex flex-col items-center gap-1.5 rounded-2xl border border-emerald-500/35 bg-emerald-500/15 p-3 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <div className="flex items-center gap-1">
                          <ListPlus className="h-4 w-4" />
                          <ArrowRight className="h-3.5 w-3.5" />
                        </div>
                        {isAr ? 'التالي في الجدول' : 'Next in schedule'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSwipe('up')}
                        className="pressable flex flex-col items-center gap-1.5 rounded-2xl border border-amber-500/35 bg-amber-500/15 p-3 text-xs font-extrabold text-amber-300 hover:bg-amber-500/25"
                      >
                        <div className="flex items-center gap-1">
                          <CheckCircle2 className="h-4 w-4" />
                          <ArrowUp className="h-3.5 w-3.5" />
                        </div>
                        {isAr ? 'ختمتها سابقاً' : 'Finished before'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSwipe('down')}
                        className="pressable flex flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.05] p-3 text-xs font-extrabold text-slate-200 hover:bg-white/[0.1]"
                      >
                        <div className="flex items-center gap-1">
                          <Clock className="h-4 w-4" />
                          <ArrowDown className="h-3.5 w-3.5" />
                        </div>
                        {isAr ? 'أجّلها لاحقاً' : 'Put on hold'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSwipe('left')}
                        className="pressable flex flex-col items-center gap-1.5 rounded-2xl border border-rose-500/35 bg-rose-500/15 p-3 text-xs font-extrabold text-rose-300 hover:bg-rose-500/25"
                      >
                        <div className="flex items-center gap-1">
                          <EyeOff className="h-4 w-4" />
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </div>
                        {isAr ? 'إخفاء وأرشفة' : 'Hide'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                  {isAr ? 'انتهيت من فرز كل الألعاب المتاحة في الباك لوق.' : 'You have sorted every game in your backlog.'}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick Wins & Dust Collectors */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="khatma-glass rounded-3xl border-emerald-500/20 p-5">
          <div className="mb-3 flex items-center gap-2">
            <Zap className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-extrabold text-white">{isAr ? 'باقي شوي وتخلصها (Quick Wins)' : 'Quick wins'}</h2>
          </div>
          {quickWins.length === 0 ? (
            <p className="text-xs text-slate-400">{isAr ? 'لا توجد ألعاب وصلت 65%+ بدون تختيم بعد.' : 'No unfinished game has passed 65% yet.'}</p>
          ) : (
            <div className="space-y-2">
              {quickWins.slice(0, 4).map((g) => {
                const pct = getProgressPercent(g, defaultStyle);
                return (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-black/35 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <GameCover
                        appId={g.appId}
                        src={g.coverUrl}
                        alt={g.title}
                        className="aspect-[2/3] w-9 shrink-0 rounded-lg"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white" dir="auto">{g.title}</p>
                        <p className="text-xs text-emerald-300 tabular-nums">
                          {pct}% • {hoursLeft(g)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onMoveToTop(g.id)}
                      className="pressable shrink-0 rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-300"
                    >
                      {isAr ? 'العبها الآن' : 'Play it now'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="khatma-glass rounded-3xl border-amber-500/20 p-5">
          <div className="mb-3 flex items-center gap-2">
            <Ghost className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-extrabold text-white">{isAr ? 'رادار الألعاب المنسية' : 'Forgotten games'}</h2>
          </div>
          {dustCollectors.length === 0 ? (
            <p className="text-xs text-slate-400">{isAr ? 'ممتاز! كل ألعابك فيها وقت لعب مسجل.' : 'Great! Every game has some play time.'}</p>
          ) : (
            <div className="space-y-2">
              {dustCollectors.slice(0, 4).map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-black/35 p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <GameCover
                      appId={g.appId}
                      src={g.coverUrl}
                      alt={g.title}
                      className="aspect-[2/3] w-9 shrink-0 rounded-lg"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white" dir="auto">{g.title}</p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {isAr ? 'لم تلعبها بعد' : 'Not played yet'} • {hoursLeft(g)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onMoveToTop(g.id)}
                    className="pressable shrink-0 rounded-xl border border-amber-400/50 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/10"
                  >
                    {isAr ? 'فعّلها الآن' : 'Bring it back'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Animated SVG Roulette Wheel + Mood Filters */}
      <div className="khatma-glass rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Flame className="h-5 w-5" style={{ color: 'var(--khatma-accent)' }} />
            <h2 className="text-base font-extrabold text-white">{isAr ? 'عجلة الحظ وفلاتر المزاج' : 'Wheel and mood filters'}</h2>
            {(
              [
                ['all', isAr ? 'الكل' : 'All'],
                ['weekend', isAr ? 'تختيمة ويكند (<9س)' : 'Weekend (<9 h)'],
                ['story', isAr ? 'قصة سينمائية' : 'Story'],
                ['chill', isAr ? 'روقان' : 'Chill'],
                ['challenge', isAr ? 'تحدي' : 'Challenge'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMood(k)}
                className={`pressable rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                  mood === k ? '' : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                }`}
                style={
                  mood === k
                    ? {
                        backgroundColor: 'var(--khatma-accent)',
                        color: 'var(--khatma-accent-fg)',
                      }
                    : undefined
                }
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={spinRoulette}
            disabled={spinning || wheelPool.length === 0}
            className="pressable inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-black shadow-lg disabled:opacity-40"
            style={{
              backgroundColor: 'var(--khatma-accent)',
              color: 'var(--khatma-accent-fg)',
            }}
          >
            <Dices className={`h-4 w-4 ${spinning ? 'animate-spin' : ''}`} />
            {spinning ? isAr ? 'العجلة تدور...' : 'Spinning...' : isAr ? 'دوّر العجلة الآن' : 'Spin the wheel'}
          </button>
        </div>

        <div className="mt-6 grid items-center gap-6 md:grid-cols-[240px_1fr]">
          <div className="relative mx-auto flex h-56 w-56 items-center justify-center">
            <div className="absolute -top-2 z-20 h-0 w-0 border-x-[9px] border-t-[16px] border-x-transparent border-t-amber-400 drop-shadow" />
            <motion.svg
              viewBox="0 0 200 200"
              animate={{ rotate: wheelRotation }}
              transition={{ duration: 1.8, ease: [0.16, 1, 0.3, 1] }}
              className="h-52 w-52 rounded-full border-4 border-white/15 shadow-2xl"
            >
              {wheelPool.length === 0 ? (
                <circle cx="100" cy="100" r="96" fill="#0f172a" />
              ) : wheelPool.length === 1 ? (
                <circle cx="100" cy="100" r="96" fill={WHEEL_COLORS[0]} />
              ) : (
                wheelPool.map((g, i) => {
                  const total = wheelPool.length;
                  const a1 = ((i * 360) / total - 90) * (Math.PI / 180);
                  const a2 = (((i + 1) * 360) / total - 90) * (Math.PI / 180);
                  const x1 = 100 + 96 * Math.cos(a1);
                  const y1 = 100 + 96 * Math.sin(a1);
                  const x2 = 100 + 96 * Math.cos(a2);
                  const y2 = 100 + 96 * Math.sin(a2);
                  const largeArc = 360 / total > 180 ? 1 : 0;
                  return (
                    <path
                      key={g.id}
                      d={`M100,100 L${x1},${y1} A96,96 0 ${largeArc},1 ${x2},${y2} Z`}
                      fill={WHEEL_COLORS[i % WHEEL_COLORS.length]}
                      stroke="#090a0e"
                      strokeWidth="2"
                    />
                  );
                })
              )}
              <circle cx="100" cy="100" r="18" fill="#090a0e" stroke="#e5a93c" strokeWidth="3" />
            </motion.svg>
          </div>

          <div>
            {roulettePick ? (
              <motion.div
                key={roulettePick.id}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/15 bg-black/45 p-5"
              >
                <div className="flex items-center gap-4">
                  <GameCover
                    appId={roulettePick.appId}
                    src={roulettePick.coverUrl}
                    alt={roulettePick.title}
                    className="aspect-[2/3] w-16 shrink-0 rounded-xl"
                  />
                  <div>
                    <span
                      className="text-xs font-bold"
                      style={{ color: 'var(--khatma-accent)' }}
                    >
                      {isAr ? 'اختيار العجلة الفائز:' : 'The wheel picked:'}
                    </span>
                    <h3 className="text-xl font-black text-white" dir="auto">{roulettePick.title}</h3>
                    <p className="text-xs text-slate-300 tabular-nums">
                      {hoursLeft(roulettePick)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onMoveToTop(roulettePick.id)}
                  className="pressable rounded-xl px-5 py-2.5 text-xs font-black"
                  style={{
                    backgroundColor: 'var(--khatma-accent)',
                    color: 'var(--khatma-accent-fg)',
                  }}
                >
                  {isAr ? 'اعتمدها أولاً الآن' : 'Play this one first'}
                </button>
              </motion.div>
            ) : (
              <div className="space-y-2 text-xs text-slate-400">
                <p className="font-bold text-slate-200">
                  {isAr ? 'المرشحون في العجلة' : 'In the wheel'} ({wheelPool.length}):
                </p>
                <div className="flex flex-wrap gap-2">
                  {wheelPool.map((g, i) => (
                    <span
                      key={g.id}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/35 px-2.5 py-1.5 text-slate-200"
                    >
                      <GameCover
                        appId={g.appId}
                        src={g.coverUrl}
                        alt={g.title}
                        className="aspect-[2/3] w-4 rounded"
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: WHEEL_COLORS[i % WHEEL_COLORS.length] }}
                      />
                      {g.title}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Head-to-Head Tournament Arena */}
      <div className="khatma-glass rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-extrabold text-white">{isAr ? 'حلبة بطولة الاختيار بالمواجهة' : 'Head-to-head tournament'}</h2>
              <p className="text-xs text-slate-400">
                {isAr ? 'مواجهة مباشرة بين كل لعبتين لترتيب قائمتك تلقائيًا حسب حماسك الحقيقي.' : 'Two games at a time, so your list follows what you really want to play.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={startTournament}
            className="pressable rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
          >
            {tournament ? isAr ? 'إعادة البطولة' : 'Restart' : isAr ? 'ابدأ البطولة الآن' : 'Start the tournament'}
          </button>
        </div>

        <AnimatePresence mode="wait">
          {tournament && currentMatch && (
            <motion.div
              key={`${currentMatch[0].id}-${currentMatch[1].id}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mt-5 grid items-center gap-4 md:grid-cols-[1fr_auto_1fr]"
            >
              {currentMatch.map((candidate, idx) => (
                <React.Fragment key={candidate.id}>
                  <button
                    type="button"
                    onClick={() => setTournament(pickTournamentWinner(tournament, candidate.id))}
                    className="pressable group flex items-center gap-4 rounded-2xl border border-white/10 bg-black/45 p-4 text-start transition-colors hover:border-[var(--khatma-accent)]"
                  >
                    <GameCover
                      appId={candidate.appId}
                      src={candidate.coverUrl}
                      alt={candidate.title}
                      className="aspect-[2/3] w-20 shrink-0 rounded-xl"
                    />
                    <div>
                      <span
                        className="text-[11px] font-bold"
                        style={{ color: 'var(--khatma-accent)' }}
                      >
                        {isAr ? 'اضغط للفوز' : 'Click to win'}
                      </span>
                      <h3 className="mt-1 text-base font-black text-white" dir="auto">{candidate.title}</h3>
                      <p className="mt-1 text-xs text-slate-400 tabular-nums">
                        {hoursLeft(candidate)}
                      </p>
                    </div>
                  </button>
                  {idx === 0 && (
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-xs font-black text-white">
                      VS
                    </div>
                  )}
                </React.Fragment>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {tournament?.winner && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4"
          >
            <div className="flex items-center gap-3">
              <Trophy className="h-7 w-7 text-amber-400" />
              <div>
                <p className="text-xs text-amber-300">{isAr ? 'بطل البطولة — المركز الأول:' : 'Tournament winner:'}</p>
                <p className="text-lg font-black text-white" dir="auto">{tournament.winner.title}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onApplyRankedOrder(tournament.rankedResult);
                setTournament(null);
              }}
              className="pressable rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
            >
              {isAr ? 'تطبيق الترتيب على الجدول' : 'Use this order in my schedule'}
            </button>
          </motion.div>
        )}
      </div>
    </section>
  );
};
