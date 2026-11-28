import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Clock,
  ExternalLink,
  EyeOff,
  FolderSearch,
  HardDriveDownload,
  ImagePlus,
  KeyRound,
  Link2,
  Palette,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { AppSettings, UserProfile } from '@khatma/shared';
import type { SecretStatusDto } from '../types/global.js';
import { QuestaLogo } from './BrandMark.js';

interface Props {
  open: boolean;
  profile: UserProfile;
  settings: AppSettings;
  secrets: SecretStatusDto;
  onOpenExternal: (url: string) => void;
  onComplete: (result: {
    profile: UserProfile;
    settings: AppSettings;
    steamApiKey?: string;
  }) => Promise<void>;
  onSkip: () => Promise<void>;
}

const THEME_PRESETS = [
  { name: 'Cyber Cyan', color: '#22d3ee' },
  { name: 'Elden Gold', color: '#f59e0b' },
  { name: 'Souls Crimson', color: '#f43f5e' },
  { name: 'Emerald Indie', color: '#10b981' },
  { name: 'Neon Violet', color: '#a855f7' },
];

function makePresetAvatarSvg(bg: string, fg: string, glyph: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg}"/><stop offset="100%" stop-color="#0a0b0f"/></linearGradient></defs><rect width="160" height="160" rx="36" fill="url(#g)"/><circle cx="80" cy="80" r="54" fill="none" stroke="${fg}" stroke-width="4" opacity="0.55"/><text x="80" y="96" text-anchor="middle" font-size="52" font-family="sans-serif" font-weight="800" fill="${fg}">${glyph}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const AVATAR_PRESETS = [
  makePresetAvatarSvg('#083344', '#22d3ee', 'Q'),
  makePresetAvatarSvg('#451a03', '#fbbf24', '★'),
  makePresetAvatarSvg('#4c0519', '#fb7185', '◆'),
  makePresetAvatarSvg('#064e3b', '#34d399', '◈'),
  makePresetAvatarSvg('#3b0764', '#c084fc', '▲'),
  makePresetAvatarSvg('#1e293b', '#e2e8f0', '❖'),
];

