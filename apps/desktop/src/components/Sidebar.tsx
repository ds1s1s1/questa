import React, { useState, useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import {
  Compass,
  Focus,
  HardDriveDownload,
  Home,
  Library,
  ListOrdered,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RefreshCw,
  Settings,
  Trophy,
  Users,
} from 'lucide-react';
import {
  computeProfileStats,
  formatDisplayDate,
  getRemainingHours,
  isNearFinish,
  type CompletionStyle,
  type GameItem,
  type PlaySession,
  type ScheduledGameEntry,
} from '@khatma/shared';
import { RankInsignia } from './BrandMark.js';
import { GameCover } from './GameCover.js';

export type TabKey = 'home' | 'queue' | 'library' | 'discover' | 'social' | 'hall';

interface Props {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  games: GameItem[];
  sessions: PlaySession[];
  schedule: ScheduledGameEntry[];
  defaultStyle?: CompletionStyle;
  isArabic: boolean;
  zenMode: boolean;
  onToggleZenMode: () => void;
  onLaunchSteam: (appId: number) => void;
  onScanLocal: () => void;
  onSyncApi: () => void;
  onOpenSettings: () => void;
}

// A small or heavily scaled screen gives the page the room and keeps the icons
const narrowWindow = window.matchMedia('(max-width: 1023px)');
const watchNarrow = (onChange: () => void) => {
  narrowWindow.addEventListener('change', onChange);
  return () => narrowWindow.removeEventListener('change', onChange);
};

export const Sidebar: React.FC<Props> = React.memo(({
  activeTab,
  onSelectTab,
  games,
  sessions,
  schedule,
  defaultStyle,
  isArabic,
  zenMode,
  onToggleZenMode,
  onLaunchSteam,
  onScanLocal,
  onSyncApi,
  onOpenSettings,
}) => {
  const [folded, setFolded] = useState(false);
  const narrow = useSyncExternalStore(watchNarrow, () => narrowWindow.matches);
  const collapsed = folded || narrow;

  const stats = computeProfileStats(games, sessions);
  const nowPlaying = schedule[0];
  const totalRemaining = schedule.reduce((s, e) => s + e.remainingHours, 0).toFixed(1);
  const rawFinalEta = schedule[schedule.length - 1]?.projectedEndDate;
  const finalEta = rawFinalEta ? formatDisplayDate(rawFinalEta, isArabic ? 'ar' : 'en') : '—';

  const navItems: Array<{
    key: TabKey;
    labelAr: string;
    labelEn: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { key: 'home', labelAr: 'لوحة القيادة', labelEn: 'Command', icon: <Home className="h-4 w-4" /> },
    {
      key: 'queue',
      labelAr: 'جدول التختيم',
      labelEn: 'Completion Schedule',
      icon: <ListOrdered className="h-4 w-4" />,
      badge: schedule.length,
    },
    {
      key: 'library',
      labelAr: 'مكتبة الألعاب',
      labelEn: 'Games Library',
      icon: <Library className="h-4 w-4" />,
      badge: games.length,
    },
    {
      key: 'discover',
      labelAr: 'الاستكشاف والفرز',
      labelEn: 'Discover',
      icon: <Compass className="h-4 w-4" />,
    },
    {
      key: 'social',
      labelAr: 'بروفايل Steam والأخويا',
      labelEn: 'Profile & Friends',
      icon: <Users className="h-4 w-4" />,
    },
    {
      key: 'hall',
      labelAr: 'قاعة المشاهير',
      labelEn: 'Hall of Fame',
      icon: <Trophy className="h-4 w-4" />,
      badge: stats.completedCount,
    },
  ];

  const nowRemaining = nowPlaying ? getRemainingHours(nowPlaying.game, defaultStyle) : 0;
  const nowNearFinish = nowPlaying ? isNearFinish(nowPlaying.game, defaultStyle) : false;

  return (
    <aside
      className={`sticky top-10 flex h-[calc(100vh-40px)] shrink-0 flex-col justify-between gap-4 overflow-x-hidden overflow-y-auto border-e border-white/[0.07] bg-[var(--khatma-surface)]/95 p-3 transition-[width] duration-200 ${
        collapsed ? 'w-[76px]' : 'w-64'
      }`}
    >
      <div className="space-y-4">
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between'} px-1`}>
          {!collapsed && (
            <span className="text-[11px] font-bold tracking-wide text-slate-400">
              {isArabic ? 'التنقل' : 'Navigation'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setFolded((v) => !v)}
            aria-label={isArabic ? 'طي الشريط الجانبي' : 'Toggle sidebar'}
            title={isArabic ? 'طي / توسيع الشريط الجانبي' : 'Collapse / Expand sidebar'}
            className="hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white lg:inline-flex"
          >
            {collapsed ? (
              <PanelRightOpen className="h-4 w-4" />
            ) : (
              <PanelRightClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation with spring indicator */}
        <nav className="space-y-1" aria-label={isArabic ? 'التنقل الرئيسي' : 'Main Navigation'}>
          {navItems.map((item) => {
            const active = activeTab === item.key;
            const label = isArabic ? item.labelAr : item.labelEn;
            return (
              <button
                key={item.key}
                type="button"
                title={collapsed ? label : undefined}
                aria-label={label}
                onClick={() => onSelectTab(item.key)}
                className={`pressable relative flex w-full items-center rounded-xl text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  collapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3.5 py-2.5'
                } ${active ? '' : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'}`}
                style={active ? { color: 'var(--khatma-accent-fg)' } : undefined}
              >
                {active && (
                  <motion.div
                    layoutId="activeTabIndicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl shadow-lg"
                    style={{
                      backgroundColor: 'var(--khatma-accent)',
                      boxShadow: '0 8px 24px -8px var(--khatma-accent-soft)',
                    }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-2.5">
                  {item.icon}
                  {!collapsed && <span className="truncate">{label}</span>}
                </span>
                {!collapsed && typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`relative z-10 rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                      active ? 'bg-black/15' : 'bg-white/[0.07] text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Telemetry Summary Card */}
        {!collapsed && (
          <div className="khatma-glass space-y-2.5 rounded-2xl p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{isArabic ? 'الرصيد المتبقي' : 'Backlog Remaining'}</span>
              <span className="font-black text-white tabular-nums">
                {totalRemaining} {isArabic ? 'س' : 'h'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{isArabic ? 'نهاية الجدول' : 'Full Finish ETA'}</span>
              <span className="font-bold text-amber-300 tabular-nums">{finalEta}</span>
            </div>
            <div className="border-t border-white/[0.06] pt-2">
              <div className="flex items-center gap-2.5">
                <RankInsignia xp={stats.xp} className="h-9 w-9 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold text-white">
                    {isArabic ? stats.rankTitleAr : stats.rankTitleEn}
                  </p>
                  <p
                    className="text-[10px] font-bold tabular-nums"
                    style={{ color: 'var(--khatma-accent)' }}
                  >
                    {stats.xp} XP
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mini Now Playing Card */}
        {nowPlaying && (
          <div className="khatma-glass overflow-hidden rounded-2xl p-2.5">
            {collapsed ? (
              <div className="flex flex-col items-center gap-2">
                <GameCover
                  appId={nowPlaying.game.appId}
                  src={nowPlaying.game.coverUrl}
                  alt={nowPlaying.game.title}
                  className="aspect-[2/3] w-10 rounded-lg"
                />
                {nowPlaying.game.appId && (
                  <button
                    type="button"
                    onClick={() => onLaunchSteam(nowPlaying.game.appId!)}
                    title={nowPlaying.game.title}
                    aria-label={isArabic ? 'تشغيل اللعبة الحالية' : 'Launch current game'}
                    className="pressable rounded-lg p-1.5"
                    style={{
                      backgroundColor: 'var(--khatma-accent)',
                      color: 'var(--khatma-accent-fg)',
                    }}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <GameCover
                  appId={nowPlaying.game.appId}
                  src={nowPlaying.game.coverUrl}
                  alt={nowPlaying.game.title}
                  className="aspect-[2/3] w-10 shrink-0 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <span
                    className="flex items-center gap-1.5 text-[10px] font-bold"
                    style={{ color: 'var(--khatma-accent)' }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: 'var(--khatma-accent)',
                        boxShadow: '0 0 8px var(--khatma-accent)',
                      }}
                    />
                    {isArabic ? 'تحت اللعب الآن' : 'Now Playing'}
                  </span>
                  <p className="truncate text-xs font-extrabold text-white" dir="auto">
                    {nowPlaying.game.title}
                  </p>
                  <p className="text-[10px] text-slate-400 tabular-nums">
                    {nowNearFinish
                      ? isArabic
                        ? 'قريب من النهاية'
                        : 'Near Finish'
                      : isArabic
                        ? `باقي ~${nowRemaining} س`
                        : `~${nowRemaining}h left`}
                  </p>
                </div>
                {nowPlaying.game.appId && (
                  <button
                    type="button"
                    onClick={() => onLaunchSteam(nowPlaying.game.appId!)}
                    aria-label={isArabic ? 'تشغيل اللعبة الحالية' : 'Launch current game'}
                    className="pressable rounded-xl p-2"
                    style={{
                      backgroundColor: 'var(--khatma-accent)',
                      color: 'var(--khatma-accent-fg)',
                    }}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sync, Zen Mode & Settings Dock */}
      <div className="space-y-2 border-t border-white/[0.06] pt-3">
        {!collapsed && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onScanLocal}
              className="pressable flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-[11px] font-bold text-slate-200 transition-colors hover:border-white/20 hover:bg-white/[0.06]"
            >
              <HardDriveDownload className="h-3.5 w-3.5 text-emerald-400" />
              {isArabic ? 'مسح محلي' : 'Scan'}
            </button>
            <button
              type="button"
              onClick={onSyncApi}
              className="pressable flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-[11px] font-bold text-slate-200 transition-colors hover:border-white/20 hover:bg-white/[0.06]"
            >
              <RefreshCw className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
              {isArabic ? 'مزامنة API' : 'Sync API'}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleZenMode}
          title={isArabic ? 'وضع التركيز (Zen Mode)' : 'Focus / Zen Mode'}
          className={`pressable flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
            zenMode
              ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
              : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:bg-white/[0.06] hover:text-white'
          }`}
        >
          <Focus className="h-3.5 w-3.5" />
          {!collapsed && (isArabic ? 'وضع التركيز (Zen)' : 'Zen Mode')}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title={isArabic ? 'الإعدادات' : 'Settings'}
          className="pressable flex w-full items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:border-white/20 hover:bg-white/[0.06]"
        >
          <Settings className="h-3.5 w-3.5 text-slate-400" />
          {!collapsed && (isArabic ? 'الإعدادات والربط' : 'Settings')}
        </button>
      </div>
    </aside>
  );
});
Sidebar.displayName = 'Sidebar';
