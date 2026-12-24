import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Award,
  Camera,
  Check,
  Cloud,
  Copy,
  ExternalLink,
  Flame,
  Gamepad2,
  Globe,
  Image,
  Link2,
  Lock,
  MessageSquare,
  Play,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Upload,
  Users,
  Wrench,
} from 'lucide-react';
import {
  buildPlayHeatmap,
  calculateSchedule,
  computeProfileStats,
  DEFAULT_BUDGET,
  formatDisplayDate,
  formatSteamLastPlayed,
  getBackloggdProfileUrl,
  getRemainingHours,
  hexToRgba,
  matchBackloggdToSteam,
  mergeProfileCustomization,
  parseBackloggdCsv,
  parseBackloggdJson,
  parseBackloggdPublicHtml,
  sanitizeScopedProfileCss,
  type BackloggdImportItem,
  type CompletionStyle,
  type FriendSummary,
  type GameItem,
  type LanguageCode,
  type PlaySession,
  type ProfileCustomizationConfig,
  type ProfileModuleConfig,
  type SteamShowcase,
  type UserProfile,
  type WeeklyScheduleBudget,
} from '@khatma/shared';
import type { FullSteamProfileDto } from '../types/global.js';
import { errorText } from '../lib/errorText.js';
import { GameCover } from './GameCover.js';
import { RankInsignia } from './BrandMark.js';
import { ProfileCustomizerPanel } from './ProfileCustomizerPanel.js';

interface Props {
  profile: UserProfile;
  games: GameItem[];
  sessions: PlaySession[];
  friends: FriendSummary[];
  budget?: WeeklyScheduleBudget;
  defaultStyle?: CompletionStyle;
  language: LanguageCode;
  screenshotsCount: number;
  firebaseConfigured: boolean;
  firebaseUserEmail: string | null;
  lastSyncAt?: string;
  onSaveProfile: (next: UserProfile) => void;
  onFetchSteamProfile: () => Promise<void>;
  onFetchFriendSteamProfile?: (steamId: string) => Promise<FullSteamProfileDto | null>;
  onPickLocalAvatar: () => Promise<string | null>;
  onPickProfileMedia: () => Promise<{ url: string; mediaType: 'image' | 'video' } | null>;
  onApplyBackloggdMatches: (
    matches: Array<{ item: BackloggdImportItem; steamGame: GameItem }>
  ) => void;
  onOpenExternal: (url: string) => void;
  onFetchBackloggdHtml: (username: string) => Promise<string>;
  onSignInFirebase: () => Promise<void>;
  onPushSync: () => Promise<void>;
  onRefreshFriends: () => Promise<void>;
}

const LEGACY_FAKE_BIO = 'أرتب مكتبة Steam وأختم الألعاب لعبة وراء لعبة.';

function getSteamLevelStyle(level: number): { color: string; isHex: boolean } {
  if (level >= 100) return { color: '#f59e0b', isHex: true };
  if (level >= 90) return { color: '#b45309', isHex: false };
  if (level >= 80) return { color: '#9f1239', isHex: false };
  if (level >= 70) return { color: '#ec4899', isHex: false };
  if (level >= 60) return { color: '#9333ea', isHex: false };
  if (level >= 50) return { color: '#2563eb', isHex: false };
  if (level >= 40) return { color: '#16a34a', isHex: false };
  if (level >= 30) return { color: '#eab308', isHex: false };
  if (level >= 20) return { color: '#f97316', isHex: false };
  if (level >= 10) return { color: '#dc2626', isHex: false };
  return { color: '#94a3b8', isHex: false };
}

function getPersonaStatusMeta(personaState?: number, currentGame?: string) {
  if (currentGame) {
    return {
      labelAr: `يلعب الآن: ${currentGame}`,
      labelEn: `In-Game: ${currentGame}`,
      color: '#86efac',
      dot: '#22c55e',
    };
  }
  if (personaState && personaState > 0) {
    return {
      labelAr: 'متصل حالياً',
      labelEn: 'Currently Online',
      color: '#7dd3fc',
      dot: '#38bdf8',
    };
  }
  return {
    labelAr: 'غير متصل حالياً',
    labelEn: 'Currently Offline',
    color: '#94a3b8',
    dot: '#64748b',
  };
}

