import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Focus, Gamepad2, Languages, NotebookPen, Search } from 'lucide-react';
import {
  applyAntiBurnoutOrder,
  calculateSchedule,
  DEFAULT_BUDGET,
  generateScheduleIcs,
  getDailyHours,
  isGameInSchedule,
  localDateKey,
  suggestStarterSchedule,
  type AchievementItem,
  type AppSettings,
  type BackloggdImportItem,
  type CompletionStyle,
  type FriendSummary,
  type GameItem,
  type LocalScreenshot,
  type PlaySession,
  type Season,
  type ThemeId,
  type UserProfile,
} from '@khatma/shared';
import { applyThemeToDocument, QUESTA_THEMES } from './lib/themes.js';
import { mergeRemoteGames, mergeRemoteProfile } from './lib/cloudMerge.js';
import { errorText } from './lib/errorText.js';
import { profileFromSteam } from './lib/steamProfile.js';
import { useDialog } from './lib/useDialog.js';
import { NumberField } from './components/NumberField.js';
import { Sidebar, type TabKey } from './components/Sidebar.js';
import { CommandPalette } from './components/CommandPalette.js';
import { GameInspectorDrawer } from './components/GameInspectorDrawer.js';
import { NowPlayingHero } from './components/NowPlayingHero.js';
import { QueueBoard } from './components/QueueBoard.js';
import { LibraryView } from './components/LibraryView.js';
import { QuestaLogo } from './components/BrandMark.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';

