import React, { useEffect, useState } from 'react';
import {
  Clock,
  ExternalLink,
  EyeOff,
  FolderSearch,
  HardDrive,
  KeyRound,
  Lock,
  Palette,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import type { AppSettings, CompletionStyle, LanguageCode, ThemeId } from '@khatma/shared';
import type { SecretStatusDto } from '../types/global.js';
import { QUESTA_THEMES } from '../lib/themes.js';
import { errorText } from '../lib/errorText.js';
import { useDialog } from '../lib/useDialog.js';
import { NumberField } from './NumberField.js';
import { QuestaSelect } from './QuestaSelect.js';

interface Props {
  open: boolean;
  settings: AppSettings;
  secrets: SecretStatusDto;
  onClose: () => void;
  onOpenOnboarding: () => void;
  onOpenExternal: (url: string) => void;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onSaveSecrets: (secrets: { steamApiKey?: string; steamGridDbKey?: string }) => Promise<void>;
  onBrowseSteamPath: () => Promise<string | null>;
  onExportBackup: (passphrase: string) => Promise<boolean>;
  onImportBackup: (passphrase: string) => Promise<boolean>;
}

const DAY_LABELS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const DAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PLAYSTYLE_OPTIONS = [
  { value: 'main', ar: 'القصة الرئيسية (Main Story)', en: 'Main story' },
  { value: 'extras', ar: 'القصة + الجانبيات (Main + Extras)', en: 'Story + extras' },
  { value: 'completionist', ar: 'تختيم كامل 100% (Completionist)', en: '100% completion' },
];

const LANGUAGE_OPTIONS = [
  { value: 'ar', label: 'العربية (RTL)' },
  { value: 'en', label: 'English (LTR)' },
];

export const SettingsModal: React.FC<Props> = ({
  open,
  settings,
  secrets,
  onClose,
  onOpenOnboarding,
  onOpenExternal,
  onSaveSettings,
  onSaveSecrets,
  onBrowseSteamPath,
  onExportBackup,
  onImportBackup,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [steamKey, setSteamKey] = useState('');
  const [sgdbKey, setSgdbKey] = useState('');
  const [firebaseJson, setFirebaseJson] = useState(
    settings.firebaseConfig ? JSON.stringify(settings.firebaseConfig, null, 2) : ''
  );
  const [backupPass, setBackupPass] = useState('');
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(false);
  const isAr = settings.language === 'ar';
  const dialog = useDialog(open, onClose);
  const [cacheStats, setCacheStats] = useState<{ files: number; totalBytes: number } | null>(null);

  useEffect(() => {
    if (open) {
      const defaultDaily =
        settings.budget.dailyHours?.length === 7
          ? settings.budget.dailyHours
          : [0, 1, 2, 3, 4, 5, 6].map((d) =>
              settings.budget.weekendDays.includes(d)
                ? settings.budget.weekendHours
                : settings.budget.weekdayHours
            );
      setDraft({
        ...settings,
        theme: settings.theme ?? 'obsidian-gold',
        defaultCompletionStyle: settings.defaultCompletionStyle ?? 'main',
        minimizeToTray: settings.minimizeToTray ?? false,
        closeToTray: settings.closeToTray ?? true,
        excludeSteamHiddenGames: settings.excludeSteamHiddenGames ?? true,
        excludeDemosAndTools: settings.excludeDemosAndTools ?? true,
        budget: {
          ...settings.budget,
          dailyHours: defaultDaily,
        },
      });
      setFirebaseJson(
        settings.firebaseConfig ? JSON.stringify(settings.firebaseConfig, null, 2) : ''
      );
      setMsg('');
      void window.khatma?.getImageCacheStats().then(setCacheStats).catch(() => {});
    }
  }, [open, settings]);

  if (!open) return null;

  const dailyHours = draft.budget.dailyHours ?? [2, 2, 2, 2, 2, 4.5, 4.5];
  const weeklyTotal = dailyHours.reduce((s, h) => s + (Number(h) || 0), 0).toFixed(1);

  /** Runs an action and shows its result, or why it failed, at the bottom of the window. */
  const run = async (action: () => Promise<string | undefined>) => {
    setMsg('');
    try {
      const done = await action();
      setFailed(false);
      if (done) setMsg(done);
    } catch (err) {
      setFailed(true);
      setMsg(errorText(err));
    }
  };

  const handleSaveAll = async () => {
    let parsedFirebase = draft.firebaseConfig;
    if (firebaseJson.trim()) {
      try {
        parsedFirebase = JSON.parse(firebaseJson);
        if (!parsedFirebase?.apiKey || !parsedFirebase.projectId || !parsedFirebase.appId) throw new Error('incomplete');
      } catch {
        setFailed(true);
        setMsg(isAr ? 'صيغة Firebase JSON غير صالحة.' : 'This is not valid Firebase JSON.');
        return;
      }
    } else {
      parsedFirebase = undefined;
    }

    await run(async () => {
      if (steamKey.trim() || sgdbKey.trim()) {
        await onSaveSecrets({
          ...(steamKey.trim() ? { steamApiKey: steamKey.trim() } : {}),
          ...(sgdbKey.trim() ? { steamGridDbKey: sgdbKey.trim() } : {}),
        });
        setSteamKey('');
        setSgdbKey('');
      }
      // A profile link or custom name works here too, as in the setup wizard
      const steamId =
        draft.steamId.trim() && window.khatma
          ? await window.khatma.resolveSteamId(draft.steamId)
          : draft.steamId.trim();
      await onSaveSettings({ ...draft, steamId, firebaseConfig: parsedFirebase });
      return (isAr ? 'تم حفظ الإعدادات والمفاتيح المشفرة بنجاح.' : 'Settings and encrypted keys are saved.');
    });
  };

  const removeKey = (key: 'steamApiKey' | 'steamGridDbKey') => (
    <button
      type="button"
      onClick={() =>
        void run(async () => {
          await onSaveSecrets({ [key]: '' });
          return isAr ? 'تم حذف المفتاح من هذا الجهاز.' : 'The key is removed from this PC.';
        })
      }
      className="text-[11px] font-bold text-rose-300 hover:underline"
    >
      {isAr ? 'حذف المفتاح' : 'Remove key'}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div
        {...dialog}
        aria-label={isAr ? 'الإعدادات' : 'Settings'}
        className="khatma-glass flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5" style={{ color: 'var(--khatma-accent)' }} />
            <h2 className="text-lg font-black text-white">{isAr ? 'الإعدادات والمظهر والأمان' : 'Settings, theme and security'}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4 text-xs">
          {/* Appearance: 5 Curated Themes + Language + Global Default Playstyle */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-black/35 p-4">
            <div className="flex items-center gap-2 font-bold text-white">
              <Palette className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />
              {isAr ? 'المظهر واللغة ونمط التختيم الافتراضي' : 'Theme, language and default completion style'}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {QUESTA_THEMES.map((t) => {
                const active = (draft.theme ?? 'obsidian-gold') === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, theme: t.id as ThemeId })}
                    className={`pressable flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-start transition-colors ${
                      active ? 'border-[var(--khatma-accent)] ring-1 ring-[var(--khatma-accent)]' : 'border-white/10 hover:border-white/25'
                    }`}
                    style={{ backgroundColor: t.surface, color: t.isLight ? '#0f172a' : '#f8fafc' }}
                  >
                    <div className="flex items-center gap-1">
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-black/20"
                        style={{ backgroundColor: t.accent }}
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-white/20"
                        style={{ backgroundColor: t.bg }}
                      />
                    </div>
                    <span className="truncate text-[11px] font-bold">{isAr ? t.nameAr : t.nameEn}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="block text-slate-400">{isAr ? 'اللغة واتجاه الواجهة' : 'Language and direction'}</span>
                <QuestaSelect
                  value={draft.language}
                  options={LANGUAGE_OPTIONS}
                  ariaLabel={isAr ? 'اللغة' : 'Language'}
                  size="md"
                  className="w-full"
                  onChange={(val) => setDraft({ ...draft, language: val as LanguageCode })}
                />
              </div>
              <div className="space-y-1">
                <span className="block text-slate-400">{isAr ? 'نمط التختيم الافتراضي (HLTB)' : 'Default completion style (HLTB)'}</span>
                <QuestaSelect
                  value={draft.defaultCompletionStyle ?? 'main'}
                  options={PLAYSTYLE_OPTIONS.map((o) => ({ value: o.value, label: isAr ? o.ar : o.en }))}
                  ariaLabel={isAr ? 'نمط التختيم الافتراضي' : 'Default completion style'}
                  size="md"
                  className="w-full"
                  onChange={(val) =>
                    setDraft({ ...draft, defaultCompletionStyle: val as CompletionStyle })
                  }
                />
              </div>
            </div>
          </div>

          {/* Steam Local & API */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-black/35 p-4">
            <h3 className="font-bold text-white">{isAr ? 'ربط Steam وفلترة المكتبة' : 'Steam connection and library filters'}</h3>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={draft.steamPath}
                onChange={(e) => setDraft({ ...draft, steamPath: e.target.value })}
                placeholder="C:\Program Files (x86)\Steam"
                className="flex-1 rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await onBrowseSteamPath();
                  if (picked) setDraft({ ...draft, steamPath: picked });
                }}
                className="pressable inline-flex items-center gap-1 rounded-xl bg-white/[0.08] px-3 py-2 font-bold text-slate-200 hover:bg-white/[0.14]"
              >
                <FolderSearch className="h-4 w-4" />
                {isAr ? 'استعراض' : 'Browse'}
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-slate-400">{isAr ? 'SteamID64 (17 رقمًا)' : 'SteamID64 (17 digits)'}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.steamId}
                  onChange={(e) => setDraft({ ...draft, steamId: e.target.value })}
                  placeholder="76561198..."
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
                />
              </label>

              <div className="space-y-1">
                <label className="block space-y-1">
                  <span className="flex items-center gap-1 text-slate-400">
                    <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                    Steam API Key {secrets.hasSteamApiKey ? (isAr ? '(محفوظ)' : '(saved)') : ''}
                  </span>
                  <input
                    type="password"
                    dir="ltr"
                    value={steamKey}
                    onChange={(e) => setSteamKey(e.target.value)}
                    placeholder={isAr ? 'أدخل لتحديث المفتاح...' : 'Enter a key to update it...'}
                    className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenExternal('https://steamcommunity.com/dev/apikey')}
                  className="inline-flex items-center gap-1 text-[11px] font-bold hover:underline"
                  style={{ color: 'var(--khatma-accent)' }}
                >
                  <ExternalLink className="h-3 w-3" />
                  {isAr ? 'احصل على المفتاح من هنا' : 'Get a key here'}
                </button>
                {secrets.hasSteamApiKey && removeKey('steamApiKey')}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-slate-300">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.excludeSteamHiddenGames ?? true}
                  onChange={(e) =>
                    setDraft({ ...draft, excludeSteamHiddenGames: e.target.checked })
                  }
                  className="accent-amber-400"
                />
                <EyeOff className="h-3.5 w-3.5 text-amber-400" />
                {isAr ? 'تجاهل الألعاب المخفية في Steam (Hidden Games)' : 'Skip games you hid in Steam'}
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.excludeDemosAndTools ?? true}
                  onChange={(e) =>
                    setDraft({ ...draft, excludeDemosAndTools: e.target.checked })
                  }
                  className="accent-amber-400"
                />
                {isAr ? 'استبعاد الديمو والأدوات (SteamVR / Proton)' : 'Skip demos and tools (SteamVR / Proton)'}
              </label>
            </div>
          </div>

          {/* 7-Day Custom Weekly Playtime Rhythm Budget */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-black/35 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-bold text-white">
                <Clock className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />
                {isAr ? 'إيقاع اللعب الأسبوعي المخصص (ساعات كل يوم)' : 'Weekly play time (hours per day)'}
              </h3>
              <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                {isAr ? `الإجمالي: ${weeklyTotal} ساعة / أسبوع` : `Total: ${weeklyTotal} h / week`}
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center">
              {(isAr ? DAY_LABELS_AR : DAY_LABELS_EN).map((label, dayIdx) => (
                <label key={label} className="space-y-1">
                  <span className="block truncate text-[10px] text-slate-400">{label}</span>
                  <NumberField
                    min={0}
                    max={16}
                    step={0.5}
                    value={dailyHours[dayIdx] ?? 2}
                    onCommit={(hours) => {
                      const nextDaily = [...dailyHours];
                      nextDaily[dayIdx] = hours;
                      setDraft({
                        ...draft,
                        budget: {
                          ...draft.budget,
                          dailyHours: nextDaily,
                        },
                      });
                    }}
                    className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-1 py-1.5 text-center text-white tabular-nums"
                  />
                </label>
              ))}
            </div>

            <div className="grid gap-3 pt-1 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="text-slate-400">{isAr ? 'حارس السهر (دقيقة، 0 = إيقاف)' : 'Late-night guard (minutes, 0 = off)'}</span>
                <NumberField
                  min={0}
                  max={600}
                  value={draft.lateNightGuardMinutes}
                  onCommit={(lateNightGuardMinutes) => setDraft({ ...draft, lateNightGuardMinutes })}
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-white tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isAr ? 'موعد التذكير اليومي' : 'Daily reminder time'}</span>
                <input
                  type="time"
                  value={draft.playReminderTime}
                  onChange={(e) => setDraft({ ...draft, playReminderTime: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isAr ? 'تختيمات لكل تصريح شراء' : 'Completions per purchase permit'}</span>
                <NumberField
                  min={1}
                  max={10}
                  value={draft.wishlistGatekeeperRatio}
                  onCommit={(ratio) =>
                    setDraft({ ...draft, wishlistGatekeeperRatio: Math.round(ratio) })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-white tabular-nums"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-slate-300">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.autoTrackSessions}
                  onChange={(e) => setDraft({ ...draft, autoTrackSessions: e.target.checked })}
                  className="accent-amber-400"
                />
                {isAr ? 'تتبع الجلسات تلقائياً (5+ دقائق)' : 'Track play sessions automatically (5+ minutes)'}
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.minimizeToTray ?? false}
                  onChange={(e) => setDraft({ ...draft, minimizeToTray: e.target.checked })}
                  className="accent-amber-400"
                />
                {isAr ? 'التصغير إلى شريط النظام (Tray)' : 'Minimize to the tray'}
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.closeToTray ?? true}
                  onChange={(e) => setDraft({ ...draft, closeToTray: e.target.checked })}
                  className="accent-amber-400"
                />
                {isAr ? 'الإغلاق يخفي التطبيق في Tray' : 'Closing the window keeps Questa in the tray'}
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.playReminderEnabled}
                  onChange={(e) => setDraft({ ...draft, playReminderEnabled: e.target.checked })}
                  className="accent-amber-400"
                />
                {isAr ? 'ذكّرني باللعب يوميًا' : 'Remind me to play every day'}
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.discordRpcEnabled}
                  onChange={(e) => setDraft({ ...draft, discordRpcEnabled: e.target.checked })}
                  className="accent-amber-400"
                />
                Discord Rich Presence
              </label>
            </div>
            {draft.discordRpcEnabled && (
              <label className="block space-y-1">
                <span className="text-slate-400">
                  {isAr
                    ? 'رقم تطبيق Discord (Application ID) من discord.com/developers'
                    : 'Discord Application ID from discord.com/developers'}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  value={draft.discordClientId}
                  onChange={(e) =>
                    setDraft({ ...draft, discordClientId: e.target.value.replace(/\D/g, '').slice(0, 20) })
                  }
                  placeholder="1234567890123456789"
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
                />
              </label>
            )}
          </div>

          {/* SteamGridDB + Disk ImageCache */}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 rounded-2xl border border-white/10 bg-black/35 p-4">
              <span className="block font-bold text-white">
                SteamGridDB API Key{' '}
                {secrets.hasSteamGridDbKey
                  ? isAr
                    ? '(محفوظ)'
                    : '(saved)'
                  : isAr
                    ? '(اختياري)'
                    : '(optional)'}
              </span>
              <input
                type="password"
                dir="ltr"
                value={sgdbKey}
                onChange={(e) => setSgdbKey(e.target.value)}
                placeholder={isAr ? 'أدخل مفتاح SteamGridDB...' : 'Enter a SteamGridDB key...'}
                className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
              />
            </label>

            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/35 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-white">
                  <HardDrive className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                  {isAr ? 'كاش أغلفة القرص' : 'Cover cache on disk'}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {cacheStats
                    ? `${cacheStats.files} ${isAr ? 'صورة' : 'images'} • ${(cacheStats.totalBytes / 1024 ** 2).toFixed(1)} MB`
                    : '—'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void run(async () => {
                  const stats = await window.khatma?.clearImageCache();
                  if (stats) setCacheStats(stats);
                  return (isAr ? 'تم تفريغ كاش الصور على القرص.' : 'The image cache on disk is now empty.');
                })}
                className="pressable mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 font-bold text-slate-200 hover:border-rose-400/50 hover:text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isAr ? 'تفريغ كاش الصور' : 'Clear the image cache'}
              </button>
            </div>
          </div>

          {/* Firebase Config & Encrypted Backup */}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 rounded-2xl border border-white/10 bg-black/35 p-4">
              <span className="block font-bold text-white">{isAr ? 'إعدادات Firebase JSON (اختياري)' : 'Firebase JSON config (optional)'}</span>
              <textarea
                rows={3}
                dir="ltr"
                value={firebaseJson}
                onChange={(e) => setFirebaseJson(e.target.value)}
                placeholder='{"apiKey":"...","projectId":"..."}'
                className="w-full rounded-xl border border-white/10 bg-[#0b0d14] p-2 font-mono text-[11px] text-white"
              />
            </label>

            <div className="space-y-2 rounded-2xl border border-white/10 bg-black/35 p-4">
              <span className="flex items-center gap-1.5 font-bold text-white">
                <Lock className="h-3.5 w-3.5 text-emerald-400" />
                {isAr ? 'نسخ احتياطي مشفّر (AES-GCM)' : 'Encrypted backup (AES-GCM)'}
              </span>
              <input
                type="password"
                value={backupPass}
                onChange={(e) => setBackupPass(e.target.value)}
                placeholder={isAr ? 'كلمة مرور التشفير (8+ أحرف)...' : 'Encryption password (8+ characters)...'}
                className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={backupPass.length < 8}
                  onClick={() =>
                    void run(async () =>
                      (await onExportBackup(backupPass))
                        ? isAr
                          ? 'تم تصدير النسخة الاحتياطية المشفرة.'
                          : 'The encrypted backup is saved.'
                        : undefined
                    )
                  }
                  className="pressable flex-1 rounded-xl bg-emerald-500/20 py-1.5 font-bold text-emerald-300 disabled:opacity-40"
                >
                  {isAr ? 'تصدير' : 'Export'}
                </button>
                <button
                  type="button"
                  disabled={backupPass.length < 8}
                  onClick={() =>
                    void run(async () =>
                      (await onImportBackup(backupPass))
                        ? isAr
                          ? 'تمت الاستعادة بنجاح.'
                          : 'Your backup is restored.'
                        : undefined
                    )
                  }
                  className="pressable flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-1.5 font-bold text-slate-200 disabled:opacity-40"
                >
                  {isAr ? 'استعادة' : 'Restore'}
                </button>
              </div>
            </div>
          </div>

        </div>

        {msg && (
          <p
            role={failed ? 'alert' : 'status'}
            className={`shrink-0 border-t border-white/[0.08] px-6 py-2.5 text-xs font-bold ${
              failed ? 'text-rose-300' : 'text-emerald-400'
            }`}
          >
            {msg}
          </p>
        )}

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-6 py-3.5 text-xs">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenOnboarding();
            }}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 font-bold text-slate-300 hover:text-white"
          >
            {isAr ? 'إعادة تشغيل معالج الإعداد الأولي' : 'Run the setup wizard again'}
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 font-bold text-slate-300"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAll()}
              className="pressable rounded-xl px-5 py-2 font-black"
              style={{
                backgroundColor: 'var(--khatma-accent)',
                color: 'var(--khatma-accent-fg)',
              }}
            >
              {isAr ? 'حفظ الكل' : 'Save all'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
