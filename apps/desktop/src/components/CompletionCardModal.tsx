import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  ImagePlus,
  Layout,
  Palette,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  computeProfileStats,
  formatDisplayDate,
  localDateKey,
  type AchievementItem,
  type CertificateAspectRatio,
  type CertificateBgSource,
  type CertificatePreferences,
  type CertificateRatingStyle,
  type CertificateTemplateId,
  type CertificateVisibility,
  type GameItem,
  type LanguageCode,
  type LocalScreenshot,
  type PlaySession,
  type UserProfile,
} from '@khatma/shared';
import {
  CERTIFICATE_DIMENSIONS,
  CERTIFICATE_TEMPLATES,
  clearCanvasImages,
  DEFAULT_CERTIFICATE_PREFS,
  renderCompletionCertificate,
  type CertificateRenderContent,
} from '../lib/certificateRenderer.js';
import { useDialog } from '../lib/useDialog.js';
import { QuestaSelect, type QuestaSelectOption } from './QuestaSelect.js';

interface Props {
  target: GameItem | 'wrapped' | null;
  profile: UserProfile;
  games: GameItem[];
  sessions: PlaySession[];
  language?: LanguageCode;
  savedPrefs?: CertificatePreferences;
  onSavePrefs?: (next: CertificatePreferences) => void;
  onPickMedia?: () => Promise<{ url: string; mediaType: 'image' | 'video' } | null>;
  onClose: () => void;
}

type StudioTab = 'template' | 'visuals' | 'content' | 'elements';

const TAG_PRESETS_AR = ['تختيم كامل 100%', 'صعوبة عالية', 'أول تجربة', 'تحفة فنية'];
const TAG_PRESETS_EN = ['100% Completed', 'Hard Mode', 'First Playthrough', 'Masterpiece'];

const VISIBILITY_ITEMS: Array<{ key: keyof CertificateVisibility; ar: string; en: string }> = [
  { key: 'poster', ar: 'غلاف اللعبة (2:3)', en: '2:3 Game Poster' },
  { key: 'avatar', ar: 'أفاتار اللاعب', en: 'Player Avatar' },
  { key: 'rating', ar: 'شارة التقييم', en: 'Rating Badge' },
  { key: 'hours', ar: 'ساعات اللعب', en: 'Hours Played' },
  { key: 'date', ar: 'تاريخ التختيم', en: 'Completion Date' },
  { key: 'achievements', ar: 'عدد الإنجازات', en: 'Achievements Count' },
  { key: 'tag', ar: 'وسم التختيم المخصص', en: 'Custom Tag' },
  { key: 'quote', ar: 'الاقتباس / الذكرى', en: 'Personal Quote' },
  { key: 'frame', ar: 'الإطار الزخرفي', en: 'Decorative Frame' },
  { key: 'brandMark', ar: 'شعار كويستا الهندسي', en: 'Questa Geometric Mark' },
];

const SliderControl: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="font-semibold text-slate-300">{label}</span>
      <span className="font-mono font-bold text-white tabular-nums">
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-[var(--khatma-accent)]"
    />
  </div>
);

