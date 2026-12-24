import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  CheckCircle2,
  Clock,
  HardDriveDownload,
  Library,
  NotebookPen,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Timer,
} from 'lucide-react';
import {
  formatDisplayDate,
  type AchievementItem,
  type CompletionStyle,
  type GameItem,
  type LanguageCode,
  type ScheduledGameEntry,
} from '@khatma/shared';
import { GameCover } from './GameCover.js';
import { NoteField } from './NoteField.js';
import { NumberField } from './NumberField.js';

interface Props {
  nowPlayingEntry?: ScheduledGameEntry;
  sideSlotGame?: GameItem;
  language: LanguageCode;
  achievements: AchievementItem[];
  loadingAchievements: boolean;
  quickNoteInputRef?: React.RefObject<HTMLInputElement | null>;
  todayBudgetHours?: number;
  zenMode?: boolean;
  onLaunchSteam: (appId: number) => void;
  onCompleteGame: (game: GameItem) => void;
  onUpdateWhereLeftOff: (gameId: string, note: string) => void;
  onChangePlaystyle: (gameId: string, style: CompletionStyle) => void;
  onLogQuickSession: (game: GameItem, minutes: number) => void;
  onSwapMainAndSide?: () => void;
  onLoadAchievements: (appId: number) => void;
  onEnrichCover: (appId: number) => void;
  onScanLocal: () => void;
  onSyncApi: () => void;
  totalLibraryCount?: number;
  onOpenLibrary?: () => void;
  onSuggestStarterPlan?: () => void;
}

const STYLE_LABELS: Record<CompletionStyle, { ar: string; en: string }> = {
  main: { ar: 'القصة الرئيسية', en: 'Main Story' },
  extras: { ar: 'قصة + جانبيات', en: 'Main + Extras' },
  completionist: { ar: 'تختيم 100%', en: '100% Complete' },
};

