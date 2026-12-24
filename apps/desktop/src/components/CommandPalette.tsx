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
import {
  getRemainingHours,
  type CompletionStyle,
  type GameItem,
  type LanguageCode,
  type ThemeId,
} from '@khatma/shared';
import { QUESTA_THEMES } from '../lib/themes.js';
import { useDialog } from '../lib/useDialog.js';
import { GameCover } from './GameCover.js';

interface Props {
  open: boolean;
  games: GameItem[];
  currentTheme?: ThemeId;
  language: LanguageCode;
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
  language,
  defaultStyle,
  onClose,
  onLaunchSteam,
  onSelectGame,
  onSelectTheme,
  onAction,
}) => {
  const [query, setQuery] = useState('');
  const isAr = language === 'ar';
  const dialog = useDialog(open, onClose);

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const q = query.trim().toLowerCase();
  const matchedGames = useMemo(() => {
    if (!q) return games.slice(0, 6);
    return games.filter((g) => g.title.toLowerCase().includes(q)).slice(0, 8);
  }, [games, q]);

  const actions = [
    {
      id: 'toggleZen' as const,
      label: isAr ? 'تبديل وضع التركيز (Zen Mode)' : 'Toggle Zen mode',
      icon: <Focus className="h-4 w-4 text-amber-400" />,
    },
    {
      id: 'scanLocal' as const,
      label: isAr ? 'مسح ألعاب Steam المثبتة محليًا' : 'Scan installed Steam games',
      icon: <HardDriveDownload className="h-4 w-4 text-emerald-400" />,
    },
    {
      id: 'syncApi' as const,
      label: isAr ? 'مزامنة كامل المكتبة عبر Steam Web API' : 'Sync the full library with the Steam Web API',
      icon: <RefreshCw className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />,
    },
    {
      id: 'antiBurnout' as const,
      label: isAr ? 'إعادة الترتيب الذكي ضد الملل (Anti-Burnout)' : 'Smart anti-burnout reorder',
      icon: <Sparkles className="h-4 w-4 text-sky-400" />,
    },
    {
      id: 'discover' as const,
      label: isAr ? 'الانتقال للفرز السريع وعجلة الحظ والبطولة' : 'Go to quick sort, wheel and tournament',
      icon: <Compass className="h-4 w-4 text-amber-400" />,
    },
    {
      id: 'exportIcs' as const,
      label: isAr ? 'تصدير جدول التختيم كملف تقويم (.ics)' : 'Export the schedule as a calendar file (.ics)',
      icon: <Calendar className="h-4 w-4 text-amber-300" />,
    },
    {
      id: 'settings' as const,
      label: isAr ? 'فتح الإعدادات والمظهر والأمان' : 'Open settings, theme and security',
      icon: <Settings className="h-4 w-4 text-slate-300" />,
    },
  ].filter((a) => a.label.toLowerCase().includes(q));
  const themes = QUESTA_THEMES.filter((t) => `${t.nameAr} ${t.nameEn}`.toLowerCase().includes(q));

  // Arrow keys walk through the results, Enter in the search box runs the first one
  const onNavigate = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-result]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Enter') {
      if (at === -1 && e.target instanceof HTMLInputElement) items[0]?.click();
      return;
    }
    e.preventDefault();
    items[(at + (e.key === 'ArrowDown' ? 1 : at === -1 ? 0 : -1) + items.length) % items.length]?.focus();
  };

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
            {...dialog}
            aria-label={isAr ? 'بحث سريع أو أمر' : 'Search or run a command'}
            onKeyDown={onNavigate}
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
                placeholder={isAr ? 'ابحث عن لعبة أو أمر أو ثيم... (Ctrl+K)' : 'Search for a game, command or theme... (Ctrl+K)'}
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-400"
                style={{ outline: 'none' }}
              />
              <button
                type="button"
                onClick={onClose}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[460px] space-y-4 overflow-y-auto p-3">
              {matchedGames.length > 0 && (
                <div>
                  <p className="mb-1.5 px-2 text-[11px] font-bold text-slate-400">
                    {isAr ? 'الألعاب' : 'Games'} ({matchedGames.length})
                  </p>
                  <div className="space-y-1">
                    {matchedGames.map((g) => (
                      <div
                        key={g.id}
                        className="flex items-center justify-between rounded-xl px-2.5 py-2 transition-colors hover:bg-white/[0.05]"
                      >
                        <button
                          type="button"
                          data-result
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
                            <p className="text-xs font-bold text-white" dir="auto">{g.title}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {isAr
                                ? `باقي ~${getRemainingHours(g, defaultStyle)} ساعة`
                                : `~${getRemainingHours(g, defaultStyle)} h left`}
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
                            aria-label={isAr ? `تشغيل ${g.title}` : `Launch ${g.title}`}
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

              {matchedGames.length + themes.length + actions.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-slate-400">
                  {isAr ? 'لا توجد نتائج. جرّب كلمة أخرى.' : 'No results. Try another word.'}
                </p>
              )}

              {/* Quick Theme Switcher */}
              <div hidden={themes.length === 0}>
                <p className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-bold text-slate-400">
                  <Palette className="h-3 w-3" />
                  {isAr ? 'تبديل المظهر الفوري' : 'Switch theme'}
                </p>
                <div className="grid grid-cols-5 gap-1.5 px-1">
                  {themes.map((t) => {
                    const active = (currentTheme ?? 'obsidian-gold') === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        data-result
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
                        <span className="truncate max-w-full">{isAr ? t.nameAr : t.nameEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div hidden={actions.length === 0}>
                <p className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-bold text-slate-400">
                  <Command className="h-3 w-3" />
                  {isAr ? 'أوامر سريعة' : 'Quick commands'}
                </p>
                <div className="space-y-1">
                  {actions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      data-result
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
