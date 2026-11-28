export type GameStatus =
  | 'playing'
  | 'side'
  | 'up_next'
  | 'on_hold'
  | 'completed'
  | 'dropped';

export type CompletionStyle = 'main' | 'extras' | 'completionist';

export type LanguageCode = 'ar' | 'en';

export type ThemeId =
  | 'obsidian-gold'
  | 'steam-midnight'
  | 'nordic-slate'
  | 'crimson-forge'
  | 'paper-light';

export type HltbSource = 'hltb' | 'heuristic' | 'manual';

export interface GameItem {
  id: string;
  appId?: number;
  title: string;
  status: GameStatus;
  /** True when the user explicitly placed this game in their Completion Schedule; false = All Games Library only */
  inSchedule?: boolean;
  order: number;
  playtimeMinutes: number;
  estimatedHours: number;
  hltbMainHours?: number;
  hltbExtrasHours?: number;
  hltbCompletionistHours?: number;
  manualEstimatedHours?: number;
  hltbSource?: HltbSource;
  hltbUpdatedAt?: string;
  releaseYear?: number;
  metacritic?: number;
  completionStyle: CompletionStyle;
  genres: string[];
  tags: string[];
  coverUrl: string;
  heroUrl?: string;
  isInstalled: boolean;
  installDir?: string;
  executableName?: string;
  sizeOnDiskBytes: number;
  whereLeftOff: string;
  rating?: number;
  memoryNote?: string;
  completedAt?: string;
  seasonId?: string;
  source: 'steam_local' | 'steam_api' | 'backloggd' | 'manual';
  updatedAt: string;
}

