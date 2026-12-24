import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  Compass,
  FolderOpen,
  HardDrive,
  Languages,
  ListChecks,
  Minus,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserSquare2,
  X,
} from 'lucide-react';
import { COPY, type Lang } from './i18n';
import { SplashQuestaReveal } from './components/SplashQuestaReveal';
import { SpotlightCard } from './components/SpotlightCard';
import { HeroPreviewDeck } from './components/HeroPreviewDeck';

type Step = 'welcome' | 'options' | 'installing' | 'complete';

interface EnvInfo {
  defaultDir: string;
  isUpgrade: boolean;
  installedVersion: string | null;
  targetVersion: string;
  savedLanguage: string | null;
  savedDesktopShortcut: boolean | null;
  savedStartMenuShortcut: boolean | null;
  savedLaunchStartup: boolean | null;
  freeMb: number;
  hasUserData: boolean;
}

interface ProgressPayload {
  percent: number;
  stepKey: string;
  phase: string;
  status: string;
  filesDone: number;
  filesTotal: number;
  speedMb: number;
  etaSec: number;
}

const STEP_ORDER: Step[] = ['welcome', 'options', 'installing', 'complete'];
const REQUIRED_MB = 260;

const QuestaMark: React.FC<{ className?: string }> = ({ className = 'h-7 w-7' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <rect
      x="2"
      y="2"
      width="60"
      height="60"
      rx="16"
      fill="#0D0E12"
      stroke="#E5A93C"
      strokeOpacity="0.34"
      strokeWidth="2"
    />
    <path
      d="M44.5 23.5A15.5 15.5 0 1 0 42.2 43.2L49 50"
      stroke="#E5A93C"
      strokeWidth="6.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="31.5" cy="31.5" r="5" fill="#F7CF75" />
  </svg>
);

const SpringSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  danger?: boolean;
  isAr: boolean;
  ariaLabel: string;
}> = ({ checked, onChange, danger = false, isAr, ariaLabel }) => {
  const tx = checked ? (isAr ? -20 : 20) : 0;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
        checked ? (danger ? 'bg-red-500/85' : 'bg-[#E5A93C]') : 'bg-white/[0.12]'
      }`}
    >
      <span
        className={`block h-5 w-5 rounded-full shadow-md transition-transform duration-250 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          checked ? (danger ? 'bg-white' : 'bg-[#090A0E]') : 'bg-slate-200'
        }`}
        style={{ transform: `translate3d(${tx}px, 0, 0)` }}
      />
    </button>
  );
};

const FeatureIcon: React.FC<{ id: 'schedule' | 'profile' | 'certificate' | 'discover'; className?: string }> = ({
  id,
  className = 'h-4 w-4',
}) => {
  if (id === 'schedule') return <ListChecks className={className} />;
  if (id === 'profile') return <UserSquare2 className={className} />;
  if (id === 'certificate') return <Award className={className} />;
  return <Compass className={className} />;
};

export const App: React.FC = () => {
  const [showSplash, setShowSplash] = useState(true);
  const [lang, setLang] = useState<Lang>('ar');
  const [step, setStep] = useState<Step>('welcome');
  const [direction, setDirection] = useState<1 | -1>(1);
  const [slideIdx, setSlideIdx] = useState(0);

  const [env, setEnv] = useState<EnvInfo>({
    defaultDir: '%LOCALAPPDATA%\\Questa',
    isUpgrade: false,
    installedVersion: null,
    targetVersion: typeof __QUESTA_VERSION__ === 'string' ? __QUESTA_VERSION__ : '1.0.0',
    savedLanguage: null,
    savedDesktopShortcut: null,
    savedStartMenuShortcut: null,
    savedLaunchStartup: null,
    freeMb: 0,
    hasUserData: false,
  });

  const [destDir, setDestDir] = useState('%LOCALAPPDATA%\\Questa');
  const [freeMb, setFreeMb] = useState(0);
  const [desktopShortcut, setDesktopShortcut] = useState(true);
  const [startMenuShortcut, setStartMenuShortcut] = useState(true);
  const [launchStartup, setLaunchStartup] = useState(false);
  const [cleanInstall, setCleanInstall] = useState(false);

  const [progress, setProgress] = useState<ProgressPayload>({
    percent: 0,
    stepKey: '',
    phase: 'runtime',
    status: 'working',
    filesDone: 0,
    filesTotal: 0,
    speedMb: 0,
    etaSec: 0,
  });
  const [cancelling, setCancelling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);

  const t = COPY[lang];
  const isAr = lang === 'ar';

  const handleFinishSplash = useCallback(() => {
    setShowSplash(false);
  }, []);

  const navigateStep = useCallback((next: Step, dir: 1 | -1) => {
    setDirection(dir);
    setStep(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  }, [lang, isAr]);

  useEffect(() => {
    void invoke<EnvInfo>('detect_environment')
      .then((info) => {
        setEnv(info);
        setDestDir(info.defaultDir);
        setFreeMb(info.freeMb);
        if (info.savedLanguage === 'ar' || info.savedLanguage === 'en') {
          setLang(info.savedLanguage);
        }
        if (typeof info.savedDesktopShortcut === 'boolean') setDesktopShortcut(info.savedDesktopShortcut);
        if (typeof info.savedStartMenuShortcut === 'boolean') setStartMenuShortcut(info.savedStartMenuShortcut);
        if (typeof info.savedLaunchStartup === 'boolean') setLaunchStartup(info.savedLaunchStartup);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen<ProgressPayload>('install-progress', (ev) => {
      const p = ev.payload;
      setProgress(p);
      if (p.status === 'error') {
        setInstallError(p.stepKey || 'Unknown installation error');
        setCancelling(false);
      } else if (p.status === 'complete' || p.percent >= 100) {
        // The folder it really went into, for example D:\Games\Questa when D:\Games was typed
        if (p.stepKey) setDestDir(p.stepKey);
        setCancelling(false);
        setDirection(1);
        setStep('complete');
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  // Auto-rotate spotlight carousel smoothly ONLY during active installation
  useEffect(() => {
    if (step !== 'installing' || installError) return;
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % COPY.en.carouselSlides.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, [step, installError]);

  const handleMinimize = () => {
    void getCurrentWindow().minimize();
  };

  const handleClose = () => {
    void invoke('close_installer').catch(() => getCurrentWindow().close());
  };

  const handleBrowse = async () => {
    try {
      const picked = await invoke<string | null>('pick_install_dir', { initial: destDir });
      if (picked) {
        const finalDir = picked.toLowerCase().endsWith('\\questa')
          ? picked
          : `${picked.replace(/[\\/]+$/, '')}\\Questa`;
        setDestDir(finalDir);
        const mb = await invoke<number>('check_disk_space', { path: finalDir });
        setFreeMb(mb);
      }
    } catch {
      // ignore cancelled folder dialog
    }
  };

  const handleStartInstall = async (forceClean = cleanInstall) => {
    setInstallError(null);
    setCancelling(false);
    setSlideIdx(0);
    setProgress({
      percent: 2,
      stepKey: '',
      phase: 'runtime',
      status: 'working',
      filesDone: 0,
      filesTotal: 0,
      speedMb: 0,
      etaSec: 0,
    });
    navigateStep('installing', 1);
    try {
      await invoke('start_install', {
        options: {
          destDir,
          language: lang,
          cleanInstall: forceClean,
          desktopShortcut,
          startMenuShortcut,
          launchStartup,
        },
      });
    } catch (err) {
      setInstallError(String(err));
    }
  };

  const handleCancelInstall = async () => {
    setCancelling(true);
    try {
      await invoke('cancel_install');
    } finally {
      window.setTimeout(() => {
        setCancelling(false);
        setDirection(-1);
        // Too late to cancel: the new version is already in place, so keep showing that
        setStep((current) => (current === 'complete' ? current : 'welcome'));
      }, 220);
    }
  };

  const handleLaunchApp = async () => {
    try {
      await invoke('launch_installed_app', { path: destDir });
      await invoke('close_installer').catch(() => getCurrentWindow().close());
    } catch (err) {
      setInstallError(String(err));
    }
  };

  const currentIdx = STEP_ORDER.indexOf(step);
  const railScale = step === 'complete' ? 1 : currentIdx / (STEP_ORDER.length - 1);
  const stepAnimClass = (isAr ? -direction : direction) > 0 ? 'q-step-next' : 'q-step-prev';
  const ForwardArrow = isAr ? ArrowLeft : ArrowRight;
  const BackArrow = isAr ? ArrowRight : ArrowLeft;
  const freeGb = freeMb > 0 ? `${(freeMb / 1024).toFixed(1)} GB` : '—';
  const spaceHealthRatio = freeMb > 0 ? Math.min(1, Math.max(0.08, REQUIRED_MB / freeMb)) : 0.12;
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, progress.percent)) / 100);
  const activeSlide = t.carouselSlides[slideIdx % t.carouselSlides.length];

  return (
    <div className="q-window-rim relative flex h-screen w-screen flex-col overflow-hidden bg-[#07080C] text-slate-100">
      {/* Static pre-feathered Obsidian Atmosphere (0% idle GPU & CPU) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="q-aurora-gold absolute -top-44 h-[620px] w-[680px] rounded-full"
          style={{ insetInlineStart: '-160px' }}
        />
        <div
          className="q-aurora-indigo absolute -bottom-48 h-[600px] w-[660px] rounded-full"
          style={{ insetInlineEnd: '-150px' }}
        />
        <div className="q-dot-grid absolute inset-0 opacity-50" />
      </div>

      {/* Cinematic Launch Splash Reveal (~1.35s, skippable) */}
      {showSplash && <SplashQuestaReveal lang={lang} onComplete={handleFinishSplash} />}

      {/* Frameless Opaque Title Bar */}
      <header
        data-tauri-drag-region
        className="relative z-20 flex h-12 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#0A0C12] px-4"
      >
        <div data-tauri-drag-region className="flex items-center gap-2.5">
          <QuestaMark className="h-7 w-7 shrink-0" />
          <span className="font-display text-sm font-bold tracking-tight text-white">{t.brand}</span>
          <span className="rounded-md border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-[#F7CF75] tabular-nums">
            v{env.targetVersion}
          </span>
          <span className="text-xs text-slate-400">· {t.setupLabel}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLang(isAr ? 'en' : 'ar')}
            disabled={step === 'installing' && !installError}
            className="q-btn-press flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-400/40 hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-amber-400 disabled:opacity-40"
          >
            <Languages className="h-3.5 w-3.5 text-[#E5A93C]" />
            <span>{isAr ? 'English' : 'العربية'}</span>
          </button>

          <button
            type="button"
            onClick={handleMinimize}
            aria-label="Minimize"
            className="q-btn-press flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.08] hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="q-btn-press flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/20 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split Stage */}
      <div className="relative z-10 flex min-h-0 flex-1">
        {/* Sidebar with Vertical Glowing Golden Progress Rail */}
        <aside className="flex w-[224px] shrink-0 flex-col justify-between border-e border-white/[0.07] bg-[#0A0C13] p-5">
          <div>
            <div className="mb-7 flex items-center gap-3">
              <QuestaMark className="h-10 w-10 shrink-0" />
              <div className="min-w-0">
                <p className="font-display truncate text-sm font-bold text-white">{t.brand}</p>
                <p className="truncate text-[11px] text-amber-300/85 tabular-nums">v{env.targetVersion}</p>
              </div>
            </div>

            <div className="relative">
              <div
                className="pointer-events-none absolute top-4 bottom-4 w-[2px] rounded-full bg-white/[0.08]"
                style={{ insetInlineStart: '13px' }}
              />
              <div
                className="pointer-events-none absolute top-4 bottom-4 w-[2px] origin-top rounded-full transition-transform duration-400 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{
                  insetInlineStart: '13px',
                  transform: `scaleY(${railScale})`,
                  background: 'linear-gradient(180deg, #F7CF75 0%, #E5A93C 100%)',
                  boxShadow: '0 0 12px rgba(229, 169, 60, 0.7)',
                }}
              />

              <ol className="relative space-y-4">
                {STEP_ORDER.map((s, idx) => {
                  const done = idx < currentIdx || step === 'complete';
                  const active = idx === currentIdx && step !== 'complete';
                  return (
                    <li key={s} className="flex items-center gap-3">
                      <div className="relative flex h-7 w-7 shrink-0 items-center justify-center">
                        {active && (
                          <span
                            className="pointer-events-none absolute -inset-1.5 rounded-full"
                            style={{ background: 'radial-gradient(circle, rgba(229,169,60,0.38), transparent 70%)' }}
                          />
                        )}
                        <span
                          className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition-[transform,background-color,color] duration-250 ${
                            done
                              ? 'border border-amber-300/60 bg-amber-400/20 text-[#F7CF75]'
                              : active
                                ? 'scale-105 bg-[#E5A93C] text-[#07080C] shadow-[0_0_16px_rgba(229,169,60,0.55)]'
                                : 'border border-white/[0.14] bg-[#0D1018] text-slate-400'
                          }`}
                        >
                          {done ? <Check className="h-3.5 w-3.5 stroke-[2.8]" /> : idx + 1}
                        </span>
                      </div>
                      <span
                        className={`truncate text-xs font-semibold transition-colors ${
                          active ? 'text-white' : done ? 'text-amber-200/90' : 'text-slate-400'
                        }`}
                      >
                        {t.steps[s]}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-[11px] leading-snug text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{t.footerTrustPill}</span>
          </div>
        </aside>

        {/* Main Choreographed Step Canvas */}
        <main className="flex min-w-0 flex-1 flex-col justify-between p-7">
          {step === 'welcome' && (
            <section key="welcome" className={`${stepAnimClass} flex flex-1 flex-col justify-between`}>
              <div className="flex items-center justify-between gap-6">
                <div className="min-w-0 flex-1 space-y-3">
                  {env.isUpgrade && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-3 py-1 text-[11px] font-bold text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {t.dataPreservedBadge}
                    </span>
                  )}
                  <h1 className="text-[26px] leading-tight font-extrabold tracking-tight text-white">
                    {env.isUpgrade ? t.welcomeTitleUpgrade : t.welcomeTitleFresh}
                  </h1>
                  <p className="text-[13px] leading-relaxed text-slate-300">
                    {env.isUpgrade ? t.welcomeSubUpgrade : t.welcomeSubFresh}
                  </p>

                  {env.isUpgrade && (
                    <div className="q-glass mt-2 inline-flex items-center gap-4 rounded-xl px-4 py-2.5 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400">{t.installedVersionLabel}</span>
                        <p className="font-display font-bold text-slate-200 tabular-nums">
                          v{env.installedVersion || env.targetVersion}
                        </p>
                      </div>
                      <ForwardArrow className="h-3.5 w-3.5 text-amber-400" />
                      <div>
                        <span className="text-[10px] text-amber-300/80">{t.newVersionLabel}</span>
                        <p className="font-display font-bold text-[#F7CF75] tabular-nums">v{env.targetVersion}</p>
                      </div>
                    </div>
                  )}
                </div>

                <HeroPreviewDeck lang={lang} />
              </div>

              <div className="grid grid-cols-3 gap-3">
                {t.highlights.map((item) => (
                  <SpotlightCard key={item.id} className="p-3.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10 text-[#F7CF75]">
                      <FeatureIcon id={item.id} className="h-4 w-4" />
                    </div>
                    <h2 className="mt-2.5 text-xs font-bold text-white">{item.title}</h2>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{item.desc}</p>
                  </SpotlightCard>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] pt-5">
                <button
                  type="button"
                  onClick={() => navigateStep('options', 1)}
                  className="q-btn-press flex items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-xs font-bold text-slate-200 hover:border-amber-400/35 hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#E5A93C]" />
                  <span>{t.customizeBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleStartInstall(false)}
                  className="q-gold-btn flex items-center gap-2 rounded-xl px-7 py-2.5 text-xs font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <span>{env.isUpgrade ? t.expressUpgradeBtn : t.quickInstallBtn}</span>
                  <ForwardArrow className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}

          {step === 'options' && (
            <section key="options" className={`${stepAnimClass} flex flex-1 flex-col justify-between`}>
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-extrabold text-white">{t.optionsTitle}</h1>
                  <p className="mt-1 text-xs text-slate-400">{t.optionsSub}</p>
                </div>

                <div className="q-glass space-y-3 rounded-2xl p-4">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-200">{t.installFolderLabel}</span>
                    <span className="flex items-center gap-2 text-slate-400 tabular-nums">
                      <HardDrive className="h-3.5 w-3.5 text-[#E5A93C]" />
                      <span>{t.requiredSpaceLabel}</span>
                      <span className="text-white/20">·</span>
                      <span>
                        {t.availableSpaceLabel}: <strong className="text-slate-100">{freeGb}</strong>
                      </span>
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      aria-label={t.installFolderLabel}
                      value={destDir}
                      onChange={(e) => setDestDir(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-white/[0.1] bg-[#07080C] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-amber-400/60"
                    />
                    <button
                      type="button"
                      onClick={() => void handleBrowse()}
                      className="q-btn-press flex shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-amber-400/35 hover:bg-white/[0.1]"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-[#E5A93C]" />
                      <span>{t.browseBtn}</span>
                    </button>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full origin-left rounded-full transition-transform duration-300"
                      style={{
                        transform: `scaleX(${spaceHealthRatio})`,
                        background:
                          freeMb > 0 && freeMb < 500
                            ? 'linear-gradient(90deg, #ef4444, #f59e0b)'
                            : 'linear-gradient(90deg, #E5A93C, #34d399)',
                      }}
                    />
                  </div>

                  {freeMb > 0 && freeMb < 500 && (
                    <p className="flex items-center gap-1.5 text-[11px] text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {t.lowSpaceWarn}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  {[
                    { checked: desktopShortcut, set: setDesktopShortcut, label: t.optDesktop, sub: t.optDesktopSub },
                    { checked: startMenuShortcut, set: setStartMenuShortcut, label: t.optStartMenu, sub: t.optStartMenuSub },
                    { checked: launchStartup, set: setLaunchStartup, label: t.optStartup, sub: t.optStartupSub },
                  ].map((opt) => (
                    <div
                      key={opt.label}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-2.5 transition-colors hover:border-white/[0.16]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-100">{opt.label}</p>
                        <p className="text-[11px] text-slate-400">{opt.sub}</p>
                      </div>
                      <SpringSwitch checked={opt.checked} onChange={opt.set} isAr={isAr} ariaLabel={opt.label} />
                    </div>
                  ))}

                  {(env.isUpgrade || env.hasUserData) && (
                    <div
                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 transition-colors ${
                        cleanInstall
                          ? 'border-red-500/50 bg-red-500/[0.11]'
                          : 'border-red-500/20 bg-red-500/[0.05]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                          <p className="text-xs font-bold text-red-100">{t.optClean}</p>
                          {cleanInstall && (
                            <span className="rounded-md bg-red-500/25 px-1.5 py-0.5 text-[10px] font-bold text-red-200">
                              {t.optCleanConfirmBadge}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-red-200/75">{t.optCleanSub}</p>
                      </div>
                      <SpringSwitch checked={cleanInstall} onChange={setCleanInstall} danger isAr={isAr} ariaLabel={t.optClean} />
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/[0.07] pt-4">
                <button
                  type="button"
                  onClick={() => navigateStep('welcome', -1)}
                  className="q-btn-press flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/[0.08]"
                >
                  <BackArrow className="h-3.5 w-3.5" />
                  <span>{t.backBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleStartInstall(cleanInstall)}
                  className="q-gold-btn flex items-center gap-2 rounded-xl px-7 py-2.5 text-xs font-extrabold"
                >
                  <span>{t.installNowBtn}</span>
                  <ForwardArrow className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}

          {step === 'installing' && (
            <section key="installing" className={`${stepAnimClass} flex flex-1 flex-col justify-between`}>
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-extrabold text-white">
                    {installError ? t.installFailedTitle : t.installingTitle}
                  </h1>
                  <p className="mt-1 text-xs text-slate-400">{installError ? installError : t.installingSub}</p>
                </div>

                {!installError ? (
                  <>
                    <div className="q-glass rounded-2xl p-5">
                      <div className="flex items-center gap-5">
                        <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
                          <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90" aria-hidden="true">
                            <circle
                              cx="40"
                              cy="40"
                              r={ringRadius}
                              fill="none"
                              stroke="rgba(255,255,255,0.08)"
                              strokeWidth="5.5"
                            />
                            <circle
                              cx="40"
                              cy="40"
                              r={ringRadius}
                              fill="none"
                              stroke="url(#qRingGrad)"
                              strokeWidth="5.5"
                              strokeLinecap="round"
                              strokeDasharray={ringCircumference}
                              strokeDashoffset={ringOffset}
                              style={{ transition: 'stroke-dashoffset 180ms ease-out' }}
                            />
                            <defs>
                              <linearGradient id="qRingGrad" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stopColor="#F7CF75" />
                                <stop offset="100%" stopColor="#E5A93C" />
                              </linearGradient>
                            </defs>
                          </svg>
                          <span className="font-display absolute text-lg font-bold text-white tabular-nums">
                            {progress.percent}%
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#F7CF75]">
                              {t.phaseLabels[progress.phase] || t.phaseLabels.runtime}
                            </span>
                            <span dir="ltr" className="max-w-[240px] truncate font-mono text-[10px] text-slate-400">
                              {progress.stepKey || destDir}
                            </span>
                          </div>

                          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                            <div
                              className="relative h-full w-full overflow-hidden rounded-full transition-transform duration-150 ease-out"
                              style={{
                                transformOrigin: isAr ? 'right center' : 'left center',
                                transform: `scaleX(${Math.max(0.03, Math.min(1, progress.percent / 100))})`,
                                background: 'linear-gradient(90deg, #c7881f, #E5A93C, #F7CF75)',
                                boxShadow: '0 0 18px rgba(229, 169, 60, 0.65)',
                              }}
                            >
                              <div className="q-bar-shimmer absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2.5 pt-1 text-center">
                            <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] py-1.5">
                              <p className="text-[10px] text-slate-400">{t.filesLabel}</p>
                              <p className="font-display text-xs font-bold text-white tabular-nums">
                                {progress.filesDone} / {progress.filesTotal || '—'}
                              </p>
                            </div>
                            <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] py-1.5">
                              <p className="text-[10px] text-slate-400">{t.speedLabel}</p>
                              <p className="font-display text-xs font-bold text-[#F7CF75] tabular-nums">
                                {progress.speedMb > 0 ? `${progress.speedMb.toFixed(1)} MB/s` : '—'}
                              </p>
                            </div>
                            <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] py-1.5">
                              <p className="text-[10px] text-slate-400">{t.etaLabel}</p>
                              <p className="font-display text-xs font-bold text-slate-200 tabular-nums">
                                {progress.etaSec > 0 ? `${progress.etaSec}${t.secondsShort}` : `<1${t.secondsShort}`}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="q-glass relative overflow-hidden rounded-2xl p-4">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                          <Sparkles className="h-3.5 w-3.5 text-[#E5A93C]" />
                          {t.carouselHeading}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {t.carouselSlides.map((s, idx) => (
                            <button
                              key={s.id}
                              type="button"
                              aria-label={s.title}
                              onClick={() => setSlideIdx(idx)}
                              className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ${
                                idx === slideIdx ? 'w-5 bg-[#E5A93C]' : 'w-1.5 bg-white/20 hover:bg-white/40'
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      <div key={activeSlide.id} className="q-fade-up flex items-start gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/12 text-[#F7CF75]">
                          <FeatureIcon id={activeSlide.id} className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="inline-block rounded-md bg-amber-400/12 px-2 py-0.5 text-[10px] font-bold text-[#F7CF75]">
                            {activeSlide.badge}
                          </span>
                          <p className="mt-1 text-sm font-bold text-white">{activeSlide.title}</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{activeSlide.desc}</p>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-xs leading-relaxed text-red-200">
                    {installError}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-white/[0.07] pt-4">
                {installError ? (
                  <>
                    <button
                      type="button"
                      onClick={() => navigateStep('options', -1)}
                      className="q-btn-press rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-200"
                    >
                      {t.backBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStartInstall(cleanInstall)}
                      className="q-gold-btn rounded-xl px-5 py-2 text-xs font-extrabold"
                    >
                      {t.retryBtn}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleCancelInstall()}
                    className="q-btn-press rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-300 hover:border-red-400/40 hover:text-red-200 disabled:opacity-50"
                  >
                    {cancelling ? t.cancellingBtn : t.cancelBtn}
                  </button>
                )}
              </div>
            </section>
          )}

          {step === 'complete' && (
            <section key="complete" className="q-fade-up flex flex-1 flex-col justify-between">
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <div className="relative flex h-24 w-24 items-center justify-center">
                  <span
                    className="q-pulse-ring pointer-events-none absolute inset-0 rounded-full border border-amber-400/60"
                    aria-hidden="true"
                  />
                  <span
                    className="q-pulse-ring pointer-events-none absolute inset-2 rounded-full border border-[#F7CF75]/45"
                    style={{ animationDelay: '0.18s' }}
                    aria-hidden="true"
                  />
                  <div className="q-pop-in relative z-10 flex h-20 w-20 items-center justify-center rounded-full border border-amber-400/45 bg-amber-400/15 shadow-[0_0_48px_-10px_rgba(229,169,60,0.75)]">
                    <svg viewBox="0 0 48 48" fill="none" className="h-11 w-11" aria-hidden="true">
                      <path
                        d="M12 24.5L20.5 33L36.5 16"
                        stroke="#F7CF75"
                        strokeWidth="4.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray="44"
                        className="q-check-draw"
                        style={{ ['--q-dash' as string]: 44 }}
                      />
                    </svg>
                  </div>
                </div>

                <h1 className="q-fade-up mt-5 text-2xl font-extrabold text-white" style={{ animationDelay: '160ms' }}>
                  {env.isUpgrade ? t.completeTitleUpgrade : t.completeTitleFresh}
                </h1>
                <p
                  className="q-fade-up mt-2 max-w-md text-xs leading-relaxed text-slate-300"
                  style={{ animationDelay: '220ms' }}
                >
                  {t.completeSub}
                </p>

                <div
                  className="q-glass q-fade-up mt-6 w-full max-w-lg space-y-2.5 rounded-2xl p-4 text-start"
                  style={{ animationDelay: '280ms' }}
                >
                  <div>
                    <p className="text-[11px] text-slate-400">{t.installedAtLabel}</p>
                    <p dir="ltr" className="mt-0.5 truncate font-mono text-xs text-slate-100">
                      {destDir}
                    </p>
                  </div>
                  {!cleanInstall && (
                    <p className="flex items-center gap-2 border-t border-white/[0.06] pt-2.5 text-xs text-emerald-300">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>{t.dataSafeNote}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] pt-5">
                <button
                  type="button"
                  onClick={handleClose}
                  className="q-btn-press rounded-xl border border-white/[0.12] bg-white/[0.04] px-5 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/[0.08]"
                >
                  {t.closeBtn}
                </button>

                <button
                  type="button"
                  onClick={() => void handleLaunchApp()}
                  className="q-gold-btn flex items-center gap-2 rounded-xl px-7 py-2.5 text-xs font-extrabold"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{t.launchBtn}</span>
                </button>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
