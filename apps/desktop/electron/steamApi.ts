import type {
  AchievementItem,
  GameItem,
  SteamBadgePreview,
  SteamFeaturedBadge,
  SteamGroupPreview,
  SteamPrivacyState,
  SteamRecentGame,
  SteamShowcase,
  SteamShowcaseItem,
  SteamShowcaseStat,
  SteamShowcaseType,
  SteamSidebarCounts,
  SteamTopFriend,
} from '@khatma/shared';
import { UserFacingError } from './errors.js';
import { validateSteamId, validateUsername } from './security.js';
import { isNonGameSteamTool } from './steamLocal.js';

const FETCH_TIMEOUT_MS = 10000;
const MAX_HTML_BYTES = 1536 * 1024;

function httpError(status: number): UserFacingError {
  if (status === 401 || status === 403) {
    return new UserFacingError(
      'رفض Steam الطلب. تأكد من مفتاح Steam Web API في الإعدادات وأن بروفايلك عام.',
      'Steam refused the request. Check your Steam Web API key in Settings and that your profile is public.',
      status
    );
  }
  if (status === 429) {
    return new UserFacingError(
      'وصلت Steam طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.',
      'Steam is getting too many requests. Wait a minute, then try again.',
      status
    );
  }
  return new UserFacingError(
    `لا يستجيب Steam حاليًا (${status}). حاول مرة أخرى لاحقًا.`,
    `Steam is not responding right now (${status}). Try again later.`,
    status
  );
}

async function fetchJsonWithTimeout<T>(url: string, headers?: Record<string, string>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    if (!res.ok) throw httpError(res.status);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof UserFacingError) throw err;
    throw new UserFacingError(
      'تعذر الاتصال بـ Steam. تحقق من الإنترنت ثم حاول مرة أخرى.',
      'Could not reach Steam. Check your internet connection, then try again.'
    );
  } finally {
    clearTimeout(timer);
  }
}

const privateGamesError = () =>
  new UserFacingError(
    'لم يشارك Steam قائمة ألعابك. اجعل «تفاصيل اللعبة» عامة في إعدادات خصوصية Steam ثم حاول مرة أخرى.',
    'Steam did not share your game list. Set "Game details" to Public in your Steam privacy settings, then try again.'
  );

