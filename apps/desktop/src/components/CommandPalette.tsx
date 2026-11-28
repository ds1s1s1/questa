import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Calendar,
  Command,
  Compass,
  Focus,
  HardDriveDownload,
  Palette,
  Play,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { getRemainingHours, type CompletionStyle, type GameItem, type ThemeId } from '@khatma/shared';
import { QUESTA_THEMES } from '../lib/themes.js';
import { GameCover } from './GameCover.js';

interface Props {
  open: boolean;
  games: GameItem[];
  currentTheme?: ThemeId;
  defaultStyle?: CompletionStyle;
  onClose: () => void;
  onLaunchSteam: (appId: number) => void;
  onSelectGame: (game: GameItem) => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onAction: (
    action:
      | 'scanLocal'
      | 'syncApi'
      | 'antiBurnout'
      | 'discover'
      | 'exportIcs'
      | 'settings'
      | 'toggleZen'
  ) => void;
}

export const CommandPalette: React.FC<Props> = ({
  open,
  games,
  currentTheme,
  defaultStyle,
  onClose,
  onLaunchSteam,
  onSelectGame,
  onSelectTheme,
  onAction,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const matchedGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return games.slice(0, 6);
    return games.filter((g) => g.title.toLowerCase().includes(q)).slice(0, 8);
  }, [games, query]);

  const actions = [
    {
      id: 'toggleZen' as const,
      label: 'تبديل وضع التركيز (Zen Mode)',
      icon: <Focus className="h-4 w-4 text-amber-400" />,
    },
    {
      id: 'scanLocal' as const,
      label: 'مسح ألعاب Steam المثبتة محليًا',
      icon: <HardDriveDownload className="h-4 w-4 text-emerald-400" />,
    },
    {
      id: 'syncApi' as const,
      label: 'مزامنة كامل المكتبة عبر Steam Web API',
      icon: <RefreshCw className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />,
    },
    {
      id: 'antiBurnout' as const,
      label: 'إعادة الترتيب الذكي ضد الملل (Anti-Burnout)',
      icon: <Sparkles className="h-4 w-4 text-sky-400" />,
    },
    {
      id: 'discover' as const,
      label: 'الانتقال للفرز السريع وعجلة الحظ والبطولة',
      icon: <Compass className="h-4 w-4 text-amber-400" />,
    },
    {
      id: 'exportIcs' as const,
      label: 'تصدير جدول التختيم كملف تقويم (.ics)',
      icon: <Calendar className="h-4 w-4 text-amber-300" />,
    },
    {
      id: 'settings' as const,
      label: 'فتح الإعدادات والمظهر والأمان',
      icon: <Settings className="h-4 w-4 text-slate-300" />,
    },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-4 pt-20 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="khatma-glass w-full max-w-xl overflow-hidden rounded-3xl"
          >
            <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3.5">
              <Search className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث عن لعبة أو أمر أو ثيم... (Ctrl+K)"
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[460px] space-y-4 overflow-y-auto p-3">
              {matchedGames.length > 0 && (
                <div>
                  <p className="mb-1.5 px-2 text-[11px] font-bold text-slate-400">
                    الألعاب ({matchedGames.length})
                  </p>
                  <div className="space-y-1">
                    {matchedGames.map((g) => (
                      <div
                        key={g.id}
                        className="flex items-center justify-between rounded-xl px-2.5 py-2 transition-colors hover:bg-white/[0.05]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectGame(g);
                            onClose();
                          }}
                          className="flex flex-1 items-center gap-3 text-start"
                        >
                          <GameCover
                            appId={g.appId}
                            src={g.coverUrl}
                            alt={g.title}
                            className="aspect-[2/3] w-7 rounded"
                          />
                          <div>
                            <p className="text-xs font-bold text-white">{g.title}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              باقي ~{getRemainingHours(g, defaultStyle)} ساعة
                            </p>
                          </div>
                        </button>
                        {g.appId && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onLaunchSteam(g.appId!);
                              onClose();
                            }}
                            aria-label={`تشغيل ${g.title}`}
                            className="pressable rounded-lg p-2"
                            style={{
                              backgroundColor: 'var(--khatma-accent-soft)',
                              color: 'var(--khatma-accent)',
                            }}
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Theme Switcher */}
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-bold text-slate-400">
                  <Palette className="h-3 w-3" />
                  تبديل المظهر الفوري
                </p>
                <div className="grid grid-cols-5 gap-1.5 px-1">
                  {QUESTA_THEMES.map((t) => {
                    const active = (currentTheme ?? 'obsidian-gold') === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          onSelectTheme(t.id);
                          onClose();
                        }}
                        className={`pressable flex flex-col items-center gap-1 rounded-xl border p-2 text-[10px] font-bold ${
                          active ? 'border-[var(--khatma-accent)]' : 'border-white/10'
                        }`}
                        style={{
                          backgroundColor: t.surface,
                          color: t.isLight ? '#0f172a' : '#f8fafc',
                        }}
                      >
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: t.accent }}
                        />
                        <span className="truncate max-w-full">{t.nameAr}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-bold text-slate-400">
                  <Command className="h-3 w-3" />
                  أوامر سريعة
                </p>
                <div className="space-y-1">
                  {actions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => {
                        onAction(act.id);
                        onClose();
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.06]"
                    >
                      {act.icon}
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
