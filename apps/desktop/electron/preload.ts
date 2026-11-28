import { contextBridge, ipcRenderer } from 'electron';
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

export interface FullSteamProfileBridgeDto {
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
  games?: GameItem[];
}

const api = {
  getState: (): Promise<{
    games: GameItem[];
    seasons: Season[];
    sessions: PlaySession[];
    profile: UserProfile;
    settings: AppSettings;
    secrets: SecretStatusDto;
    friendsCache: unknown[];
  }> => ipcRenderer.invoke('app:getState'),

  saveGames: (games: GameItem[]): Promise<GameItem[]> =>
    ipcRenderer.invoke('games:saveAll', games),
  deleteGame: (id: string): Promise<void> =>
    ipcRenderer.invoke('games:delete', id),

  saveSeason: (season: Season): Promise<Season[]> =>
    ipcRenderer.invoke('seasons:save', season),
  deleteSeason: (id: string): Promise<Season[]> =>
    ipcRenderer.invoke('seasons:delete', id),

  addSession: (session: PlaySession): Promise<PlaySession[]> =>
    ipcRenderer.invoke('sessions:add', session),

  saveProfile: (profile: UserProfile): Promise<UserProfile> =>
    ipcRenderer.invoke('profile:save', profile),
  saveSettings: (settings: AppSettings): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:save', settings),
  saveSecrets: (secrets: {
    steamApiKey?: string;
    steamGridDbKey?: string;
  }): Promise<SecretStatusDto> => ipcRenderer.invoke('secrets:save', secrets),

  detectSteamPath: (): Promise<string | null> =>
    ipcRenderer.invoke('steam:detectPath'),
  browseSteamPath: (): Promise<string | null> =>
    ipcRenderer.invoke('steam:browsePath'),
  scanSteamLocal: (): Promise<{
    addedCount: number;
    updatedCount: number;
    games: GameItem[];
  }> => ipcRenderer.invoke('steam:scanLocal'),
  syncSteamApi: (): Promise<{
    addedCount: number;
    updatedCount: number;
    games: GameItem[];
  }> => ipcRenderer.invoke('steam:syncApi'),
  launchSteamGame: (appId: number): Promise<void> =>
    ipcRenderer.invoke('steam:launch', appId),
  fetchAchievements: (appId: number): Promise<AchievementItem[]> =>
    ipcRenderer.invoke('steam:achievements', appId),
  fetchSteamFriends: (): Promise<
    Array<{ steamid: string; personaname: string; avatarfull: string }>
  > => ipcRenderer.invoke('steam:friends'),
  resolveSteamId: (input: string): Promise<string> =>
    ipcRenderer.invoke('steam:resolveId', input),
  fetchFullSteamProfile: (): Promise<FullSteamProfileBridgeDto & { games: GameItem[] }> =>
    ipcRenderer.invoke('steam:fetchFullProfile'),
  fetchSteamProfileById: (steamId: string): Promise<FullSteamProfileBridgeDto> =>
    ipcRenderer.invoke('steam:fetchProfileById', steamId),
  hydrateMetadata: (): Promise<{ queued: number }> =>
    ipcRenderer.invoke('metadata:hydrateGames'),
  refreshGameHltb: (gameId: string): Promise<GameItem | null> =>
    ipcRenderer.invoke('metadata:refreshHltb', gameId),
  setThemeOverlay: (payload: { color: string; symbolColor: string }): Promise<void> =>
    ipcRenderer.invoke('window:setThemeOverlay', payload),
  getImageCacheStats: (): Promise<{ files: number; totalBytes: number }> =>
    ipcRenderer.invoke('imageCache:stats'),
  clearImageCache: (): Promise<{ files: number; totalBytes: number }> =>
    ipcRenderer.invoke('imageCache:clear'),

  pickAvatarDataUrl: (): Promise<string | null> =>
    ipcRenderer.invoke('files:pickAvatarDataUrl'),
  pickProfileMedia: (): Promise<{ url: string; mediaType: 'image' | 'video' } | null> =>
    ipcRenderer.invoke('files:pickProfileMedia'),
  scanScreenshots: (appId?: number): Promise<LocalScreenshot[]> =>
    ipcRenderer.invoke('steam:screenshots', appId),
  enrichSteamGridDb: (appId: number): Promise<GameItem | null> =>
    ipcRenderer.invoke('steam:sgdbCover', appId),

  fetchBackloggdProfile: (username: string): Promise<string> =>
    ipcRenderer.invoke('backloggd:fetchProfileHtml', username),

  openExternal: (url: string): Promise<void> =>
    ipcRenderer.invoke('shell:openExternal', url),

  exportIcsFile: (icsContent: string): Promise<boolean> =>
    ipcRenderer.invoke('files:exportIcs', icsContent),
  exportEncryptedBackup: (passphrase: string): Promise<boolean> =>
    ipcRenderer.invoke('backup:export', passphrase),
  importEncryptedBackup: (passphrase: string): Promise<SyncPayload | null> =>
    ipcRenderer.invoke('backup:import', passphrase),

  onSessionEnded: (cb: (session: PlaySession) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, session: PlaySession) => cb(session);
    ipcRenderer.on('session:ended', listener);
    return () => ipcRenderer.removeListener('session:ended', listener);
  },
  onMetadataUpdated: (cb: (game: GameItem) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, game: GameItem) => cb(game);
    ipcRenderer.on('metadata:updated', listener);
    return () => ipcRenderer.removeListener('metadata:updated', listener);
  },
  onFocusQuickNote: (cb: () => void): (() => void) => {
    const listener = () => cb();
    ipcRenderer.on('ui:focusQuickNote', listener);
    return () => ipcRenderer.removeListener('ui:focusQuickNote', listener);
  },
};

contextBridge.exposeInMainWorld('khatma', api);
