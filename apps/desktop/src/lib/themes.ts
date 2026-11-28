import type { ThemeId } from '@khatma/shared';

export interface QuestaThemeDef {
  id: ThemeId;
  nameAr: string;
  nameEn: string;
  isLight: boolean;
  bg: string;
  surface: string;
  card: string;
  accent: string;
  accentSoft: string;
  accentFg: string;
  titleBarColor: string;
  titleBarSymbolColor: string;
}

export const QUESTA_THEMES: QuestaThemeDef[] = [
  {
    id: 'obsidian-gold',
    nameAr: 'أوبسيديان ذهبي',
    nameEn: 'Obsidian Gold',
    isLight: false,
    bg: '#090A0E',
    surface: '#11131A',
    card: '#181B24',
    accent: '#E5A93C',
    accentSoft: 'rgba(229, 169, 60, 0.14)',
    accentFg: '#090A0E',
    titleBarColor: '#090A0E',
    titleBarSymbolColor: '#D4D8E4',
  },
  {
    id: 'steam-midnight',
    nameAr: 'ستيم منتصف الليل',
    nameEn: 'Steam Midnight',
    isLight: false,
    bg: '#0B0F17',
    surface: '#121824',
    card: '#1A2232',
    accent: '#38BDF8',
    accentSoft: 'rgba(56, 189, 248, 0.15)',
    accentFg: '#071019',
    titleBarColor: '#0B0F17',
    titleBarSymbolColor: '#CBD5E1',
  },
  {
    id: 'nordic-slate',
    nameAr: 'سليت نورديك',
    nameEn: 'Nordic Slate',
    isLight: false,
    bg: '#0E1116',
    surface: '#151A22',
    card: '#1D2430',
    accent: '#7DD3FC',
    accentSoft: 'rgba(125, 211, 252, 0.14)',
    accentFg: '#0B1219',
    titleBarColor: '#0E1116',
    titleBarSymbolColor: '#D8DEE9',
  },
  {
    id: 'crimson-forge',
    nameAr: 'جمر قرمزي',
    nameEn: 'Crimson Forge',
    isLight: false,
    bg: '#0C090B',
    surface: '#161114',
    card: '#20181D',
    accent: '#F43F5E',
    accentSoft: 'rgba(244, 63, 94, 0.16)',
    accentFg: '#FFF1F2',
    titleBarColor: '#0C090B',
    titleBarSymbolColor: '#E5D3D8',
  },
  {
    id: 'paper-light',
    nameAr: 'ورقي فاتح',
    nameEn: 'Paper Light',
    isLight: true,
    bg: '#F4F5F8',
    surface: '#FFFFFF',
    card: '#ECEFF5',
    accent: '#0F766E',
    accentSoft: 'rgba(15, 118, 110, 0.12)',
    accentFg: '#FFFFFF',
    titleBarColor: '#F4F5F8',
    titleBarSymbolColor: '#1E293B',
  },
];

export function getThemeDef(id?: ThemeId): QuestaThemeDef {
  return QUESTA_THEMES.find((t) => t.id === id) ?? QUESTA_THEMES[0];
}

export function applyThemeToDocument(themeId?: ThemeId, customAccent?: string): QuestaThemeDef {
  const def = getThemeDef(themeId);
  const root = document.documentElement;
  root.setAttribute('data-theme', def.id);
  const accent = customAccent && !def.isLight ? customAccent : def.accent;
  root.style.setProperty('--khatma-accent', accent);
  root.style.setProperty('--khatma-accent-soft', def.accentSoft);
  root.style.setProperty('--khatma-accent-fg', def.accentFg);
  root.style.setProperty('--khatma-bg', def.bg);
  root.style.setProperty('--khatma-surface', def.surface);
  root.style.setProperty('--khatma-card', def.card);
  return def;
}
