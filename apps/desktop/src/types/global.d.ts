import type {
  AchievementItem,
  AppSettings,
  GameItem,
  LocalScreenshot,
  PlaySession,
  Season,
  SteamBadgePreview,
  SteamFeaturedBadge,
  SteamGroupPreview,
  SteamPrivacyState,
  SteamRecentGame,
  SteamShowcase,
  SteamSidebarCounts,
  SteamTopFriend,
  SyncPayload,
  UserProfile,
} from '@khatma/shared';

export interface SecretStatusDto {
  hasSteamApiKey: boolean;
  hasSteamGridDbKey: boolean;
}

export interface FullSteamProfileDto {
  steamId: string;
  personaName: string;
  realName?: string;
  avatarUrl: string;
  profileUrl: string;
  countryCode?: string;
  memberSinceYear?: number;
  yearsOfService?: number;
  personaState?: number;
  currentGame?: string;
  steamLevel: number;
  badgesCount: number;
  steamXp: number;
  bioSummary?: string;
  themeColor?: string;
  miniProfileBgUrl?: string;
  backgroundUrl?: string;
  backgroundVideoUrl?: string;
  avatarFrameUrl?: string;
  featuredBadge?: SteamFeaturedBadge;
  showcases: SteamShowcase[];
  recent2WeeksHours?: number;
  sidebarCounts: SteamSidebarCounts;
  topBadges: SteamBadgePreview[];
  topGroups: SteamGroupPreview[];
  privacyState: SteamPrivacyState;
  ownedGamesCount: number;
  totalHours: number;
  friendsCount: number;
  topFriends: SteamTopFriend[];
  recentGames: SteamRecentGame[];
  /** Fields Steam did not answer for this time. */
  unavailable?: string[];
  games?: GameItem[];
}

export interface KhatmaBridge {
  getState: () => Promise<{
    games: GameItem[];
    seasons: Season[];
    sessions: PlaySession[];
    profile: UserProfile;
    settings: AppSettings;
    secrets: SecretStatusDto;
    friendsCache: unknown[];
  }>;
  saveGames: (games: GameItem[]) => Promise<GameItem[]>;
  deleteGame: (id: string) => Promise<void>;
  saveSeason: (season: Season) => Promise<Season[]>;
  deleteSeason: (id: string) => Promise<Season[]>;
  addSession: (session: PlaySession) => Promise<PlaySession[]>;
  saveProfile: (profile: UserProfile) => Promise<UserProfile>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  saveSecrets: (secrets: {
    steamApiKey?: string;
    steamGridDbKey?: string;
  }) => Promise<SecretStatusDto>;
  detectSteamPath: () => Promise<string | null>;
  browseSteamPath: () => Promise<string | null>;
  scanSteamLocal: () => Promise<{
    addedCount: number;
    updatedCount: number;
    games: GameItem[];
  }>;
  syncSteamApi: () => Promise<{
    addedCount: number;
    updatedCount: number;
    games: GameItem[];
  }>;
  launchSteamGame: (appId: number) => Promise<void>;
  fetchAchievements: (appId: number) => Promise<AchievementItem[]>;
  fetchSteamFriends: () => Promise<
    Array<{ steamid: string; personaname: string; avatarfull: string }>
  >;
  resolveSteamId: (input: string) => Promise<string>;
  fetchFullSteamProfile: () => Promise<FullSteamProfileDto & { games: GameItem[] }>;
  fetchSteamProfileById: (steamId: string) => Promise<FullSteamProfileDto>;
  hydrateMetadata: () => Promise<{ queued: number }>;
  refreshGameHltb: (gameId: string) => Promise<GameItem | null>;
  setThemeOverlay: (payload: { color: string; symbolColor: string }) => Promise<void>;
  getImageCacheStats: () => Promise<{ files: number; totalBytes: number }>;
  clearImageCache: () => Promise<{ files: number; totalBytes: number }>;
  pickAvatarDataUrl: () => Promise<string | null>;
  pickProfileMedia: () => Promise<{ url: string; mediaType: 'image' | 'video' } | null>;
  scanScreenshots: (appId?: number) => Promise<LocalScreenshot[]>;
  enrichSteamGridDb: (appId: number) => Promise<GameItem | null>;
  fetchBackloggdProfile: (username: string) => Promise<string>;
  openExternal: (url: string) => Promise<void>;
  exportIcsFile: (icsContent: string) => Promise<boolean>;
  exportEncryptedBackup: (passphrase: string) => Promise<boolean>;
  importEncryptedBackup: (passphrase: string) => Promise<SyncPayload | null>;
  onSessionEnded: (cb: (session: PlaySession) => void) => () => void;
  onMetadataUpdated: (cb: (game: GameItem) => void) => () => void;
  onFocusQuickNote: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    khatma?: KhatmaBridge;
  }
}
