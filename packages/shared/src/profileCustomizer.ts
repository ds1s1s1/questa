import type {
  ProfileCustomizationConfig,
  ProfileModuleConfig,
  ProfileModuleType,
  ProfilePresetId,
  ProfileSidebarVisibility,
} from './types.js';

export const DEFAULT_SIDEBAR_VISIBILITY: ProfileSidebarVisibility = {
  status: true,
  badges: true,
  games: true,
  screenshots: true,
  workshopItems: true,
  reviews: true,
  artwork: true,
  groups: true,
  friends: true,
};

export const DEFAULT_PROFILE_MODULES: ProfileModuleConfig[] = [
  {
    id: 'mod-steam-artwork',
    type: 'steam_artwork',
    enabled: true,
    hideHeader: false,
    exactSteamSplit: true,
  },
  { id: 'mod-steam-review', type: 'steam_review', enabled: true },
  { id: 'mod-steam-favorite', type: 'steam_favorite_game', enabled: true },
  { id: 'mod-steam-collector', type: 'steam_game_collector', enabled: true },
  { id: 'mod-steam-achievements', type: 'steam_achievements', enabled: true },
  { id: 'mod-steam-completionist', type: 'steam_completionist', enabled: true },
  { id: 'mod-steam-other', type: 'steam_other_showcases', enabled: true },
  { id: 'mod-steam-recent', type: 'steam_recent_activity', enabled: true },
  { id: 'mod-questa-now', type: 'questa_now_playing', enabled: false },
  { id: 'mod-questa-schedule', type: 'questa_schedule_preview', enabled: false },
  { id: 'mod-questa-hall', type: 'questa_hall_of_fame', enabled: false },
  { id: 'mod-questa-heatmap', type: 'questa_heatmap', enabled: false },
  { id: 'mod-questa-favorites', type: 'questa_favorites_grid', enabled: false },
];

export const DEFAULT_PROFILE_CUSTOMIZATION: ProfileCustomizationConfig = {
  preset: 'steam-transparent',
  backgroundSource: 'steam',
  backgroundColor: '#090b10',
  backgroundFit: 'steam-native',
  backgroundOffsetY: 0,
  backgroundBlur: 0,
  backgroundDim: 14,
  headerOpacity: 0,
  showcaseOpacity: 20,
  sidebarOpacity: 48,
  glassBlur: 10,
  borderOpacity: 7,
  cardRadius: 8,
  accentColor: '#e5a93c',
  panelTintColor: '#080a0e',
  textColor: '#f1f5f9',
  avatarSource: 'steam',
  avatarFrameMode: 'steam',
  avatarShape: 'square',
  avatarSize: 164,
  displayNameOverride: '',
  customBio: '',
  customStatus: '',
  showLevelRing: true,
  showFeaturedBadge: true,
  direction: 'ltr',
  containerWidth: 'steam-936',
  sidebarPosition: 'right',
  toolbarMode: 'visible',
  modules: DEFAULT_PROFILE_MODULES,
  sidebarItems: { ...DEFAULT_SIDEBAR_VISIBILITY },
  customCss: '',
};

export interface ProfilePresetDefinition {
  id: ProfilePresetId;
  labelAr: string;
  labelEn: string;
  patch: Partial<ProfileCustomizationConfig>;
}