export const OnboardingWizard: React.FC<Props> = ({
  open,
  profile,
  settings,
  secrets,
  onOpenExternal,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState(0);
  const [draftProfile, setDraftProfile] = useState<UserProfile>(profile);
  const [draftSettings, setDraftSettings] = useState<AppSettings>({
    ...settings,
    excludeSteamHiddenGames: settings.excludeSteamHiddenGames ?? true,
    excludeDemosAndTools: settings.excludeDemosAndTools ?? true,
  });
  const [steamInput, setSteamInput] = useState(settings.steamId || '');
  const [steamApiKey, setSteamApiKey] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const isAr = draftSettings.language === 'ar';

  const handleScanLocal = async () => {
    if (!window.khatma) return;
    setBusy(true);
    setStatusMsg(isAr ? 'جاري فحص ألعاب Steam المثبتة...' : 'Scanning local Steam games...');
    try {
      await window.khatma.saveSettings(draftSettings);
      const res = await window.khatma.scanSteamLocal();
      setStatusMsg(
        isAr
          ? `تم استيراد ${res.games.length} لعبة حقيقية (مع استبعاد المخفية والأدوات).`
          : `Imported ${res.games.length} games (hidden & tools excluded).`
      );
    } catch (err) {
      setStatusMsg(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResolveAndFetchSteamProfile = async () => {
    if (!window.khatma) return;
    setBusy(true);
    setStatusMsg(isAr ? 'جاري مزامنة بروفايل ومكتبة Steam...' : 'Syncing Steam profile & library...');
    try {
      if (steamApiKey.trim()) {
        await window.khatma.saveSecrets({ steamApiKey: steamApiKey.trim() });
      }
      const resolvedId = await window.khatma.resolveSteamId(steamInput);
      const nextSettings = { ...draftSettings, steamId: resolvedId };
      await window.khatma.saveSettings(nextSettings);
      setDraftSettings(nextSettings);
      setSteamInput(resolvedId);

      const sp = await window.khatma.fetchFullSteamProfile();
      setDraftProfile((prev) => ({
        ...prev,
        steamId: sp.steamId,
        displayName: sp.personaName || prev.displayName,
        username:
          sp.personaName
            .toLowerCase()
            .replace(/[^a-z0-9_.-]/g, '')
            .slice(0, 24) || prev.username,
        avatarUrl: sp.avatarUrl,
        avatarMode: 'steam',
        bio: sp.bioSummary ?? '',
        steamPersonaName: sp.personaName,
        steamRealName: sp.realName,
        steamThemeColor: sp.themeColor,
        steamMiniProfileBgUrl: sp.miniProfileBgUrl,
        steamLevel: sp.steamLevel,
        steamBadgesCount: sp.badgesCount,
        steamXp: sp.steamXp,
        steamCountryCode: sp.countryCode,
        steamMemberSinceYear: sp.memberSinceYear,
        steamYearsOfService: sp.yearsOfService,
        steamPersonaState: sp.personaState,
        steamCurrentGame: sp.currentGame,
        steamProfileUrl: sp.profileUrl,
        steamBackgroundUrl: sp.backgroundUrl,
        steamBackgroundVideoUrl: sp.backgroundVideoUrl,
        steamAvatarFrameUrl: sp.avatarFrameUrl,
        steamFeaturedBadge: sp.featuredBadge,
        steamShowcases: sp.showcases,
        steamRecent2WeeksHours: sp.recent2WeeksHours,
        steamSidebarCounts: sp.sidebarCounts,
        steamTopBadges: sp.topBadges,
        steamTopGroups: sp.topGroups,
        steamPrivacyState: sp.privacyState,
        steamOwnedGamesCount: sp.ownedGamesCount,
        steamTotalHours: sp.totalHours,
        steamFriendsCount: sp.friendsCount,
        steamTopFriends: sp.topFriends,
        steamRecentGames: sp.recentGames,
        useSteamMirrorLayout: true,
      }));
      setStatusMsg(
        isAr
          ? `تمت مزامنة ${sp.personaName} (المستوى ${sp.steamLevel} • ${sp.ownedGamesCount} لعبة في Steam • ${sp.games.length} لعبة مفعّلة في كويستا)!`
          : `Synced ${sp.personaName} (Lv ${sp.steamLevel} • ${sp.ownedGamesCount} Steam games)!`
      );
    } catch (err) {
      setStatusMsg(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleFinish = async () => {
    setBusy(true);
    try {
      await onComplete({
        profile: draftProfile,
        settings: {
          ...draftSettings,
          steamId: steamInput || draftSettings.steamId,
          onboardingCompleted: true,
        },
        steamApiKey: steamApiKey.trim() || undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const stepsMeta = isAr
    ? ['الهوية واللغة', 'ربط Steam والمخفية', 'الأفاتار والبروفايل', 'ميزانية اللعب']
    : ['Identity', 'Link Steam', 'Avatar & Profile', 'Play Budget'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-4 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className="khatma-glass w-full max-w-3xl overflow-hidden rounded-3xl"
      >
        <div className="border-b border-white/[0.08] bg-black/35 px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <QuestaLogo className="h-9 w-9" />
              <div>
                <h2 className="font-display text-base font-black text-white">
                  {isAr ? 'إعداد كويستا — Questa' : 'Questa Setup'}
                </h2>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'اربط مكتبتك وبروفايلك وفلتر الألعاب المخفية في خطوات سريعة'
                    : 'Link your library, profile & hidden games filter'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onSkip()}
              className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-400 hover:bg-white/[0.06] hover:text-white"
            >
              {isAr ? 'تخطي لاحقًا' : 'Skip for now'}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2">
            {stepsMeta.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => setStep(idx)}
                className={`rounded-xl px-2 py-2 text-center text-[11px] font-bold transition ${
                  idx === step
                    ? 'bg-cyan-400 text-slate-950'
                    : idx < step
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-white/[0.04] text-slate-400'
                }`}
              >
                {idx + 1}. {label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6">
          <AnimatePresence mode="wait">
            {step === 0 && (
              <motion.div
                key="s0"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                className="space-y-5"
              >
                <div>
                  <h3 className="text-lg font-black text-white">
                    {isAr ? 'اختر لغة الواجهة ولون هويتك' : 'Choose your language & accent'}
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {isAr
                      ? 'صُممت كويستا بخطوط IBM Plex العربية وPlus Jakarta الإنجليزية لتجربة واضحة وسريعة.'
                      : 'Questa pairs IBM Plex Sans Arabic and Plus Jakarta Sans for clean legibility.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['ar', 'العربية (RTL)', 'واجهة عربية مرتبة وتواريخ واضحة'],
                      ['en', 'English (LTR)', 'Clean English launcher interface'],
                    ] as const
                  ).map(([lang, title, desc]) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setDraftSettings({ ...draftSettings, language: lang })}
                      className={`rounded-2xl border p-4 text-right transition ${
                        draftSettings.language === lang
                          ? 'border-cyan-400 bg-cyan-500/10'
                          : 'border-white/10 bg-black/30 hover:border-white/25'
                      }`}
                    >
                      <p className="text-sm font-black text-white">{title}</p>
                      <p className="mt-1 text-xs text-slate-400">{desc}</p>
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                    <Palette className="h-4 w-4 text-cyan-400" />
                    {isAr ? 'لون الهوية' : 'Accent Color'}
                  </span>
                  <div className="flex flex-wrap gap-2.5">
                    {THEME_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => setDraftProfile({ ...draftProfile, themeAccent: p.color })}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                          draftProfile.themeAccent === p.color
                            ? 'border-white bg-white/10 text-white'
                            : 'border-white/10 bg-black/30 text-slate-400'
                        }`}
                      >
                        <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: p.color }} />
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {step === 1 && (
              <motion.div
                key="s1"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                className="space-y-4"
              >
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-black text-white">
                        {isAr ? 'الألعاب المثبتة على جهازك' : 'Local Installed Games'}
                      </h4>
                      <p className="text-xs text-slate-300" dir="ltr">
                        {draftSettings.steamPath || 'Auto-detecting Steam folder...'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const p = await window.khatma?.browseSteamPath();
                          if (p) setDraftSettings({ ...draftSettings, steamPath: p });
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs font-bold text-white"
                      >
                        <FolderSearch className="h-3.5 w-3.5" />
                        {isAr ? 'تحديد المجلد' : 'Browse'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleScanLocal()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950"
                      >
                        <HardDriveDownload className="h-3.5 w-3.5" />
                        {isAr ? 'مسح الألعاب' : 'Scan Games'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Hidden Games & Demo Exclusions */}
                <div className="flex flex-wrap gap-4 rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-xs text-slate-200">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={draftSettings.excludeSteamHiddenGames ?? true}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          excludeSteamHiddenGames: e.target.checked,
                        })
                      }
                      className="accent-cyan-400"
                    />
                    <EyeOff className="h-3.5 w-3.5 text-amber-400" />
                    <span>
                      {isAr
                        ? 'تجاهل الألعاب المخفية في Steam تلقائيًا (Hidden Games)'
                        : 'Exclude Steam Hidden Games automatically'}
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={draftSettings.excludeDemosAndTools ?? true}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          excludeDemosAndTools: e.target.checked,
                        })
                      }
                      className="accent-cyan-400"
                    />
                    <span>
                      {isAr ? 'استبعاد الديمو والأدوات (SteamVR / Proton)' : 'Exclude Demos & Steam Tools'}
                    </span>
                  </label>
                </div>

                <div className="rounded-2xl border border-white/10 bg-black/35 p-4 space-y-3">
                  <h4 className="flex items-center gap-1.5 text-sm font-black text-cyan-300">
                    <ShieldCheck className="h-4 w-4" />
                    {isAr ? 'ربط حساب Steam (يجلب مكتبتك + بروفايلك + أخوياك)' : 'Link Steam Account'}
                  </h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-300">
                        {isAr ? 'رابط بروفايل Steam أو SteamID64' : 'Steam URL / SteamID64'}
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        value={steamInput}
                        onChange={(e) => setSteamInput(e.target.value)}
                        placeholder="https://steamcommunity.com/id/username"
                        className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
                      />
                    </label>
                    <div className="space-y-1 text-xs">
                      <label className="block space-y-1">
                        <span className="flex items-center gap-1 text-slate-300">
                          <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                          Steam Web API Key {secrets.hasSteamApiKey ? '(محفوظ ✓)' : ''}
                        </span>
                        <input
                          type="password"
                          dir="ltr"
                          value={steamApiKey}
                          onChange={(e) => setSteamApiKey(e.target.value)}
                          placeholder="Paste your 32-char Steam API key"
                          className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => onOpenExternal('https://steamcommunity.com/dev/apikey')}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-400 underline-offset-4 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {isAr ? 'اضغط هنا للحصول على مفتاح Steam API من الصفحة الرسمية (من هنا)' : 'Get your Steam API key here'}
                      </button>
                    </div>
                  </div>

                  <label className="block space-y-1 text-xs">
                    <span className="flex items-center gap-1 text-slate-300">
                      <Link2 className="h-3.5 w-3.5 text-rose-400" />
                      {isAr ? 'حساب Backloggd (اختياري)' : 'Backloggd Username (Optional)'}
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      value={draftProfile.backloggdUsername}
                      onChange={(e) =>
                        setDraftProfile({ ...draftProfile, backloggdUsername: e.target.value })
                      }
                      placeholder="username"
                      className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-white"
                    />
                  </label>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="s2"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                className="space-y-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftProfile({
                        ...draftProfile,
                        avatarMode: 'steam',
                        useSteamMirrorLayout: true,
                      })
                    }
                    className={`rounded-2xl border p-4 text-right transition ${
                      draftProfile.avatarMode === 'steam'
                        ? 'border-cyan-400 bg-cyan-500/15'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <p className="flex items-center gap-1.5 text-sm font-black text-white">
                      <UserCheck className="h-4 w-4 text-cyan-400" />
                      {isAr ? 'استخدام بروفايل وأفاتار Steam طبق الأصل' : 'Mirror Steam Avatar & Profile'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {isAr
                        ? 'يجلب خلفيتك المتحركة، إطار الأفاتار، مستواك، شاراتك، وألعابك من Steam.'
                        : 'Imports your animated background, frame, level, badges & games.'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDraftProfile({
                        ...draftProfile,
                        avatarMode: 'custom',
                      })
                    }
                    className={`rounded-2xl border p-4 text-right transition ${
                      draftProfile.avatarMode !== 'steam'
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <p className="flex items-center gap-1.5 text-sm font-black text-white">
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      {isAr ? 'أفاتار وبروفايل خاص بكويستا' : 'Custom Questa Avatar'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {isAr
                        ? 'اختر شعارًا جاهزًا أو ارفع صورة من جهازك وصمم هويتك.'
                        : 'Pick a preset emblem or upload an image from your PC.'}
                    </p>
                  </button>
                </div>

                {draftProfile.avatarMode === 'steam' ? (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-500/30 bg-black/40 p-4">
                    <div className="flex items-center gap-3">
                      {draftProfile.avatarUrl ? (
                        <img
                          src={draftProfile.avatarUrl}
                          alt="Steam Avatar"
                          className="h-14 w-14 rounded-2xl border-2 border-cyan-400 object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800 text-xs text-slate-400">
                          Steam
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-black text-white">
                          {draftProfile.steamPersonaName || draftProfile.displayName}
                        </p>
                        <p className="text-xs text-cyan-300 tabular-nums">
                          {draftProfile.steamLevel
                            ? `Level ${draftProfile.steamLevel} • ${draftProfile.steamOwnedGamesCount ?? 0} لعبة`
                            : isAr
                              ? 'اضغط جلب لسحب بيانات ومكتبة Steam'
                              : 'Click fetch to sync Steam profile & library'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResolveAndFetchSteamProfile()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                      {isAr ? 'جلب بروفايل ومكتبة Steam الآن' : 'Fetch Steam Profile & Games'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-2xl border border-white/10 bg-black/35 p-4">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {AVATAR_PRESETS.map((svgUri, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setDraftProfile({ ...draftProfile, avatarUrl: svgUri })}
                          className={`overflow-hidden rounded-2xl border-2 transition ${
                            draftProfile.avatarUrl === svgUri ? 'scale-105 border-cyan-400' : 'border-transparent'
                          }`}
                        >
                          <img src={svgUri} alt={`Preset ${i + 1}`} className="h-12 w-12" />
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const dataUrl = await window.khatma?.pickAvatarDataUrl();
                            if (dataUrl) setDraftProfile({ ...draftProfile, avatarUrl: dataUrl });
                          } catch (err) {
                            setStatusMsg(String(err));
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-2xl border border-dashed border-white/25 px-3.5 py-3 text-xs font-bold text-slate-200 hover:border-cyan-400"
                      >
                        <ImagePlus className="h-4 w-4 text-cyan-400" />
                        {isAr ? 'من جهازك' : 'From PC'}
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        value={draftProfile.displayName}
                        onChange={(e) => setDraftProfile({ ...draftProfile, displayName: e.target.value })}
                        placeholder={isAr ? 'اسمك الظاهر' : 'Display Name'}
                        className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-xs text-white"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={draftProfile.username}
                        onChange={(e) => setDraftProfile({ ...draftProfile, username: e.target.value })}
                        placeholder="@username"
                        className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-left text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="s3"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                className="space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-cyan-400" />
                  <h3 className="text-base font-black text-white">
                    {isAr ? 'كم ساعة تلعب أسبوعيًا؟' : 'Weekly Gaming Time Budget'}
                  </h3>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="rounded-2xl border border-white/10 bg-black/35 p-4 text-xs">
                    <div className="flex justify-between font-bold text-white">
                      <span>{isAr ? 'أيام الأسبوع (ساعة/يوم)' : 'Weekdays (hrs/day)'}</span>
                      <span className="text-cyan-300 tabular-nums">{draftSettings.budget.weekdayHours}س</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={8}
                      step={0.5}
                      value={draftSettings.budget.weekdayHours}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          budget: { ...draftSettings.budget, weekdayHours: Number(e.target.value) },
                        })
                      }
                      className="mt-3 w-full accent-cyan-400"
                    />
                  </label>
                  <label className="rounded-2xl border border-white/10 bg-black/35 p-4 text-xs">
                    <div className="flex justify-between font-bold text-white">
                      <span>{isAr ? 'نهاية الأسبوع (ساعة/يوم)' : 'Weekend (hrs/day)'}</span>
                      <span className="text-amber-300 tabular-nums">{draftSettings.budget.weekendHours}س</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={12}
                      step={0.5}
                      value={draftSettings.budget.weekendHours}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          budget: { ...draftSettings.budget, weekendHours: Number(e.target.value) },
                        })
                      }
                      className="mt-3 w-full accent-amber-400"
                    />
                  </label>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {statusMsg && (
            <p className="mt-4 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-200">
              {statusMsg}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.08] bg-black/35 px-6 py-4">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-bold text-slate-300 disabled:opacity-30"
          >
            {isAr ? 'السابق' : 'Back'}
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(3, s + 1))}
              className="pressable rounded-xl bg-cyan-400 px-6 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300"
            >
              {isAr ? 'التالي' : 'Next'}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleFinish()}
              className="pressable inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-amber-400 px-6 py-2.5 text-xs font-black text-slate-950 shadow-lg"
            >
              <Rocket className="h-4 w-4" />
              {isAr ? 'ابدأ رحلتك في كويستا' : 'Launch Questa'}
              <Check className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