const DiscoveryHub = lazy(() =>
  import('./components/DiscoveryHub.js').then((m) => ({ default: m.DiscoveryHub }))
);
const ProfileAndFriends = lazy(() =>
  import('./components/ProfileAndFriends.js').then((m) => ({ default: m.ProfileAndFriends }))
);
const HallOfFame = lazy(() =>
  import('./components/HallOfFame.js').then((m) => ({ default: m.HallOfFame }))
);
const CompletionCardModal = lazy(() =>
  import('./components/CompletionCardModal.js').then((m) => ({ default: m.CompletionCardModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal.js').then((m) => ({ default: m.SettingsModal }))
);
const OnboardingWizard = lazy(() =>
  import('./components/OnboardingWizard.js').then((m) => ({ default: m.OnboardingWizard }))
);
import type { SecretStatusDto } from './types/global.js';

let firebaseSyncPromise: Promise<typeof import('./lib/firebaseSync.js')> | null = null;
const loadFirebaseSync = () => {
  if (!firebaseSyncPromise) firebaseSyncPromise = import('./lib/firebaseSync.js');
  return firebaseSyncPromise;
};

const DEFAULT_PROFILE: UserProfile = {
  uid: 'local-player',
  username: 'player1',
  displayName: 'اللاعب الأول',
  avatarUrl: '',
  bannerUrl: '',
  bio: '',
  themeAccent: '#e5a93c',
  steamId: '',
  backloggdUsername: '',
  isPublic: true,
  showcaseAppIds: [],
  stats: {
    completedCount: 0,
    totalHoursLogged: 0,
    xp: 0,
    rankTitleAr: 'مبتدئ الباك لوق',
    rankTitleEn: 'Backlog Rookie',
    streakDays: 0,
  },
  updatedAt: new Date().toISOString(),
};

const DEFAULT_SETTINGS: AppSettings = {
  language: 'ar',
  theme: 'obsidian-gold',
  defaultCompletionStyle: 'main',
  minimizeToTray: false,
  closeToTray: true,
  zenMode: false,
  onboardingCompleted: false,
  steamPath: '',
  steamId: '',
  budget: DEFAULT_BUDGET,
  autoTrackSessions: true,
  playReminderEnabled: false,
  playReminderTime: '21:00',
  lateNightGuardMinutes: 180,
  discordRpcEnabled: false,
  discordClientId: '',
  wishlistGatekeeperRatio: 2,
  wishlistPermitsUsed: 0,
  excludeSteamHiddenGames: true,
  excludeDemosAndTools: true,
  hiddenAppIds: [],
};

export const App: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('home');
  const [games, setGames] = useState<GameItem[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [sessions, setSessions] = useState<PlaySession[]>([]);
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [secrets, setSecrets] = useState<SecretStatusDto>({
    hasSteamApiKey: false,
    hasSteamGridDbKey: false,
  });
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [screenshots, setScreenshots] = useState<LocalScreenshot[]>([]);
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);
  const [loadingAchievements, setLoadingAchievements] = useState(false);

  const [commandOpen, setCommandOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [inspectedGame, setInspectedGame] = useState<GameItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cardTarget, setCardTarget] = useState<GameItem | 'wrapped' | null>(null);
  const [completePromptGame, setCompletePromptGame] = useState<GameItem | null>(null);
  const [completeRating, setCompleteRating] = useState(9);
  const [completeMemory, setCompleteMemory] = useState('');
  const [endedSessionPrompt, setEndedSessionPrompt] = useState<PlaySession | null>(null);
  const [endedSessionNote, setEndedSessionNote] = useState('');
  const [toast, setToast] = useState('');
  const [firebaseUserEmail, setFirebaseUserEmail] = useState<string | null>(null);
  const [gamepadActive, setGamepadActive] = useState(false);
  const quickNoteInputRef = useRef<HTMLInputElement | null>(null);
  const [today, setToday] = useState(() => localDateKey(new Date()));
  const completeDialog = useDialog(Boolean(completePromptGame), () => setCompletePromptGame(null));
  const showError = useCallback((err: unknown) => setToast(errorText(err)), []);

  // Notes are saved a moment after typing, so they must build on the newest list
  const latestGames = useRef(games);
  latestGames.current = games;

  /** Resolves to false when the save failed; the error is on screen then, so do not show a success message over it. */
  const persistGames = useCallback(async (next: GameItem[]): Promise<boolean> => {
    latestGames.current = next;
    setGames(next);
    try {
      await window.khatma?.saveGames(next);
      return true;
    } catch (err) {
      showError(err);
      return false;
    }
  }, [showError]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  // The app can stay open for days: move the schedule to the new day after midnight
  useEffect(() => {
    const refresh = () => setToday(localDateKey(new Date()));
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  useEffect(() => {
    const init = async () => {
      if (!window.khatma) return;
      const state = await window.khatma.getState();
      setGames(state.games);
      setSeasons(state.seasons);
      setSessions(state.sessions);
      setProfile(state.profile);
      setSettings(state.settings);
      setSecrets(state.secrets);
      if (Array.isArray(state.friendsCache)) {
        setFriends(state.friendsCache as FriendSummary[]);
      }
      if (!state.settings.onboardingCompleted) {
        setOnboardingOpen(true);
      }
      if (!state.settings.steamPath) {
        const detected = await window.khatma.detectSteamPath();
        if (detected) setSettings((s) => ({ ...s, steamPath: detected }));
      }
    };
    init().catch(showError);

    const unsubSession = window.khatma?.onSessionEnded((sess) => {
      setEndedSessionPrompt(sess);
      setEndedSessionNote('');
      setSessions((prev) => [sess, ...prev]);
    });
    const unsubMetadata = window.khatma?.onMetadataUpdated((updatedGame) => {
      setGames((prev) => prev.map((g) => (g.id === updatedGame.id ? updatedGame : g)));
      setInspectedGame((curr) => (curr && curr.id === updatedGame.id ? updatedGame : curr));
    });
    const unsubQuickNote = window.khatma?.onFocusQuickNote(() => {
      setTab('home');
      setTimeout(() => quickNoteInputRef.current?.focus(), 140);
    });
    return () => {
      unsubSession?.();
      unsubMetadata?.();
      unsubQuickNote?.();
    };
  }, []);

  // Arabic-layout-safe global shortcuts via KeyboardEvent.code
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'Comma') {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.code === 'Digit1') setTab('home');
        else if (e.code === 'Digit2') setTab('queue');
        else if (e.code === 'Digit3') setTab('library');
        else if (e.code === 'Digit4') setTab('discover');
        else if (e.code === 'Digit5') setTab('social');
        else if (e.code === 'Digit6') setTab('hall');
        else if (e.code === 'KeyZ') {
          e.preventDefault();
          setSettings((prev) => {
            const next = { ...prev, zenMode: !prev.zenMode };
            void window.khatma?.saveSettings(next);
            return next;
          });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 5 Curated Themes + Dynamic Electron TitleBarOverlay + RTL/LTR direction
  useEffect(() => {
    const isAr = settings.language === 'ar';
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
    document.documentElement.lang = settings.language;
    const themeDef = applyThemeToDocument(settings.theme);
    void window.khatma?.setThemeOverlay({
      color: themeDef.titleBarColor,
      symbolColor: themeDef.titleBarSymbolColor,
    });
  }, [settings.language, settings.theme]);

  // Pause decorative animations automatically when minimized/hidden in tray
  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.classList.toggle('questa-paused', document.hidden);
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  // Event-driven Gamepad / Big Picture Navigation (0% idle CPU when no controller attached)
  useEffect(() => {
    const tabOrder: TabKey[] = ['home', 'queue', 'library', 'discover', 'social', 'hall'];
    let lastButtonPress = 0;
    let interval: ReturnType<typeof setInterval> | null = null;

    const stopPolling = () => {
      if (interval !== null) {
        clearInterval(interval);
        interval = null;
      }
    };

    const startPolling = () => {
      if (interval !== null || document.hidden) return;
      interval = setInterval(() => {
        if (document.hidden) {
          stopPolling();
          return;
        }
        const pads = navigator.getGamepads?.() ?? [];
        const pad = pads.find(Boolean);
        if (!pad) {
          setGamepadActive(false);
          stopPolling();
          return;
        }
        setGamepadActive(true);
        const now = Date.now();
        if (now - lastButtonPress < 280) return;

        if (pad.buttons[4]?.pressed) {
          lastButtonPress = now;
          setTab((curr) => tabOrder[(tabOrder.indexOf(curr) - 1 + tabOrder.length) % tabOrder.length]);
        } else if (pad.buttons[5]?.pressed) {
          lastButtonPress = now;
          setTab((curr) => tabOrder[(tabOrder.indexOf(curr) + 1) % tabOrder.length]);
        }
      }, 120);
    };

    const onConnected = () => {
      setGamepadActive(true);
      startPolling();
    };
    const onDisconnected = () => {
      if (!(navigator.getGamepads?.() ?? []).some(Boolean)) {
        setGamepadActive(false);
        stopPolling();
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        stopPolling();
      } else if ((navigator.getGamepads?.() ?? []).some(Boolean)) {
        startPolling();
      }
    };

    if ((navigator.getGamepads?.() ?? []).some(Boolean)) {
      setGamepadActive(true);
      startPolling();
    }

    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopPolling();
      window.removeEventListener('gamepadconnected', onConnected);
      window.removeEventListener('gamepaddisconnected', onDisconnected);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Two-way Firestore realtime listener (dynamically loaded only when Firebase is configured)
  useEffect(() => {
    const fbCfg = settings.firebaseConfig;
    if (!fbCfg) return;
    let cancelled = false;
    let unsub: (() => void) | undefined;

    const start = async () => {
      const fbMod = await loadFirebaseSync();
      const user = await fbMod.getCurrentFirebaseUser(fbCfg);
      if (cancelled || !user) return;
      setFirebaseUserEmail(user.email || user.uid.slice(0, 8));
      unsub = fbMod.subscribeTwoWaySync(fbCfg, user.uid, (remote) => {
        if (remote.profile) {
          setProfile((prev) => {
            const next = mergeRemoteProfile(prev, remote.profile!);
            if (next !== prev) window.khatma?.saveProfile(next).catch(showError);
            return next;
          });
        }
        if (remote.games) {
          const next = mergeRemoteGames(latestGames.current, remote.games);
          if (next !== latestGames.current) void persistGames(next);
        }
      }, showError);
    };
    start().catch(showError);

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [settings.firebaseConfig, firebaseUserEmail]);

  const schedule = useMemo(
    () => calculateSchedule(games, settings.budget, new Date(), settings.defaultCompletionStyle),
    [games, settings.budget, settings.defaultCompletionStyle, today]
  );
  const nowPlayingEntry = schedule[0];
  const nowPlayingAppId = nowPlayingEntry?.game.appId;
  useEffect(() => setAchievements([]), [nowPlayingAppId]);
  const sideSlotGame = useMemo(() => games.find((g) => g.status === 'side'), [games]);
  const isArabic = settings.language === 'ar';
  const shownProfile =
    !isArabic && profile.displayName === DEFAULT_PROFILE.displayName
      ? { ...profile, displayName: 'Player One' }
      : profile;
  const todayBudgetHours = useMemo(
    () => getDailyHours(new Date().getDay(), settings.budget),
    [settings.budget, today]
  );

  const launchSteam = useCallback((appId: number) => {
    window.khatma?.launchSteamGame(appId).catch(showError);
  }, [showError]);

  const openExternal = useCallback((url: string) => {
    window.khatma?.openExternal(url).catch(showError);
  }, [showError]);

  const handleSelectTheme = async (themeId: ThemeId) => {
    const next = { ...settings, theme: themeId };
    setSettings(next);
    if (window.khatma) await window.khatma.saveSettings(next);
  };

  const handleToggleZenMode = async () => {
    const next = { ...settings, zenMode: !settings.zenMode };
    setSettings(next);
    if (next.zenMode) setTab('home');
    if (window.khatma) await window.khatma.saveSettings(next);
  };

  const handleSwapMainAndSide = async () => {
    if (!nowPlayingEntry || !sideSlotGame) return;
    const mainId = nowPlayingEntry.game.id;
    const sideId = sideSlotGame.id;
    const now = new Date().toISOString();
    const next = games.map((g) => {
      if (g.id === mainId) return { ...g, status: 'side' as const, updatedAt: now };
      if (g.id === sideId) return { ...g, status: 'playing' as const, order: 1, updatedAt: now };
      return g;
    });
    if (!(await persistGames(next))) return;
    setToast(isArabic ? `تم التبديل: ${sideSlotGame.title} أصبحت في الخانة الأساسية.` : `Swapped: ${sideSlotGame.title} is now your main game.`);
  };

  const handleChangePlaystyle = async (gameId: string, style: CompletionStyle) => {
    const now = new Date().toISOString();
    const next = games.map((g) => {
      if (g.id !== gameId) return g;
      const nextEst =
        style === 'main'
          ? g.hltbMainHours ?? g.estimatedHours
          : style === 'extras'
            ? g.hltbExtrasHours ?? Number(((g.hltbMainHours ?? g.estimatedHours) * 1.4).toFixed(1))
            : g.hltbCompletionistHours ??
              Number(((g.hltbMainHours ?? g.estimatedHours) * 2.1).toFixed(1));
      return {
        ...g,
        completionStyle: style,
        manualEstimatedHours: undefined,
        estimatedHours: Math.max(0.5, Number(nextEst.toFixed(1))),
        updatedAt: now,
      };
    });
    await persistGames(next);
  };

  const handleLogQuickSession = async (game: GameItem, minutes: number) => {
    const nowMs = Date.now();
    const sess: PlaySession = {
      id: `sess-${nowMs}`,
      gameId: game.id,
      appId: game.appId,
      title: game.title,
      startedAt: new Date(nowMs - minutes * 60000).toISOString(),
      endedAt: new Date(nowMs).toISOString(),
      durationMinutes: minutes,
      source: 'manual',
    };
    const nextSessions = window.khatma
      ? await window.khatma.addSession(sess)
      : [sess, ...sessions];
    setSessions(nextSessions);
    const saved = await persistGames(
      games.map((g) =>
        g.id === game.id
          ? { ...g, playtimeMinutes: g.playtimeMinutes + minutes, updatedAt: new Date().toISOString() }
          : g
      )
    );
    if (saved) setToast(isArabic ? `تم تسجيل جلسة ${minutes} دقيقة للعبة ${game.title}.` : `Logged ${minutes} min for ${game.title}.`);
  };


  const handleScanLocal = async () => {
    if (!window.khatma) {
      setToast(isArabic ? 'وضع المعاينة: مسح Steam المحلي يعمل داخل تطبيق Electron على جهازك.' : 'Preview mode: scanning local Steam only works in the desktop app.');
      return;
    }
    try {
      const res = await window.khatma.scanSteamLocal();
      setGames(res.games);
      setToast(isArabic ? `تم مسح Steam المحلي: +${res.addedCount} لعبة جديدة، ${res.updatedCount} محدثة.` : `Local Steam scanned: +${res.addedCount} new, ${res.updatedCount} updated.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleSyncSteamApi = async () => {
    if (!window.khatma) {
      setSettingsOpen(true);
      return;
    }
    try {
      setToast(isArabic ? 'جاري مزامنة مكتبة Steam عبر API...' : 'Syncing your Steam library...');
      const res = await window.khatma.syncSteamApi();
      setGames(res.games);
      setToast(isArabic ? `تمت مزامنة Steam API: +${res.addedCount} لعبة جديدة، ${res.updatedCount} محدثة.` : `Steam library synced: +${res.addedCount} new, ${res.updatedCount} updated.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleConfirmComplete = async () => {
    if (!completePromptGame) return;
    const now = new Date().toISOString();
    const completedVersion: GameItem = {
      ...completePromptGame,
      status: 'completed',
      rating: completeRating,
      memoryNote: completeMemory.trim(),
      completedAt: now,
      updatedAt: now,
    };
    const next = games.map((g) => (g.id === completePromptGame.id ? completedVersion : g));
    await persistGames(next);
    setCompletePromptGame(null);
    setCompleteMemory('');
    setCardTarget(completedVersion);
  };

  const handleApplyBackloggdMatches = async (
    matches: Array<{ item: BackloggdImportItem; steamGame: GameItem }>
  ) => {
    const matchMap = new Map(matches.map((m) => [m.steamGame.id, m.item]));
    const next = games.map((g) => {
      const hit = matchMap.get(g.id);
      if (!hit) return g;
      return {
        ...g,
        status: hit.status,
        rating: hit.rating ?? g.rating,
        memoryNote: hit.memoryNote ?? g.memoryNote,
        completedAt: hit.completedAt ?? g.completedAt,
        updatedAt: new Date().toISOString(),
      };
    });
    await persistGames(next);
  };

  const handleSaveProfile = async (next: UserProfile) => {
    const saved = window.khatma ? await window.khatma.saveProfile(next) : next;
    setProfile(saved);
  };

  const handleHideGames = async (targets: GameItem[]) => {
    if (targets.length === 0) return;
    const hiddenSet = new Set(settings.hiddenAppIds ?? []);
    const targetIds = new Set<string>();
    for (const g of targets) {
      targetIds.add(g.id);
      if (g.appId) hiddenSet.add(g.appId);
    }
    const nextSettings: AppSettings = {
      ...settings,
      hiddenAppIds: Array.from(hiddenSet),
    };
    setSettings(nextSettings);
    if (window.khatma) await window.khatma.saveSettings(nextSettings);
    if (!(await persistGames(games.filter((g) => !targetIds.has(g.id))))) return;
    setToast(
      targets.length === 1
        ? isArabic ? `تم إخفاء ${targets[0].title} من المكتبة.` : `${targets[0].title} is hidden from the library.`
        : isArabic ? `تم إخفاء ${targets.length} ألعاب من المكتبة.` : `${targets.length} games are hidden from the library.`
    );
  };

  const handleToggleSchedule = async (gameId: string) => {
    const target = games.find((g) => g.id === gameId);
    if (!target) return;
    const now = new Date().toISOString();
    const currentlyIn = isGameInSchedule(target);
    const maxScheduledOrder = games
      .filter((g) => isGameInSchedule(g))
      .reduce((m, g) => Math.max(m, g.order), 0);

    const next = games.map((g) => {
      if (g.id !== gameId) return g;
      if (currentlyIn) {
        return {
          ...g,
          inSchedule: false,
          status: g.status === 'playing' || g.status === 'side' ? ('up_next' as const) : g.status,
          updatedAt: now,
        };
      }
      return {
        ...g,
        inSchedule: true,
        status: g.status === 'dropped' || g.status === 'on_hold' ? ('up_next' as const) : g.status,
        order: maxScheduledOrder + 1,
        updatedAt: now,
      };
    });
    if (!(await persistGames(next))) return;
    setToast(
      currentlyIn
        ? isArabic ? `تمت إزالة ${target.title} من جدول التختيم (لا تزال في مكتبتك).` : `${target.title} left the schedule (it is still in your library).`
        : isArabic ? `تمت إضافة ${target.title} إلى جدول التختيم!` : `${target.title} is in the schedule!`
    );
  };

  const handleBatchSchedule = async (gameIds: string[], inSchedule: boolean) => {
    if (gameIds.length === 0) return;
    const idSet = new Set(gameIds);
    const now = new Date().toISOString();
    let maxOrder = games
      .filter((g) => isGameInSchedule(g))
      .reduce((m, g) => Math.max(m, g.order), 0);

    const next = games.map((g) => {
      if (!idSet.has(g.id)) return g;
      if (!inSchedule) {
        return {
          ...g,
          inSchedule: false,
          status: g.status === 'playing' || g.status === 'side' ? ('up_next' as const) : g.status,
          updatedAt: now,
        };
      }
      maxOrder += 1;
      return {
        ...g,
        inSchedule: true,
        status: g.status === 'dropped' || g.status === 'on_hold' ? ('up_next' as const) : g.status,
        order: maxOrder,
        updatedAt: now,
      };
    });
    if (!(await persistGames(next))) return;
    setToast(
      inSchedule
        ? isArabic ? `تمت إضافة ${gameIds.length} ألعاب إلى جدول التختيم!` : `${gameIds.length} games added to the schedule!`
        : isArabic ? `تمت إزالة ${gameIds.length} ألعاب من جدول التختيم.` : `${gameIds.length} games removed from the schedule.`
    );
  };

  const handleSuggestStarterPlan = async () => {
    const beforeCount = games.filter((g) => isGameInSchedule(g)).length;
    const next = suggestStarterSchedule(games, 5);
    const added = next.filter((g) => isGameInSchedule(g)).length - beforeCount;
    if (added <= 0) {
      setToast(isArabic ? 'لا توجد ألعاب متاحة في المكتبة للاقتراح حالياً.' : 'There are no games in the library to suggest right now.');
      return;
    }
    if (!(await persistGames(next))) return;
    setTab('queue');
    setToast(isArabic ? `تم تجهيز خطة متوازنة من ${added} ألعاب في جدول التختيم!` : `A balanced plan of ${added} games is ready in your schedule!`);
  };

  return (
    <div className="khatma-ambient-bg flex min-h-screen flex-col bg-[#0a0b0f] text-slate-100">
      {/* Custom Frameless Titlebar (supports Electron titleBarOverlay controls on top-left in RTL / top-right in LTR) */}
      <header
        className={`app-drag sticky top-0 z-40 flex h-10 items-center justify-between border-b border-white/[0.06] bg-[#0a0b0f] px-3 ${
          isArabic ? 'pl-36' : 'pr-36'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <QuestaLogo className="h-6 w-6" />
          <span className="font-display text-xs font-black tracking-wide text-white">
            {isArabic ? 'كويستا' : 'Questa'}
          </span>
          {gamepadActive && (
            <span className="inline-flex items-center gap-1 rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
              <Gamepad2 className="h-3 w-3" />
              Controller
            </span>
          )}
        </div>

        <div className="app-no-drag flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-white"
          >
            <Search className="h-3 w-3 text-cyan-400" />
            <span>{isArabic ? 'بحث سريع أو أمر...' : 'Search or run a command...'}</span>
            <kbd className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              Ctrl+K
            </kbd>
          </button>

          {/* 5 Curated Theme Quick-Switcher */}
          <div className="hidden items-center rounded-lg border border-white/[0.07] bg-black/30 px-1 py-0.5 sm:flex">
            {QUESTA_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                title={isArabic ? t.nameAr : t.nameEn}
                aria-label={isArabic ? t.nameAr : t.nameEn}
                onClick={() => void handleSelectTheme(t.id)}
                aria-pressed={(settings.theme ?? 'obsidian-gold') === t.id}
                className="grid h-5 w-5 place-items-center"
              >
                <span
                  className={`h-3 w-3 rounded-full transition-transform ${
                    (settings.theme ?? 'obsidian-gold') === t.id
                      ? 'scale-125 ring-2 ring-[var(--khatma-text)]'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: t.accent }}
                />
              </button>
            ))}
          </div>

          {settings.zenMode && (
            <button
              type="button"
              onClick={() => void handleToggleZenMode()}
              className="pressable inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-300"
            >
              <Focus className="h-3 w-3" />
              {isArabic ? 'إنهاء وضع التركيز' : 'Exit Zen'}
            </button>
          )}

          <button
            type="button"
            aria-label={isArabic ? 'Switch to English' : 'التبديل إلى العربية'}
            onClick={() =>
              void window.khatma
                ?.saveSettings({
                  ...settings,
                  language: settings.language === 'ar' ? 'en' : 'ar',
                })
                .then((s) => s && setSettings(s))
            }
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <Languages className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Shell: Sidebar + Animated Content Viewport */}
      <div className="flex flex-1">
        {!settings.zenMode && (
          <Sidebar
            activeTab={tab}
            onSelectTab={setTab}
            games={games}
            sessions={sessions}
            schedule={schedule}
            defaultStyle={settings.defaultCompletionStyle}
            isArabic={isArabic}
            zenMode={Boolean(settings.zenMode)}
            onToggleZenMode={() => void handleToggleZenMode()}
            onLaunchSteam={launchSteam}
            onScanLocal={() => void handleScanLocal()}
            onSyncApi={() => void handleSyncSteamApi()}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        <main
          className={`min-w-0 flex-1 overflow-y-auto ${
            tab === 'social' ? 'p-0' : 'px-4 py-6 lg:px-7'
          }`}
        >
          <div className={tab === 'social' ? 'w-full' : 'mx-auto max-w-6xl space-y-5'}>
            <AnimatePresence>
              {toast && (
                <motion.div
                  role="status"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className={`khatma-glass flex items-center gap-3 justify-between rounded-2xl border-[var(--khatma-accent)] px-4 py-2.5 text-xs text-slate-100 ${
                    tab === 'social' ? 'fixed top-12 right-6 z-50 max-w-md shadow-2xl' : ''
                  }`}
                >
                  <span>{toast}</span>
                  <button type="button" onClick={() => setToast('')} className="font-bold text-white">
                    {isArabic ? 'إغلاق' : 'Close'}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {endedSessionPrompt && (
              <div className="khatma-glass space-y-3 rounded-2xl border-emerald-500/40 bg-emerald-500/10 px-4 py-3.5 text-xs text-emerald-100">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <NotebookPen className="h-4 w-4 text-emerald-400" />
                    <span>
                      {isArabic ? 'خلصت جلسة' : 'You played'} <b>{endedSessionPrompt.title}</b> (
                      {endedSessionPrompt.durationMinutes}{' '}
                      {isArabic ? 'دقيقة) — وين وقفت؟' : 'min). Where did you stop?'}
                    </span>
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const found = games.find((g) => g.id === endedSessionPrompt.gameId);
                        setEndedSessionPrompt(null);
                        if (found) setCompletePromptGame(found);
                      }}
                      className="pressable rounded-lg bg-amber-400 px-3 py-1.5 font-extrabold text-slate-950"
                    >
                      {isArabic ? 'ختمتها' : 'I finished it'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEndedSessionPrompt(null)}
                      className="rounded-lg border border-white/10 bg-black/50 px-3 py-1.5 font-bold text-white"
                    >
                      {isArabic ? 'إغلاق' : 'Close'}
                    </button>
                  </div>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const note = endedSessionNote.trim();
                    if (note) {
                      void persistGames(
                        games.map((g) =>
                          g.id === endedSessionPrompt.gameId
                            ? { ...g, whereLeftOff: note, updatedAt: new Date().toISOString() }
                            : g
                        )
                      ).then((saved) => {
                        if (saved) setToast(isArabic ? 'تم حفظ ملاحظة وين وقفت بنجاح.' : 'Your note is saved.');
                      });
                    }
                    setEndedSessionPrompt(null);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={endedSessionNote}
                    onChange={(e) => setEndedSessionNote(e.target.value)}
                    placeholder={isArabic ? 'اكتب ملاحظة سريعة للجلسة القادمة (مثال: قبل بوابة الزعيم الثاني)...' : 'A quick note for next time (e.g. before the second boss gate)...'}
                    className="flex-1 rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="pressable rounded-xl bg-emerald-400 px-3.5 py-2 font-black text-slate-950"
                  >
                    {isArabic ? 'حفظ الملاحظة' : 'Save note'}
                  </button>
                </form>
              </div>
            )}

            <ErrorBoundary>
              <Suspense
                fallback={
                  <div className="flex min-h-[260px] items-center justify-center text-xs text-slate-400">
                    {isArabic ? 'جاري التحميل...' : 'Loading...'}
                  </div>
                }
              >
                <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="space-y-6"
              >
                {tab === 'home' && (
                  <>
                    <NowPlayingHero
                      key={nowPlayingEntry?.game.id}
                      nowPlayingEntry={nowPlayingEntry}
                      sideSlotGame={sideSlotGame}
                      language={settings.language}
                      achievements={achievements}
                      loadingAchievements={loadingAchievements}
                      quickNoteInputRef={quickNoteInputRef}
                      todayBudgetHours={todayBudgetHours}
                      zenMode={Boolean(settings.zenMode)}
                      onLaunchSteam={launchSteam}
                      onCompleteGame={(game) => setCompletePromptGame(game)}
                      onUpdateWhereLeftOff={(gameId, note) =>
                        void persistGames(
                          latestGames.current.map((g) =>
                            g.id === gameId
                              ? { ...g, whereLeftOff: note, updatedAt: new Date().toISOString() }
                              : g
                          )
                        )
                      }
                      onChangePlaystyle={(gameId, style) => void handleChangePlaystyle(gameId, style)}
                      onLogQuickSession={(game, mins) => void handleLogQuickSession(game, mins)}
                      onSwapMainAndSide={sideSlotGame ? () => void handleSwapMainAndSide() : undefined}
                      onLoadAchievements={async (appId) => {
                        if (!window.khatma) return;
                        setLoadingAchievements(true);
                        try {
                          setAchievements(await window.khatma.fetchAchievements(appId));
                        } catch (err) {
                          showError(err);
                        } finally {
                          setLoadingAchievements(false);
                        }
                      }}
                      onEnrichCover={async (appId) => {
                        if (!window.khatma) return;
                        try {
                          const updated = await window.khatma.enrichSteamGridDb(appId);
                          if (updated) {
                            setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
                            setToast(isArabic ? 'تم تحديث الغلاف عالي الدقة من SteamGridDB!' : 'High-resolution cover updated from SteamGridDB!');
                          }
                        } catch (err) {
                          showError(err);
                        }
                      }}
                      onScanLocal={() => void handleScanLocal()}
                      onSyncApi={() => void handleSyncSteamApi()}
                      totalLibraryCount={games.length}
                      onOpenLibrary={() => setTab('library')}
                      onSuggestStarterPlan={() => void handleSuggestStarterPlan()}
                    />

                    {games.length > 0 && !settings.zenMode && (
                      <QueueBoard
                        games={games}
                        schedule={schedule}
                        seasons={seasons}
                        language={settings.language}
                        defaultStyle={settings.defaultCompletionStyle}
                        onSaveGames={(next) => void persistGames(next)}
                        onSaveSeason={async (season) => {
                          if (window.khatma) setSeasons(await window.khatma.saveSeason(season));
                          else setSeasons([...seasons, season]);
                        }}
                        onLaunchSteam={launchSteam}
                        onExportIcs={async (ics) => {
                          if (await window.khatma?.exportIcsFile(ics).catch(showError)) {
                            setToast(isArabic ? 'تم تصدير ملف التقويم (.ics) بنجاح.' : 'Calendar file (.ics) exported.');
                          }
                        }}
                        onCompleteGame={(game) => setCompletePromptGame(game)}
                        onInspectGame={(game) => setInspectedGame(game)}
                        onHideGames={(targets) => void handleHideGames(targets)}
                        onRemoveFromSchedule={(ids) => void handleBatchSchedule(ids, false)}
                        onOpenLibrary={() => setTab('library')}
                        onSuggestStarterPlan={() => void handleSuggestStarterPlan()}
                        totalLibraryCount={games.length}
                      />
                    )}
                  </>
                )}

                {tab === 'queue' && (
                  <QueueBoard
                    games={games}
                    schedule={schedule}
                    seasons={seasons}
                    language={settings.language}
                    defaultStyle={settings.defaultCompletionStyle}
                    onSaveGames={(next) => void persistGames(next)}
                    onSaveSeason={async (season) => {
                      if (window.khatma) setSeasons(await window.khatma.saveSeason(season));
                      else setSeasons([...seasons, season]);
                    }}
                    onLaunchSteam={launchSteam}
                    onExportIcs={async (ics) => {
                      if (await window.khatma?.exportIcsFile(ics).catch(showError)) {
                        setToast(isArabic ? 'تم تصدير ملف التقويم (.ics) بنجاح.' : 'Calendar file (.ics) exported.');
                      }
                    }}
                    onCompleteGame={(game) => setCompletePromptGame(game)}
                    onInspectGame={(game) => setInspectedGame(game)}
                    onHideGames={(targets) => void handleHideGames(targets)}
                    onRemoveFromSchedule={(ids) => void handleBatchSchedule(ids, false)}
                    onOpenLibrary={() => setTab('library')}
                    onSuggestStarterPlan={() => void handleSuggestStarterPlan()}
                    totalLibraryCount={games.length}
                  />
                )}

                {tab === 'library' && (
                  <LibraryView
                    games={games}
                    language={settings.language}
                    defaultStyle={settings.defaultCompletionStyle}
                    onToggleSchedule={(id) => void handleToggleSchedule(id)}
                    onBatchSchedule={(ids, inSched) => void handleBatchSchedule(ids, inSched)}
                    onSuggestStarterPlan={() => void handleSuggestStarterPlan()}
                    onOpenSchedule={() => setTab('queue')}
                    onLaunchSteam={launchSteam}
                    onInspectGame={(game) => setInspectedGame(game)}
                    onHideGames={(targets) => void handleHideGames(targets)}
                  />
                )}

                {tab === 'discover' && (
                  <DiscoveryHub
                    games={games}
                    language={settings.language}
                    defaultStyle={settings.defaultCompletionStyle}
                    onApplySwipeResult={(nextGames, hiddenAppId, shownAppId) => {
                      if (hiddenAppId || shownAppId) {
                        const hidden = new Set(settings.hiddenAppIds ?? []);
                        if (hiddenAppId) hidden.add(hiddenAppId);
                        if (shownAppId) hidden.delete(shownAppId);
                        const nextSettings = { ...settings, hiddenAppIds: Array.from(hidden) };
                        setSettings(nextSettings);
                        window.khatma?.saveSettings(nextSettings).catch(showError);
                      }
                      void persistGames(nextGames);
                    }}
                    onMoveToTop={(gameId) => {
                      const next = games.map((g) =>
                        g.id === gameId
                          ? {
                              ...g,
                              inSchedule: true,
                              status: 'playing' as const,
                              order: 0,
                              updatedAt: new Date().toISOString(),
                            }
                          : g.status === 'playing'
                            ? { ...g, status: 'up_next' as const, order: 1, updatedAt: new Date().toISOString() }
                            : g
                      );
                      void persistGames(next);
                      setTab('home');
                    }}
                    onApplyRankedOrder={(ranked) => {
                      const rankMap = new Map(ranked.map((g, i) => [g.id, i + 1]));
                      const next = games.map((g) =>
                        rankMap.has(g.id)
                          ? {
                              ...g,
                              inSchedule: true,
                              status: rankMap.get(g.id) === 1 ? ('playing' as const) : ('up_next' as const),
                              order: rankMap.get(g.id)!,
                              updatedAt: new Date().toISOString(),
                            }
                          : {
                              ...g,
                              status: g.status === 'playing' ? ('up_next' as const) : g.status,
                              order: g.order + ranked.length,
                            }
                      );
                      void persistGames(next);
                      setTab('queue');
                    }}
                  />
                )}

                {tab === 'social' && (
                  <ProfileAndFriends
                    profile={{ ...shownProfile, steamId: settings.steamId || profile.steamId }}
                    games={games}
                    sessions={sessions}
                    friends={friends}
                    budget={settings.budget}
                    defaultStyle={settings.defaultCompletionStyle}
                    screenshotsCount={screenshots.length}
                    language={settings.language}
                    firebaseConfigured={Boolean(settings.firebaseConfig?.apiKey)}
                    firebaseUserEmail={firebaseUserEmail}
                    lastSyncAt={settings.lastSyncAt}
                    onSaveProfile={async (next) => {
                      await handleSaveProfile(next);
                      setToast(isArabic ? 'تم حفظ تصميم البروفايل.' : 'Profile saved.');
                    }}
                    onFetchFriendSteamProfile={async (targetSteamId) => {
                      if (!window.khatma) return null;
                      return window.khatma.fetchSteamProfileById(targetSteamId);
                    }}
                    onFetchSteamProfile={async () => {
                      if (!window.khatma) return;
                      try {
                        const sp = await window.khatma.fetchFullSteamProfile();
                        await handleSaveProfile(profileFromSteam(sp, profile));
                        if (sp.games && sp.games.length > 0) {
                          setGames(sp.games);
                        }
                        if (sp.unavailable?.includes('ownedGamesCount')) {
                          setToast(
                            isArabic
                              ? 'تم تحديث البروفايل، لكن Steam لم يشارك قائمة ألعابك. اجعل «تفاصيل اللعبة» عامة في إعدادات خصوصية Steam.'
                              : 'Profile updated, but Steam did not share your game list. Set "Game details" to Public in your Steam privacy settings.'
                          );
                          return;
                        }
                        setToast(isArabic ? `تم تحديث بروفايل ${sp.personaName} من Steam طبق الأصل.` : `${sp.personaName} is up to date with Steam.`);
                      } catch (err) {
                        showError(err);
                      }
                    }}
                    onPickLocalAvatar={async () =>
                      window.khatma ? window.khatma.pickAvatarDataUrl() : null
                    }
                    onPickProfileMedia={async () =>
                      window.khatma ? window.khatma.pickProfileMedia() : null
                    }
                    onApplyBackloggdMatches={(m) => void handleApplyBackloggdMatches(m)}
                    onOpenExternal={openExternal}
                    onFetchBackloggdHtml={(u) =>
                      window.khatma ? window.khatma.fetchBackloggdProfile(u) : Promise.resolve('')
                    }
                    onSignInFirebase={async () => {
                      if (!settings.firebaseConfig) return;
                      try {
                        const fbMod = await loadFirebaseSync();
                        const user = await fbMod.signInFirebase(settings.firebaseConfig);
                        if (!user) return;
                        setFirebaseUserEmail(user.email || user.uid.slice(0, 8));
                        await fbMod.pushToFirestore(settings.firebaseConfig, user.uid, profile, games, seasons);
                        setToast(isArabic ? 'تم الربط والمزامنة مع السحابة بنجاح!' : 'Signed in and synced with the cloud!');
                      } catch (err) {
                        showError(err);
                      }
                    }}
                    onPushSync={async () => {
                      const fb = settings.firebaseConfig;
                      if (!fb) return;
                      try {
                        const fbMod = await loadFirebaseSync();
                        const user = await fbMod.getCurrentFirebaseUser(fb);
                        if (!user) {
                          setToast(isArabic ? 'سجّل الدخول أولًا.' : 'Sign in first.');
                          return;
                        }
                        await fbMod.pushToFirestore(fb, user.uid, profile, games, seasons);
                        const updatedSettings = { ...settings, lastSyncAt: new Date().toISOString() };
                        setSettings(updatedSettings);
                        await window.khatma?.saveSettings(updatedSettings);
                        setToast(isArabic ? 'تمت مزامنة التغييرات مع الموقع!' : 'Your changes are synced to the website!');
                      } catch (err) {
                        showError(err);
                      }
                    }}
                    onRefreshFriends={async () => {
                      if (!window.khatma || !settings.firebaseConfig) {
                        setFriends([]);
                        setToast(
                          isArabic
                            ? 'اربط Firebase + Steam API في الإعدادات لمطابقة أخوياك الحقيقيين.'
                            : 'Connect Firebase + Steam API in Settings to match your real friends.'
                        );
                        return;
                      }
                      try {
                        const [fbMod, steamFriends] = await Promise.all([
                          loadFirebaseSync(),
                          window.khatma.fetchSteamFriends(),
                        ]);
                        const matched = await fbMod.matchSteamFriendsWithApp(
                          settings.firebaseConfig,
                          steamFriends,
                          games
                        );
                        setFriends(matched);
                        setToast(
                          matched.length > 0
                            ? isArabic ? `تم العثور على ${matched.length} من أخوياك على كويستا.` : `Found ${matched.length} of your friends on Questa.`
                            : isArabic ? 'لم ينضم أي صديق من Steam إلى كويستا بعد.' : 'None of your Steam friends use Questa yet.'
                        );
                      } catch (err) {
                        showError(err);
                      }
                    }}
                  />
                )}

                {tab === 'hall' && (
                  <HallOfFame
                    games={games}
                    sessions={sessions}
                    screenshots={screenshots}
                    settings={settings}
                    onScanScreenshots={async () => {
                      try {
                        if (window.khatma) setScreenshots(await window.khatma.scanScreenshots());
                      } catch (err) {
                        showError(err);
                      }
                    }}
                    onOpenExternal={openExternal}
                    onOpenCompletionCard={(target) => setCardTarget(target)}
                    onUseWishlistPermit={async () => {
                      const next = { ...settings, wishlistPermitsUsed: settings.wishlistPermitsUsed + 1 };
                      setSettings(next);
                      await window.khatma?.saveSettings(next);
                      setToast(isArabic ? 'تم استخدام تصريح شراء! استمتع بلعبتك الجديدة.' : 'Purchase permit used! Enjoy your new game.');
                    }}
                  />
                )}
              </motion.div>
            </AnimatePresence>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      <CommandPalette
        open={commandOpen}
        games={games}
        currentTheme={settings.theme}
        language={settings.language}
        defaultStyle={settings.defaultCompletionStyle}
        onClose={() => setCommandOpen(false)}
        onLaunchSteam={launchSteam}
        onSelectGame={(g) => setInspectedGame(g)}
        onSelectTheme={(id) => void handleSelectTheme(id)}
        onAction={(action) => {
          if (action === 'toggleZen') void handleToggleZenMode();
          if (action === 'scanLocal') void handleScanLocal();
          if (action === 'syncApi') void handleSyncSteamApi();
          if (action === 'antiBurnout') void persistGames(applyAntiBurnoutOrder(games));
          if (action === 'discover') setTab('discover');
          if (action === 'exportIcs') {
            window.khatma?.exportIcsFile(generateScheduleIcs(schedule)).catch(showError);
          }
          if (action === 'settings') setSettingsOpen(true);
        }}
      />

      <GameInspectorDrawer
        game={inspectedGame}
        language={settings.language}
        seasons={seasons}
        onClose={() => setInspectedGame(null)}
        onUpdateGame={(updated) => {
          setInspectedGame((curr) => (curr?.id === updated.id ? updated : curr));
          void persistGames(latestGames.current.map((g) => (g.id === updated.id ? updated : g)));
        }}
        onDeleteGame={async (id) => {
          try {
            await window.khatma?.deleteGame(id);
            setGames((prev) => prev.filter((g) => g.id !== id));
          } catch (err) {
            showError(err);
          }
        }}
        onLaunchSteam={launchSteam}
        onEnrichCover={async (appId) => {
          const updated = await window.khatma?.enrichSteamGridDb(appId).catch(showError);
          if (updated) {
            setInspectedGame(updated);
            setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
          }
        }}
        onRefreshHltb={async (gameId) => {
          const updated = await window.khatma?.refreshGameHltb(gameId).catch(showError);
          if (updated) {
            setInspectedGame(updated);
            setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
            setToast(isArabic ? `تم تحديث تقدير HLTB للعبة ${updated.title}.` : `HLTB estimate updated for ${updated.title}.`);
          }
        }}
        onOpenExternal={openExternal}
        onCompleteGame={(game) => setCompletePromptGame(game)}
      />

      {completePromptGame && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <motion.div
            {...completeDialog}
            aria-label={isArabic ? 'تسجيل التختيم' : 'Record a completion'}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="khatma-glass w-full max-w-md rounded-3xl border-amber-500/40 p-6"
          >
            <h3 className="text-lg font-black text-white">
              {isArabic ? 'ألف مبروك تختيم' : 'Congratulations on finishing'} {completePromptGame.title}
            </h3>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-300">{isArabic ? 'تقييمك (من 10)' : 'Your rating (out of 10)'}</span>
                <NumberField
                  min={1}
                  max={10}
                  step={0.5}
                  value={completeRating}
                  onCommit={setCompleteRating}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300">{isArabic ? 'جملة ذكرى لتختيمك' : 'One line to remember it by'}</span>
                <textarea
                  rows={2}
                  value={completeMemory}
                  onChange={(e) => setCompleteMemory(e.target.value)}
                  placeholder={isArabic ? 'أفضل لحظة أو زعيم في اللعبة...' : 'Best moment or boss in the game...'}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-white"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompletePromptGame(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300"
              >
                {isArabic ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmComplete()}
                className="rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950"
              >
                {isArabic ? 'حفظ وإصدار شهادة التختيم' : 'Save and create the certificate'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      <Suspense fallback={null}>
        <CompletionCardModal
          target={cardTarget}
          profile={shownProfile}
          games={games}
          sessions={sessions}
          language={settings.language}
          savedPrefs={settings.certificatePrefs}
          onSavePrefs={(certificatePrefs) => {
            const next = { ...settings, certificatePrefs };
            setSettings(next);
            void window.khatma?.saveSettings(next);
          }}
          onPickMedia={async () =>
            window.khatma ? window.khatma.pickProfileMedia() : null
          }
          onClose={() => setCardTarget(null)}
        />

        <SettingsModal
          open={settingsOpen}
          settings={settings}
          secrets={secrets}
          onClose={() => setSettingsOpen(false)}
          onOpenOnboarding={() => setOnboardingOpen(true)}
          onSaveSettings={async (next) => {
            const saved = window.khatma ? await window.khatma.saveSettings(next) : next;
            setSettings(saved);
          }}
          onSaveSecrets={async (sec) => {
            if (window.khatma) setSecrets(await window.khatma.saveSecrets(sec));
          }}
          onBrowseSteamPath={async () =>
            window.khatma ? window.khatma.browseSteamPath() : null
          }
          onOpenExternal={openExternal}
          onExportBackup={async (pass) =>
            window.khatma ? window.khatma.exportEncryptedBackup(pass) : false
          }
          onImportBackup={async (pass) => {
            if (!window.khatma) return false;
            const restored = await window.khatma.importEncryptedBackup(pass);
            if (restored) {
              const state = await window.khatma.getState();
              setGames(state.games);
              setSeasons(state.seasons);
              setSessions(state.sessions);
              setProfile(state.profile);
              setSettings(state.settings);
            }
            return Boolean(restored);
          }}
        />

        <OnboardingWizard
        open={onboardingOpen}
        profile={shownProfile}
        settings={settings}
        secrets={secrets}
        onOpenExternal={openExternal}
        onSkip={async () => {
          const next = { ...settings, onboardingCompleted: true };
          setSettings(next);
          if (window.khatma) await window.khatma.saveSettings(next);
          setOnboardingOpen(false);
        }}
        onComplete={async ({ profile: nextP, settings: nextS, steamApiKey }) => {
          if (steamApiKey && window.khatma) {
            setSecrets(await window.khatma.saveSecrets({ steamApiKey }));
          }
          const savedSettings = window.khatma ? await window.khatma.saveSettings(nextS) : nextS;
          setSettings(savedSettings);
          const savedProfile = window.khatma ? await window.khatma.saveProfile(nextP) : nextP;
          setProfile(savedProfile);
          if (window.khatma) {
            const state = await window.khatma.getState();
            setGames(state.games);
          }
          setOnboardingOpen(false);
          setToast(isArabic ? 'تم إعداد حسابك في كويستا بنجاح!' : 'Your Questa account is ready!');
        }}
      />
      </Suspense>
    </div>
  );
};