export const PROFILE_STYLE_PRESETS: ProfilePresetDefinition[] = [
  {
    id: 'steam-transparent',
    labelAr: 'شفاف مثل ستيم',
    labelEn: 'Steam Transparent',
    patch: {
      preset: 'steam-transparent',
      backgroundFit: 'steam-native',
      backgroundBlur: 0,
      backgroundDim: 14,
      headerOpacity: 0,
      showcaseOpacity: 20,
      sidebarOpacity: 48,
      glassBlur: 10,
      borderOpacity: 7,
      cardRadius: 8,
      panelTintColor: '#080a0e',
      accentColor: '#e5a93c',
      textColor: '#f1f5f9',
    },
  },
  {
    id: 'steam-smoked',
    labelAr: 'زجاج ستيم المدخّن',
    labelEn: 'Steam Smoked Glass',
    patch: {
      preset: 'steam-smoked',
      backgroundFit: 'cover',
      backgroundBlur: 2,
      backgroundDim: 28,
      headerOpacity: 42,
      showcaseOpacity: 48,
      sidebarOpacity: 58,
      glassBlur: 14,
      borderOpacity: 11,
      cardRadius: 12,
      panelTintColor: '#0b0e16',
      accentColor: '#66c0f4',
      textColor: '#f8fafc',
    },
  },
  {
    id: 'obsidian-gold',
    labelAr: 'أوبسيديان ذهبي',
    labelEn: 'Obsidian Gold',
    patch: {
      preset: 'obsidian-gold',
      backgroundFit: 'cover',
      backgroundBlur: 4,
      backgroundDim: 42,
      headerOpacity: 62,
      showcaseOpacity: 64,
      sidebarOpacity: 72,
      glassBlur: 16,
      borderOpacity: 14,
      cardRadius: 16,
      panelTintColor: '#0d0e12',
      accentColor: '#e5a93c',
      textColor: '#f8fafc',
    },
  },
  {
    id: 'ultra-minimal',
    labelAr: 'صفاء فائق',
    labelEn: 'Ultra Minimal Clear',
    patch: {
      preset: 'ultra-minimal',
      backgroundFit: 'steam-native',
      backgroundBlur: 0,
      backgroundDim: 6,
      headerOpacity: 0,
      showcaseOpacity: 0,
      sidebarOpacity: 28,
      glassBlur: 6,
      borderOpacity: 5,
      cardRadius: 4,
      panelTintColor: '#06070a',
      accentColor: '#ffffff',
      textColor: '#ffffff',
    },
  },
  {
    id: 'neon-slate',
    labelAr: 'سليت نيون',
    labelEn: 'Neon Slate',
    patch: {
      preset: 'neon-slate',
      backgroundFit: 'cover',
      backgroundBlur: 6,
      backgroundDim: 38,
      headerOpacity: 46,
      showcaseOpacity: 52,
      sidebarOpacity: 60,
      glassBlur: 18,
      borderOpacity: 16,
      cardRadius: 18,
      panelTintColor: '#0c111d',
      accentColor: '#38bdf8',
      textColor: '#f1f5f9',
    },
  },
];

const VALID_PRESETS = new Set<ProfilePresetId>([
  'steam-transparent',
  'steam-smoked',
  'obsidian-gold',
  'ultra-minimal',
  'neon-slate',
]);

const VALID_MODULE_TYPES = new Set<ProfileModuleType>([
  'steam_artwork',
  'steam_review',
  'steam_favorite_game',
  'steam_achievements',
  'steam_completionist',
  'steam_game_collector',
  'steam_other_showcases',
  'steam_recent_activity',
  'questa_now_playing',
  'questa_schedule_preview',
  'questa_hall_of_fame',
  'questa_heatmap',
  'questa_favorites_grid',
  'questa_custom_text',
  'questa_custom_banner',
  'questa_social_links',
]);

function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function safeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function safeMediaUrl(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const s = val.trim();
  if (!s || s.length > 500_000) return undefined;
  if (
    s.startsWith('https://') ||
    s.startsWith('questa-media://') ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s)
  ) {
    return s;
  }
  return undefined;
}

export function hexToRgba(hex: string, opacityPercent: number): string {
  const clean = safeHex(hex, '#080a0e').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const a = Math.max(0, Math.min(1, opacityPercent / 100));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

/**
 * Strictly sanitizes user-written Custom CSS and scopes every selector inside `.questa-profile-root`.
 * Blocks @import, @charset, external url(...), javascript:, expression(), and HTML/script tags.
 */
/** Functions that only compute colors, sizes and shapes. Anything else could load a remote file. */
const SAFE_CSS_FUNCTIONS =
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|var|calc|min|max|clamp|(?:repeating-)?(?:linear|radial|conic)-gradient|translate(?:x|y|z|3d)?|scale(?:x|y|z|3d)?|rotate(?:x|y|z|3d)?|skew(?:x|y)?|matrix(?:3d)?|perspective|blur|brightness|contrast|drop-shadow|grayscale|hue-rotate|invert|opacity|saturate|sepia|cubic-bezier|steps|inset|circle|ellipse|polygon)$/;