export function decodeHtmlEntities(input: string): string {
  return (input || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

export function stripHtmlToPlainText(input: string): string {
  return decodeHtmlEntities(
    (input || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function sanitizeImageUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const clean = decodeHtmlEntities(raw.trim());
  if (!clean) return undefined;
  if (clean.startsWith('https://')) return clean;
  if (clean.startsWith('http://')) return clean.replace(/^http:\/\//i, 'https://');
  return undefined;
}

export interface ParsedSteamProfileHtml {
  privacyState: SteamPrivacyState;
  realName?: string;
  bioSummary?: string;
  themeColor?: string;
  backgroundUrl?: string;
  backgroundVideoUrl?: string;
  avatarFrameUrl?: string;
  featuredBadge?: SteamFeaturedBadge;
  showcases: SteamShowcase[];
  recent2WeeksHours?: number;
  recentExtrasByAppId: Record<
    number,
    {
      lastPlayedLabel?: string;
      achievementsUnlocked?: number;
      achievementsTotal?: number;
      achievementIcons?: string[];
    }
  >;
  sidebarCounts: SteamSidebarCounts;
  topBadges: SteamBadgePreview[];
  topGroups: SteamGroupPreview[];
  topFriends: SteamTopFriend[];
  friendLevelsById: Record<string, number>;
}

const THEME_CLASS_COLORS: Record<string, string> = {
  MidnightTheme: '#38bdf8',
  SteelTheme: '#94a3b8',
  CosmicTheme: '#a855f7',
  DarkModeTheme: '#e5a93c',
  SummerTheme: '#f59e0b',
  DefaultTheme: '#66c0f4',
};

function classifyShowcaseType(blockHtml: string, headerTitle: string): SteamShowcaseType {
  const lower = `${blockHtml.slice(0, 800)} ${headerTitle}`.toLowerCase();
  if (/recommendation_showcase|review_showcase|review showcase/.test(lower)) return 'review_showcase';
  if (/myart\b|artwork_showcase|artwork showcase|featured artwork/.test(lower)) return 'artwork_showcase';
  if (/screenshot_showcase|screenshot showcase/.test(lower)) return 'screenshot_showcase';
  if (/myfavoritegame|favoritegame_showcase\b|favorite game|اللعبة المفضلة/.test(lower)) return 'favorite_game';
  if (/completionist/.test(lower)) return 'completionist_showcase';
  if (/rareachievement|rarest achievement/.test(lower)) return 'rare_achievement_showcase';
  if (/achievement_showcase|achievement showcase/.test(lower)) return 'achievement_showcase';
  if (/gamecollector|game collector/.test(lower)) return 'game_collector';
  if (/badgecollector|badge collector/.test(lower)) return 'badge_collector';
  return 'custom_info_box';
}

function parseIntSafe(raw?: string): number | undefined {
  if (!raw) return undefined;
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return undefined;
  const n = Number(digits);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Pure, zero-script-execution parser for public Steam profile HTML.
 * Extracts dynamic ordered showcases, featured badge, theme tint, sidebar counts
 * (explicitly excluding Inventory / Trade Offers / Market), badges, groups, and privacy state.
 */
export function parseSteamProfileHtml(html: string): ParsedSteamProfileHtml {
  const safeHtml = typeof html === 'string' ? html.slice(0, MAX_HTML_BYTES) : '';
  const isPrivate =
    /profile_private_info/i.test(safeHtml) ||
    /This profile is private\./i.test(safeHtml);

  // Theme color tint
  let themeColor: string | undefined;
  for (const [cls, hex] of Object.entries(THEME_CLASS_COLORS)) {
    if (safeHtml.includes(cls)) {
      themeColor = hex;
      break;
    }
  }

  // Real name
  const realNameMatch = safeHtml.match(
    /<div[^>]*class="[^"]*header_real_name[^"]*"[^>]*>([\s\S]*?)<\/div>/i
  );
  let realName: string | undefined;
  if (realNameMatch?.[1]) {
    const bdi = realNameMatch[1].match(/<bdi>([\s\S]*?)<\/bdi>/i)?.[1];
    const clean = stripHtmlToPlainText(bdi ?? realNameMatch[1]).split('\n')[0]?.trim();
    if (clean) realName = clean.slice(0, 80);
  }

  // Bio summary
  let bioSummary: string | undefined;
  const summaryMatch = safeHtml.match(
    /<div[^>]*class="[^"]*profile_summary[^"]*"[^>]*>([\s\S]*?)<\/div>/i
  );
  if (summaryMatch?.[1]) {
    const clean = stripHtmlToPlainText(summaryMatch[1]);
    if (clean && !/No information given\./i.test(clean)) {
      bioSummary = clean.slice(0, 320);
    }
  }

  // Background video/image & avatar frame fallback from HTML
  const bgVideoMatch = safeHtml.match(
    /<div[^>]*class="[^"]*profile_animated_background[^"]*"[\s\S]*?<source[^>]+src="(https?:\/\/[^"]+\.(?:webm|mp4)[^"]*)"/i
  );
  const backgroundVideoUrl = sanitizeImageUrl(bgVideoMatch?.[1]);

  const bgImgMatch =
    safeHtml.match(
      /has_profile_background[^>]*style="[^"]*background-image:\s*url\(\s*['"]?(https?:\/\/[^'")\s]+)['"]?\s*\)/i
    ) ??
    safeHtml.match(
      /profile_background_image_content[^>]*background-image:\s*url\(\s*['"]?(https?:\/\/[^'")\s]+)['"]?\s*\)/i
    );
  const backgroundUrl = sanitizeImageUrl(bgImgMatch?.[1]);

  const frameMatch = safeHtml.match(
    /<div[^>]*class="[^"]*profile_avatar_frame[^"]*"[\s\S]*?<img[^>]+src="(https?:\/\/[^"]+)"/i
  );
  const avatarFrameUrl = sanitizeImageUrl(frameMatch?.[1]);

  // Featured Favorite Badge
  let featuredBadge: SteamFeaturedBadge | undefined;
  const favBadgeBlock = safeHtml.match(
    /<div[^>]*class="[^"]*favorite_badge[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i
  );
  if (favBadgeBlock?.[1]) {
    const iconUrl = sanitizeImageUrl(
      favBadgeBlock[1].match(/<img[^>]+src="(https?:\/\/[^"]+)"/i)?.[1]
    );
    const title = stripHtmlToPlainText(
      favBadgeBlock[1].match(/<div[^>]*class="[^"]*name[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? ''
    );
    const xp = stripHtmlToPlainText(
      favBadgeBlock[1].match(/<div[^>]*class="[^"]*xp[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? ''
    );
    if (title) {
      featuredBadge = { iconUrl, title: title.slice(0, 80), xp: xp ? xp.slice(0, 32) : undefined };
    }
  }

  // Dynamic Ordered Showcases (strictly excluding .recent_games / .profile_recentgame_header & consuming full opening tag)
  const showcases: SteamShowcase[] = [];
  const recentCutIdx = safeHtml.search(
    /<div\b[^>]*class="[^"]*(?:profile_recentgame_header|recent_games\b)/i
  );
  const showcaseRegion = recentCutIdx > 0 ? safeHtml.slice(0, recentCutIdx) : safeHtml;
  const blockSplit = showcaseRegion.split(
    /<div\b[^>]*class="[^"]*\bprofile_customization\b(?!_)[^"]*">/i
  );
  for (let i = 1; i < blockSplit.length && showcases.length < 12; i++) {
    const chunk = blockSplit[i].slice(0, 28000);
    if (/profile_recentgame_header|\brecent_games\b|recent_game_content/i.test(chunk.slice(0, 900))) {
      continue;
    }
    const headerRaw =
      chunk.match(/<div[^>]*class="[^"]*profile_customization_header[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
      '';
    const title = stripHtmlToPlainText(headerRaw).slice(0, 80) || 'Showcase';
    if (/^recent activity$/i.test(title)) continue;
    const type = classifyShowcaseType(chunk, title);

    // Extract showcase stats (value + label)
    const stats: SteamShowcaseStat[] = [];
    const statRe =
      /<div[^>]*class="[^"]*showcase_stat[^"]*"[^>]*>[\s\S]*?<div[^>]*class="[^"]*value[^"]*"[^>]*>([\s\S]*?)<\/div>[\s\S]*?<div[^>]*class="[^"]*label[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = statRe.exec(chunk)) !== null && stats.length < 6) {
      const value = stripHtmlToPlainText(sm[1]).slice(0, 32);
      const label = stripHtmlToPlainText(sm[2]).slice(0, 48);
      if (value && label) stats.push({ value, label });
    }

    const items: SteamShowcaseItem[] = [];
    let textLines: string[] | undefined;
    let reviewRecommended: boolean | undefined;
    let reviewHours: string | undefined;

    if (type === 'custom_info_box') {
      // Never fall back to raw HTML chunk; only extract explicit showcase_notes / customtext_showcase bodies
      const notesRaw =
        chunk.match(/<div[^>]*class="[^"]*showcase_notes[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
        chunk.match(/<div[^>]*class="[^"]*customtext_showcase[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
        '';
      const plain = stripHtmlToPlainText(notesRaw);
      textLines = plain
        .split('\n')
        .map((l) => l.trim())
        .filter(
          (l) =>
            l.length > 0 &&
            !/^[><]+$/.test(l) &&
            !/hours?\s+past\s+2\s+weeks/i.test(l) &&
            !/^recent activity$/i.test(l)
        )
        .slice(0, 12);
    } else if (type === 'review_showcase') {
      reviewRecommended = !/Not Recommended/i.test(chunk);
      const hrsMatch =
        chunk.match(/([\d.,]+)\s*hrs?\s*on\s*record/i) ??
        chunk.match(/favorite_game_playtime[^>]*>([\s\S]*?)<\/div>/i);
      if (hrsMatch?.[1]) {
        const cleanHrs = stripHtmlToPlainText(hrsMatch[1]);
        reviewHours = /\bhrs?\b|\bhours?\b/i.test(cleanHrs) ? cleanHrs.slice(0, 32) : `${cleanHrs} hrs`;
      }

      const revAppMatch =
        chunk.match(/\/recommended\/(\d{1,10})\b/) ??
        chunk.match(/\/app\/(\d{1,10})\b/) ??
        chunk.match(/\/apps\/(\d{1,10})\//);
      const revAppId = revAppMatch ? Number(revAppMatch[1]) : undefined;

      // Extract real game title from showcase link / detail title / image alt
      const titleCandidates = [
        chunk.match(/<div[^>]*class="[^"]*showcase_item_detail_title[^"]*"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i)?.[1],
        chunk.match(/<a[^>]*class="[^"]*whiteLink[^"]*"[^>]*>([\s\S]*?)<\/a>/i)?.[1],
        chunk.match(/<div[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1],
      ]
        .map((c) => stripHtmlToPlainText(c ?? ''))
        .filter((t) => t && !/^(Recommended|Not Recommended|Review Showcase|Posted)/i.test(t));

      const revImg = sanitizeImageUrl(
        chunk.match(/<img[^>]+src="(https?:\/\/[^"]+)"/i)?.[1]
      );
      if (revAppId || titleCandidates[0]) {
        items.push({
          appId: revAppId,
          title: (titleCandidates[0] || (revAppId ? `App ${revAppId}` : 'Game Review')).slice(0, 90),
          imageUrl:
            revImg && !/icon_thumbs/i.test(revImg)
              ? revImg
              : revAppId
                ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${revAppId}/header.jpg`
                : undefined,
          url: revAppId ? `https://store.steampowered.com/app/${revAppId}` : undefined,
        });
      }

      const reviewBody =
        chunk.match(/<div[^>]*class="[^"]*showcase_content_bg[^"]*"[^>]*>[\s\S]*?<div[^>]*class="[^"]*content[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
        chunk.match(/<div[^>]*class="[^"]*review_box_content[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
        chunk.match(/<div[^>]*class="[^"]*showcase_notes[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
        '';
      const plain = stripHtmlToPlainText(reviewBody);
      if (plain) {
        textLines = plain
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && !/^(Recommended|Not Recommended|\d[\d.,]*\s*hrs?\s*on\s*record)/i.test(l))
          .slice(0, 8);
      }
    }

    // Extract visual items (games / achievements / badges / screenshots / artworks)
    if (type !== 'review_showcase') {
      const imgRe =
        /(?:<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>[\s\S]{0,240}?)?<img[^>]+src="(https?:\/\/[^"]+)"[^>]*?(?:alt="([^"]*)")?[^>]*?(?:title="([^"]*)")?[^>]*>/gi;
      const seenUrls = new Set<string>();
      let im: RegExpExecArray | null;
      while ((im = imgRe.exec(chunk)) !== null && items.length < 14) {
        const href = sanitizeImageUrl(im[1]);
        const imgUrl = sanitizeImageUrl(im[2]);
        if (!imgUrl || seenUrls.has(imgUrl)) continue;
        if (/spacer\.gif|trans\.gif|icon_thumbs|avatar/i.test(imgUrl)) continue;
        seenUrls.add(imgUrl);

        const appIdMatch = `${href ?? ''} ${imgUrl}`.match(/\/apps?\/(\d{1,10})\b/);
        const appId = appIdMatch ? Number(appIdMatch[1]) : undefined;
        const itemTitle =
          stripHtmlToPlainText(im[4] || im[3] || '') ||
          (appId ? `App ${appId}` : '');
        items.push({
          appId,
          title: itemTitle.slice(0, 90),
          imageUrl: imgUrl,
          url: href,
        });
      }
    }

    // Favorite game title extraction if present
    if (type === 'favorite_game') {
      const favTitle = stripHtmlToPlainText(
        chunk.match(/<div[^>]*class="[^"]*favoritegame_showcase_game[^"]*"[\s\S]*?<a[^>]*class="[^"]*whiteLink[^"]*"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ??
          ''
      );
      if (favTitle && items[0]) {
        items[0].title = favTitle.slice(0, 90);
      }
    }

    if (items.length > 0 || stats.length > 0 || (textLines && textLines.length > 0)) {
      showcases.push({
        id: `showcase-${i}-${type}`,
        type,
        title,
        stats,
        items,
        textLines,
        reviewRecommended,
        reviewHours,
      });
    }
  }

  // Recent 2 weeks total hours
  let recent2WeeksHours: number | undefined;
  const recentTotalMatch = safeHtml.match(/([\d.,]+)\s*hours?\s*past\s*2\s*weeks/i);
  if (recentTotalMatch?.[1]) {
    const val = Number(recentTotalMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val)) recent2WeeksHours = Number(val.toFixed(1));
  }

  // Recent games achievement progress & last played labels
  const recentExtrasByAppId: ParsedSteamProfileHtml['recentExtrasByAppId'] = {};
  const recentBlocks = safeHtml.split(/<div[^>]*class="[^"]*recent_game(?:\s|")/i);
  for (let i = 1; i < recentBlocks.length && i <= 5; i++) {
    const block = recentBlocks[i].slice(0, 8000);
    const appMatch = block.match(/\/app\/(\d{1,10})\b/);
    if (!appMatch) continue;
    const appId = Number(appMatch[1]);
    const lastPlayedRaw = block.match(/last played on ([^<\n]+)/i)?.[1];
    const achMatch = block.match(/Achievement Progress[\s\S]{0,200}?(\d+)\s*of\s*(\d+)/i);
    const achIcons: string[] = [];
    const achIconRe = /<div[^>]*class="[^"]*game_info_achievement[^"]*"[\s\S]{0,180}?<img[^>]+src="(https?:\/\/[^"]+)"/gi;
    let aim: RegExpExecArray | null;
    while ((aim = achIconRe.exec(block)) !== null && achIcons.length < 5) {
      const u = sanitizeImageUrl(aim[1]);
      if (u) achIcons.push(u);
    }
    recentExtrasByAppId[appId] = {
      lastPlayedLabel: lastPlayedRaw ? stripHtmlToPlainText(lastPlayedRaw).slice(0, 40) : undefined,
      achievementsUnlocked: achMatch ? Number(achMatch[1]) : undefined,
      achievementsTotal: achMatch ? Number(achMatch[2]) : undefined,
      achievementIcons: achIcons.length > 0 ? achIcons : undefined,
    };
  }

  // Right sidebar counts (strictly excluding Inventory / Trade Offers / Market)
  const sidebarCounts: SteamSidebarCounts = {};
  const countMap: Array<[keyof SteamSidebarCounts, RegExp]> = [
    ['badges', /<span[^>]*class="[^"]*count_link_label[^"]*"[^>]*>\s*Badges\s*<\/span>[\s\S]{0,160}?<span[^>]*class="[^"]*profile_count_link_total[^"]*"[^>]*>([\s\S]*?)<\/span>/i],
    ['games', /<span[^>]*class="[^"]*count_link_label[^"]*"[^>]*>\s*Games\s*<\/span>[\s\S]{0,160}?<span[^>]*class="[^"]*profile_count_link_total[^"]*"[^>]*>([\s\S]*?)<\/span>/i],
    ['screenshots', /<span[^>]*class="[^"]*count_link_label[^"]*"[^>]*>\s*Screenshots\s*<\/span>[\s\S]{0,160}?<span[^>]*class="[^"]*profile_count_link_total[^"]*"[^>]*>([\s\S]*?)<\/span>/i],
    ['workshopItems', /<span[^>]*class="[^"]*count_link_label[^"]*"[^>]*>\s*Workshop\s*Items\s*<\/span>[\s\S]{0,160}?<span[^>]*class="[^"]*profile_count_link_total[^"]*"[^>]*>([\s\S]*?)<\/span>/i],
    ['reviews', /<span[^>]*class="[^"]*count_link_label[^"]*"[^>]*>\s*Reviews\s*<\/span>[\s\S]{0,160}?<span[^>]*class="[^"]*profile_count_link_total[^"]*"[^>]*>([\s\S]*?)<\/span>/i],
    ['artwork', /<span[^>]*class="[^"]*count_link_label[^"]*"[^>]*>\s*Artwork\s*<\/span>[\s\S]{0,160}?<span[^>]*class="[^"]*profile_count_link_total[^"]*"[^>]*>([\s\S]*?)<\/span>/i],
    ['groups', /<span[^>]*class="[^"]*count_link_label[^"]*"[^>]*>\s*Groups\s*<\/span>[\s\S]{0,160}?<span[^>]*class="[^"]*profile_count_link_total[^"]*"[^>]*>([\s\S]*?)<\/span>/i],
    ['friends', /<span[^>]*class="[^"]*count_link_label[^"]*"[^>]*>\s*Friends\s*<\/span>[\s\S]{0,160}?<span[^>]*class="[^"]*profile_count_link_total[^"]*"[^>]*>([\s\S]*?)<\/span>/i],
  ];
  for (const [key, re] of countMap) {
    const m = safeHtml.match(re);
    const n = parseIntSafe(m?.[1]);
    if (n !== undefined) sidebarCounts[key] = n;
  }

  // Fallback friend count from .profile_friend_links block
  if (sidebarCounts.friends === undefined) {
    const flm = safeHtml.match(
      /profile_friend_links[\s\S]{0,400}?profile_count_link_total[^>]*>([\s\S]*?)<\/span>/i
    );
    const n = parseIntSafe(flm?.[1]);
    if (n !== undefined) sidebarCounts.friends = n;
  }

  // Top 4 sidebar badges
  const topBadges: SteamBadgePreview[] = [];
  const badgeRailMatch = safeHtml.match(
    /<div[^>]*class="[^"]*profile_badges_badge[^"]*"[\s\S]{0,6000}/i
  );
  if (badgeRailMatch) {
    const bRe = /(<div\b(?:[^>"]|"[^"]*")*class="[^"]*profile_badges_badge[^"]*"(?:[^>"]|"[^"]*")*>)[\s\S]{0,400}?<img[^>]+src="(https?:\/\/[^"]+)"[^>]*?(?:title="([^"]*)")?[^>]*>/gi;
    let bm: RegExpExecArray | null;
    while ((bm = bRe.exec(badgeRailMatch[0])) !== null && topBadges.length < 4) {
      const iconUrl = sanitizeImageUrl(bm[2]);
      if (iconUrl) {
        const tooltipRaw = bm[1].match(/data-tooltip-html="([^"]*)"/i)?.[1];
        const rawTitle = tooltipRaw
          ? stripHtmlToPlainText(decodeHtmlEntities(tooltipRaw)).split('\n')[0]
          : bm[3] || 'Steam Badge';
        topBadges.push({
          iconUrl,
          title: stripHtmlToPlainText(rawTitle).slice(0, 64),
        });
      }
    }
  }

  // Top 3 groups
  const topGroups: SteamGroupPreview[] = [];
  const grpRe =
    /<div[^>]*class="[^"]*profile_group\b[^"]*"[^>]*>[\s\S]{0,600}?<img[^>]+src="(https?:\/\/[^"]+)"[\s\S]{0,300}?<a[^>]*class="[^"]*whiteLink[^"]*"[^>]*>([\s\S]*?)<\/a>[\s\S]{0,200}?<div[^>]*class="[^"]*profile_group_membercount[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let gm: RegExpExecArray | null;
  while ((gm = grpRe.exec(safeHtml)) !== null && topGroups.length < 3) {
    const name = stripHtmlToPlainText(gm[2]).slice(0, 64);
    if (name) {
      topGroups.push({
        name,
        members: stripHtmlToPlainText(gm[3]).slice(0, 32),
        avatarUrl: sanitizeImageUrl(gm[1]),
      });
    }
  }

  // Friend blocks + levels directly from HTML right rail (.friendBlock)
  const friendLevelsById: Record<string, number> = {};
  const topFriends: SteamTopFriend[] = [];
  const friendBlocks = safeHtml.split(/(?=<div\b[^>]*class="[^"]*\bfriendBlock\b)/i);
  for (let i = 1; i < friendBlocks.length && topFriends.length < 6; i++) {
    const fb = friendBlocks[i].slice(0, 2400);
    const miniMatch = fb.match(/data-miniprofile="(\d+)"/i);
    const profileIdMatch = fb.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
    const vanityMatch = fb.match(/steamcommunity\.com\/id\/([a-zA-Z0-9_.-]+)/i);
    let sid64 = profileIdMatch?.[1];
    if (!sid64 && miniMatch?.[1]) {
      try {
        sid64 = (BigInt(miniMatch[1]) + BigInt('76561197960265728')).toString();
      } catch {
        sid64 = undefined;
      }
    }
    const levelMatch = fb.match(/<span[^>]*class="[^"]*friendPlayerLevelNum[^"]*"[^>]*>(\d+)<\/span>/i);
    const level = levelMatch ? Number(levelMatch[1]) : undefined;
    if (sid64 && level !== undefined) {
      friendLevelsById[sid64] = level;
    }

    const avatarUrl = sanitizeImageUrl(
      fb.match(/<div[^>]*class="[^"]*playerAvatar[^"]*"[\s\S]{0,300}?<img[^>]+src="(https?:\/\/[^"]+)"/i)?.[1]
    ) ?? '';
    const avatarFrameUrl = sanitizeImageUrl(
      fb.match(/<div[^>]*class="[^"]*profile_avatar_frame[^"]*"[\s\S]{0,200}?<img[^>]+src="(https?:\/\/[^"]+)"/i)?.[1]
    );
    const contentRaw =
      fb.match(/<div[^>]*class="[^"]*friendBlockContent[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? '';
    const contentLines = stripHtmlToPlainText(contentRaw)
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const name = contentLines[0]?.slice(0, 64);
    const smallStatus = stripHtmlToPlainText(
      fb.match(/<span[^>]*class="[^"]*friendSmallText[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? ''
    );
    const isInGame = /playerAvatar\s+in-game|persona\s+in-game|\bin-game\b/i.test(fb.slice(0, 600));
    const isOnline = isInGame || /playerAvatar\s+online|persona\s+online|\bonline\b/i.test(fb.slice(0, 600));
    const currentGame =
      isInGame && smallStatus
        ? smallStatus.replace(/^In-Game\s*/i, '').trim().slice(0, 80)
        : undefined;

    const friendKey = sid64 || (vanityMatch?.[1] ? `id:${vanityMatch[1]}` : '');
    if (name && friendKey) {
      topFriends.push({
        steamId: friendKey,
        name,
        avatarUrl,
        avatarFrameUrl,
        level,
        personaState: isOnline ? 1 : 0,
        currentGame,
      });
    }
  }

  return {
    privacyState: isPrivate ? 'private_or_friends_only' : 'public',
    realName,
    bioSummary,
    themeColor,
    backgroundUrl,
    backgroundVideoUrl,
    avatarFrameUrl,
    featuredBadge,
    showcases,
    recent2WeeksHours,
    recentExtrasByAppId,
    sidebarCounts,
    topBadges,
    topGroups,
    topFriends,
    friendLevelsById,
  };
}

export async function fetchOwnedSteamGames(
  steamId: string,
  apiKey: string,
  options?: { excludeDemos?: boolean; hiddenAppIds?: Set<number> }
): Promise<GameItem[]> {
  const validId = validateSteamId(steamId);
  const url =
    `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/` +
    `?key=${encodeURIComponent(apiKey)}&steamid=${validId}&include_appinfo=true&include_played_free_games=true&format=json`;

  const data = await fetchJsonWithTimeout<{
    response?: {
      game_count?: number;
      games?: Array<{
        appid: number;
        name?: string;
        playtime_forever?: number;
      }>;
    };
  }>(url);

  // A private library comes back as an empty object, an empty one as game_count: 0
  if (data.response?.game_count === undefined && !data.response?.games) throw privateGamesError();
  const rawGames = data.response.games ?? [];
  const now = new Date().toISOString();

  return rawGames
    .filter(
      (g) =>
        g.appid &&
        g.name &&
        !isNonGameSteamTool(g.appid, g.name, options?.excludeDemos ?? true) &&
        !options?.hiddenAppIds?.has(g.appid)
    )
    .map((g, idx) => ({
      id: `steam-${g.appid}`,
      appId: g.appid,
      title: g.name!.trim(),
      status: 'up_next',
      inSchedule: false,
      order: idx + 1,
      playtimeMinutes: g.playtime_forever ?? 0,
      estimatedHours: 14,
      completionStyle: 'main',
      genres: ['Steam'],
      tags: [],
      coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/library_600x900.jpg`,
      heroUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/library_hero.jpg`,
      isInstalled: false,
      sizeOnDiskBytes: 0,
      whereLeftOff: '',
      source: 'steam_api',
      updatedAt: now,
    }));
}

export async function fetchSteamStoreDetails(
  appId: number
): Promise<{
  name?: string;
  genres: string[];
  tags: string[];
  heroUrl?: string;
  releaseYear?: number;
  metacritic?: number;
} | null> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&l=english`;
  try {
    const json = await fetchJsonWithTimeout<
      Record<
        string,
        {
          success?: boolean;
          data?: {
            name?: string;
            genres?: Array<{ description: string }>;
            categories?: Array<{ description: string }>;
            background?: string;
            release_date?: { date?: string };
            metacritic?: { score?: number };
          };
        }
      >
    >(url);
    const entry = json[String(appId)];
    if (!entry?.success || !entry.data) return null;
    const genres = (entry.data.genres ?? []).map((g) => g.description).slice(0, 4);
    const tags = (entry.data.categories ?? []).map((c) => c.description).slice(0, 4);
    const yearMatch = (entry.data.release_date?.date ?? '').match(/\b(19\d{2}|20\d{2})\b/);
    return {
      name: entry.data.name,
      genres: genres.length > 0 ? genres : ['Steam'],
      tags,
      heroUrl: entry.data.background,
      releaseYear: yearMatch ? Number(yearMatch[1]) : undefined,
      metacritic: entry.data.metacritic?.score,
    };
  } catch {
    return null;
  }
}

export async function fetchSteamFriendsList(
  steamId: string,
  apiKey: string
): Promise<Array<{ steamid: string; personaname: string; avatarfull: string }>> {
  const validId = validateSteamId(steamId);
  const friendListUrl =
    `https://api.steampowered.com/ISteamUser/GetFriendList/v0001/` +
    `?key=${encodeURIComponent(apiKey)}&steamid=${validId}&relationship=friend`;

  const friendResp = await fetchJsonWithTimeout<{
    friendslist?: { friends?: Array<{ steamid: string }> };
  }>(friendListUrl);

  const friendIds = (friendResp.friendslist?.friends ?? []).map((f) => f.steamid);
  const friends: Array<{ steamid: string; personaname: string; avatarfull: string }> = [];
  // GetPlayerSummaries takes at most 100 IDs per call
  for (let i = 0; i < friendIds.length; i += 100) {
    const summaries = await fetchJsonWithTimeout<{ response?: { players?: typeof friends } }>(
      `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/` +
        `?key=${encodeURIComponent(apiKey)}&steamids=${friendIds.slice(i, i + 100).join(',')}`
    );
    friends.push(...(summaries.response?.players ?? []));
  }
  return friends;
}

export async function fetchPlayerAchievements(
  steamId: string,
  appId: number,
  apiKey: string
): Promise<AchievementItem[]> {
  const validId = validateSteamId(steamId);
  const playerUrl =
    `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v0001/` +
    `?appid=${appId}&key=${encodeURIComponent(apiKey)}&steamid=${validId}`;
  const schemaUrl =
    `https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/` +
    `?appid=${appId}&key=${encodeURIComponent(apiKey)}`;

  const [playerData, schemaData] = await Promise.all([
    fetchJsonWithTimeout<{
      playerstats?: {
        success?: boolean;
        achievements?: Array<{
          apiname: string;
          achieved: number;
          unlocktime?: number;
        }>;
      };
    }>(playerUrl).catch((err) => {
      // Steam answers 400 for games that have no achievements
      if (err instanceof UserFacingError && err.status === 400) return { playerstats: undefined };
      throw err;
    }),
    fetchJsonWithTimeout<{
      game?: {
        availableGameStats?: {
          achievements?: Array<{
            name: string;
            displayName: string;
            description?: string;
            icon?: string;
            icongray?: string;
          }>;
        };
      };
    }>(schemaUrl).catch(() => ({ game: undefined })),
  ]);

  const schemaMap = new Map<
    string,
    { displayName: string; description: string; icon?: string; iconGray?: string }
  >();
  for (const s of schemaData.game?.availableGameStats?.achievements ?? []) {
    schemaMap.set(s.name, {
      displayName: s.displayName,
      description: s.description ?? '',
      icon: s.icon,
      iconGray: s.icongray,
    });
  }

  return (playerData.playerstats?.achievements ?? []).map((a) => {
    const meta = schemaMap.get(a.apiname);
    return {
      apiName: a.apiname,
      displayName: meta?.displayName ?? a.apiname,
      description: meta?.description ?? '',
      achieved: a.achieved === 1,
      unlockTime: a.unlocktime,
      icon: meta?.icon,
      iconGray: meta?.iconGray,
    };
  });
}

export async function fetchSteamGridDbCover(
  appId: number,
  sgdbKey: string
): Promise<{ coverUrl?: string; heroUrl?: string } | null> {
  const headers = { Authorization: `Bearer ${sgdbKey}` };
  try {
    const gameRes = await fetchJsonWithTimeout<{ data?: { id: number } }>(
      `https://www.steamgriddb.com/api/v2/games/steam/${appId}`,
      headers
    );
    const sgdbId = gameRes.data?.id;
    if (!sgdbId) return null;

    const [grids, heroes] = await Promise.all([
      fetchJsonWithTimeout<{ data?: Array<{ url: string }> }>(
        `https://www.steamgriddb.com/api/v2/grids/game/${sgdbId}?dimensions=600x900`,
        headers
      ).catch(() => ({ data: [] })),
      fetchJsonWithTimeout<{ data?: Array<{ url: string }> }>(
        `https://www.steamgriddb.com/api/v2/heroes/game/${sgdbId}`,
        headers
      ).catch(() => ({ data: [] })),
    ]);

    return {
      coverUrl: grids.data?.[0]?.url,
      heroUrl: heroes.data?.[0]?.url,
    };
  } catch {
    return null;
  }
}

export async function fetchBackloggdProfileHtml(username: string): Promise<string> {
  const clean = validateUsername(username);
  const url = `https://www.backloggd.com/u/${encodeURIComponent(clean)}/games/`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'QuestaDesktop/1.0 (+https://github.com)',
        Accept: 'text/html',
      },
    });
    if (!res.ok) {
      throw new Error(`Backloggd returned HTTP ${res.status}`);
    }
    const text = await res.text();
    return text.length > MAX_HTML_BYTES ? text.slice(0, MAX_HTML_BYTES) : text;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveSteamInput(input: string, apiKey?: string): Promise<string> {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    throw new UserFacingError(
      'أدخل رابط حساب Steam أو SteamID64.',
      'Enter your Steam profile link or SteamID64.'
    );
  }

  const directMatch = trimmed.match(/\b(\d{17})\b/);
  if (directMatch) return validateSteamId(directMatch[1]);

  let vanity = trimmed;
  const vanityUrlMatch = trimmed.match(/steamcommunity\.com\/id\/([a-zA-Z0-9_.-]+)/i);
  if (vanityUrlMatch?.[1]) {
    vanity = vanityUrlMatch[1];
  } else if (/steamcommunity\.com\/profiles\//i.test(trimmed)) {
    throw new UserFacingError(
      'لا يحتوي الرابط على SteamID64 صالح.',
      'This link has no valid SteamID64.'
    );
  }

  if (!apiKey) {
    throw new UserFacingError(
      'يحتاج الاسم المخصص إلى مفتاح Steam Web API. أضف المفتاح أو أدخل SteamID64 المكوّن من 17 رقمًا.',
      'A custom profile name needs a Steam Web API key. Add the key or enter your 17-digit SteamID64.'
    );
  }

  const url =
    `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/` +
    `?key=${encodeURIComponent(apiKey)}&vanityurl=${encodeURIComponent(vanity)}`;
  const res = await fetchJsonWithTimeout<{
    response?: { success?: number; steamid?: string };
  }>(url);

  if (res.response?.success !== 1 || !res.response.steamid) {
    throw new UserFacingError(
      'لا يوجد حساب Steam بهذا الاسم.',
      'There is no Steam account with this name.'
    );
  }
  return validateSteamId(res.response.steamid);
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
  ownedGames: GameItem[];
  /** Fields Steam did not answer for this time. */
  unavailable: string[];
}

function toSteamCommunityAssetUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const clean = raw.trim();
  if (!clean) return undefined;
  if (clean.startsWith('https://')) return clean;
  if (clean.startsWith('http://')) return clean.replace(/^http:\/\//i, 'https://');
  return `https://shared.fastly.steamstatic.com/community_assets/images/${clean.replace(/^\/+/, '')}`;
}

async function fetchPublicProfileHtml(validId: string): Promise<string> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 7000);
  try {
    const r = await fetch(`https://steamcommunity.com/profiles/${validId}/?l=english`, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Questa/1.0',
        Accept: 'text/html',
      },
    });
    if (!r.ok) return '';
    const text = await r.text();
    return text.slice(0, MAX_HTML_BYTES);
  } catch {
    return '';
  } finally {
    clearTimeout(t);
  }
}

export async function fetchFullSteamProfile(
  steamId: string,
  apiKey: string,
  options?: { excludeDemos?: boolean; hiddenAppIds?: Set<number> }
): Promise<FullSteamProfileDto> {
  const validId = validateSteamId(steamId);
  const keyEnc = encodeURIComponent(apiKey);
  const unavailable: Array<keyof FullSteamProfileDto> = [];
  /** A part that fails is listed in `unavailable`, so the caller keeps the last good value. */
  const optional = <T extends object>(
    fields: Array<keyof FullSteamProfileDto>,
    request: Promise<T>
  ): Promise<Partial<T>> =>
    request.catch(() => {
      unavailable.push(...fields);
      return {};
    });

  const [summaryRes, levelRes, badgesRes, itemsRes, ownedRes, friendsRawRes, recentRes, profileHtml] =
    await Promise.all([
      fetchJsonWithTimeout<{
        response?: {
          players?: Array<{
            personaname: string;
            realname?: string;
            avatarfull: string;
            profileurl: string;
            loccountrycode?: string;
            timecreated?: number;
            personastate?: number;
            gameextrainfo?: string;
            communityvisibilitystate?: number;
          }>;
        };
      }>(
        `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${keyEnc}&steamids=${validId}`
      ),

      optional(['steamLevel'], fetchJsonWithTimeout<{ response?: { player_level?: number } }>(
        `https://api.steampowered.com/IPlayerService/GetSteamLevel/v1/?key=${keyEnc}&steamid=${validId}`
      )),

      optional(['badgesCount', 'steamXp'], fetchJsonWithTimeout<{ response?: { badges?: unknown[]; player_xp?: number } }>(
        `https://api.steampowered.com/IPlayerService/GetBadges/v1/?key=${keyEnc}&steamid=${validId}`
      )),

      optional(['miniProfileBgUrl', 'backgroundUrl', 'backgroundVideoUrl', 'avatarFrameUrl'], fetchJsonWithTimeout<{
        response?: {
          profile_background?: {
            image_large?: string;
            movie_webm?: string;
            movie_mp4?: string;
          };
          mini_profile_background?: {
            image_large?: string;
          };
          avatar_frame?: { image_large?: string };
          animated_avatar?: { image_large?: string };
        };
      }>(
        `https://api.steampowered.com/IPlayerService/GetProfileItemsEquipped/v1/?key=${keyEnc}&steamid=${validId}`
      )),

      optional(['ownedGamesCount', 'totalHours'], fetchJsonWithTimeout<{
        response?: {
          game_count?: number;
          games?: Array<{ appid: number; name?: string; playtime_forever?: number }>;
        };
      }>(
        `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${keyEnc}&steamid=${validId}&include_appinfo=true&include_played_free_games=true&format=json`
      ).then((data) => {
        if (data.response?.game_count === undefined && !data.response?.games) throw privateGamesError();
        return data;
      })),

      optional(['friendsCount', 'topFriends'], fetchJsonWithTimeout<{
        friendslist?: { friends?: Array<{ steamid: string }> };
      }>(
        `https://api.steampowered.com/ISteamUser/GetFriendList/v0001/?key=${keyEnc}&steamid=${validId}&relationship=friend`
      )),

      optional(['recentGames', 'recent2WeeksHours'], fetchJsonWithTimeout<{
        response?: {
          games?: Array<{
            appid: number;
            name: string;
            playtime_2weeks?: number;
            playtime_forever?: number;
          }>;
        };
      }>(
        `https://api.steampowered.com/IPlayerService/GetRecentlyPlayedGames/v0001/?key=${keyEnc}&steamid=${validId}&count=8`
      )),

      fetchPublicProfileHtml(validId),
    ]);

  const player = summaryRes.response?.players?.[0];
  if (!player) {
    throw new UserFacingError(
      'لا يوجد حساب Steam بهذا الرقم.',
      'There is no Steam account with this ID.'
    );
  }

  if (!profileHtml) {
    unavailable.push(
      'bioSummary',
      'themeColor',
      'featuredBadge',
      'showcases',
      'sidebarCounts',
      'topBadges',
      'topGroups'
    );
  }
  const parsedHtml = parseSteamProfileHtml(profileHtml);
  const privacyState: SteamPrivacyState =
    player.communityvisibilitystate !== undefined && player.communityvisibilitystate < 3
      ? 'private_or_friends_only'
      : parsedHtml.privacyState;

  const allFriendIds = (friendsRawRes.friendslist?.friends ?? []).map((f) => f.steamid);
  let apiTopFriends: SteamTopFriend[] = [];
  if (allFriendIds.length > 0) {
    try {
      const topIds = allFriendIds.slice(0, 6).join(',');
      const fSum = await fetchJsonWithTimeout<{
        response?: {
          players?: Array<{
            steamid: string;
            personaname: string;
            avatarfull: string;
            personastate?: number;
            gameextrainfo?: string;
          }>;
        };
      }>(
        `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${keyEnc}&steamids=${topIds}`
      );
      apiTopFriends = (fSum.response?.players ?? []).map((fp) => ({
        steamId: fp.steamid,
        name: fp.personaname,
        avatarUrl: fp.avatarfull,
        level: parsedHtml.friendLevelsById[fp.steamid],
        personaState: fp.personastate ?? 0,
        currentGame: fp.gameextrainfo,
      }));
    } catch {
      apiTopFriends = [];
    }
  }

  // Merge HTML top 6 friends (preserves Steam's exact visible order & levels) with API summaries
  const apiFriendById = new Map(apiTopFriends.map((f) => [f.steamId, f]));
  let topFriends: SteamTopFriend[] = parsedHtml.topFriends.map((hf) => {
    const apiMatch = apiFriendById.get(hf.steamId);
    return {
      ...hf,
      name: hf.name || apiMatch?.name || 'Steam Friend',
      avatarUrl: hf.avatarUrl || apiMatch?.avatarUrl || '',
      level: hf.level ?? apiMatch?.level,
      personaState: apiMatch?.personaState ?? hf.personaState,
      currentGame: apiMatch?.currentGame || hf.currentGame,
    };
  });
  if (topFriends.length < 6 && apiTopFriends.length > 0) {
    const seen = new Set(topFriends.map((f) => f.steamId));
    for (const af of apiTopFriends) {
      if (!seen.has(af.steamId)) {
        topFriends.push(af);
        seen.add(af.steamId);
        if (topFriends.length >= 6) break;
      }
    }
  }

  const rawOwned = ownedRes.response?.games ?? [];
  const ownedNameByAppId = new Map<number, string>();
  for (const g of rawOwned) {
    if (g.appid && g.name) ownedNameByAppId.set(g.appid, g.name.trim());
  }

  // Resolve any fallback "App <id>" titles in Showcases (e.g. Review Showcase) via owned library or Steam Store API
  const resolvedShowcases: SteamShowcase[] = await Promise.all(
    parsedHtml.showcases.map(async (sc) => {
      if (!sc.items || sc.items.length === 0) return sc;
      const resolvedItems = await Promise.all(
        sc.items.map(async (item) => {
          if (item.appId && (!item.title || /^App\s+\d+$/i.test(item.title.trim()))) {
            const fromOwned = ownedNameByAppId.get(item.appId);
            if (fromOwned) return { ...item, title: fromOwned };
            const storeInfo = await fetchSteamStoreDetails(item.appId).catch(() => null);
            if (storeInfo?.name) return { ...item, title: storeInfo.name };
          }
          return item;
        })
      );
      return { ...sc, items: resolvedItems };
    })
  );
  const totalMinutesAll = rawOwned.reduce((acc, g) => acc + (g.playtime_forever ?? 0), 0);
  const nowIso = new Date().toISOString();

  const ownedGames: GameItem[] = rawOwned
    .filter(
      (g) =>
        g.appid &&
        g.name &&
        !isNonGameSteamTool(g.appid, g.name, options?.excludeDemos ?? true) &&
        !options?.hiddenAppIds?.has(g.appid)
    )
    .map((g, idx) => ({
      id: `steam-${g.appid}`,
      appId: g.appid,
      title: g.name!.trim(),
      status: 'up_next',
      inSchedule: false,
      order: idx + 1,
      playtimeMinutes: g.playtime_forever ?? 0,
      estimatedHours: 14,
      completionStyle: 'main',
      genres: ['Steam'],
      tags: [],
      coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/library_600x900.jpg`,
      heroUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/library_hero.jpg`,
      isInstalled: false,
      sizeOnDiskBytes: 0,
      whereLeftOff: '',
      source: 'steam_api',
      updatedAt: nowIso,
    }));

  const equipped = (itemsRes.response ?? {}) as {
    profile_background?: { image_large?: string; movie_webm?: string; movie_mp4?: string };
    mini_profile_background?: { image_large?: string };
    avatar_frame?: { image_large?: string };
    animated_avatar?: { image_large?: string };
  };

  const memberSinceYear = player.timecreated
    ? new Date(player.timecreated * 1000).getUTCFullYear()
    : undefined;
  const yearsOfService = memberSinceYear
    ? Math.max(0, new Date().getUTCFullYear() - memberSinceYear)
    : undefined;

  const recentGames: SteamRecentGame[] = (recentRes.response?.games ?? [])
    .filter((g) => !isNonGameSteamTool(g.appid, g.name, false))
    .slice(0, 6)
    .map((g) => {
      const extra = parsedHtml.recentExtrasByAppId[g.appid];
      return {
        appId: g.appid,
        name: g.name,
        playtime2WeeksMinutes: g.playtime_2weeks ?? 0,
        playtimeForeverMinutes: g.playtime_forever ?? 0,
        lastPlayedLabel: extra?.lastPlayedLabel,
        achievementsUnlocked: extra?.achievementsUnlocked,
        achievementsTotal: extra?.achievementsTotal,
        achievementIcons: extra?.achievementIcons,
      };
    });

  const computed2Weeks =
    parsedHtml.recent2WeeksHours ??
    Number(
      (
        recentGames.reduce((sum, rg) => sum + rg.playtime2WeeksMinutes, 0) / 60
      ).toFixed(1)
    );

  const apiOwnedCount = ownedRes.response?.game_count ?? rawOwned.length;
  const finalOwnedCount = apiOwnedCount || parsedHtml.sidebarCounts.games || 0;
  const finalBadgesCount = Array.isArray(badgesRes.response?.badges) && badgesRes.response!.badges.length > 0
    ? badgesRes.response!.badges.length
    : parsedHtml.sidebarCounts.badges ?? 0;
  const finalFriendsCount = Math.max(
    allFriendIds.length,
    parsedHtml.sidebarCounts.friends ?? 0,
    topFriends.length
  );

  return {
    steamId: validId,
    personaName: player.personaname,
    realName: player.realname || parsedHtml.realName,
    avatarUrl:
      toSteamCommunityAssetUrl(equipped.animated_avatar?.image_large) ?? player.avatarfull,
    profileUrl: player.profileurl,
    countryCode: player.loccountrycode,
    memberSinceYear,
    yearsOfService,
    personaState: player.personastate,
    currentGame: player.gameextrainfo,
    steamLevel: levelRes.response?.player_level ?? 0,
    badgesCount: finalBadgesCount,
    steamXp: badgesRes.response?.player_xp ?? 0,
    bioSummary: parsedHtml.bioSummary,
    themeColor: parsedHtml.themeColor,
    miniProfileBgUrl: toSteamCommunityAssetUrl(equipped.mini_profile_background?.image_large),
    backgroundUrl:
      toSteamCommunityAssetUrl(equipped.profile_background?.image_large) ??
      parsedHtml.backgroundUrl,
    backgroundVideoUrl:
      toSteamCommunityAssetUrl(equipped.profile_background?.movie_webm) ??
      toSteamCommunityAssetUrl(equipped.profile_background?.movie_mp4) ??
      parsedHtml.backgroundVideoUrl,
    avatarFrameUrl:
      toSteamCommunityAssetUrl(equipped.avatar_frame?.image_large) ??
      parsedHtml.avatarFrameUrl,
    featuredBadge: parsedHtml.featuredBadge,
    showcases: resolvedShowcases,
    recent2WeeksHours: computed2Weeks,
    sidebarCounts: {
      badges: finalBadgesCount,
      games: finalOwnedCount,
      screenshots: parsedHtml.sidebarCounts.screenshots,
      workshopItems: parsedHtml.sidebarCounts.workshopItems,
      reviews: parsedHtml.sidebarCounts.reviews,
      artwork: parsedHtml.sidebarCounts.artwork,
      groups: parsedHtml.sidebarCounts.groups,
      friends: finalFriendsCount,
    },
    topBadges: parsedHtml.topBadges,
    topGroups: parsedHtml.topGroups,
    privacyState,
    ownedGamesCount: finalOwnedCount,
    totalHours: Math.round(totalMinutesAll / 60),
    friendsCount: finalFriendsCount,
    topFriends,
    recentGames,
    ownedGames,
    unavailable,
  };
}