export interface Season {
  id: string;
  name: string;
  description: string;
  color: string;
  gameIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PlaySession {
  id: string;
  gameId: string;
  appId?: number;
  title: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  source: 'auto' | 'manual';
  completedAfter?: boolean;
}

export interface WeeklyScheduleBudget {
  weekdayHours: number;
  weekendHours: number;
  /** 0 = Sunday .. 6 = Saturday (default [5, 6] for Fri/Sat) */
  weekendDays: number[];
  /** Optional custom 7-day hours array indexed [Sun..Sat] */
  dailyHours?: number[];
}

export interface ScheduledGameEntry {
  game: GameItem;
  rank: number;
  targetHours: number;
  playedHours: number;
  remainingHours: number;
  nearFinish: boolean;
  remainingSessions: number;
  progressPercent: number;
  projectedStartDate: string;
  projectedEndDate: string;
  daysRequired: number;
}

export interface FranchiseViolation {
  franchiseKey: string;
  earlierGame: GameItem;
  laterGame: GameItem;
  earlierIndex: number;
  laterIndex: number;
}

export interface DiskPreDownloadAdvice {
  nearingCompletionGame: GameItem;
  progressPercent: number;
  nextGame?: GameItem;
  nextGameSizeGb: number;
  completedInstalledGames: Array<{
    game: GameItem;
    sizeGb: number;
  }>;
  totalReclaimableGb: number;
}

export interface ProfileStats {
  completedCount: number;
  totalHoursLogged: number;
  xp: number;
  rankTitleAr: string;
  rankTitleEn: string;
  streakDays: number;
}

export interface SteamRecentGame {
  appId: number;
  name: string;
  playtime2WeeksMinutes: number;
  playtimeForeverMinutes: number;
  lastPlayedLabel?: string;
  achievementsUnlocked?: number;
  achievementsTotal?: number;
  achievementIcons?: string[];
}

export interface SteamTopFriend {
  steamId: string;
  name: string;
  avatarUrl: string;
  avatarFrameUrl?: string;
  level?: number;
  personaState: number;
  currentGame?: string;
}

export type SteamShowcaseType =
  | 'favorite_game'
  | 'game_collector'
  | 'achievement_showcase'
  | 'rare_achievement_showcase'
  | 'completionist_showcase'
  | 'badge_collector'
  | 'screenshot_showcase'
  | 'artwork_showcase'
  | 'review_showcase'
  | 'custom_info_box';

export interface SteamShowcaseItem {
  appId?: number;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  statValue?: string;
  url?: string;
}

export interface SteamShowcaseStat {
  label: string;
  value: string;
}

export interface SteamShowcase {
  id: string;
  type: SteamShowcaseType;
  title: string;
  stats: SteamShowcaseStat[];
  items: SteamShowcaseItem[];
  textLines?: string[];
  reviewRecommended?: boolean;
  reviewHours?: string;
}

export interface SteamFeaturedBadge {
  iconUrl?: string;
  title: string;
  xp?: string;
}

export interface SteamBadgePreview {
  title: string;
  iconUrl: string;
  xp?: string;
}

export interface SteamGroupPreview {
  name: string;
  members?: string;
  avatarUrl?: string;
}

export interface SteamSidebarCounts {
  badges?: number;
  games?: number;
  screenshots?: number;
  workshopItems?: number;
  reviews?: number;
  artwork?: number;
  groups?: number;
  friends?: number;
}

export type SteamPrivacyState = 'public' | 'private_or_friends_only';

export type ProfilePresetId =
  | 'steam-transparent'
  | 'steam-smoked'
  | 'obsidian-gold'
  | 'ultra-minimal'
  | 'neon-slate';

export type ProfileBackgroundSource = 'steam' | 'custom' | 'color';
export type ProfileBackgroundFit = 'steam-native' | 'cover' | 'contain';
export type ProfileAvatarFrameMode = 'steam' | 'accent' | 'none';
export type ProfileAvatarShape = 'square' | 'rounded' | 'circle';
export type ProfileContainerWidth = 'steam-936' | 'wide-1140' | 'full';
export type ProfileSidebarPosition = 'right' | 'left' | 'hidden';
export type ProfileToolbarMode = 'visible' | 'autohide';

export type ProfileModuleType =
  | 'steam_artwork'
  | 'steam_review'
  | 'steam_favorite_game'
  | 'steam_achievements'
  | 'steam_completionist'
  | 'steam_game_collector'
  | 'steam_other_showcases'
  | 'steam_recent_activity'
  | 'questa_now_playing'
  | 'questa_schedule_preview'
  | 'questa_hall_of_fame'
  | 'questa_heatmap'
  | 'questa_favorites_grid'
  | 'questa_custom_text'
  | 'questa_custom_banner'
  | 'questa_social_links';

export interface ProfileSocialLink {
  label: string;
  url: string;
}

export interface ProfileModuleConfig {
  id: string;
  type: ProfileModuleType;
  enabled: boolean;
  title?: string;
  hideHeader?: boolean;
  exactSteamSplit?: boolean;
  customText?: string;
  customBannerUrl?: string;
  links?: ProfileSocialLink[];
}

export interface ProfileSidebarVisibility {
  status: boolean;
  badges: boolean;
  games: boolean;
  screenshots: boolean;
  workshopItems: boolean;
  reviews: boolean;
  artwork: boolean;
  groups: boolean;
  friends: boolean;
}

export interface ProfileCustomizationConfig {
  preset: ProfilePresetId;
  // Tab 1: Background & Transparency
  backgroundSource: ProfileBackgroundSource;
  customBackgroundUrl?: string;
  customBackgroundType?: 'image' | 'video';
  backgroundColor: string;
  backgroundFit: ProfileBackgroundFit;
  backgroundOffsetY: number;
  backgroundBlur: number;
  backgroundDim: number;
  headerOpacity: number;
  showcaseOpacity: number;
  sidebarOpacity: number;
  glassBlur: number;
  borderOpacity: number;
  cardRadius: number;
  accentColor: string;
  panelTintColor: string;
  textColor: string;
  // Tab 2: Identity & Avatar
  avatarSource: 'steam' | 'custom';
  customAvatarUrl?: string;
  avatarFrameMode: ProfileAvatarFrameMode;
  avatarShape: ProfileAvatarShape;
  avatarSize: number;
  displayNameOverride: string;
  customBio: string;
  customStatus: string;
  showLevelRing: boolean;
  showFeaturedBadge: boolean;
  // Tab 3: Layout & Modules
  direction: 'ltr' | 'rtl';
  containerWidth: ProfileContainerWidth;
  sidebarPosition: ProfileSidebarPosition;
  toolbarMode: ProfileToolbarMode;
  modules: ProfileModuleConfig[];
  sidebarItems: ProfileSidebarVisibility;
  // Tab 4: Advanced
  customCss: string;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  avatarMode?: 'steam' | 'custom';
  bannerUrl: string;
  bio: string;
  themeAccent: string;
  steamId: string;
  steamPersonaName?: string;
  steamRealName?: string;
  steamThemeColor?: string;
  steamMiniProfileBgUrl?: string;
  steamLevel?: number;
  steamBadgesCount?: number;
  steamXp?: number;
  steamCountryCode?: string;
  steamMemberSinceYear?: number;
  steamYearsOfService?: number;
  steamPersonaState?: number;
  steamCurrentGame?: string;
  steamProfileUrl?: string;
  steamBackgroundUrl?: string;
  steamBackgroundVideoUrl?: string;
  steamAvatarFrameUrl?: string;
  steamFeaturedBadge?: SteamFeaturedBadge;
  steamShowcases?: SteamShowcase[];
  steamRecent2WeeksHours?: number;
  steamSidebarCounts?: SteamSidebarCounts;
  steamTopBadges?: SteamBadgePreview[];
  steamTopGroups?: SteamGroupPreview[];
  steamPrivacyState?: SteamPrivacyState;
  steamOwnedGamesCount?: number;
  steamTotalHours?: number;
  steamFriendsCount?: number;
  steamTopFriends?: SteamTopFriend[];
  steamRecentGames?: SteamRecentGame[];
  useSteamMirrorLayout?: boolean;
  profileCustomization?: ProfileCustomizationConfig;
  backloggdUsername: string;
  isPublic: boolean;
  showcaseAppIds: number[];
  stats: ProfileStats;
  updatedAt: string;
}

export interface FriendCompletion {
  appId?: number;
  title: string;
  completedAt: string;
  rating?: number;
}

export interface FriendSummary {
  uid: string;
  steamId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  nowPlayingAppId?: number;
  nowPlayingTitle?: string;
  recentCompletions: FriendCompletion[];
  libraryAppIds: number[];
  tasteMatchPercent: number;
  sharedAppIds: number[];
  isAppUser: boolean;
}

export interface AchievementItem {
  apiName: string;
  displayName: string;
  description: string;
  achieved: boolean;
  unlockTime?: number;
  icon?: string;
  iconGray?: string;
  globalPercent?: number;
}

export interface LocalScreenshot {
  id: string;
  appId: number;
  filePath: string;
  mediaUrl: string;
  createdAt: string;
}

export interface BackloggdImportItem {
  title: string;
  status: GameStatus;
  rating?: number;
  memoryNote?: string;
  completedAt?: string;
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

export type CertificateTemplateId =
  | 'obsidian-gold'
  | 'cinematic'
  | 'minimal-editorial'
  | 'platinum-trophy'
  | 'retro-glass';

export type CertificateAspectRatio = '16:9' | '1:1' | '9:16';
export type CertificateRatingStyle = 'numeric' | 'stars' | 'tier';
export type CertificateBgSource = 'hero' | 'cover' | 'screenshot' | 'custom' | 'solid';

export interface CertificateVisibility {
  poster: boolean;
  avatar: boolean;
  rating: boolean;
  hours: boolean;
  date: boolean;
  achievements: boolean;
  tag: boolean;
  quote: boolean;
  frame: boolean;
  brandMark: boolean;
}

export interface CertificatePreferences {
  template: CertificateTemplateId;
  aspect: CertificateAspectRatio;
  language: LanguageCode;
  bgSource: CertificateBgSource;
  bgBlur: number;
  bgDim: number;
  borderWidth: number;
  cornerRadius: number;
  accentColor: string;
  textColor: string;
  bgTintColor: string;
  ratingStyle: CertificateRatingStyle;
  visibility: CertificateVisibility;
}

export interface AppSettings {
  language: LanguageCode;
  theme?: ThemeId;
  defaultCompletionStyle?: CompletionStyle;
  minimizeToTray?: boolean;
  closeToTray?: boolean;
  zenMode?: boolean;
  onboardingCompleted?: boolean;
  excludeSteamHiddenGames?: boolean;
  excludeDemosAndTools?: boolean;
  hiddenAppIds?: number[];
  steamPath: string;
  steamId: string;
  budget: WeeklyScheduleBudget;
  autoTrackSessions: boolean;
  playReminderEnabled: boolean;
  playReminderTime: string;
  lateNightGuardMinutes: number;
  discordRpcEnabled: boolean;
  discordClientId: string;
  wishlistGatekeeperRatio: number;
  wishlistPermitsUsed: number;
  firebaseConfig?: FirebaseWebConfig;
  lastSyncAt?: string;
  certificatePrefs?: CertificatePreferences;
}

export interface SyncPayload {
  profile: UserProfile;
  games: GameItem[];
  seasons: Season[];
  sessions: PlaySession[];
  settings?: Partial<AppSettings>;
  exportedAt: string;
}