export function sanitizeScopedProfileCss(rawCss: string): string {
  if (typeof rawCss !== 'string' || !rawCss.trim()) return '';
  const trimmed = rawCss.slice(0, 12000);

  // Strip comments and any dangerous HTML/at-rule/script constructs
  const cleaned = trimmed
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?style[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/@(?:import|charset|namespace|font-face|keyframes)[^;{}]*(?:;|\{[\s\S]*?\})/gi, '')
    .replace(/url\s*\([^)]*\)/gi, 'none')
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/(?:javascript|vbscript|data)\s*:/gi, '')
    .replace(/-moz-binding\s*:[^;]+;?/gi, '')
    .replace(/behavior\s*:[^;]+;?/gi, '');

  const scopedRules: string[] = [];
  const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;

  while ((match = ruleRe.exec(cleaned)) !== null && scopedRules.length < 80) {
    const rawSelectors = match[1]
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length < 140 && !/[<>\\();]/.test(s));

    const safeDeclarations = match[2]
      .split(';')
      .map((decl) => decl.trim())
      .filter((decl) => {
        if (!decl || !decl.includes(':')) return false;
        const [prop, ...rest] = decl.split(':');
        const p = prop.trim().toLowerCase();
        const v = rest.join(':').trim().toLowerCase();
        if (!/^[a-z-]{1,40}$/.test(p)) return false;
        // An escape such as \75rl( would hide a function name from the check below
        if (decl.includes('\\') || (p === 'position' && v.includes('fixed'))) return false;
        for (const [, name] of v.matchAll(/([a-z0-9_-]*)\s*\(/g)) {
          if (name && !SAFE_CSS_FUNCTIONS.test(name)) return false;
        }
        return v.length > 0 && v.length < 180;
      });

    // "root ~ x" and "root + x" would select elements outside the profile
    const prefixed = rawSelectors
      .map((sel) => (sel.startsWith('.questa-profile-root') ? sel : `.questa-profile-root ${sel}`))
      .filter((sel) => !/^\.questa-profile-root[^\s>+~]*\s*[+~]/.test(sel));
    if (prefixed.length === 0 || safeDeclarations.length === 0) continue;
    scopedRules.push(`${prefixed.join(', ')} { ${safeDeclarations.join('; ')}; }`);
  }

  return scopedRules.join('\n');
}