export const CompletionCardModal: React.FC<Props> = ({
  target,
  profile,
  games,
  sessions,
  language = 'ar',
  savedPrefs,
  onSavePrefs,
  onPickMedia,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsavedPrefs = useRef<(() => void) | null>(null);
  const uiAr = language === 'ar';
  const dialog = useDialog(Boolean(target), onClose);

  const [studioTab, setStudioTab] = useState<StudioTab>('template');
  const [prefs, setPrefs] = useState<CertificatePreferences>(() => ({
    ...DEFAULT_CERTIFICATE_PREFS,
    language,
    ...(savedPrefs ?? {}),
    visibility: {
      ...DEFAULT_CERTIFICATE_PREFS.visibility,
      ...(savedPrefs?.visibility ?? {}),
    },
  }));

  const [topLabel, setTopLabel] = useState('');
  const [gameTitle, setGameTitle] = useState('');
  const [rating, setRating] = useState(9);
  const [hoursPlayed, setHoursPlayed] = useState('0');
  const [completionDate, setCompletionDate] = useState('');
  const [customTag, setCustomTag] = useState('');
  const [quote, setQuote] = useState('');
  const [playerName, setPlayerName] = useState(profile.displayName || 'Player');
  const [playerHandle, setPlayerHandle] = useState(profile.username ? `@${profile.username}` : '');
  const [customBgUrl, setCustomBgUrl] = useState<string | undefined>(undefined);
  const [selectedScreenshotUrl, setSelectedScreenshotUrl] = useState<string | undefined>(undefined);
  const [gameScreenshots, setGameScreenshots] = useState<LocalScreenshot[]>([]);
  const [gameAchievements, setGameAchievements] = useState<AchievementItem[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const stats = useMemo(() => {
    const all = computeProfileStats(games, sessions);
    if (target !== 'wrapped') return all;
    // The year card counts this year only; rank and XP stay lifetime values
    const thisYear = (iso?: string) =>
      Boolean(iso) && new Date(iso!).getFullYear() === new Date().getFullYear();
    const finished = games.filter((g) => g.status === 'completed' && thisYear(g.completedAt));
    const tracked = sessions.filter((s) => thisYear(s.startedAt));
    const minutes = tracked.length
      ? tracked.reduce((sum, s) => sum + s.durationMinutes, 0)
      : finished.reduce((sum, g) => sum + (g.playtimeMinutes || 0), 0);
    return { ...all, completedCount: finished.length, totalHoursLogged: Math.round(minutes / 60) };
  }, [games, sessions, target]);

  // Initialize editable fields when target changes
  useEffect(() => {
    if (!target) return;
    const mergedPrefs: CertificatePreferences = {
      ...DEFAULT_CERTIFICATE_PREFS,
      language,
      ...(savedPrefs ?? {}),
      visibility: {
        ...DEFAULT_CERTIFICATE_PREFS.visibility,
        ...(savedPrefs?.visibility ?? {}),
      },
    };
    setPrefs(mergedPrefs);
    setStatusMsg('');
    setCopied(false);

    const certAr = mergedPrefs.language === 'ar';
    const isoToday = localDateKey(new Date());
    let current = true;

    setPlayerName(profile.displayName || 'Player');
    setPlayerHandle(profile.username ? `@${profile.username}` : '');

    if (target === 'wrapped') {
      setTopLabel(certAr ? 'ملخص السنة الرسمي — كويستا' : 'OFFICIAL YEAR WRAPPED');
      setGameTitle(certAr ? `رحلة ${profile.displayName} في ${new Date().getFullYear()}` : `${profile.displayName} — ${new Date().getFullYear()} Wrapped`);
      setRating(10);
      setHoursPlayed(String(stats.totalHoursLogged));
      setCompletionDate(formatDisplayDate(isoToday, mergedPrefs.language));
      setCustomTag(certAr ? `${stats.completedCount} تختيمة` : `${stats.completedCount} Completed`);
      setQuote(certAr ? stats.rankTitleAr : stats.rankTitleEn);
      setGameScreenshots([]);
      setGameAchievements([]);
      setSelectedScreenshotUrl(undefined);
    } else {
      const doneIso = target.completedAt ? localDateKey(new Date(target.completedAt)) : isoToday;
      const hrs = Number((Math.max(0, target.playtimeMinutes || 0) / 60).toFixed(1));
      setTopLabel(certAr ? 'شهادة تختيم رسمية' : 'OFFICIAL COMPLETION');
      setGameTitle(target.title);
      setRating(typeof target.rating === 'number' ? target.rating : 9);
      setHoursPlayed(hrs > 0 ? String(hrs) : String(target.estimatedHours || 0));
      setCompletionDate(formatDisplayDate(doneIso, mergedPrefs.language));
      setCustomTag(certAr ? 'تختيم كامل' : 'Completed');
      setQuote(target.memoryNote || '');
      setSelectedScreenshotUrl(undefined);

      if (target.appId && window.khatma) {
        void window.khatma
          .scanScreenshots(target.appId)
          .then((list) => {
            if (!current) return;
            setGameScreenshots(list);
            if (list[0]) setSelectedScreenshotUrl(list[0].mediaUrl);
          })
          .catch(() => current && setGameScreenshots([]));
        void window.khatma
          .fetchAchievements(target.appId)
          .then((list) => current && setGameAchievements(list))
          .catch(() => current && setGameAchievements([]));
      } else {
        setGameScreenshots([]);
        setGameAchievements([]);
      }
    }
    return () => {
      current = false;
    };
  }, [target, profile.displayName, profile.username, language]);

  // Persist user preferences debounced to questa.db
  const updatePrefs = (updater: (prev: CertificatePreferences) => CertificatePreferences) => {
    setPrefs((prev) => {
      const next = updater(prev);
      if (onSavePrefs) {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        unsavedPrefs.current = () => {
          unsavedPrefs.current = null;
          onSavePrefs(next);
        };
        saveTimerRef.current = setTimeout(() => unsavedPrefs.current?.(), 350);
      }
      return next;
    });
  };

  // Closing the studio right after a change must not lose it
  useEffect(() => {
    if (!target) return;
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      unsavedPrefs.current?.();
      clearCanvasImages();
    };
  }, [target]);

  const applyTemplate = (tplId: CertificateTemplateId) => {
    const found = CERTIFICATE_TEMPLATES.find((t) => t.id === tplId);
    if (!found) return;
    updatePrefs((prev) => ({
      ...prev,
      template: found.id,
      accentColor: found.accentColor,
      textColor: found.textColor,
      bgTintColor: found.bgTintColor,
      bgBlur: found.bgBlur,
      bgDim: found.bgDim,
      borderWidth: found.borderWidth,
      cornerRadius: found.cornerRadius,
    }));
  };

  const handleCertLanguageSwitch = (lang: LanguageCode) => {
    updatePrefs((prev) => ({ ...prev, language: lang }));
    const isArCert = lang === 'ar';
    if (topLabel === 'شهادة تختيم رسمية' || topLabel === 'OFFICIAL COMPLETION') {
      setTopLabel(isArCert ? 'شهادة تختيم رسمية' : 'OFFICIAL COMPLETION');
    }
    if (topLabel === 'ملخص السنة الرسمي — كويستا' || topLabel === 'OFFICIAL YEAR WRAPPED') {
      setTopLabel(isArCert ? 'ملخص السنة الرسمي — كويستا' : 'OFFICIAL YEAR WRAPPED');
    }
    if (target && target !== 'wrapped') {
      const doneIso = localDateKey(target.completedAt ? new Date(target.completedAt) : new Date());
      setCompletionDate(formatDisplayDate(doneIso, lang));
    }
  };

  const renderContent: CertificateRenderContent = useMemo(() => {
    const isWrapped = target === 'wrapped';
    const unlockedCount = gameAchievements.filter((a) => a.achieved).length;
    const heroFallback =
      !isWrapped && target?.appId
        ? target.heroUrl ||
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${target.appId}/library_hero.jpg`
        : !isWrapped
          ? target?.heroUrl
          : profile.steamBackgroundUrl;
    const posterFallback =
      !isWrapped && target?.appId
        ? target.coverUrl ||
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${target.appId}/library_600x900.jpg`
        : !isWrapped
          ? target?.coverUrl
          : undefined;

    return {
      isWrapped,
      topLabel: topLabel || (prefs.language === 'ar' ? 'شهادة تختيم رسمية' : 'OFFICIAL COMPLETION'),
      title: gameTitle || (isWrapped ? profile.displayName : target?.title || ''),
      rating,
      hoursPlayed,
      completionDate,
      customTag,
      quote,
      playerName,
      playerHandle,
      achievementsUnlocked: unlockedCount,
      achievementsTotal: gameAchievements.length,
      wrappedCompletedCount: stats.completedCount,
      wrappedXp: stats.xp,
      wrappedRank: prefs.language === 'ar' ? stats.rankTitleAr : stats.rankTitleEn,
      wrappedStreakDays: stats.streakDays,
      posterUrl: posterFallback,
      heroUrl: heroFallback,
      screenshotUrl: selectedScreenshotUrl,
      customBgUrl,
      avatarUrl: profile.avatarUrl,
    };
  }, [
    target,
    topLabel,
    gameTitle,
    rating,
    hoursPlayed,
    completionDate,
    customTag,
    quote,
    playerName,
    playerHandle,
    gameAchievements,
    stats,
    prefs.language,
    selectedScreenshotUrl,
    customBgUrl,
    profile.avatarUrl,
    profile.steamBackgroundUrl,
    profile.displayName,
  ]);

  // Live re-render whenever any option or content field changes
  useEffect(() => {
    if (!target || !canvasRef.current) return;
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (cancelled || !canvasRef.current) return;
      void renderCompletionCertificate(canvasRef.current, prefs, renderContent);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [target, prefs, renderContent]);

  if (!target) return null;

  const dims = CERTIFICATE_DIMENSIONS[prefs.aspect];

  const handleDownload = () => {
    if (!canvasRef.current) return;
    try {
      const link = document.createElement('a');
      const slug =
        target === 'wrapped'
          ? `questa-wrapped-${new Date().getFullYear()}`
          : `questa-${target.id}-${prefs.aspect.replace(':', 'x')}`;
      link.download = `${slug}.png`;
      link.href = canvasRef.current.toDataURL('image/png');
      link.click();
      setStatusMsg(uiAr ? 'تم تنزيل الشهادة بدقة 2× PNG!' : 'Downloaded 2× HiDPI PNG!');
    } catch {
      setStatusMsg(uiAr ? 'تعذر تصدير الصورة — جرب خلفية أخرى.' : 'Export failed — try another background.');
    }
  };

  const handleCopy = () => {
    if (!canvasRef.current) return;
    canvasRef.current.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        setStatusMsg(uiAr ? 'تم نسخ الشهادة للحافظة — جاهزة للصق في ديسكورد أو X!' : 'Copied PNG to clipboard!');
        setTimeout(() => setCopied(false), 2200);
      } catch {
        setStatusMsg(uiAr ? 'النسخ غير مدعوم هنا — استخدم زر التنزيل.' : 'Clipboard copy unavailable — use Download.');
      }
    }, 'image/png');
  };

  const handleReset = () => {
    const fresh: CertificatePreferences = {
      ...DEFAULT_CERTIFICATE_PREFS,
      language,
      visibility: { ...DEFAULT_CERTIFICATE_PREFS.visibility },
    };
    setPrefs(fresh);
    unsavedPrefs.current = null;
    onSavePrefs?.(fresh);
    setCustomBgUrl(undefined);
    setStatusMsg(uiAr ? 'تمت إعادة التخصيص للافتراضي.' : 'Reset to defaults.');
  };

  const bgSourceOptions: QuestaSelectOption[] = [
    { value: 'hero', label: uiAr ? 'خلفية اللعبة (Hero Artwork)' : 'Game Hero Artwork' },
    { value: 'cover', label: uiAr ? 'غلاف اللعبة المموّه' : 'Blurred Game Cover' },
    {
      value: 'screenshot',
      label: uiAr
        ? `لقطات شاشة Steam (${gameScreenshots.length})`
        : `Steam Screenshots (${gameScreenshots.length})`,
    },
    { value: 'custom', label: uiAr ? 'رفع صورة مخصصة' : 'Upload Custom Image' },
    { value: 'solid', label: uiAr ? 'لون / تدرج نقي' : 'Solid / Gradient' },
  ];

  const ratingStyleOptions: QuestaSelectOption[] = [
    { value: 'numeric', label: uiAr ? 'رقمي (9.5/10)' : 'Numeric (9.5/10)' },
    { value: 'stars', label: uiAr ? 'نجوم (★★★★★)' : '5 Stars (★★★★★)' },
    { value: 'tier', label: uiAr ? 'تصنيف (S / A / B)' : 'Tier (S / A / B)' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-md sm:p-5"
      onClick={onClose}
    >
      <motion.div
        {...dialog}
        aria-label={uiAr ? 'استوديو الشهادة' : 'Certificate studio'}
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="khatma-glass flex h-[92vh] w-full max-w-[1360px] flex-col overflow-hidden rounded-3xl border border-white/15 shadow-2xl"
      >
        {/* Top Studio Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-black/45 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Award className="h-5 w-5" style={{ color: 'var(--khatma-accent)' }} />
            <div>
              <h2 className="font-display text-sm font-black text-white sm:text-base">
                {target === 'wrapped'
                  ? uiAr
                    ? 'استوديو ملخص السنة'
                    : 'Year Wrapped Studio'
                  : uiAr
                    ? 'استوديو شهادة التختيم'
                    : 'Completion Certificate Studio'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {uiAr
                  ? 'صمّم شهادتك بالكامل — معاينة فورية وتصدير 2× HiDPI بدون اقتصاص'
                  : 'Full A-to-Z live certificate designer with 2× HiDPI PNG export'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden rounded-lg border border-white/10 bg-black/50 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-300 tabular-nums sm:inline-flex">
              {dims.w}×{dims.h} · 2× HiDPI
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={uiAr ? 'إغلاق' : 'Close'}
              className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* 2-Pane Studio Body: Live Preview + Scrollable Controls */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* LEFT / MAIN: Live Preview Stage */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between bg-[#07080c]/90 p-4 sm:p-6">
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
              <canvas
                ref={canvasRef}
                className="max-h-full max-w-full rounded-2xl shadow-2xl ring-1 ring-white/15"
                style={{
                  aspectRatio: `${dims.w} / ${dims.h}`,
                }}
              />
            </div>

            {/* Bottom Action Bar */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-bold text-slate-300 hover:border-white/25 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {uiAr ? 'إعادة للافتراضي' : 'Reset'}
                </button>
                {statusMsg && (
                  <span className="text-xs font-semibold text-amber-300">{statusMsg}</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-bold text-white hover:border-white/35"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {uiAr ? 'نسخ للحافظة' : 'Copy PNG'}
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="pressable inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-black shadow-lg"
                  style={{
                    backgroundColor: 'var(--khatma-accent)',
                    color: 'var(--khatma-accent-fg)',
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  {uiAr ? 'تنزيل PNG عالي الدقة' : 'Download 2× PNG'}
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT / SIDE: Scrollable Customization Controls */}
          <aside className="flex w-full shrink-0 flex-col border-t border-white/[0.08] bg-[#0c0e15] md:w-[300px] md:border-t-0 md:border-s lg:w-[400px]">
            {/* 4 Control Tabs */}
            <div className="grid grid-cols-4 gap-1 border-b border-white/[0.08] bg-black/30 p-2">
              {(
                [
                  ['template', uiAr ? 'القالب' : 'Template', <Layout className="h-3.5 w-3.5" key="t" />],
                  ['visuals', uiAr ? 'الخلفية' : 'Visuals', <Palette className="h-3.5 w-3.5" key="v" />],
                  ['content', uiAr ? 'المحتوى' : 'Content', <Edit3 className="h-3.5 w-3.5" key="c" />],
                  ['elements', uiAr ? 'العناصر' : 'Elements', <Eye className="h-3.5 w-3.5" key="e" />],
                ] as const
              ).map(([key, label, icon]) => {
                const active = studioTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStudioTab(key)}
                    className={`pressable flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-bold transition-colors ${
                      active ? '' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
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
                    {icon}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {/* TAB 1: TEMPLATE & FORMAT */}
              {studioTab === 'template' && (
                <>
                  <div className="space-y-2">
                    <p className="text-[11px] font-extrabold text-slate-300">
                      {uiAr ? 'اختر قالب الشهادة (5 تصميمات)' : 'Certificate Template (5 Presets)'}
                    </p>
                    <div className="space-y-1.5">
                      {CERTIFICATE_TEMPLATES.map((tpl) => {
                        const active = prefs.template === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => applyTemplate(tpl.id)}
                            className={`pressable flex w-full items-center justify-between gap-3 rounded-xl border p-2.5 text-start transition-colors ${
                              active
                                ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)]'
                                : 'border-white/10 bg-black/35 hover:border-white/25'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className="h-8 w-8 shrink-0 rounded-lg border border-white/20"
                                style={{
                                  background: `linear-gradient(135deg, ${tpl.bgTintColor} 35%, ${tpl.accentColor} 100%)`,
                                }}
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-extrabold text-white">
                                  {uiAr ? tpl.labelAr : tpl.labelEn}
                                </p>
                                <p className="truncate text-[10px] text-slate-400">{uiAr ? tpl.descAr : tpl.descEn}</p>
                              </div>
                            </div>
                            {active && (
                              <Check
                                className="h-4 w-4 shrink-0"
                                style={{ color: 'var(--khatma-accent)' }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-white/[0.06] pt-3">
                    <p className="text-[11px] font-extrabold text-slate-300">
                      {uiAr ? 'مقاس التصدير (Aspect Ratio)' : 'Export Format'}
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['16:9', '16:9', uiAr ? 'ديسكورد / X' : 'Landscape'],
                          ['1:1', '1:1', uiAr ? 'مربع' : 'Square'],
                          ['9:16', '9:16', uiAr ? 'ستوري' : 'Story'],
                        ] as Array<[CertificateAspectRatio, string, string]>
                      ).map(([ratio, main, sub]) => {
                        const active = prefs.aspect === ratio;
                        return (
                          <button
                            key={ratio}
                            type="button"
                            onClick={() => updatePrefs((p) => ({ ...p, aspect: ratio }))}
                            className={`pressable rounded-xl border py-2 text-center transition-colors ${
                              active
                                ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                                : 'border-white/10 bg-black/35 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <p className="font-display text-xs font-black">{main}</p>
                            <p className="text-[10px] text-slate-400">{sub}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-white/[0.06] pt-3">
                    <p className="text-[11px] font-extrabold text-slate-300">
                      {uiAr ? 'لغة الشهادة' : 'Certificate Language'}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['ar', 'العربية (RTL)'],
                          ['en', 'English (LTR)'],
                        ] as Array<[LanguageCode, string]>
                      ).map(([code, lbl]) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => handleCertLanguageSwitch(code)}
                          className={`pressable rounded-xl border py-2 text-xs font-bold ${
                            prefs.language === code
                              ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                              : 'border-white/10 bg-black/35 text-slate-400 hover:text-white'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* TAB 2: BACKGROUND & VISUALS */}
              {studioTab === 'visuals' && (
                <>
                  <div className="space-y-2">
                    <p className="text-[11px] font-extrabold text-slate-300">
                      {uiAr ? 'مصدر خلفية الشهادة' : 'Background Source'}
                    </p>
                    <QuestaSelect
                      value={prefs.bgSource}
                      options={bgSourceOptions}
                      ariaLabel={uiAr ? 'مصدر الخلفية' : 'Background Source'}
                      onChange={(v) =>
                        updatePrefs((p) => ({ ...p, bgSource: v as CertificateBgSource }))
                      }
                    />

                    {prefs.bgSource === 'screenshot' && (
                      <div className="space-y-1.5 pt-1">
                        {gameScreenshots.length === 0 ? (
                          <p className="rounded-xl border border-dashed border-white/10 p-3 text-[11px] text-slate-400">
                            {uiAr
                              ? 'لم نجد لقطات شاشة محلية لهذه اللعبة في Steam.'
                              : 'No local Steam screenshots found for this game.'}
                          </p>
                        ) : (
                          <div className="grid grid-cols-3 gap-1.5">
                            {gameScreenshots.slice(0, 6).map((shot) => (
                              <button
                                key={shot.id}
                                type="button"
                                onClick={() => setSelectedScreenshotUrl(shot.mediaUrl)}
                                className={`overflow-hidden rounded-lg border-2 ${
                                  selectedScreenshotUrl === shot.mediaUrl
                                    ? 'border-[var(--khatma-accent)]'
                                    : 'border-transparent opacity-75 hover:opacity-100'
                                }`}
                              >
                                <img
                                  src={shot.mediaUrl}
                                  alt=""
                                  className="aspect-video w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {prefs.bgSource === 'custom' && onPickMedia && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const picked = await onPickMedia();
                            if (picked && picked.mediaType === 'image') {
                              setCustomBgUrl(picked.url);
                              setStatusMsg(uiAr ? 'تم اختيار الخلفية المخصصة!' : 'Custom background applied!');
                            }
                          } catch (err) {
                            setStatusMsg(String(err));
                          }
                        }}
                        className="pressable flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] py-2 text-xs font-bold text-white hover:border-white/35"
                      >
                        <ImagePlus className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                        {uiAr ? 'رفع صورة من الجهاز' : 'Upload Custom Image'}
                      </button>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-white/[0.06] pt-3">
                    <SliderControl
                      label={uiAr ? 'تمويه الخلفية (Blur)' : 'Background Blur'}
                      value={prefs.bgBlur}
                      min={0}
                      max={24}
                      unit="px"
                      onChange={(v) => updatePrefs((p) => ({ ...p, bgBlur: v }))}
                    />
                    <SliderControl
                      label={uiAr ? 'تعتيم الخلفية (Dim)' : 'Background Dim'}
                      value={prefs.bgDim}
                      min={0}
                      max={85}
                      unit="%"
                      onChange={(v) => updatePrefs((p) => ({ ...p, bgDim: v }))}
                    />
                    <SliderControl
                      label={uiAr ? 'سُمك الإطار (Border)' : 'Border Thickness'}
                      value={prefs.borderWidth}
                      min={0}
                      max={6}
                      unit="px"
                      onChange={(v) => updatePrefs((p) => ({ ...p, borderWidth: v }))}
                    />
                    <SliderControl
                      label={uiAr ? 'استدارة الزوايا (Radius)' : 'Corner Radius'}
                      value={prefs.cornerRadius}
                      min={0}
                      max={32}
                      unit="px"
                      onChange={(v) => updatePrefs((p) => ({ ...p, cornerRadius: v }))}
                    />
                  </div>

                  <div className="space-y-2 border-t border-white/[0.06] pt-3">
                    <p className="text-[11px] font-extrabold text-slate-300">
                      {uiAr ? 'تخصيص الألوان' : 'Color Overrides'}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ['accentColor', uiAr ? 'التمييز' : 'Accent'],
                          ['textColor', uiAr ? 'النص' : 'Text'],
                          ['bgTintColor', uiAr ? 'الخلفية' : 'BG Tint'],
                        ] as const
                      ).map(([key, lbl]) => (
                        <label
                          key={key}
                          className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-black/35 p-2 text-[10px] text-slate-300"
                        >
                          <input
                            type="color"
                            value={prefs[key]}
                            onChange={(e) => updatePrefs((p) => ({ ...p, [key]: e.target.value }))}
                            className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent"
                          />
                          <span>{lbl}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* TAB 3: EDITABLE CONTENT */}
              {studioTab === 'content' && (
                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300">
                      {uiAr ? 'العنوان العلوي للشهادة' : 'Certificate Top Label'}
                    </span>
                    <input
                      type="text"
                      value={topLabel}
                      onChange={(e) => setTopLabel(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300">
                      {uiAr ? 'اسم اللعبة' : 'Game Title'}
                    </span>
                    <input
                      type="text"
                      value={gameTitle}
                      onChange={(e) => setGameTitle(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                    />
                  </label>

                  {target !== 'wrapped' && (
                    <div className="space-y-2 rounded-xl border border-white/[0.08] bg-black/30 p-3">
                      <SliderControl
                        label={uiAr ? 'التقييم (0 - 10)' : 'Rating (0 - 10)'}
                        value={rating}
                        min={0}
                        max={10}
                        step={0.5}
                        unit="/10"
                        onChange={setRating}
                      />
                      <QuestaSelect
                        value={prefs.ratingStyle}
                        options={ratingStyleOptions}
                        ariaLabel={uiAr ? 'نمط عرض التقييم' : 'Rating Style'}
                        onChange={(v) =>
                          updatePrefs((p) => ({ ...p, ratingStyle: v as CertificateRatingStyle }))
                        }
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300">
                        {uiAr ? 'ساعات اللعب' : 'Hours Played'}
                      </span>
                      <input
                        type="text"
                        value={hoursPlayed}
                        onChange={(e) => setHoursPlayed(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white tabular-nums"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300">
                        {uiAr ? 'تاريخ التختيم' : 'Completion Date'}
                      </span>
                      <input
                        type="text"
                        value={completionDate}
                        onChange={(e) => setCompletionDate(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300">
                        {uiAr ? 'وسم / شارة مخصصة' : 'Custom Badge / Tag'}
                      </span>
                      <input
                        type="text"
                        value={customTag}
                        onChange={(e) => setCustomTag(e.target.value)}
                        placeholder={uiAr ? 'مثال: تختيم كامل 100%' : 'e.g. 100% Completed'}
                        className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                      />
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {(prefs.language === 'ar' ? TAG_PRESETS_AR : TAG_PRESETS_EN).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCustomTag(preset)}
                          className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-white/25 hover:text-white"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300">
                      {uiAr ? 'رأيك الشخصي / جملة الذكرى' : 'Personal Review / Memory Quote'}
                    </span>
                    <textarea
                      rows={3}
                      value={quote}
                      onChange={(e) => setQuote(e.target.value)}
                      placeholder={
                        uiAr ? 'اكتب انطباعك أو أجمل لحظة في اللعبة...' : 'Share a favorite moment...'
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300">
                        {uiAr ? 'اسم اللاعب' : 'Player Name'}
                      </span>
                      <input
                        type="text"
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300">
                        {uiAr ? 'المعرّف (@handle)' : 'Handle'}
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        value={playerHandle}
                        onChange={(e) => setPlayerHandle(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-left text-xs text-white"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 4: ELEMENT VISIBILITY TOGGLES */}
              {studioTab === 'elements' && (
                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold text-slate-300">
                    {uiAr ? 'إظهار / إخفاء عناصر الشهادة' : 'Show / Hide Elements'}
                  </p>
                  <div className="space-y-1.5">
                    {VISIBILITY_ITEMS.map((item) => (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2 text-xs text-slate-200 hover:border-white/20"
                      >
                        <span>{uiAr ? item.ar : item.en}</span>
                        <input
                          type="checkbox"
                          checked={prefs.visibility[item.key]}
                          onChange={(e) =>
                            updatePrefs((p) => ({
                              ...p,
                              visibility: { ...p.visibility, [item.key]: e.target.checked },
                            }))
                          }
                          className="h-4 w-4 accent-[var(--khatma-accent)]"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </motion.div>
    </div>
  );
};