const SteamShowcaseBlock: React.FC<{
  showcase: SteamShowcase;
  cardStyle: React.CSSProperties;
  hideHeader?: boolean;
  exactSteamSplit?: boolean;
  onOpenExternal: (url: string) => void;
}> = ({ showcase, cardStyle, hideHeader, exactSteamSplit = true, onOpenExternal }) => {
  const isArtworkOrScreenshot =
    showcase.type === 'artwork_showcase' || showcase.type === 'screenshot_showcase';
  const isIconTile =
    showcase.type === 'achievement_showcase' ||
    showcase.type === 'rare_achievement_showcase' ||
    showcase.type === 'badge_collector';

  return (
    <div className="questa-showcase-card overflow-hidden" style={cardStyle}>
      {!hideHeader && (
        <div
          className="flex items-center justify-between px-4 py-2"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.24)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
          }}
        >
          <h3 className="text-xs font-extrabold tracking-wide text-slate-100 drop-shadow" dir="auto">
            {showcase.title}
          </h3>
          {showcase.reviewHours && (
            <span className="text-[11px] text-slate-300 tabular-nums">{showcase.reviewHours}</span>
          )}
        </div>
      )}

      <div className={`space-y-3 ${isArtworkOrScreenshot && hideHeader ? 'p-1.5' : 'p-3.5'}`}>
        {/* Favorite Game Spotlight */}
        {showcase.type === 'favorite_game' && showcase.items[0] && (
          <div className="flex flex-wrap items-center gap-4">
            <GameCover
              appId={showcase.items[0].appId}
              src={showcase.items[0].imageUrl}
              alt={showcase.items[0].title}
              variant="header"
              className="h-20 w-44 shrink-0 rounded-lg"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="truncate text-base font-black text-white drop-shadow" dir="auto">
                {showcase.items[0].title}
              </p>
              {showcase.stats.length > 0 && (
                <div className="flex flex-wrap gap-4">
                  {showcase.stats.map((st, idx) => (
                    <div key={`${st.label}-${idx}`}>
                      <p className="font-display text-lg font-black text-white tabular-nums">
                        {st.value}
                      </p>
                      <p className="text-[10px] text-slate-300">{st.label}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Review Showcase */}
        {showcase.type === 'review_showcase' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-3">
              {showcase.items[0] && (
                <button
                  type="button"
                  onClick={() => showcase.items[0]?.url && onOpenExternal(showcase.items[0].url)}
                  className="shrink-0 overflow-hidden rounded-lg border border-white/10"
                >
                  <GameCover
                    appId={showcase.items[0].appId}
                    src={showcase.items[0].imageUrl}
                    alt={showcase.items[0].title}
                    variant="header"
                    className="h-12 w-24"
                  />
                </button>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  {showcase.reviewRecommended === false ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 px-2 py-0.5 text-rose-300">
                      <ThumbsDown className="h-3 w-3" />
                      Not Recommended
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/20 px-2 py-0.5 text-sky-300">
                      <ThumbsUp className="h-3 w-3" />
                      Recommended
                    </span>
                  )}
                  {showcase.items[0]?.title && (
                    <span className="truncate text-sm font-black text-white drop-shadow" dir="auto">
                      {showcase.items[0].title}
                    </span>
                  )}
                </div>
                {showcase.reviewHours && (
                  <p className="text-[11px] text-slate-300 tabular-nums">{showcase.reviewHours}</p>
                )}
              </div>
            </div>
            {showcase.textLines && showcase.textLines.length > 0 && (
              <div className="space-y-1 rounded-lg bg-black/25 p-3 text-xs leading-relaxed text-slate-100">
                {showcase.textLines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Artwork & Screenshot Showcases — Authentic Steam 506px + 100px Split, Native Uncropped Aspect, Zero Caption Clutter */}
        {isArtworkOrScreenshot && showcase.items.length > 0 && (
          showcase.items.length === 1 ? (
            <button
              type="button"
              onClick={() => showcase.items[0]?.url && onOpenExternal(showcase.items[0].url)}
              className="block w-full overflow-hidden rounded-sm"
            >
              <img
                src={showcase.items[0].imageUrl}
                alt={showcase.items[0].title || showcase.title}
                loading="lazy"
                decoding="async"
                className="block h-auto w-full object-contain"
              />
            </button>
          ) : (
            <div
              className={`grid items-start gap-[7px] ${
                exactSteamSplit
                  ? 'grid-cols-1 sm:grid-cols-[minmax(0,506px)_100px]'
                  : 'grid-cols-1 sm:grid-cols-[minmax(0,1fr)_120px]'
              }`}
            >
              <button
                type="button"
                onClick={() => showcase.items[0]?.url && onOpenExternal(showcase.items[0].url)}
                className="block w-full overflow-hidden rounded-sm"
              >
                <img
                  src={showcase.items[0].imageUrl}
                  alt={showcase.items[0].title || showcase.title}
                  loading="lazy"
                  decoding="async"
                  className="block h-auto w-full object-contain"
                />
              </button>
              <div className="grid grid-cols-3 gap-[7px] sm:grid-cols-1">
                {showcase.items.slice(1, 4).map((item, idx) => (
                  <button
                    key={`${item.imageUrl || idx}-${idx}`}
                    type="button"
                    onClick={() => item.url && onOpenExternal(item.url)}
                    className="block w-full overflow-hidden rounded-sm"
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.title || showcase.title}
                      loading="lazy"
                      decoding="async"
                      className="block h-auto w-full object-contain"
                    />
                  </button>
                ))}
              </div>
            </div>
          )
        )}

        {/* Custom Info Box */}
        {showcase.type === 'custom_info_box' && showcase.textLines && (
          <div className="space-y-1.5 text-xs leading-relaxed text-slate-200">
            {showcase.textLines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        )}

        {/* Stats Row */}
        {showcase.type !== 'favorite_game' && showcase.stats.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {showcase.stats.map((st, idx) => (
              <div
                key={`${st.label}-${idx}`}
                className="rounded-lg border border-white/[0.06] bg-black/25 px-3 py-2"
              >
                <p className="font-display text-lg font-black text-white tabular-nums">
                  {st.value}
                </p>
                <p className="text-[10px] text-slate-300">{st.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Visual Items Grid (Games / Achievements / Badges) */}
        {showcase.type !== 'favorite_game' &&
          showcase.type !== 'custom_info_box' &&
          showcase.type !== 'review_showcase' &&
          !isArtworkOrScreenshot &&
          showcase.items.length > 0 && (
            <div
              className={`grid gap-2 ${
                isIconTile ? 'grid-cols-4 sm:grid-cols-7' : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {showcase.items.map((item, idx) => (
                <button
                  key={`${item.title}-${idx}`}
                  type="button"
                  onClick={() => item.url && onOpenExternal(item.url)}
                  title={item.title}
                  className="group overflow-hidden rounded-lg border border-white/[0.07] bg-black/30 text-start transition-colors hover:border-white/25"
                >
                  {isIconTile && item.imageUrl ? (
                    <div className="flex aspect-square items-center justify-center p-1.5">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full rounded object-contain"
                      />
                    </div>
                  ) : (
                    <GameCover
                      appId={item.appId}
                      src={item.imageUrl}
                      alt={item.title}
                      variant="header"
                      className="aspect-[16/9] w-full transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  {!isIconTile && item.title && (
                    <p className="truncate px-2 py-1 text-[10px] font-semibold text-slate-200" dir="auto">
                      {item.title}
                    </p>
                  )}
                </button>
              ))}
            </div>
          )}
      </div>
    </div>
  );
};

export const ProfileAndFriends: React.FC<Props> = ({
  profile,
  games,
  sessions,
  friends,
  budget,
  defaultStyle,
  language,
  screenshotsCount,
  firebaseConfigured,
  firebaseUserEmail,
  lastSyncAt,
  onSaveProfile,
  onFetchSteamProfile,
  onFetchFriendSteamProfile,
  onPickLocalAvatar,
  onPickProfileMedia,
  onApplyBackloggdMatches,
  onOpenExternal,
  onFetchBackloggdHtml,
  onSignInFirebase,
  onPushSync,
  onRefreshFriends,
}) => {
  const isAr = language === 'ar';
  const [subView, setSubView] = useState<'mirror' | 'journey'>('mirror');
  const [studioOpen, setStudioOpen] = useState(false);
  const [customizerCfg, setCustomizerCfg] = useState<ProfileCustomizationConfig>(() =>
    mergeProfileCustomization(profile.profileCustomization)
  );
  const [backloggdInput, setBackloggdInput] = useState(profile.backloggdUsername || '');
  const [importedItems, setImportedItems] = useState<BackloggdImportItem[]>([]);
  const [importStatus, setImportStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncingSteam, setSyncingSteam] = useState(false);
  const [refreshingFriends, setRefreshingFriends] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [viewedFriend, setViewedFriend] = useState<{
    dto: FullSteamProfileDto;
    tasteMatchPercent?: number;
  } | null>(null);
  const [loadingFriendId, setLoadingFriendId] = useState<string | null>(null);
  const [friendError, setFriendError] = useState('');

  useEffect(() => {
    setCustomizerCfg(mergeProfileCustomization(profile.profileCustomization));
    setBackloggdInput(profile.backloggdUsername || '');
  }, [profile]);

  const cfg = viewedFriend ? mergeProfileCustomization(undefined) : customizerCfg;
  const sanitizedCss = useMemo(() => sanitizeScopedProfileCss(cfg.customCss), [cfg.customCss]);

  const stats = useMemo(() => computeProfileStats(games, sessions), [games, sessions]);
  const heatmap = useMemo(() => buildPlayHeatmap(sessions, games), [sessions, games]);
  const scheduleTop5 = useMemo(
    () => calculateSchedule(games, budget ?? DEFAULT_BUDGET, new Date(), defaultStyle).slice(0, 5),
    [games, budget, defaultStyle]
  );
  const matchPreview = useMemo(
    () => matchBackloggdToSteam(importedItems, games),
    [importedItems, games]
  );
  const completedGames = useMemo(
    () => games.filter((g) => g.status === 'completed'),
    [games]
  );
  const topRatedGames = useMemo(
    () =>
      games
        .filter((g) => (g.rating ?? 0) >= 8 || g.playtimeMinutes >= 600)
        .slice()
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.playtimeMinutes - a.playtimeMinutes)
        .slice(0, 6),
    [games]
  );

  // Active Steam Mirror source (either my profile or a clicked friend's mirrored profile)
  const mirror = useMemo(() => {
    if (viewedFriend) {
      const f = viewedFriend.dto;
      return {
        isFriend: true,
        displayName: f.personaName,
        realName: f.realName,
        avatarUrl: f.avatarUrl,
        avatarFrameUrl: f.avatarFrameUrl,
        countryCode: f.countryCode,
        bio: f.bioSummary && f.bioSummary !== LEGACY_FAKE_BIO ? f.bioSummary : '',
        steamLevel: f.steamLevel,
        badgesCount: f.badgesCount,
        steamXp: f.steamXp,
        personaState: f.personaState,
        currentGame: f.currentGame,
        profileUrl: f.profileUrl,
        themeColor: f.themeColor,
        backgroundUrl: f.backgroundUrl,
        backgroundVideoUrl: f.backgroundVideoUrl,
        featuredBadge: f.featuredBadge,
        showcases: f.showcases,
        recent2WeeksHours: f.recent2WeeksHours,
        recentGames: f.recentGames,
        sidebarCounts: f.sidebarCounts,
        topBadges: f.topBadges,
        topGroups: f.topGroups,
        topFriends: f.topFriends,
        privacyState: f.privacyState,
        ownedGamesCount: f.ownedGamesCount,
        totalHours: f.totalHours,
        friendsCount: f.friendsCount,
      };
    }

    const cleanProfileBio =
      profile.bio && profile.bio.trim() !== LEGACY_FAKE_BIO ? profile.bio.trim() : '';

    return {
      isFriend: false,
      displayName: cfg.displayNameOverride.trim() || profile.displayName,
      realName: profile.steamRealName,
      avatarUrl:
        cfg.avatarSource === 'custom' && cfg.customAvatarUrl
          ? cfg.customAvatarUrl
          : profile.avatarUrl,
      avatarFrameUrl: profile.steamAvatarFrameUrl,
      countryCode: profile.steamCountryCode,
      bio: cfg.customBio.trim() || cleanProfileBio,
      steamLevel: profile.steamLevel ?? 0,
      badgesCount: profile.steamBadgesCount ?? 0,
      steamXp: profile.steamXp ?? 0,
      personaState: profile.steamPersonaState,
      currentGame: profile.steamCurrentGame,
      profileUrl: profile.steamProfileUrl,
      themeColor: profile.steamThemeColor,
      backgroundUrl: profile.steamBackgroundUrl || profile.bannerUrl,
      backgroundVideoUrl: profile.steamBackgroundVideoUrl,
      featuredBadge: profile.steamFeaturedBadge,
      showcases: profile.steamShowcases ?? [],
      recent2WeeksHours: profile.steamRecent2WeeksHours,
      recentGames: profile.steamRecentGames ?? [],
      sidebarCounts: profile.steamSidebarCounts ?? {
        badges: profile.steamBadgesCount ?? 0,
        games: profile.steamOwnedGamesCount ?? games.length,
        screenshots: screenshotsCount,
        friends: profile.steamFriendsCount ?? friends.length,
      },
      topBadges: profile.steamTopBadges ?? [],
      topGroups: profile.steamTopGroups ?? [],
      topFriends: profile.steamTopFriends ?? [],
      privacyState: profile.steamPrivacyState ?? 'public',
      ownedGamesCount: profile.steamOwnedGamesCount ?? games.length,
      totalHours: profile.steamTotalHours ?? stats.totalHoursLogged,
      friendsCount: profile.steamFriendsCount ?? friends.length,
    };
  }, [
    viewedFriend,
    profile,
    cfg,
    games.length,
    screenshotsCount,
    friends.length,
    stats.totalHoursLogged,
  ]);

  const handleSaveCustomization = (nextCfg: ProfileCustomizationConfig) => {
    setCustomizerCfg(nextCfg);
    onSaveProfile({
      ...profile,
      bio: nextCfg.customBio.trim() || (profile.bio === LEGACY_FAKE_BIO ? '' : profile.bio),
      themeAccent: nextCfg.accentColor,
      avatarMode: nextCfg.avatarSource,
      avatarUrl:
        nextCfg.avatarSource === 'custom' && nextCfg.customAvatarUrl
          ? nextCfg.customAvatarUrl
          : profile.avatarUrl,
      profileCustomization: nextCfg,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleOpenFriendMirror = async (steamId: string, tasteMatchPercent?: number) => {
    if (!onFetchFriendSteamProfile || !/^\d{17}$/.test(steamId)) return;
    setFriendError('');
    setLoadingFriendId(steamId);
    try {
      const dto = await onFetchFriendSteamProfile(steamId);
      if (dto) {
        setViewedFriend({ dto, tasteMatchPercent });
        setSubView('mirror');
        setStudioOpen(false);
      }
    } catch (err) {
      setFriendError(errorText(err));
    } finally {
      setLoadingFriendId(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = file.name.toLowerCase().endsWith('.json')
        ? parseBackloggdJson(text)
        : parseBackloggdCsv(text);
      setImportedItems(parsed);
      setImportStatus(
        isAr
          ? `تمت قراءة ${parsed.length} لعبة من ملف Backloggd.`
          : `Read ${parsed.length} games from the Backloggd file.`
      );
    } catch (err) {
      setImportStatus(`${isAr ? 'تعذر قراءة الملف' : 'Could not read the file'}: ${errorText(err)}`);
    }
  };

  const handlePullBackloggdProfile = async () => {
    const clean = backloggdInput.trim();
    if (!clean) return;
    setBusy(true);
    setImportStatus(isAr ? 'جاري جلب قائمة Backloggd العامة...' : 'Loading the public Backloggd list...');
    try {
      const html = await onFetchBackloggdHtml(clean);
      const parsed = parseBackloggdPublicHtml(html);
      setImportedItems(parsed);
      if (parsed.length > 0 && clean !== profile.backloggdUsername) {
        await onSaveProfile({ ...profile, backloggdUsername: clean });
      }
      setImportStatus(
        parsed.length > 0
          ? isAr
            ? `تم استيراد ${parsed.length} لعبة من بروفايل Backloggd.`
            : `Imported ${parsed.length} games from the Backloggd profile.`
          : isAr
            ? 'لم نعثر على ألعاب عامة — تأكد أن البروفايل عام أو استخدم تصدير JSON/CSV.'
            : 'No public games found. Make sure the profile is public, or import a JSON/CSV export.'
      );
    } catch (err) {
      setImportStatus(`${isAr ? 'تعذر الجلب' : 'Could not load the list'}: ${errorText(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const levelMeta = getSteamLevelStyle(mirror.steamLevel);
  const statusMeta = getPersonaStatusMeta(mirror.personaState, mirror.currentGame);
  const completionPct =
    mirror.ownedGamesCount > 0
      ? Math.round((completedGames.length / mirror.ownedGamesCount) * 100)
      : 0;
  const levelColors = ['bg-white/[0.06]', 'bg-emerald-950', 'bg-emerald-700', 'bg-emerald-500', 'bg-amber-400'];

  // Computed live styles from ProfileCustomizationConfig
  const borderColor = `rgba(255, 255, 255, ${(cfg.borderOpacity / 100).toFixed(2)})`;
  const headerStyle: React.CSSProperties = {
    backgroundColor: cfg.headerOpacity > 0 ? hexToRgba(cfg.panelTintColor, cfg.headerOpacity) : 'transparent',
    backdropFilter: cfg.headerOpacity > 0 && cfg.glassBlur > 0 ? `blur(${cfg.glassBlur}px)` : undefined,
    border: cfg.headerOpacity > 0 ? `1px solid ${borderColor}` : '1px solid transparent',
    borderRadius: `${cfg.cardRadius}px`,
  };
  const showcaseStyle: React.CSSProperties = {
    backgroundColor: cfg.showcaseOpacity > 0 ? hexToRgba(cfg.panelTintColor, cfg.showcaseOpacity) : 'transparent',
    backdropFilter: cfg.showcaseOpacity > 0 && cfg.glassBlur > 0 ? `blur(${cfg.glassBlur}px)` : undefined,
    border: `1px solid ${borderColor}`,
    borderRadius: `${cfg.cardRadius}px`,
  };
  const sidebarStyle: React.CSSProperties = {
    backgroundColor: cfg.sidebarOpacity > 0 ? hexToRgba(cfg.panelTintColor, cfg.sidebarOpacity) : 'transparent',
    backdropFilter: cfg.sidebarOpacity > 0 && cfg.glassBlur > 0 ? `blur(${cfg.glassBlur}px)` : undefined,
    border: cfg.borderOpacity > 0 ? `1px solid ${borderColor}` : 'none',
    borderRadius: `${cfg.cardRadius}px`,
  };

  const containerWidthClass =
    cfg.containerWidth === 'full'
      ? 'max-w-none px-4 sm:px-8'
      : cfg.containerWidth === 'wide-1140'
        ? 'max-w-[1140px] px-4'
        : 'max-w-[936px] px-3 sm:px-0';

  const avatarRadiusClass =
    cfg.avatarShape === 'circle'
      ? 'rounded-full'
      : cfg.avatarShape === 'rounded'
        ? 'rounded-2xl'
        : 'rounded-sm';

  // Background source resolution
  const activeBgVideo =
    cfg.backgroundSource === 'custom' && cfg.customBackgroundType === 'video'
      ? cfg.customBackgroundUrl
      : cfg.backgroundSource === 'steam'
        ? mirror.backgroundVideoUrl
        : undefined;
  const activeBgImage =
    cfg.backgroundSource === 'custom' && cfg.customBackgroundType !== 'video'
      ? cfg.customBackgroundUrl
      : cfg.backgroundSource === 'steam'
        ? mirror.backgroundUrl
        : undefined;

  const gridColumnsClass =
    cfg.sidebarPosition === 'hidden'
      ? 'grid-cols-1'
      : cfg.sidebarPosition === 'left'
        ? 'lg:grid-cols-[268px_minmax(0,1fr)]'
        : 'lg:grid-cols-[minmax(0,636px)_268px]';

  // Group Steam showcases by module type
  const showcasesByModuleType = useMemo(() => {
    const map: Record<string, SteamShowcase[]> = {
      steam_artwork: [],
      steam_review: [],
      steam_favorite_game: [],
      steam_game_collector: [],
      steam_achievements: [],
      steam_completionist: [],
      steam_other_showcases: [],
    };
    for (const sc of mirror.showcases) {
      if (/^recent activity$/i.test((sc.title || '').trim())) continue;
      if (
        sc.type === 'custom_info_box' &&
        sc.textLines?.some(
          (l) =>
            /^[><]+$/.test(l.trim()) ||
            /hours?\s+past\s+2\s+weeks/i.test(l) ||
            /^recent activity$/i.test(l.trim())
        )
      ) {
        continue;
      }
      if (sc.type === 'artwork_showcase' || sc.type === 'screenshot_showcase') {
        map.steam_artwork.push(sc);
      } else if (sc.type === 'review_showcase') {
        map.steam_review.push(sc);
      } else if (sc.type === 'favorite_game') {
        map.steam_favorite_game.push(sc);
      } else if (sc.type === 'game_collector') {
        map.steam_game_collector.push(sc);
      } else if (sc.type === 'achievement_showcase' || sc.type === 'rare_achievement_showcase') {
        map.steam_achievements.push(sc);
      } else if (sc.type === 'completionist_showcase') {
        map.steam_completionist.push(sc);
      } else {
        map.steam_other_showcases.push(sc);
      }
    }
    return map;
  }, [mirror.showcases]);

  const renderMainModule = (mod: ProfileModuleConfig) => {
    if (!mod.enabled) return null;

    if (mod.type in showcasesByModuleType) {
      const list = showcasesByModuleType[mod.type];
      if (!list || list.length === 0) return null;
      return (
        <React.Fragment key={mod.id}>
          {list.map((sc) => (
            <SteamShowcaseBlock
              key={sc.id}
              showcase={sc}
              cardStyle={showcaseStyle}
              hideHeader={mod.type === 'steam_artwork' ? mod.hideHeader : false}
              exactSteamSplit={mod.type === 'steam_artwork' ? mod.exactSteamSplit ?? true : true}
              onOpenExternal={onOpenExternal}
            />
          ))}
        </React.Fragment>
      );
    }

    if (mod.type === 'steam_recent_activity') {
      return (
        <div key={mod.id} style={showcaseStyle}>
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
            style={{
              backgroundColor: 'rgba(0,0,0,0.24)',
              borderBottom: '1px solid rgba(255,255,255,0.05)',
              borderTopLeftRadius: `${cfg.cardRadius}px`,
              borderTopRightRadius: `${cfg.cardRadius}px`,
            }}
          >
            <h3 className="flex items-center gap-2 text-xs font-extrabold text-white">
              <Gamepad2 className="h-4 w-4" style={{ color: cfg.accentColor }} />
              {isAr ? 'النشاط الأخير (Recent Activity)' : 'Recent Activity'}
            </h3>
            {typeof mirror.recent2WeeksHours === 'number' && (
              <span className="text-xs font-bold text-slate-300 tabular-nums" dir={isAr ? 'rtl' : 'ltr'}>
                <bdi>{mirror.recent2WeeksHours}</bdi>{' '}
                {isAr ? 'ساعة في آخر أسبوعين' : 'hours past 2 weeks'}
              </span>
            )}
          </div>
          <div className="p-3.5 pb-4">
            {mirror.recentGames.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'اضغط «مزامنة Steam» لعرض آخر الألعاب الملعوبة وتقدم إنجازاتها.'
                  : 'Sync Steam to display recently played games and achievement progress.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {mirror.recentGames.slice(0, 4).map((rg) => {
                  const achPct =
                    rg.achievementsTotal && rg.achievementsTotal > 0
                      ? Math.round(((rg.achievementsUnlocked ?? 0) / rg.achievementsTotal) * 100)
                      : null;
                  const formattedLastPlayed = formatSteamLastPlayed(rg.lastPlayedLabel, language);
                  return (
                    <div
                      key={rg.appId}
                      className="space-y-2 rounded-lg border border-white/[0.06] bg-black/30 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <GameCover
                            appId={rg.appId}
                            alt={rg.name}
                            variant="header"
                            className="h-11 w-24 shrink-0 rounded"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-bold text-white" dir="auto">{rg.name}</p>
                            <p
                              dir={isAr ? 'rtl' : 'ltr'}
                              className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300 tabular-nums"
                            >
                              <span>
                                <bdi>{(rg.playtimeForeverMinutes / 60).toFixed(1)}</bdi>{' '}
                                {isAr ? 'ساعة إجمالاً' : 'hrs on record'}
                              </span>
                              {formattedLastPlayed && (
                                <>
                                  <span className="text-slate-400">·</span>
                                  <span>
                                    {isAr ? 'آخر لعب' : 'last played'}{' '}
                                    <bdi>{formattedLastPlayed}</bdi>
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                        <span
                          dir={isAr ? 'rtl' : 'ltr'}
                          className="shrink-0 font-bold tabular-nums"
                          style={{ color: cfg.accentColor }}
                        >
                          <bdi>{(rg.playtime2WeeksMinutes / 60).toFixed(1)}</bdi>{' '}
                          {isAr ? 'س / أسبوعين' : 'h / 2 wks'}
                        </span>
                      </div>
                      {achPct !== null && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-2">
                          <div className="flex min-w-[150px] flex-1 items-center gap-2">
                            <span className="text-[10px] text-slate-300 tabular-nums">
                              <bdi>{rg.achievementsUnlocked}/{rg.achievementsTotal}</bdi>
                            </span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${achPct}%`, backgroundColor: cfg.accentColor }}
                              />
                            </div>
                          </div>
                          {rg.achievementIcons && rg.achievementIcons.length > 0 && (
                            <div className="flex items-center gap-1">
                              {rg.achievementIcons.map((icon, idx) => (
                                <img
                                  key={idx}
                                  src={icon}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  className="h-6 w-6 rounded border border-white/10"
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (mod.type === 'questa_now_playing') {
      const top = scheduleTop5[0];
      if (!top) return null;
      return (
        <div key={mod.id} className="overflow-hidden p-4" style={showcaseStyle}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <GameCover
                appId={top.game.appId}
                src={top.game.coverUrl}
                alt={top.game.title}
                className="aspect-[2/3] w-12 shrink-0 rounded-lg"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: cfg.accentColor }}>
                  {isAr ? 'ألعبها الآن في كويستا' : 'Now Playing in Questa'}
                </p>
                <p className="truncate text-sm font-black text-white" dir="auto">{top.game.title}</p>
                <p className="text-[11px] text-slate-300 tabular-nums">
                  {top.progressPercent}% • ~{top.remainingHours}{isAr ? ' س' : 'h'} {isAr ? 'متبقي' : 'left'} •{' '}
                  {formatDisplayDate(top.projectedEndDate, language)}
                </p>
              </div>
            </div>
            <Play className="h-5 w-5 shrink-0" style={{ color: cfg.accentColor }} />
          </div>
        </div>
      );
    }

    if (mod.type === 'questa_schedule_preview') {
      return (
        <div key={mod.id} className="overflow-hidden p-4" style={showcaseStyle}>
          <h3 className="mb-3 flex items-center gap-2 text-xs font-extrabold text-white">
            <Trophy className="h-4 w-4" style={{ color: cfg.accentColor }} />
            {isAr ? 'خطة التختيم القادمة' : 'Active Completion Schedule'}
          </h3>
          <div className="space-y-1.5">
            {scheduleTop5.map((entry) => (
              <div
                key={entry.game.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-black/25 px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-display font-black tabular-nums" style={{ color: cfg.accentColor }}>
                    #{entry.rank}
                  </span>
                  <span className="truncate font-bold text-white" dir="auto">{entry.game.title}</span>
                </div>
                <span className="shrink-0 text-[11px] text-slate-300 tabular-nums">
                  ~{getRemainingHours(entry.game, defaultStyle)}{isAr ? ' س' : 'h'} • {formatDisplayDate(entry.projectedEndDate, language)}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (mod.type === 'questa_hall_of_fame') {
      return (
        <div key={mod.id} className="overflow-hidden p-4" style={showcaseStyle}>
          <h3 className="mb-3 flex items-center gap-2 text-xs font-extrabold text-white">
            <Trophy className="h-4 w-4 text-amber-400" />
            {isAr ? `قاعة المشاهير (${completedGames.length})` : `Hall of Fame (${completedGames.length})`}
          </h3>
          {completedGames.length === 0 ? (
            <p className="text-xs text-slate-400">{isAr ? 'لا توجد ألعاب مختمة بعد.' : 'No completed games yet.'}</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {completedGames.slice(0, 6).map((g) => (
                <div key={g.id} className="overflow-hidden rounded-lg border border-white/10 bg-black/30">
                  <GameCover appId={g.appId} src={g.coverUrl} alt={g.title} className="aspect-[2/3] w-full" />
                  <p className="truncate px-1.5 py-1 text-[10px] font-bold text-white" dir="auto">{g.title}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (mod.type === 'questa_heatmap') {
      return (
        <div key={mod.id} className="overflow-hidden p-4" style={showcaseStyle}>
          <h3 className="mb-2.5 flex items-center gap-2 text-xs font-extrabold text-white">
            <Flame className="h-4 w-4 text-orange-400" />
            {isAr ? 'خريطة نشاط 52 أسبوع' : '52-Week Play Activity'}
          </h3>
          <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1">
            {heatmap.map((cell) => (
              <div
                key={cell.date}
                title={`${cell.date}: ${cell.minutes}m`}
                className={`h-2.5 w-2.5 rounded-[2px] ${levelColors[cell.level] ?? levelColors[0]}`}
              />
            ))}
          </div>
        </div>
      );
    }

    if (mod.type === 'questa_favorites_grid') {
      return (
        <div key={mod.id} className="overflow-hidden p-4" style={showcaseStyle}>
          <h3 className="mb-3 flex items-center gap-2 text-xs font-extrabold text-white">
            <Sparkles className="h-4 w-4" style={{ color: cfg.accentColor }} />
            {isAr ? 'الألعاب المفضلة' : 'Favorite Games'}
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {topRatedGames.map((g) => (
              <div key={g.id} className="overflow-hidden rounded-lg border border-white/10 bg-black/30">
                <GameCover appId={g.appId} src={g.coverUrl} alt={g.title} variant="header" className="aspect-[16/9] w-full" />
                <p className="truncate px-2 py-1 text-[11px] font-bold text-white" dir="auto">{g.title}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (mod.type === 'questa_custom_text') {
      return (
        <div key={mod.id} className="overflow-hidden p-4" style={showcaseStyle}>
          {mod.title && <h3 className="mb-2 text-xs font-extrabold text-white" dir="auto">{mod.title}</h3>}
          <p className="whitespace-pre-line text-xs leading-relaxed text-slate-200">
            {mod.customText || (isAr ? 'اضغط على «تخصيص البروفايل» ← التخطيط لتعديل هذا النص.' : 'Edit this text inside the Customization Studio.')}
          </p>
        </div>
      );
    }

    if (mod.type === 'questa_custom_banner') {
      return (
        <div key={mod.id} className="overflow-hidden" style={showcaseStyle}>
          {mod.title && (
            <div className="border-b border-white/[0.06] bg-black/25 px-4 py-2 text-xs font-extrabold text-white">
              {mod.title}
            </div>
          )}
          {mod.customBannerUrl ? (
            <img
              src={mod.customBannerUrl}
              alt={mod.title || 'Custom Banner'}
              className="block h-auto w-full object-cover"
            />
          ) : (
            <p className="p-4 text-xs text-slate-400">
              {isAr ? 'ارفع صورة أو GIF من استوديو التخصيص.' : 'Upload a custom image or GIF from the Studio.'}
            </p>
          )}
        </div>
      );
    }

    if (mod.type === 'questa_social_links') {
      return (
        <div key={mod.id} className="overflow-hidden p-4" style={showcaseStyle}>
          <h3 className="mb-2.5 text-xs font-extrabold text-white">
            {mod.title || (isAr ? 'روابط التواصل' : 'Social Links')}
          </h3>
          <div className="flex flex-wrap gap-2">
            {(mod.links ?? []).map((lnk, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onOpenExternal(lnk.url)}
                className="pressable inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/35 px-3 py-1.5 text-xs font-bold text-white hover:border-white/35"
              >
                <ExternalLink className="h-3 w-3" style={{ color: cfg.accentColor }} />
                {lnk.label}
              </button>
            ))}
          </div>
        </div>
      );
    }

    return null;
  };

  const sidebarRail = (
    <aside className="space-y-3">
      <div className="space-y-3 p-4 text-xs" style={sidebarStyle}>
        {cfg.sidebarItems.status && (
          <p className="text-sm font-extrabold drop-shadow" style={{ color: statusMeta.color }}>
            {isAr ? statusMeta.labelAr : statusMeta.labelEn}
          </p>
        )}

        {/* Badges */}
        {cfg.sidebarItems.badges && (
          <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-200">
                <Award className="h-3.5 w-3.5 text-amber-400" />
                {isAr ? 'الشارات (Badges)' : 'Badges'}
              </span>
              <span className="font-display text-sm font-black text-white tabular-nums">
                {mirror.sidebarCounts.badges ?? mirror.badgesCount}
              </span>
            </div>
            {mirror.topBadges.length > 0 && (
              <div className="grid grid-cols-4 gap-1.5">
                {mirror.topBadges.slice(0, 4).map((b, idx) => (
                  <div
                    key={idx}
                    title={b.title}
                    className="flex aspect-square items-center justify-center rounded-md bg-black/35 p-1"
                  >
                    <img
                      src={b.iconUrl}
                      alt={b.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Right Rail Counts (Strictly Zero Inventory / Trade Offers / Market) */}
        <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
          {cfg.sidebarItems.games && (
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-200">
                <Gamepad2 className="h-3.5 w-3.5" style={{ color: cfg.accentColor }} />
                {isAr ? 'الألعاب' : 'Games'}
              </span>
              <span className="font-display text-sm font-black text-white tabular-nums">
                {mirror.sidebarCounts.games ?? mirror.ownedGamesCount}
              </span>
            </div>
          )}

          {cfg.sidebarItems.screenshots && (
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-300">
                <Camera className="h-3.5 w-3.5 text-slate-400" />
                {isAr ? 'لقطات الشاشة' : 'Screenshots'}
              </span>
              <span className="font-display text-sm font-black text-white tabular-nums">
                {mirror.sidebarCounts.screenshots ?? screenshotsCount}
              </span>
            </div>
          )}

          {cfg.sidebarItems.workshopItems && typeof mirror.sidebarCounts.workshopItems === 'number' && (
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-300">
                <Wrench className="h-3.5 w-3.5 text-slate-400" />
                Workshop Items
              </span>
              <span className="font-display text-sm font-black text-white tabular-nums">
                {mirror.sidebarCounts.workshopItems}
              </span>
            </div>
          )}

          {cfg.sidebarItems.reviews && typeof mirror.sidebarCounts.reviews === 'number' && (
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-300">
                <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                Reviews
              </span>
              <span className="font-display text-sm font-black text-white tabular-nums">
                {mirror.sidebarCounts.reviews}
              </span>
            </div>
          )}

          {cfg.sidebarItems.artwork && typeof mirror.sidebarCounts.artwork === 'number' && (
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-300">
                <Image className="h-3.5 w-3.5 text-slate-400" />
                Artwork
              </span>
              <span className="font-display text-sm font-black text-white tabular-nums">
                {mirror.sidebarCounts.artwork}
              </span>
            </div>
          )}
        </div>

        {/* Groups */}
        {cfg.sidebarItems.groups && mirror.topGroups.length > 0 && (
          <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-200">{isAr ? 'المجموعات' : 'Groups'}</span>
              <span className="font-display font-black text-white tabular-nums">
                {mirror.sidebarCounts.groups ?? mirror.topGroups.length}
              </span>
            </div>
            {mirror.topGroups.map((g, idx) => (
              <div key={idx} className="flex items-center gap-2.5">
                {g.avatarUrl && (
                  <img
                    src={g.avatarUrl}
                    alt={g.name}
                    loading="lazy"
                    decoding="async"
                    className="h-8 w-8 rounded object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-100" dir="auto">{g.name}</p>
                  {g.members && <p className="text-[10px] text-slate-400">{g.members}</p>}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Friends */}
        {cfg.sidebarItems.friends && (
          <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-slate-200">
                <Users className="h-3.5 w-3.5" style={{ color: cfg.accentColor }} />
                {isAr ? 'الأصدقاء' : 'Friends'}
              </span>
              <span className="font-display text-sm font-black text-white tabular-nums">
                {mirror.sidebarCounts.friends ?? mirror.friendsCount}
              </span>
            </div>

            {mirror.topFriends.length > 0 ? (
              <div className="space-y-1.5">
                {mirror.topFriends.map((tf) => {
                  const matchedQuesta = friends.find((fr) => fr.steamId === tf.steamId);
                  const fLvl = tf.level ? getSteamLevelStyle(tf.level) : null;
                  const ringColor = tf.currentGame
                    ? '#22c55e'
                    : tf.personaState > 0
                      ? '#38bdf8'
                      : '#475569';
                  return (
                    <button
                      key={tf.steamId}
                      type="button"
                      disabled={loadingFriendId === tf.steamId}
                      onClick={() =>
                        void handleOpenFriendMirror(tf.steamId, matchedQuesta?.tasteMatchPercent)
                      }
                      className="pressable flex w-full items-center justify-between gap-2 rounded-lg bg-black/25 p-1.5 text-start transition-colors hover:bg-black/45"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="relative h-8 w-8 shrink-0">
                          {tf.avatarUrl ? (
                            <img
                              src={tf.avatarUrl}
                              alt={tf.name}
                              loading="lazy"
                              decoding="async"
                              className="h-8 w-8 rounded object-cover"
                              style={{ boxShadow: `0 0 0 1.5px ${ringColor}` }}
                            />
                          ) : (
                            <div
                              className="flex h-8 w-8 items-center justify-center rounded bg-white/[0.08] font-display text-xs font-black text-white"
                              style={{ boxShadow: `0 0 0 1.5px ${ringColor}` }}
                            >
                              {tf.name.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          {tf.avatarFrameUrl && (
                            <img
                              src={tf.avatarFrameUrl}
                              alt=""
                              aria-hidden="true"
                              className="pointer-events-none absolute -inset-1 h-10 w-10 max-w-none object-contain"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-100" dir="auto">{tf.name}</p>
                          <p className="truncate text-[10px] text-slate-400">
                            {loadingFriendId === tf.steamId
                              ? isAr
                                ? 'جاري الفتح...'
                                : 'Loading...'
                              : tf.currentGame
                                ? tf.currentGame
                                : tf.personaState > 0
                                  ? 'Online'
                                  : 'Offline'}
                          </p>
                        </div>
                      </div>
                      {typeof tf.level === 'number' && fLvl && (
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-display text-[10px] font-black text-white tabular-nums"
                          style={{ border: `1.5px solid ${fLvl.color}` }}
                        >
                          {tf.level}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-slate-400">
                {isAr
                  ? 'اضبط خصوصية «قائمة الأصدقاء» على Public في Steam ثم اضغط مزامنة لعرض أصدقائك هنا.'
                  : 'Set Steam Privacy → Friends List to Public and sync to show your friends here.'}
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <section
      className="questa-profile-root on-dark relative min-h-[calc(100vh-40px)] w-full overflow-x-clip"
      style={{
        backgroundColor: cfg.backgroundColor,
        color: cfg.textColor,
      }}
    >
      {/* Live Sanitized Scoped Custom CSS */}
      {sanitizedCss && <style>{sanitizedCss}</style>}

      {/* FULL-BLEED VIEWPORT STEAM / CUSTOM BACKGROUND (Zero boxed walls!) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {activeBgVideo ? (
          <video
            key={activeBgVideo}
            autoPlay
            loop
            muted
            playsInline
            src={activeBgVideo}
            className="h-full w-full"
            style={{
              objectFit: cfg.backgroundFit === 'contain' ? 'contain' : 'cover',
              objectPosition: 'center top',
              transform: `translateY(${cfg.backgroundOffsetY}px)`,
              filter: cfg.backgroundBlur > 0 ? `blur(${cfg.backgroundBlur}px)` : undefined,
            }}
          />
        ) : activeBgImage ? (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              backgroundImage: `url("${activeBgImage.replace(/"/g, '%22')}")`,
              backgroundPosition: `center ${cfg.backgroundOffsetY}px`,
              backgroundRepeat: 'no-repeat',
              backgroundSize:
                cfg.backgroundFit === 'steam-native'
                  ? 'auto'
                  : cfg.backgroundFit === 'contain'
                    ? 'contain'
                    : 'cover',
              filter: cfg.backgroundBlur > 0 ? `blur(${cfg.backgroundBlur}px)` : undefined,
            }}
          />
        ) : null}

        {/* Subtle configurable Dim overlay */}
        {cfg.backgroundDim > 0 && (
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: `rgba(6, 8, 12, ${(cfg.backgroundDim / 100).toFixed(2)})`,
            }}
          />
        )}
      </div>

      {/* Main Content Layer */}
      <div className={`relative z-10 mx-auto pb-14 pt-3 ${containerWidthClass}`}>
        {/* Compact Floating Top Toolbar (Supports Auto-Hide) */}
        <div
          className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-black/50 px-3 py-2 backdrop-blur-md transition-opacity duration-200 ${
            cfg.toolbarMode === 'autohide' && !studioOpen ? 'opacity-20 hover:opacity-100' : 'opacity-100'
          }`}
        >
          <div className="inline-flex rounded-lg bg-black/45 p-0.5">
            {(
              [
                ['mirror', isAr ? 'مرآة Steam' : 'Steam Mirror'],
                ['journey', isAr ? 'رحلة كويستا والأخويا' : 'Questa Journey'],
              ] as const
            ).map(([key, label]) => {
              const active = subView === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSubView(key)}
                  className={`pressable rounded-md px-3 py-1 text-[11px] font-bold transition-colors ${
                    active ? '' : 'text-slate-300 hover:text-white'
                  }`}
                  style={
                    active
                      ? { backgroundColor: cfg.accentColor, color: '#090a0e' }
                      : undefined
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {viewedFriend && (
              <button
                type="button"
                onClick={() => setViewedFriend(null)}
                className="pressable inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/20"
              >
                <ArrowRight className="h-3 w-3" />
                {isAr ? 'العودة لبروفايلي' : 'Back to My Profile'}
              </button>
            )}

            {mirror.profileUrl && (
              <button
                type="button"
                onClick={() => onOpenExternal(mirror.profileUrl!)}
                className="pressable inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-white/35"
              >
                <ExternalLink className="h-3 w-3" />
                Steam
              </button>
            )}

            {!viewedFriend && profile.backloggdUsername && (
              <button
                type="button"
                onClick={() => onOpenExternal(getBackloggdProfileUrl(profile.backloggdUsername))}
                className="pressable inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200"
              >
                <ExternalLink className="h-3 w-3" />
                Backloggd
              </button>
            )}

            {!viewedFriend && (
              <button
                type="button"
                disabled={syncingSteam}
                onClick={async () => {
                  setSyncingSteam(true);
                  try {
                    await onFetchSteamProfile();
                  } finally {
                    setSyncingSteam(false);
                  }
                }}
                className="pressable inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] font-bold text-slate-100 hover:border-white/35"
              >
                <RefreshCw
                  className={`h-3 w-3 ${syncingSteam ? 'animate-spin' : ''}`}
                  style={{ color: cfg.accentColor }}
                />
                {syncingSteam
                  ? isAr
                    ? 'جاري المزامنة...'
                    : 'Syncing...'
                  : isAr
                    ? 'مزامنة Steam'
                    : 'Sync Steam'}
              </button>
            )}

            {!viewedFriend && (
              <button
                type="button"
                onClick={() => setStudioOpen((v) => !v)}
                className="pressable inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[11px] font-black shadow-lg"
                style={{ backgroundColor: cfg.accentColor, color: '#090a0e' }}
              >
                <Sliders className="h-3 w-3" />
                {isAr ? 'تخصيص البروفايل' : 'Customize Profile'}
              </button>
            )}
          </div>
        </div>

        {friendError && (
          <div className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200 backdrop-blur-md">
            {friendError}
          </div>
        )}

        {/* VIEW 1: TRUE 1:1 TRANSPARENT STEAM MIRROR */}
        {subView === 'mirror' && (
          <div dir={cfg.direction} className="space-y-5">
            {/* Authentic Steam Transparent Header (0% fill by default, crisp text-shadow over full-bleed BG) */}
            <header
              className="questa-profile-header flex flex-wrap items-start justify-between gap-5 px-2 py-4 sm:px-3"
              style={headerStyle}
            >
              <div className="flex flex-wrap items-start gap-5">
                {/* Steam 164x164 Avatar + Animated/Static Frame */}
                <div
                  className="relative shrink-0"
                  style={{ width: `${cfg.avatarSize}px`, height: `${cfg.avatarSize}px` }}
                >
                  {mirror.avatarUrl ? (
                    <img
                      src={mirror.avatarUrl}
                      alt={mirror.displayName}
                      decoding="async"
                      className={`h-full w-full bg-[#0b0d14] object-cover ${avatarRadiusClass}`}
                      style={{
                        boxShadow:
                          cfg.avatarFrameMode === 'accent'
                            ? `0 0 0 3px ${cfg.accentColor}`
                            : cfg.avatarFrameMode === 'steam'
                              ? `0 0 0 2px ${statusMeta.dot}`
                              : undefined,
                      }}
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full items-center justify-center bg-[#11131a]/80 font-display text-4xl font-black text-white ${avatarRadiusClass}`}
                      style={{
                        boxShadow:
                          cfg.avatarFrameMode === 'accent'
                            ? `0 0 0 3px ${cfg.accentColor}`
                            : `0 0 0 2px ${statusMeta.dot}`,
                      }}
                    >
                      {mirror.displayName.slice(0, 1)}
                    </div>
                  )}
                  {cfg.avatarFrameMode === 'steam' && mirror.avatarFrameUrl && (
                    <img
                      src={mirror.avatarFrameUrl}
                      alt=""
                      aria-hidden="true"
                      decoding="async"
                      className="pointer-events-none absolute -inset-[11%] h-[122%] w-[122%] max-w-none object-contain"
                    />
                  )}
                </div>

                {/* Name + Country + Optional Real/Custom Bio + Optional Mood Bubble */}
                <div className="space-y-2 pt-1 [text-shadow:0_1px_8px_rgba(0,0,0,0.85)]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="questa-profile-name font-display text-2xl font-black text-white" dir="auto">
                      {mirror.displayName}
                    </h1>
                    {mirror.realName && (
                      <span className="text-xs font-medium text-slate-300">{mirror.realName}</span>
                    )}
                    {mirror.countryCode && (
                      <span className="inline-flex items-center gap-1 rounded bg-black/45 px-2 py-0.5 text-[11px] font-bold text-slate-200">
                        <Globe className="h-3 w-3" style={{ color: cfg.accentColor }} />
                        {mirror.countryCode}
                      </span>
                    )}
                  </div>

                  {cfg.customStatus.trim().length > 0 && (
                    <p
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-0.5 text-[11px] font-semibold backdrop-blur-sm"
                      style={{ color: cfg.accentColor }}
                    >
                      <Sparkles className="h-3 w-3" />
                      {cfg.customStatus}
                    </p>
                  )}

                  {mirror.bio && mirror.bio.trim().length > 0 && (
                    <p className="max-w-md whitespace-pre-line text-xs leading-relaxed text-slate-200">
                      {mirror.bio}
                    </p>
                  )}
                </div>
              </div>

              {/* Right Header Stack: Level Ring + Featured Badge (268px matching Steam right rail!) */}
              {(cfg.showLevelRing || cfg.showFeaturedBadge) && (
                <div className="flex w-full flex-col gap-2.5 sm:w-[268px] [text-shadow:0_1px_6px_rgba(0,0,0,0.85)]">
                  {cfg.showLevelRing && (
                    <div className="flex items-center gap-3 px-1">
                      <span className="text-base font-medium text-slate-100">{isAr ? 'المستوى' : 'Level'}</span>
                      <div
                        className={`flex h-9 w-9 items-center justify-center font-display text-sm font-black text-white tabular-nums ${
                          levelMeta.isHex ? 'rounded-lg rotate-3' : 'rounded-full'
                        }`}
                        style={{
                          border: `2px solid ${levelMeta.color}`,
                          backgroundColor: 'rgba(0,0,0,0.35)',
                        }}
                      >
                        <span className={levelMeta.isHex ? '-rotate-3' : ''}>{mirror.steamLevel}</span>
                      </div>
                    </div>
                  )}

                  {cfg.showFeaturedBadge && (
                    mirror.featuredBadge ? (
                      <div
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5"
                        style={{
                          backgroundColor: 'rgba(0, 0, 0, 0.34)',
                          backdropFilter: 'blur(6px)',
                        }}
                      >
                        {mirror.featuredBadge.iconUrl && (
                          <img
                            src={mirror.featuredBadge.iconUrl}
                            alt={mirror.featuredBadge.title}
                            className="h-11 w-11 shrink-0 object-contain"
                            loading="lazy"
                            decoding="async"
                          />
                        )}
                        <div className="min-w-0 text-xs">
                          <p className="truncate font-bold text-white" dir="auto">{mirror.featuredBadge.title}</p>
                          {mirror.featuredBadge.xp && (
                            <p className="text-[11px] text-slate-300 tabular-nums">
                              {mirror.featuredBadge.xp}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      !viewedFriend && (
                        <div
                          className="flex items-center gap-3 rounded-lg px-3 py-2.5"
                          style={{ backgroundColor: 'rgba(0, 0, 0, 0.34)', backdropFilter: 'blur(6px)' }}
                        >
                          <RankInsignia xp={stats.xp} className="h-10 w-10" />
                          <div className="text-xs">
                            <p className="font-bold text-white">{isAr ? stats.rankTitleAr : stats.rankTitleEn}</p>
                            <p className="text-[11px] font-bold tabular-nums" style={{ color: cfg.accentColor }}>
                              {stats.xp} XP
                            </p>
                          </div>
                        </div>
                      )
                    )
                  )}
                </div>
              )}
            </header>

            {/* Privacy Banner if Private */}
            {mirror.privacyState === 'private_or_friends_only' && (
              <div className="flex items-start gap-3 rounded-xl border border-amber-400/35 bg-amber-500/15 p-3.5 text-xs text-amber-100 backdrop-blur-md">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-black text-amber-300">
                    {isAr
                      ? 'هذا البروفايل مضبوط على خاص في Steam'
                      : 'This Steam profile is Private or Friends-Only'}
                  </p>
                  <p className="mt-0.5 text-amber-100/90">
                    {isAr
                      ? 'اضبط My Profile و Game details و Friends List على Public في Steam ثم اضغط مزامنة.'
                      : 'Set My Profile, Game details & Friends List to Public in Steam, then sync again.'}
                  </p>
                </div>
              </div>
            )}

            {/* Authentic 2-Column Steam Layout (636px Main + 268px Sidebar Rail) */}
            <div className={`grid items-start gap-[32px] ${gridColumnsClass}`}>
              {cfg.sidebarPosition === 'left' && sidebarRail}

              <div className="min-w-0 space-y-4">
                {cfg.modules.map((mod) => renderMainModule(mod))}
              </div>

              {cfg.sidebarPosition === 'right' && sidebarRail}
            </div>
          </div>
        )}

        {/* VIEW 2: QUESTA JOURNEY + FRIENDS ON QUESTA + CLOUD SYNC + BACKLOGGD */}
        {subView === 'journey' && (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                [isAr ? 'مكتبة Steam' : 'Steam Library', `${mirror.ownedGamesCount}`],
                [isAr ? 'ساعات اللعب' : 'Hours Logged', isAr ? `${mirror.totalHours} س` : `${mirror.totalHours} h`],
                [isAr ? 'الألعاب المختمة' : 'Completed', `${completedGames.length} (${completionPct}%)`],
                [isAr ? 'السلسلة والرتبة' : 'Streak & XP', isAr ? `${stats.streakDays} يوم • ${stats.xp} XP` : `${stats.streakDays}d • ${stats.xp} XP`],
              ].map(([lbl, val]) => (
                <div key={lbl} className="p-4" style={sidebarStyle}>
                  <p className="text-[11px] text-slate-400">{lbl}</p>
                  <p className="mt-1 font-display text-2xl font-black text-white tabular-nums">
                    {val}
                  </p>
                </div>
              ))}
            </div>

            {/* Friends Using Questa */}
            <div className="space-y-3 p-5" style={sidebarStyle}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Users className="h-5 w-5" style={{ color: cfg.accentColor }} />
                  <div>
                    <h2 className="text-sm font-extrabold text-white">
                      {isAr ? 'أخوياك في Steam المستخدمون لكويستا' : 'Steam Friends Using Questa'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {isAr
                        ? 'اضغط على أي صديق لمعاينة بروفايل Steam الخاص به ونسبة تشابه الذوق.'
                        : 'Click any friend to inspect their Steam mirror & taste match.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText('https://github.com/ds1s1s1/questa');
                        setCopiedInvite(true);
                        setTimeout(() => setCopiedInvite(false), 2200);
                      } catch (err) {
                        setFriendError(errorText(err));
                      }
                    }}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/40 px-3 py-1.5 text-xs font-bold text-slate-100 hover:border-white/35"
                  >
                    {copiedInvite ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-slate-300" />
                    )}
                    {copiedInvite
                      ? isAr
                        ? 'تم نسخ الرابط'
                        : 'Link Copied'
                      : isAr
                        ? 'نسخ رابط الدعوة'
                        : 'Copy Invite Link'}
                  </button>
                  <button
                    type="button"
                    disabled={refreshingFriends}
                    onClick={async () => {
                      setRefreshingFriends(true);
                      try {
                        await onRefreshFriends();
                      } finally {
                        setRefreshingFriends(false);
                      }
                    }}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/40 px-3 py-1.5 text-xs font-bold text-slate-100 hover:border-white/35"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshingFriends ? 'animate-spin' : ''}`}
                      style={{ color: cfg.accentColor }}
                    />
                    {refreshingFriends
                      ? isAr
                        ? 'جاري التحديث...'
                        : 'Refreshing...'
                      : isAr
                        ? 'تحديث قائمة الأخويا'
                        : 'Refresh Friends'}
                  </button>
                </div>
              </div>

              {friends.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-black/25 p-5 text-center">
                  <p className="text-xs font-bold text-slate-200">
                    {firebaseConfigured
                      ? isAr
                        ? 'لا يوجد أحد من أصدقاء Steam مسجّل في كويستا بعد.'
                        : 'None of your Steam friends are on Questa yet.'
                      : isAr
                        ? 'المزامنة السحابية غير مفعّلة بعد.'
                        : 'Cloud sync is not configured yet.'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {firebaseConfigured
                      ? isAr
                        ? 'انسخ رابط الدعوة وشاركه مع أخوياك أو اضغط «تحديث قائمة الأخويا» للمطابقة الحقيقية.'
                        : 'Copy your invite link to share with friends or click Refresh Friends to check again.'
                      : isAr
                        ? 'اربط Firebase + Steam Web API من الإعدادات لاكتشاف أخوياك الحقيقيين ومقارنة ذوقكم.'
                        : 'Connect Firebase + Steam Web API in Settings to match your real Steam friends.'}
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {friends.map((fr) => (
                    <button
                      key={fr.uid}
                      type="button"
                      onClick={() =>
                        fr.steamId && void handleOpenFriendMirror(fr.steamId, fr.tasteMatchPercent)
                      }
                      className="pressable flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/35 p-3.5 text-start hover:border-white/30"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 font-display text-sm font-black text-white">
                          {fr.displayName.slice(0, 1)}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-white" dir="auto">{fr.displayName}</p>
                          <p className="text-xs text-slate-400">
                            {fr.nowPlayingTitle
                              ? `${isAr ? 'يلعب الآن:' : 'Playing:'} ${fr.nowPlayingTitle}`
                              : fr.recentCompletions[0]?.title ?? '—'}
                          </p>
                        </div>
                      </div>
                      <span
                        className="rounded-lg px-2.5 py-1 text-xs font-black tabular-nums"
                        style={{ backgroundColor: 'rgba(229,169,60,0.16)', color: cfg.accentColor }}
                      >
                        {fr.tasteMatchPercent}%
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Firebase Sync & Backloggd */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 p-5" style={sidebarStyle}>
                <div className="flex items-center gap-2">
                  <Cloud className="h-5 w-5" style={{ color: cfg.accentColor }} />
                  <h3 className="text-sm font-extrabold text-white">
                    {isAr ? 'نشر بروفايلك على الموقع (Firebase)' : 'Publish to the Web Companion'}
                  </h3>
                </div>
                <p className="text-xs text-slate-300">
                  {firebaseConfigured
                    ? firebaseUserEmail
                      ? `${isAr ? 'متصل بالحساب:' : 'Signed in:'} ${firebaseUserEmail}${lastSyncAt ? ` • ${lastSyncAt.slice(0, 16)}` : ''}`
                      : isAr
                        ? 'Firebase مهيأ — سجّل الدخول لنشر بروفايلك.'
                        : 'Firebase configured — sign in to publish.'
                    : isAr
                      ? 'أضف إعدادات Firebase في الإعدادات لتفعيل المزامنة السحابية.'
                      : 'Add Firebase config in Settings to enable cloud sync.'}
                </p>
                <label className="flex items-start gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={profile.isPublic}
                    onChange={(e) => onSaveProfile({ ...profile, isPublic: e.target.checked })}
                    className="mt-0.5 accent-amber-400"
                  />
                  {isAr
                    ? 'بروفايل عام: أي شخص عنده الرابط يشوف ألعابك وملاحظاتك، وأصدقاؤك يلقونك. يتطبق عند المزامنة القادمة.'
                    : 'Public profile: anyone with the link can see your games and notes, and friends can find you. Applies on the next sync.'}
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!firebaseConfigured}
                    onClick={() => void onSignInFirebase()}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs font-bold text-slate-200 disabled:opacity-40"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    {isAr ? 'دخول سريع' : 'Quick Sign-In'}
                  </button>
                  <button
                    type="button"
                    disabled={!firebaseConfigured || !firebaseUserEmail}
                    onClick={() => void onPushSync()}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl bg-emerald-400/20 px-3 py-2 text-xs font-bold text-emerald-300 disabled:opacity-40"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {isAr ? 'مزامنة الآن' : 'Sync Now'}
                  </button>
                </div>
              </div>

              <div className="space-y-3 p-5" style={sidebarStyle}>
                <div className="flex items-center gap-2">
                  <Link2 className="h-5 w-5 text-rose-400" />
                  <h3 className="text-sm font-extrabold text-white">
                    {isAr ? 'استيراد ومزامنة Backloggd' : 'Backloggd Import'}
                  </h3>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={backloggdInput}
                    onChange={(e) => setBackloggdInput(e.target.value)}
                    placeholder="Backloggd username..."
                    className="flex-1 rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-left text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePullBackloggdProfile()}
                    className="pressable rounded-xl bg-rose-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-600 disabled:opacity-50"
                  >
                    {isAr ? 'جلب' : 'Fetch'}
                  </button>
                  <label className="pressable inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs font-bold text-slate-200">
                    <Upload className="h-3.5 w-3.5" />
                    CSV/JSON
                    <input
                      type="file"
                      accept=".csv,.json"
                      onChange={(e) => void handleFileUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                {importStatus && <p className="text-[11px] text-slate-300">{importStatus}</p>}
                {matchPreview.matched.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyBackloggdMatches(matchPreview.matched);
                      setImportedItems([]);
                      setImportStatus(
                        isAr
                          ? 'تم دمج تقييمات وتختيمات Backloggd بنجاح!'
                          : 'Backloggd ratings and completions are merged!'
                      );
                    }}
                    className="pressable rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950"
                  >
                    {isAr
                      ? `دمج ${matchPreview.matched.length} لعبة متطابقة`
                      : `Merge ${matchPreview.matched.length} matched games`}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Floating A-to-Z Profile Customization Studio */}
      <AnimatePresence>
        {studioOpen && !viewedFriend && (
          <ProfileCustomizerPanel
            open={studioOpen}
            config={customizerCfg}
            language={language}
            onChange={(next) => setCustomizerCfg(next)}
            onSave={(next) => handleSaveCustomization(next)}
            onClose={() => setStudioOpen(false)}
            onPickAvatar={onPickLocalAvatar}
            onPickMedia={onPickProfileMedia}
          />
        )}
      </AnimatePresence>
    </section>
  );
};