export const NowPlayingHero: React.FC<Props> = ({
  nowPlayingEntry,
  sideSlotGame,
  language,
  achievements,
  loadingAchievements,
  quickNoteInputRef,
  todayBudgetHours,
  zenMode,
  onLaunchSteam,
  onCompleteGame,
  onUpdateWhereLeftOff,
  onChangePlaystyle,
  onLogQuickSession,
  onSwapMainAndSide,
  onLoadAchievements,
  onEnrichCover,
  onScanLocal,
  onSyncApi,
  totalLibraryCount = 0,
  onOpenLibrary,
  onSuggestStarterPlan,
}) => {
  const [showAchievements, setShowAchievements] = useState(false);
  const [showLogSession, setShowLogSession] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(60);
  const isAr = language === 'ar';

  if (!nowPlayingEntry) {
    if (totalLibraryCount > 0 && onOpenLibrary && onSuggestStarterPlan) {
      return (
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="khatma-glass relative overflow-hidden rounded-3xl p-8"
        >
          <div className="max-w-2xl space-y-3">
            <span
              className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold tabular-nums"
              style={{
                backgroundColor: 'var(--khatma-accent-soft)',
                color: 'var(--khatma-accent)',
              }}
            >
              <Library className="h-3.5 w-3.5" />
              {isAr
                ? `لديك ${totalLibraryCount} لعبة في مكتبتك`
                : `${totalLibraryCount} games ready in your Library`}
            </span>
            <h1 className="text-2xl font-black text-white md:text-3xl">
              {isAr
                ? 'جدول التختيم فارغ — اختر الألعاب التي تريد تختيمها'
                : 'Your Completion Schedule is clean — pick games to beat'}
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              {isAr
                ? 'مكتبة Steam الكاملة محفوظة في قسم «مكتبة الألعاب» بعيداً عن الفوضى. اختر ألعابك يدوياً أو دع كويستا يقترح لك خطة متوازنة من 5 ألعاب.'
                : 'Your full Steam catalog stays organized in Games Library. Pick games manually or let Questa build a balanced 5-game starter plan.'}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onOpenLibrary}
              className="pressable inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-black shadow-lg"
              style={{
                backgroundColor: 'var(--khatma-accent)',
                color: 'var(--khatma-accent-fg)',
              }}
            >
              <Library className="h-4 w-4" />
              {isAr ? 'اختيار ألعاب من مكتبتي' : 'Pick Games from My Library'}
            </button>

            <button
              type="button"
              onClick={onSuggestStarterPlan}
              className="pressable inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] px-5 py-3 text-sm font-bold text-white hover:border-white/30 hover:bg-white/[0.1]"
            >
              <Sparkles className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />
              {isAr ? 'اقترح لي خطة من 5 ألعاب' : 'Suggest a 5-Game Plan'}
            </button>
          </div>
        </motion.section>
      );
    }

    return (
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="khatma-glass relative overflow-hidden rounded-3xl p-8"
      >
        <div className="max-w-2xl space-y-3">
          <span
            className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold"
            style={{
              backgroundColor: 'var(--khatma-accent-soft)',
              color: 'var(--khatma-accent)',
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isAr ? 'أهلاً بك في كويستا (Questa)' : 'Welcome to Questa'}
          </span>
          <h1 className="text-2xl font-black text-white md:text-3xl">
            {isAr
              ? 'حوّل مكتبة Steam إلى مسار تختيم واضح ومنظّم'
              : 'Turn your Steam library into a clear completion roadmap'}
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            {isAr
              ? 'ابدأ بمسح الألعاب المثبتة على جهازك فورًا، أو اربط حساب Steam Web API لسحب مكتبتك وبروفايلك.'
              : 'Scan locally installed Steam games immediately or connect Steam Web API to import your library and profile.'}
          </p>
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-2">
          <button
            type="button"
            onClick={onScanLocal}
            className="pressable flex flex-col items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-5 text-start transition-colors hover:border-emerald-400"
          >
            <HardDriveDownload className="h-6 w-6 text-emerald-400" />
            <h3 className="text-sm font-black text-white">
              {isAr ? 'مسح Steam المحلي' : 'Scan Local Steam'}
            </h3>
            <p className="text-xs text-slate-300">
              {isAr
                ? 'يجلب الألعاب المثبتة ومساحتها ويتجاهل الألعاب المخفية تلقائيًا.'
                : 'Imports installed games, disk size, and respects Hidden Games.'}
            </p>
          </button>

          <button
            type="button"
            onClick={onSyncApi}
            className="pressable flex flex-col items-start gap-2 rounded-2xl border border-white/15 bg-white/[0.04] p-5 text-start transition-colors hover:border-white/30"
          >
            <RefreshCw className="h-6 w-6" style={{ color: 'var(--khatma-accent)' }} />
            <h3 className="text-sm font-black text-white">
              {isAr ? 'مزامنة Steam API' : 'Sync Steam API'}
            </h3>
            <p className="text-xs text-slate-300">
              {isAr
                ? 'يسحب كامل مكتبتك، ساعات اللعب، الإنجازات، وبروفايلك طبق الأصل.'
                : 'Pulls your full library, playtime, achievements, and Steam profile.'}
            </p>
          </button>
        </div>
      </motion.section>
    );
  }

  const {
    game,
    targetHours,
    playedHours,
    remainingHours,
    nearFinish,
    remainingSessions,
    progressPercent,
    projectedEndDate,
  } = nowPlayingEntry;
  const nearAchievements = achievements.filter((a) => !a.achieved).slice(0, 6);
  const unlockedCount = achievements.filter((a) => a.achieved).length;
  const backdropUrl = game.heroUrl || game.coverUrl;

  return (
    <section className="space-y-4">
      <div className="on-dark khatma-glass relative overflow-hidden rounded-3xl">
        {backdropUrl && (
          <img
            key={backdropUrl}
            src={backdropUrl}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-25"
          />
        )}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `linear-gradient(${isAr ? 255 : 105}deg, var(--khatma-bg) 18%, rgba(9,10,14,0.82) 58%, rgba(9,10,14,0.45) 100%)`,
          }}
        />

        <div className="relative z-10 grid gap-6 p-6 md:grid-cols-[196px_1fr] md:p-8">
          {/* 2:3 Vertical Steam Poster */}
          <div className="group relative aspect-[2/3] w-full max-w-[196px] overflow-hidden rounded-2xl border border-white/15 bg-[#0b0d14] shadow-2xl">
            <GameCover
              appId={game.appId}
              src={game.coverUrl}
              alt={game.title}
              className="h-full w-full transition-transform duration-500 group-hover:scale-105"
            />
            <span
              className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black shadow-lg"
              style={{
                backgroundColor: 'var(--khatma-accent)',
                color: 'var(--khatma-accent-fg)',
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {isAr ? 'اللعبة الحالية' : 'Now Playing'}
            </span>
          </div>

          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full px-3 py-1 font-bold"
                    style={{
                      backgroundColor: 'var(--khatma-accent)',
                      color: 'var(--khatma-accent-fg)',
                    }}
                  >
                    {isAr ? 'الخانة الأساسية' : 'Main Slot'}
                  </span>
                  {game.genres.slice(0, 3).map((genre) => (
                    <span
                      key={genre}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-slate-300"
                    >
                      {genre}
                    </span>
                  ))}
                  {game.hltbSource && (
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                      {game.hltbSource === 'hltb'
                        ? 'HLTB'
                        : game.hltbSource === 'manual'
                          ? isAr
                            ? 'تقدير يدوي'
                            : 'Manual'
                          : isAr
                            ? 'تقدير ذكي'
                            : 'Estimated'}
                    </span>
                  )}
                </div>

                {zenMode && typeof todayBudgetHours === 'number' && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 px-3 py-1 text-[11px] font-bold text-amber-300 tabular-nums">
                    <Timer className="h-3.5 w-3.5" />
                    {isAr
                      ? `ميزانية اليوم: ${todayBudgetHours} ساعة`
                      : `Today's budget: ${todayBudgetHours}h`}
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-black tracking-tight text-white md:text-4xl" dir="auto">
                {game.title}
              </h1>

              {/* Time Left to Beat Prominent Card + 1-Click Playstyle Switcher */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#090a0e]/75 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-400">
                      {isAr ? 'الوقت المتبقي للتختيم' : 'Time Left to Beat'}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                      {nearFinish ? (
                        <span className="text-lg font-black text-emerald-400">
                          {isAr ? 'قريب جداً من النهاية' : 'Near Finish'}
                        </span>
                      ) : (
                        <span className="font-display text-2xl font-black text-white tabular-nums">
                          {isAr ? `~${remainingHours} ساعة` : `~${remainingHours}h left`}
                        </span>
                      )}
                      <span className="text-xs text-slate-400 tabular-nums">
                        ({playedHours} / {targetHours} {isAr ? 'س' : 'h'})
                        {!nearFinish && remainingSessions > 0 && (
                          <>
                            {' • '}
                            {isAr ? `~${remainingSessions} جلسات` : `~${remainingSessions} sessions`}
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  {/* 1-Click Playstyle Switcher */}
                  <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-black/45 p-1">
                    {(['main', 'extras', 'completionist'] as const).map((style) => {
                      const active = game.completionStyle === style;
                      return (
                        <button
                          key={style}
                          type="button"
                          onClick={() => onChangePlaystyle(game.id, style)}
                          className={`pressable rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                            active ? '' : 'text-slate-300 hover:text-white'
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
                          {isAr ? STYLE_LABELS[style].ar : STYLE_LABELS[style].en}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-300 tabular-nums">
                    <span className="font-bold">
                      {isAr ? `التقدم: ${progressPercent}%` : `Progress: ${progressPercent}%`}
                    </span>
                    <span className="flex items-center gap-1.5 font-semibold text-amber-300">
                      <Clock className="h-3.5 w-3.5" />
                      {isAr ? 'الإنهاء المتوقع:' : 'Projected finish:'}{' '}
                      {formatDisplayDate(projectedEndDate, language)}
                    </span>
                  </div>
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: Math.max(0.02, progressPercent / 100) }}
                      transition={{ type: 'spring', stiffness: 130, damping: 22 }}
                      style={{
                        transformOrigin: isAr ? 'right' : 'left',
                        backgroundColor: 'var(--khatma-accent)',
                      }}
                      className="h-full w-full rounded-full"
                    />
                  </div>
                </div>
              </div>

              {/* Where I Left Off Quick Note */}
              <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2.5 focus-within:border-[var(--khatma-accent)]">
                <NotebookPen className="h-4 w-4 shrink-0 text-amber-400" />
                <NoteField
                  inputRef={quickNoteInputRef}
                  value={game.whereLeftOff}
                  onCommit={(note) => onUpdateWhereLeftOff(game.id, note)}
                  placeholder={
                    isAr
                      ? 'وين وقفت؟ اكتب تذكيرًا سريعًا للجلسة القادمة...'
                      : 'Where did you leave off? Write a quick note for next session...'
                  }
                  ariaLabel={isAr ? 'مفكرة وين وقفت' : 'Where I left off note'}
                  className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center gap-2.5">
              {game.appId && (
                <button
                  type="button"
                  onClick={() => onLaunchSteam(game.appId!)}
                  className="pressable inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-black shadow-xl"
                  style={{
                    backgroundColor: 'var(--khatma-accent)',
                    color: 'var(--khatma-accent-fg)',
                    boxShadow: '0 10px 28px -10px var(--khatma-accent-soft)',
                  }}
                >
                  <Play className="h-4 w-4 fill-current" />
                  {isAr ? 'شغّل على Steam' : 'Launch on Steam'}
                </button>
              )}

              <button
                type="button"
                onClick={() => onCompleteGame(game)}
                className="pressable inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-300"
              >
                <CheckCircle2 className="h-4 w-4" />
                {isAr ? 'ختمتها' : 'Mark Completed'}
              </button>

              <button
                type="button"
                onClick={() => setShowLogSession((v) => !v)}
                className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-white/25"
              >
                <Plus className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                {isAr ? 'سجّل جلسة' : 'Log Session'}
              </button>

              {game.appId && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !showAchievements;
                    setShowAchievements(next);
                    if (next && achievements.length === 0) {
                      onLoadAchievements(game.appId!);
                    }
                  }}
                  className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-white/25"
                >
                  <Award className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />
                  {isAr ? 'الإنجازات' : 'Achievements'} ({unlockedCount}/{achievements.length || '?'})
                </button>
              )}

              {game.appId && (
                <button
                  type="button"
                  onClick={() => onEnrichCover(game.appId!)}
                  className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs text-slate-300 hover:border-amber-400/60"
                  title={isAr ? 'جلب غلاف عالي الدقة من SteamGridDB' : 'Fetch HD cover from SteamGridDB'}
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  {isAr ? 'غلاف HD' : 'HD Cover'}
                </button>
              )}
            </div>

            <AnimatePresence>
              {showLogSession && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/45 p-3 text-xs"
                >
                  <span className="font-bold text-slate-300">
                    {isAr ? 'إضافة وقت لعب سريع:' : 'Quick session log:'}
                  </span>
                  {[30, 60, 120].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        onLogQuickSession(game, m);
                        setShowLogSession(false);
                      }}
                      className="pressable rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 font-bold text-white hover:border-white/30"
                    >
                      +{m} {isAr ? 'د' : 'm'}
                    </button>
                  ))}
                  <NumberField
                    min={5}
                    max={720}
                    value={customMinutes}
                    onCommit={(minutes) => setCustomMinutes(Math.round(minutes))}
                    aria-label={isAr ? 'دقائق الجلسة' : 'Session minutes'}
                    className="w-16 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1 text-center text-white tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onLogQuickSession(game, customMinutes);
                      setShowLogSession(false);
                    }}
                    className="pressable rounded-lg px-3 py-1 font-black"
                    style={{
                      backgroundColor: 'var(--khatma-accent)',
                      color: 'var(--khatma-accent-fg)',
                    }}
                  >
                    {isAr ? 'حفظ' : 'Save'}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Achievements Panel */}
      <AnimatePresence>
        {showAchievements && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="khatma-glass overflow-hidden rounded-2xl p-4"
          >
            <h3 className="mb-3 text-sm font-bold text-white">
              {isAr ? 'الإنجازات المتبقية في Steam' : 'Remaining Steam Achievements'}
            </h3>
            {loadingAchievements ? (
              <p className="text-xs text-slate-400">
                {isAr ? 'جاري سحب الإنجازات من Steam...' : 'Loading Steam achievements...'}
              </p>
            ) : nearAchievements.length === 0 ? (
              <p className="text-xs text-slate-400">
                {achievements.length > 0
                  ? isAr
                    ? 'فتحت كل إنجازات هذه اللعبة!'
                    : 'You unlocked every achievement in this game!'
                  : isAr
                    ? 'لا توجد إنجازات لعرضها. تأكد من إضافة Steam API Key وSteamID64 في الإعدادات.'
                    : 'No achievements to show. Make sure your Steam API key and SteamID64 are in Settings.'}
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {nearAchievements.map((ach) => (
                  <div
                    key={ach.apiName}
                    className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-black/30 p-2.5"
                  >
                    {ach.iconGray && (
                      <img
                        src={ach.iconGray}
                        alt={ach.displayName}
                        className="h-9 w-9 rounded-lg"
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-100" dir="auto">{ach.displayName}</p>
                      <p className="truncate text-[11px] text-slate-400" dir="auto">{ach.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Side Slot with 1-Click Main <-> Side Switcher */}
      {sideSlotGame && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="khatma-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-3.5"
        >
          <div className="flex items-center gap-3">
            <GameCover
              appId={sideSlotGame.appId}
              src={sideSlotGame.coverUrl}
              alt={sideSlotGame.title}
              className="aspect-[2/3] w-9 shrink-0 rounded-lg"
            />
            <div>
              <span
                className="text-[11px] font-bold"
                style={{ color: 'var(--khatma-accent)' }}
              >
                {isAr ? 'اللعبة الجانبية الموازية' : 'Side Slot'}
              </span>
              <h3 className="text-sm font-bold text-white" dir="auto">{sideSlotGame.title}</h3>
              {sideSlotGame.whereLeftOff && (
                <p className="text-xs text-slate-400" dir="auto">{sideSlotGame.whereLeftOff}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onSwapMainAndSide && (
              <button
                type="button"
                onClick={onSwapMainAndSide}
                className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-white/25"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                {isAr ? 'تبديل مع الأساسية' : 'Swap Main'}
              </button>
            )}
            {sideSlotGame.appId && (
              <button
                type="button"
                onClick={() => onLaunchSteam(sideSlotGame.appId!)}
                className="pressable rounded-xl px-3 py-1.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--khatma-accent)',
                  color: 'var(--khatma-accent-fg)',
                }}
              >
                {isAr ? 'تشغيل سريع' : 'Quick Launch'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onCompleteGame(sideSlotGame)}
              className="pressable rounded-xl border border-amber-500/40 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/10"
            >
              {isAr ? 'ختمتها' : 'Complete'}
            </button>
          </div>
        </motion.div>
      )}
    </section>
  );
};
