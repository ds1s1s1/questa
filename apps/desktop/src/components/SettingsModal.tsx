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
  onImportBackup: (passphrase: string) => Promise<void>;
}

const DAY_LABELS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const PLAYSTYLE_OPTIONS = [
  { value: 'main', label: 'القصة الرئيسية (Main Story)' },
  { value: 'extras', label: 'القصة + الجانبيات (Main + Extras)' },
  { value: 'completionist', label: 'تختيم كامل 100% (Completionist)' },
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

  const handleSaveAll = async () => {
    let parsedFirebase = draft.firebaseConfig;
    if (firebaseJson.trim()) {
      try {
        parsedFirebase = JSON.parse(firebaseJson);
      } catch {
        setMsg('صيغة Firebase JSON غير صالحة.');
        return;
      }
    } else {
      parsedFirebase = undefined;
    }

    await onSaveSettings({ ...draft, firebaseConfig: parsedFirebase });
    if (steamKey.trim() || sgdbKey.trim()) {
      await onSaveSecrets({
        ...(steamKey.trim() ? { steamApiKey: steamKey.trim() } : {}),
        ...(sgdbKey.trim() ? { steamGridDbKey: sgdbKey.trim() } : {}),
      });
      setSteamKey('');
      setSgdbKey('');
    }
    setMsg('تم حفظ الإعدادات والمفاتيح المشفرة بنجاح.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="khatma-glass flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5" style={{ color: 'var(--khatma-accent)' }} />
            <h2 className="text-lg font-black text-white">الإعدادات والمظهر والأمان</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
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
              المظهر واللغة ونمط التختيم الافتراضي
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
                    <span className="truncate text-[11px] font-bold">{t.nameAr}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="block text-slate-400">اللغة واتجاه الواجهة</span>
                <QuestaSelect
                  value={draft.language}
                  options={LANGUAGE_OPTIONS}
                  ariaLabel="اللغة"
                  size="md"
                  className="w-full"
                  onChange={(val) => setDraft({ ...draft, language: val as LanguageCode })}
                />
              </div>
              <div className="space-y-1">
                <span className="block text-slate-400">نمط التختيم الافتراضي (HLTB)</span>
                <QuestaSelect
                  value={draft.defaultCompletionStyle ?? 'main'}
                  options={PLAYSTYLE_OPTIONS}
                  ariaLabel="نمط التختيم الافتراضي"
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
            <h3 className="font-bold text-white">ربط Steam وفلترة المكتبة</h3>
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
                استعراض
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-slate-400">SteamID64 (17 رقمًا)</span>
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
                    Steam API Key {secrets.hasSteamApiKey ? '(محفوظ)' : ''}
                  </span>
                  <input
                    type="password"
                    dir="ltr"
                    value={steamKey}
                    onChange={(e) => setSteamKey(e.target.value)}
                    placeholder="أدخل لتحديث المفتاح..."
                    className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => onOpenExternal('https://steamcommunity.com/dev/apikey')}
                  className="inline-flex items-center gap-1 text-[11px] font-bold hover:underline"
                  style={{ color: 'var(--khatma-accent)' }}
                >
                  <ExternalLink className="h-3 w-3" />
                  احصل على المفتاح من هنا
                </button>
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
                تجاهل الألعاب المخفية في Steam (Hidden Games)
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
                استبعاد الديمو والأدوات (SteamVR / Proton)
              </label>
            </div>
          </div>

          {/* 7-Day Custom Weekly Playtime Rhythm Budget */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-black/35 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-bold text-white">
                <Clock className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />
                إيقاع اللعب الأسبوعي المخصص (ساعات كل يوم)
              </h3>
              <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                الإجمالي: {weeklyTotal} ساعة / أسبوع
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center">
              {DAY_LABELS_AR.map((label, dayIdx) => (
                <label key={label} className="space-y-1">
                  <span className="block truncate text-[10px] text-slate-400">{label}</span>
                  <input
                    type="number"
                    min={0}
                    max={16}
                    step={0.5}
                    value={dailyHours[dayIdx] ?? 2}
                    onChange={(e) => {
                      const nextDaily = [...dailyHours];
                      nextDaily[dayIdx] = Math.max(0, Math.min(16, Number(e.target.value) || 0));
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
                <span className="text-slate-400">حارس السهر (دقيقة)</span>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={draft.lateNightGuardMinutes}
                  onChange={(e) =>
                    setDraft({ ...draft, lateNightGuardMinutes: Number(e.target.value) || 180 })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-white tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">موعد التذكير اليومي</span>
                <input
                  type="time"
                  value={draft.playReminderTime}
                  onChange={(e) => setDraft({ ...draft, playReminderTime: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">تختيمات لكل تصريح شراء</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={draft.wishlistGatekeeperRatio}
                  onChange={(e) =>
                    setDraft({ ...draft, wishlistGatekeeperRatio: Math.max(1, Number(e.target.value) || 2) })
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
                تتبع الجلسات تلقائياً (5+ دقائق)
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.minimizeToTray ?? false}
                  onChange={(e) => setDraft({ ...draft, minimizeToTray: e.target.checked })}
                  className="accent-amber-400"
                />
                التصغير إلى شريط النظام (Tray)
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.closeToTray ?? true}
                  onChange={(e) => setDraft({ ...draft, closeToTray: e.target.checked })}
                  className="accent-amber-400"
                />
                الإغلاق يخفي التطبيق في Tray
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
          </div>

          {/* SteamGridDB + Disk ImageCache */}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 rounded-2xl border border-white/10 bg-black/35 p-4">
              <span className="block font-bold text-white">
                SteamGridDB API Key {secrets.hasSteamGridDbKey ? '(محفوظ)' : '(اختياري)'}
              </span>
              <input
                type="password"
                dir="ltr"
                value={sgdbKey}
                onChange={(e) => setSgdbKey(e.target.value)}
                placeholder="أدخل مفتاح SteamGridDB..."
                className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
              />
            </label>

            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/35 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-white">
                  <HardDrive className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                  كاش أغلفة القرص
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {cacheStats
                    ? `${cacheStats.files} صورة • ${(cacheStats.totalBytes / 1024 ** 2).toFixed(1)} MB`
                    : '—'}
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const stats = await window.khatma?.clearImageCache();
                  if (stats) setCacheStats(stats);
                  setMsg('تم تفريغ كاش الصور على القرص.');
                }}
                className="pressable mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 font-bold text-slate-200 hover:border-rose-400/50 hover:text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                تفريغ كاش الصور
              </button>
            </div>
          </div>

          {/* Firebase Config & Encrypted Backup */}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 rounded-2xl border border-white/10 bg-black/35 p-4">
              <span className="block font-bold text-white">إعدادات Firebase JSON (اختياري)</span>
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
                نسخ احتياطي مشفّر (AES-GCM)
              </span>
              <input
                type="password"
                value={backupPass}
                onChange={(e) => setBackupPass(e.target.value)}
                placeholder="كلمة مرور التشفير (8+ أحرف)..."
                className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={backupPass.length < 8}
                  onClick={async () => {
                    if (await onExportBackup(backupPass)) {
                      setMsg('تم تصدير النسخة الاحتياطية المشفرة.');
                    }
                  }}
                  className="pressable flex-1 rounded-xl bg-emerald-500/20 py-1.5 font-bold text-emerald-300 disabled:opacity-40"
                >
                  تصدير
                </button>
                <button
                  type="button"
                  disabled={backupPass.length < 8}
                  onClick={async () => {
                    await onImportBackup(backupPass);
                    setMsg('تمت الاستعادة بنجاح.');
                  }}
                  className="pressable flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-1.5 font-bold text-slate-200 disabled:opacity-40"
                >
                  استعادة
                </button>
              </div>
            </div>
          </div>

          {msg && <p className="font-bold text-emerald-400">{msg}</p>}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-6 py-3.5 text-xs">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenOnboarding();
            }}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 font-bold text-slate-300 hover:text-white"
          >
            إعادة تشغيل معالج الإعداد الأولي
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 font-bold text-slate-300"
            >
              إغلاق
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
              حفظ الكل
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