export function mergeProfileCustomization(
  raw?: Partial<ProfileCustomizationConfig> | null
): ProfileCustomizationConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_PROFILE_CUSTOMIZATION;

  const rawModules = Array.isArray(src.modules) ? src.modules : d.modules;
  const sanitizedModules: ProfileModuleConfig[] = [];
  const seenIds = new Set<string>();
  for (const m of rawModules) {
    if (!m || typeof m !== 'object' || !VALID_MODULE_TYPES.has(m.type)) continue;
    const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim().slice(0, 64) : `mod-${m.type}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    sanitizedModules.push({
      id,
      type: m.type,
      enabled: Boolean(m.enabled),
      title: typeof m.title === 'string' ? m.title.slice(0, 80) : undefined,
      hideHeader: Boolean(m.hideHeader),
      exactSteamSplit: m.exactSteamSplit ?? (m.type === 'steam_artwork' ? true : undefined),
      customText: typeof m.customText === 'string' ? m.customText.slice(0, 1200) : undefined,
      customBannerUrl: safeMediaUrl(m.customBannerUrl),
      links: Array.isArray(m.links)
        ? m.links
            .filter(
              (l) =>
                l &&
                typeof l.label === 'string' &&
                typeof l.url === 'string' &&
                /^https:\/\//i.test(l.url.trim())
            )
            .slice(0, 8)
            .map((l) => ({ label: l.label.trim().slice(0, 40), url: l.url.trim().slice(0, 240) }))
        : undefined,
    });
  }

  const finalModules = sanitizedModules.length > 0 ? sanitizedModules : DEFAULT_PROFILE_MODULES;

  const rawSb: Partial<ProfileSidebarVisibility> =
    src.sidebarItems && typeof src.sidebarItems === 'object' ? src.sidebarItems : {};
  const sidebarItems: ProfileSidebarVisibility = {
    status: rawSb.status ?? true,
    badges: rawSb.badges ?? true,
    games: rawSb.games ?? true,
    screenshots: rawSb.screenshots ?? true,
    workshopItems: rawSb.workshopItems ?? true,
    reviews: rawSb.reviews ?? true,
    artwork: rawSb.artwork ?? true,
    groups: rawSb.groups ?? true,
    friends: rawSb.friends ?? true,
  };

  return {
    preset: VALID_PRESETS.has(src.preset as ProfilePresetId) ? (src.preset as ProfilePresetId) : d.preset,
    backgroundSource:
      src.backgroundSource === 'custom' || src.backgroundSource === 'color' ? src.backgroundSource : 'steam',
    customBackgroundUrl: safeMediaUrl(src.customBackgroundUrl),
    customBackgroundType: src.customBackgroundType === 'video' ? 'video' : 'image',
    backgroundColor: safeHex(src.backgroundColor, d.backgroundColor),
    backgroundFit:
      src.backgroundFit === 'cover' || src.backgroundFit === 'contain' ? src.backgroundFit : 'steam-native',
    backgroundOffsetY: clamp(src.backgroundOffsetY, -150, 150, d.backgroundOffsetY),
    backgroundBlur: clamp(src.backgroundBlur, 0, 24, d.backgroundBlur),
    backgroundDim: clamp(src.backgroundDim, 0, 85, d.backgroundDim),
    headerOpacity: clamp(src.headerOpacity, 0, 100, d.headerOpacity),
    showcaseOpacity: clamp(src.showcaseOpacity, 0, 100, d.showcaseOpacity),
    sidebarOpacity: clamp(src.sidebarOpacity, 0, 100, d.sidebarOpacity),
    glassBlur: clamp(src.glassBlur, 0, 24, d.glassBlur),
    borderOpacity: clamp(src.borderOpacity, 0, 100, d.borderOpacity),
    cardRadius: clamp(src.cardRadius, 0, 24, d.cardRadius),
    accentColor: safeHex(src.accentColor, d.accentColor),
    panelTintColor: safeHex(src.panelTintColor, d.panelTintColor),
    textColor: safeHex(src.textColor, d.textColor),
    avatarSource: src.avatarSource === 'custom' ? 'custom' : 'steam',
    customAvatarUrl: safeMediaUrl(src.customAvatarUrl),
    avatarFrameMode:
      src.avatarFrameMode === 'accent' || src.avatarFrameMode === 'none' ? src.avatarFrameMode : 'steam',
    avatarShape:
      src.avatarShape === 'rounded' || src.avatarShape === 'circle' ? src.avatarShape : 'square',
    avatarSize: clamp(src.avatarSize, 112, 184, d.avatarSize),
    displayNameOverride: typeof src.displayNameOverride === 'string' ? src.displayNameOverride.slice(0, 64) : '',
    customBio: typeof src.customBio === 'string' ? src.customBio.slice(0, 400) : '',
    customStatus: typeof src.customStatus === 'string' ? src.customStatus.slice(0, 80) : '',
    showLevelRing: src.showLevelRing ?? true,
    showFeaturedBadge: src.showFeaturedBadge ?? true,
    direction: src.direction === 'rtl' ? 'rtl' : 'ltr',
    containerWidth:
      src.containerWidth === 'wide-1140' || src.containerWidth === 'full' ? src.containerWidth : 'steam-936',
    sidebarPosition:
      src.sidebarPosition === 'left' || src.sidebarPosition === 'hidden' ? src.sidebarPosition : 'right',
    toolbarMode: src.toolbarMode === 'autohide' ? 'autohide' : 'visible',
    modules: finalModules,
    sidebarItems,
    customCss: typeof src.customCss === 'string' ? src.customCss.slice(0, 12000) : '',
  };
}

export function validateProfileThemeImport(rawJson: string): ProfileCustomizationConfig {
  if (typeof rawJson !== 'string' || rawJson.length === 0 || rawJson.length > 200_000) {
    throw new Error('ملف ثيم البروفايل غير صالح أو يتجاوز الحجم المسموح (200 KB)');
  }
  const parsed = JSON.parse(rawJson) as { schemaVersion?: number; customization?: Partial<ProfileCustomizationConfig> };
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('صيغة JSON غير صالحة');
  }
  const payload = parsed.customization && typeof parsed.customization === 'object' ? parsed.customization : (parsed as Partial<ProfileCustomizationConfig>);
  if (
    !payload ||
    typeof payload !== 'object' ||
    (!('preset' in payload) && !('headerOpacity' in payload) && !('modules' in payload))
  ) {
    throw new Error('الملف لا يحتوي على إعدادات بروفايل كويستا صالحة');
  }
  const merged = mergeProfileCustomization(payload);
  return {
    ...merged,
    customCss: sanitizeScopedProfileCss(merged.customCss),
  };
}
