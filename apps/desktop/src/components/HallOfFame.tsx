import React, { useMemo } from 'react';
import {
  Camera,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  buildPlayHeatmap,
  computeProfileStats,
  computeWishlistGatekeeper,
  getBackloggdGameUrl,
  type AppSettings,
  type GameItem,
  type LocalScreenshot,
  type PlaySession,
} from '@khatma/shared';
import { RankInsignia } from './BrandMark.js';
import { GameCover } from './GameCover.js';

interface Props {
  games: GameItem[];
  sessions: PlaySession[];
  screenshots: LocalScreenshot[];
  settings: AppSettings;
  onScanScreenshots: () => void;
  onOpenExternal: (url: string) => void;
  onOpenCompletionCard: (game: GameItem | 'wrapped') => void;
  onUseWishlistPermit: () => void;
}

export const HallOfFame: React.FC<Props> = ({
  games,
  sessions,
  screenshots,
  settings,
  onScanScreenshots,
  onOpenExternal,
  onOpenCompletionCard,
  onUseWishlistPermit,
}) => {
  const isAr = settings.language === 'ar';
  const completed = useMemo(
    () =>
      games
        .filter((g) => g.status === 'completed')
        .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
    [games]
  );

  const stats = useMemo(() => computeProfileStats(games, sessions), [games, sessions]);
  const heatmap = useMemo(() => buildPlayHeatmap(sessions, games), [sessions, games]);
  const gate = useMemo(
    () =>
      computeWishlistGatekeeper(
        completed.length,
        settings.wishlistGatekeeperRatio,
        settings.wishlistPermitsUsed
      ),
    [completed.length, settings.wishlistGatekeeperRatio, settings.wishlistPermitsUsed]
  );

  const levelColors = [
    'bg-slate-800/70',
    'bg-cyan-950',
    'bg-cyan-800',
    'bg-cyan-500',
    'bg-amber-400',
  ];

  return (
    <section className="space-y-6">
      {/* XP Rank & Wishlist Gatekeeper */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="khatma-glass flex items-center justify-between gap-4 rounded-3xl border-amber-500/25 p-5">
          <div className="flex items-center gap-4">
            <RankInsignia xp={stats.xp} className="h-14 w-14 shrink-0" />
            <div>
              <span className="text-xs font-bold text-amber-300">{isAr ? 'رتبتك الحالية' : 'Your current rank'}</span>
              <h2 className="text-xl font-black text-white">{isAr ? stats.rankTitleAr : stats.rankTitleEn}</h2>
              <p className="mt-0.5 flex items-center gap-3 text-xs text-slate-400">
                <span>{stats.xp} XP</span>
                <span className="inline-flex items-center gap-1 text-orange-300">
                  <Flame className="h-3.5 w-3.5" />
                  {isAr ? `سلسلة ${stats.streakDays} يوم` : `${stats.streakDays}-day streak`}
                </span>
                <span>{isAr ? `${stats.completedCount} تختيمة` : `${stats.completedCount} finished`}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenCompletionCard('wrapped')}
            className="pressable inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
          >
            <Sparkles className="h-4 w-4" />
            {isAr ? 'ملخص السنة PNG' : 'Highlights PNG'}
          </button>
        </div>

        {/* Wishlist Gatekeeper */}
        <div className="khatma-glass flex items-center justify-between gap-4 rounded-3xl border-emerald-500/25 p-5">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <h3 className="text-base font-extrabold text-white">
                {isAr ? 'حارس الشراء الذكي' : 'Smart purchase guard'}
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              {isAr
                ? `تفتح تصريح شراء جديد كل ${gate.ratio} تختيمات. التصاريح المتاحة الآن: `
                : `Every ${gate.ratio} completions unlock one purchase permit. Available now: `}
              <b className="text-emerald-400">{gate.availablePermits}</b>{' '}
              {isAr
                ? `(باقي ${gate.completionsUntilNextPermit} للتصريح القادم).`
                : `(${gate.completionsUntilNextPermit} to go for the next one).`}
            </p>
          </div>
          <button
            type="button"
            disabled={gate.availablePermits <= 0}
            onClick={onUseWishlistPermit}
            className="pressable shrink-0 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isAr ? 'استخدم تصريح شراء' : 'Use a purchase permit'}
          </button>
        </div>
      </div>

      {/* 52-Week Play Heatmap */}
      <div className="khatma-glass rounded-3xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white">
            {isAr ? 'خريطة نشاطك السنوية — 52 أسبوعًا' : 'Your year of play: 52 weeks'}
          </h3>
          <span className="text-[11px] text-amber-300">{isAr ? 'الأصفر الذهبي = يوم تختيم' : 'Gold = a day you finished a game'}</span>
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-2">
          {heatmap.map((day) => (
            <div
              key={day.date}
              title={isAr ? `${day.date}: ${day.minutes} دقيقة • ${day.completions} تختيمة` : `${day.date}: ${day.minutes} min • ${day.completions} finished`}
              className={`h-3 w-3 rounded-[3px] ${levelColors[day.level]}`}
            />
          ))}
        </div>
      </div>

      {/* Completed Hall of Fame */}
      <div className="khatma-glass rounded-3xl p-5">
        <div className="mb-4 flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-400" />
          <h3 className="text-base font-extrabold text-white">
            {isAr ? 'قاعة المشاهير' : 'Hall of Fame'} ({completed.length})
          </h3>
        </div>

        {completed.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isAr ? 'عند إنهاء أي لعبة بالضغط على "ختمتها"، ستُحفظ هنا مع ذكراك وشهادة التختيم!' : 'Press "I finished it" on any game to keep it here with your memory note and certificate.'}
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {completed.map((game) => (
              <div
                key={game.id}
                className="queue-row-opt flex gap-3.5 rounded-2xl border border-white/[0.07] bg-[#0b0d14] p-3.5"
              >
                <GameCover
                  appId={game.appId}
                  src={game.coverUrl}
                  alt={game.title}
                  className="h-24 w-16 shrink-0 rounded-xl"
                />
                <div className="flex flex-1 flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-black text-white" dir="auto">{game.title}</h4>
                      {game.rating && (
                        <span className="rounded-lg bg-amber-400/15 px-2 py-0.5 text-xs font-black text-amber-300">
                          {game.rating}/10
                        </span>
                      )}
                    </div>
                    {game.memoryNote && (
                      <p className="mt-1 text-xs text-slate-300">“{game.memoryNote}”</p>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenCompletionCard(game)}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/25"
                    >
                      <ImageIcon className="h-3 w-3" />
                      {isAr ? 'بطاقة التختيم PNG' : 'Certificate PNG'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenExternal(getBackloggdGameUrl(game.title))}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/15"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {isAr ? 'تسجيل في Backloggd' : 'Log in Backloggd'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Steam Screenshots Memory Wall */}
      <div className="khatma-glass rounded-3xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-cyan-400" />
            <h3 className="text-base font-extrabold text-white">
              {isAr ? 'جدار ذكريات لقطات الشاشة من Steam' : 'Steam screenshots'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onScanScreenshots}
            className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-cyan-400"
          >
            {isAr ? 'مسح مجلد لقطات Steam' : 'Scan Steam screenshots'}
          </button>
        </div>

        {screenshots.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isAr ? 'اضغط "مسح مجلد لقطات Steam" لجلب لقطاتك المحلية من مجلد Steam/userdata بأمان.' : 'Press "Scan Steam screenshots" to show the screenshots saved in your Steam folder.'}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {screenshots.slice(0, 12).map((shot) => (
              <div
                key={shot.id}
                className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950"
              >
                <img
                  src={shot.mediaUrl}
                  alt={`App ${shot.appId}`}
                  loading="lazy"
                  className="h-32 w-full object-cover"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
