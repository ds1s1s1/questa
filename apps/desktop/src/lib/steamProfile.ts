import type { UserProfile } from '@khatma/shared';
import type { FullSteamProfileDto } from '../types/global';

/** Copies a Steam profile into the Questa profile. Parts Steam did not answer for keep their last value. */
export function profileFromSteam(sp: FullSteamProfileDto, prev: UserProfile): UserProfile {
  const missing = new Set(sp.unavailable ?? []);
  const pick = <T,>(field: keyof FullSteamProfileDto, value: T, last: T): T =>
    missing.has(field) ? (last ?? value) : value;

  return {
    ...prev,
    steamId: sp.steamId,
    displayName: sp.personaName || prev.displayName,
    avatarUrl: sp.avatarUrl,
    avatarMode: 'steam',
    bio: pick('bioSummary', sp.bioSummary ?? '', prev.bio),
    steamPersonaName: sp.personaName,
    steamRealName: sp.realName,
    steamThemeColor: pick('themeColor', sp.themeColor, prev.steamThemeColor),
    steamMiniProfileBgUrl: pick('miniProfileBgUrl', sp.miniProfileBgUrl, prev.steamMiniProfileBgUrl),
    steamLevel: pick('steamLevel', sp.steamLevel, prev.steamLevel),
    steamBadgesCount: pick('badgesCount', sp.badgesCount, prev.steamBadgesCount),
    steamXp: pick('steamXp', sp.steamXp, prev.steamXp),
    steamCountryCode: sp.countryCode,
    steamMemberSinceYear: sp.memberSinceYear,
    steamYearsOfService: sp.yearsOfService,
    steamPersonaState: sp.personaState,
    steamCurrentGame: sp.currentGame,
    steamProfileUrl: sp.profileUrl,
    steamBackgroundUrl: pick('backgroundUrl', sp.backgroundUrl, prev.steamBackgroundUrl),
    steamBackgroundVideoUrl: pick(
      'backgroundVideoUrl',
      sp.backgroundVideoUrl,
      prev.steamBackgroundVideoUrl
    ),
    steamAvatarFrameUrl: pick('avatarFrameUrl', sp.avatarFrameUrl, prev.steamAvatarFrameUrl),
    steamFeaturedBadge: pick('featuredBadge', sp.featuredBadge, prev.steamFeaturedBadge),
    steamShowcases: pick('showcases', sp.showcases, prev.steamShowcases),
    steamRecent2WeeksHours: pick(
      'recent2WeeksHours',
      sp.recent2WeeksHours,
      prev.steamRecent2WeeksHours
    ),
    steamSidebarCounts: pick('sidebarCounts', sp.sidebarCounts, prev.steamSidebarCounts),
    steamTopBadges: pick('topBadges', sp.topBadges, prev.steamTopBadges),
    steamTopGroups: pick('topGroups', sp.topGroups, prev.steamTopGroups),
    steamPrivacyState: sp.privacyState,
    steamOwnedGamesCount: pick('ownedGamesCount', sp.ownedGamesCount, prev.steamOwnedGamesCount),
    steamTotalHours: pick('totalHours', sp.totalHours, prev.steamTotalHours),
    steamFriendsCount: pick('friendsCount', sp.friendsCount, prev.steamFriendsCount),
    steamTopFriends: pick('topFriends', sp.topFriends, prev.steamTopFriends),
    steamRecentGames: pick('recentGames', sp.recentGames, prev.steamRecentGames),
    useSteamMirrorLayout: true,
  };
}
