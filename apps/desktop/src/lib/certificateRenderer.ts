import {
  hexToRgba,
  type CertificateAspectRatio,
  type CertificatePreferences,
  type CertificateRatingStyle,
  type CertificateTemplateId,
} from '@khatma/shared';

export interface CertificateRenderContent {
  isWrapped: boolean;
  topLabel: string;
  title: string;
  rating: number;
  hoursPlayed: string;
  completionDate: string;
  customTag: string;
  quote: string;
  playerName: string;
  playerHandle: string;
  achievementsUnlocked?: number;
  achievementsTotal?: number;
  wrappedCompletedCount?: number;
  wrappedXp?: number;
  wrappedRank?: string;
  wrappedStreakDays?: number;
  posterUrl?: string;
  heroUrl?: string;
  screenshotUrl?: string;
  customBgUrl?: string;
  avatarUrl?: string;
}

export const CERTIFICATE_DIMENSIONS: Record<CertificateAspectRatio, { w: number; h: number }> = {
  '16:9': { w: 1600, h: 900 },
  '1:1': { w: 1200, h: 1200 },
  '9:16': { w: 1080, h: 1920 },
};

export interface TemplatePresetMeta {
  id: CertificateTemplateId;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
  accentColor: string;
  textColor: string;
  bgTintColor: string;
  bgBlur: number;
  bgDim: number;
  borderWidth: number;
  cornerRadius: number;
  isLight?: boolean;
}

export const CERTIFICATE_TEMPLATES: TemplatePresetMeta[] = [
  {
    id: 'obsidian-gold',
    labelAr: 'ذهبي فخم',
    labelEn: 'Obsidian Gold',
    descAr: 'أوبسيديان عميق مع إطار ذهبي مزدوج وغلاف بارز',
    descEn: 'Deep black, double gold frame, large cover',
    accentColor: '#e5a93c',
    textColor: '#f8fafc',
    bgTintColor: '#090a0e',
    bgBlur: 12,
    bgDim: 58,
    borderWidth: 2,
    cornerRadius: 20,
  },
  {
    id: 'cinematic',
    labelAr: 'بوستر سينمائي',
    labelEn: 'Cinematic Full-Bleed',
    descAr: 'خلفية فنية كاملة مع تدرج سفلي وتايبوغرافيا مجلات',
    descEn: 'Full artwork with magazine-style type',
    accentColor: '#f59e0b',
    textColor: '#ffffff',
    bgTintColor: '#06070a',
    bgBlur: 2,
    bgDim: 38,
    borderWidth: 0,
    cornerRadius: 16,
  },
  {
    id: 'minimal-editorial',
    labelAr: 'تحريري بسيط',
    labelEn: 'Minimalist Editorial',
    descAr: 'تصميم معرض أنيق بمساحات مريحة وخطوط فاصلة دقيقة',
    descEn: 'Gallery look with open space and thin lines',
    accentColor: '#d97706',
    textColor: '#f3f4f6',
    bgTintColor: '#121318',
    bgBlur: 18,
    bgDim: 76,
    borderWidth: 1,
    cornerRadius: 12,
  },
  {
    id: 'platinum-trophy',
    labelAr: 'بلاتينيوم',
    labelEn: 'Platinum Trophy',
    descAr: 'لمعان فضي ونيلي يبرز تقدم الإنجازات والتختيم الكامل',
    descEn: 'Silver and indigo, made for 100% runs',
    accentColor: '#a5b4fc',
    textColor: '#f8fafc',
    bgTintColor: '#0c1021',
    bgBlur: 10,
    bgDim: 56,
    borderWidth: 2,
    cornerRadius: 24,
  },
  {
    id: 'retro-glass',
    labelAr: 'زجاجي عصري',
    labelEn: 'Retro / Arcade Glass',
    descAr: 'لوح زجاجي مصنفر عائم فوق العمل الفني بلمسة نيون',
    descEn: 'Frosted glass over the artwork with a neon touch',
    accentColor: '#38bdf8',
    textColor: '#f1f5f9',
    bgTintColor: '#0a0f1c',
    bgBlur: 6,
    bgDim: 40,
    borderWidth: 2,
    cornerRadius: 24,
  },
];

export const DEFAULT_CERTIFICATE_PREFS: CertificatePreferences = {
  template: 'obsidian-gold',
  aspect: '16:9',
  language: 'ar',
  bgSource: 'hero',
  bgBlur: 12,
  bgDim: 58,
  borderWidth: 2,
  cornerRadius: 20,
  accentColor: '#e5a93c',
  textColor: '#f8fafc',
  bgTintColor: '#090a0e',
  ratingStyle: 'numeric',
  visibility: {
    poster: true,
    avatar: true,
    rating: true,
    hours: true,
    date: true,
    achievements: true,
    tag: true,
    quote: true,
    frame: true,
    brandMark: true,
  },
};

export function toCanvasSafeUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return undefined;
  const clean = rawUrl.trim();
  if (clean.startsWith('data:') || clean.startsWith('questa-media://')) return clean;
  if (typeof window !== 'undefined' && Boolean(window.khatma) && clean.startsWith('https://')) {
    return `questa-media://cache?url=${encodeURIComponent(clean)}`;
  }
  return clean;
}

const imageCacheMap = new Map<string, HTMLImageElement | null>();

/** Frees the artwork when the studio closes; images that failed get a new chance next time. */
export function clearCanvasImages(): void {
  imageCacheMap.clear();
}

export async function loadCanvasImage(rawUrl?: string): Promise<HTMLImageElement | null> {
  const url = toCanvasSafeUrl(rawUrl);
  if (!url) return null;
  if (imageCacheMap.has(url)) return imageCacheMap.get(url) ?? null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => {
      imageCacheMap.set(url, null);
      resolve(null);
    }, 5000);
    img.onload = () => {
      clearTimeout(timer);
      imageCacheMap.set(url, img);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      imageCacheMap.set(url, null);
      resolve(null);
    };
    img.src = url;
  });
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  radius = 0
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(dw / iw, dh / ih);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;

  ctx.save();
  if (radius > 0) {
    roundRectPath(ctx, dx, dy, dw, dh, radius);
    ctx.clip();
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  ctx.restore();
}

/**
 * Pure geometric Questa open Q monogram drawn natively on canvas (zero crosses/swords/wings/shields).
 */
function drawQuestaMonogram(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  accent: string
): void {
  ctx.save();
  roundRectPath(ctx, x, y, size, size, size * 0.24);
  ctx.fillStyle = '#0d0e12';
  ctx.fill();
  ctx.strokeStyle = hexToRgba(accent, 45);
  ctx.lineWidth = Math.max(1.2, size * 0.035);
  ctx.stroke();

  const cx = x + size * 0.48;
  const cy = y + size * 0.48;
  const r = size * 0.27;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.26, Math.PI * 2.02, false);
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2.2, size * 0.11);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Clean detached gold tail dot at bottom-right (zero intersecting lines)
  ctx.beginPath();
  ctx.arc(x + size * 0.75, y + size * 0.75, size * 0.068, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();
}

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = (text || '').trim().replace(/\s+/g, ' ');
  if (!clean || maxWidth <= 20) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -1)}…` : last;
        return lines;
      }
      current = word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function formatCertificateRating(rating: number, style: CertificateRatingStyle): string {
  const clamped = Math.max(0, Math.min(10, Number(rating) || 0));
  if (style === 'stars') {
    const filled = Math.round(clamped / 2);
    return `${'★'.repeat(filled)}${'☆'.repeat(Math.max(0, 5 - filled))}`;
  }
  if (style === 'tier') {
    if (clamped >= 9.5) return 'S+ TIER';
    if (clamped >= 8.5) return 'S TIER';
    if (clamped >= 7.5) return 'A TIER';
    if (clamped >= 6) return 'B TIER';
    return 'C TIER';
  }
  const formatted = Number.isInteger(clamped) ? String(clamped) : clamped.toFixed(1);
  return `${formatted}/10`;
}

const canvasRenderSeq = new WeakMap<HTMLCanvasElement, number>();

export async function renderCompletionCertificate(
  canvas: HTMLCanvasElement,
  prefs: CertificatePreferences,
  content: CertificateRenderContent
): Promise<void> {
  const token = (canvasRenderSeq.get(canvas) ?? 0) + 1;
  canvasRenderSeq.set(canvas, token);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  // Resolve and load images concurrently BEFORE mutating canvas size or transform
  const chosenBgUrl =
    prefs.bgSource === 'solid'
      ? undefined
      : prefs.bgSource === 'custom'
        ? content.customBgUrl
        : prefs.bgSource === 'screenshot'
          ? content.screenshotUrl || content.heroUrl
          : prefs.bgSource === 'cover'
            ? content.posterUrl
            : content.heroUrl || content.posterUrl;

  const [bgImg, posterImg, avatarImg] = await Promise.all([
    loadCanvasImage(chosenBgUrl),
    prefs.visibility.poster && !content.isWrapped ? loadCanvasImage(content.posterUrl) : Promise.resolve(null),
    prefs.visibility.avatar ? loadCanvasImage(content.avatarUrl) : Promise.resolve(null),
  ]);

  // Abort if a newer render superseded this call while images were loading
  if (canvasRenderSeq.get(canvas) !== token) return;

  const { w: W, h: H } = CERTIFICATE_DIMENSIONS[prefs.aspect] ?? CERTIFICATE_DIMENSIONS['16:9'];
  const DPR = 2;
  canvas.width = W * DPR;
  canvas.height = H * DPR;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const isAr = prefs.language === 'ar';
  const fontBody = isAr
    ? '"IBM Plex Sans Arabic", "Plus Jakarta Sans", "Segoe UI", sans-serif'
    : '"Plus Jakarta Sans", "IBM Plex Sans Arabic", "Segoe UI", sans-serif';
  const fontDisplay = isAr
    ? '"IBM Plex Sans Arabic", "Space Grotesk", "Segoe UI", sans-serif'
    : '"Space Grotesk", "Plus Jakarta Sans", "Segoe UI", sans-serif';

  // 1. OUTER CLIP & BASE BACKGROUND
  roundRectPath(ctx, 0, 0, W, H, prefs.cornerRadius);
  ctx.clip();

  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, prefs.bgTintColor);
  baseGrad.addColorStop(1, '#050608');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  if (bgImg) {
    ctx.save();
    if (prefs.bgBlur > 0) {
      ctx.filter = `blur(${prefs.bgBlur}px)`;
    }
    const padBlur = prefs.bgBlur * 2;
    drawCoverImage(ctx, bgImg, -padBlur, -padBlur, W + padBlur * 2, H + padBlur * 2);
    ctx.restore();
  } else {
    // Subtle ambient accent glow when solid/no artwork
    const glow = ctx.createRadialGradient(W * 0.25, H * 0.2, 20, W * 0.25, H * 0.2, Math.max(W, H) * 0.85);
    glow.addColorStop(0, hexToRgba(prefs.accentColor, 26));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  // Background Dim / Scrim tailored per template
  ctx.fillStyle = hexToRgba(prefs.bgTintColor, prefs.bgDim);
  ctx.fillRect(0, 0, W, H);

  if (prefs.template === 'cinematic') {
    const scrim = ctx.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, 'rgba(5, 6, 9, 0.28)');
    scrim.addColorStop(0.45, 'rgba(5, 6, 9, 0.45)');
    scrim.addColorStop(1, 'rgba(5, 6, 9, 0.94)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, H);
  } else if (prefs.template === 'platinum-trophy') {
    const sheen = ctx.createLinearGradient(0, 0, W, H);
    sheen.addColorStop(0, 'rgba(165, 180, 252, 0.16)');
    sheen.addColorStop(0.48, 'rgba(15, 23, 42, 0.15)');
    sheen.addColorStop(1, 'rgba(129, 140, 248, 0.18)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
  } else if (prefs.template === 'obsidian-gold') {
    const vignette = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. TEMPLATE GLASS PANEL & DECORATIVE FRAME
  const outerPad = prefs.aspect === '9:16' ? 44 : 42;
  if (prefs.template === 'retro-glass') {
    ctx.save();
    roundRectPath(ctx, outerPad, outerPad, W - outerPad * 2, H - outerPad * 2, Math.max(16, prefs.cornerRadius));
    ctx.fillStyle = hexToRgba(prefs.bgTintColor, 68);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(prefs.accentColor, 48);
    ctx.lineWidth = Math.max(1.5, prefs.borderWidth);
    ctx.stroke();
    ctx.restore();
  } else if (prefs.visibility.frame && prefs.borderWidth > 0) {
    ctx.save();
    roundRectPath(
      ctx,
      outerPad * 0.6,
      outerPad * 0.6,
      W - outerPad * 1.2,
      H - outerPad * 1.2,
      Math.max(4, prefs.cornerRadius - 4)
    );
    ctx.strokeStyle = hexToRgba(prefs.accentColor, prefs.template === 'minimal-editorial' ? 35 : 65);
    ctx.lineWidth = prefs.borderWidth;
    ctx.stroke();

    if (prefs.template === 'obsidian-gold' || prefs.template === 'platinum-trophy') {
      roundRectPath(
        ctx,
        outerPad * 0.6 + 10,
        outerPad * 0.6 + 10,
        W - outerPad * 1.2 - 20,
        H - outerPad * 1.2 - 20,
        Math.max(2, prefs.cornerRadius - 8)
      );
      ctx.strokeStyle = hexToRgba(prefs.accentColor, 24);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. COMPUTE LAYOUT GEOMETRY (16:9 Landscape | 1:1 Square | 9:16 Story)
  const pad = prefs.aspect === '9:16' ? 74 : 76;
  const isPortraitLayout = prefs.aspect === '9:16';
  const showPosterBox = prefs.visibility.poster && !content.isWrapped && prefs.template !== 'cinematic';

  let posterRect: { x: number; y: number; w: number; h: number } | null = null;
  let textBox: { x: number; y: number; w: number; h: number };

  if (isPortraitLayout) {
    if (showPosterBox) {
      const pw = 420;
      const ph = 630;
      posterRect = { x: (W - pw) / 2, y: pad + 92, w: pw, h: ph };
      textBox = { x: pad, y: posterRect.y + ph + 92, w: W - pad * 2, h: H - (posterRect.y + ph + 210) };
    } else {
      textBox = { x: pad, y: prefs.template === 'cinematic' ? H * 0.42 : pad + 130, w: W - pad * 2, h: H * 0.48 };
    }
  } else {
    if (showPosterBox) {
      const pw = prefs.aspect === '1:1' ? 320 : 340;
      const ph = Math.round(pw * 1.5);
      const py = Math.round((H - ph) / 2) - 18;
      const gap = 58;
      if (isAr) {
        posterRect = { x: W - pad - pw, y: py, w: pw, h: ph };
        textBox = { x: pad, y: py + 12, w: W - pad * 2 - pw - gap, h: ph };
      } else {
        posterRect = { x: pad, y: py, w: pw, h: ph };
        textBox = { x: pad + pw + gap, y: py + 12, w: W - pad * 2 - pw - gap, h: ph };
      }
    } else {
      const topOffset = prefs.template === 'cinematic' ? H * 0.36 : pad + 72;
      textBox = { x: pad, y: topOffset, w: W - pad * 2, h: H - topOffset - pad - 96 };
    }
  }

  // 4. DRAW 2:3 GAME POSTER WITH ELEVATION SHADOW
  if (posterRect) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 20;
    roundRectPath(ctx, posterRect.x, posterRect.y, posterRect.w, posterRect.h, 18);
    ctx.fillStyle = '#141720';
    ctx.fill();
    ctx.restore();

    if (posterImg) {
      drawCoverImage(ctx, posterImg, posterRect.x, posterRect.y, posterRect.w, posterRect.h, 18);
    } else {
      ctx.save();
      roundRectPath(ctx, posterRect.x, posterRect.y, posterRect.w, posterRect.h, 18);
      const fg = ctx.createLinearGradient(posterRect.x, posterRect.y, posterRect.x + posterRect.w, posterRect.y + posterRect.h);
      fg.addColorStop(0, '#1e2230');
      fg.addColorStop(1, '#0d0f16');
      ctx.fillStyle = fg;
      ctx.fill();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = hexToRgba(prefs.accentColor, 40);
      ctx.font = `900 72px ${fontDisplay}`;
      ctx.fillText(content.title.slice(0, 2).toUpperCase(), posterRect.x + posterRect.w / 2, posterRect.y + posterRect.h / 2);
      ctx.restore();
    }

    ctx.save();
    roundRectPath(ctx, posterRect.x, posterRect.y, posterRect.w, posterRect.h, 18);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // 5. EXPLICIT DIRECTION & ANCHOR SETUP (Fixes the RTL off-screen canvas bug permanently!)
  const alignCenter = isPortraitLayout;
  const anchorX = alignCenter ? W / 2 : isAr ? textBox.x + textBox.w : textBox.x;
  const textAlign: CanvasTextAlign = alignCenter ? 'center' : isAr ? 'right' : 'left';

  const setTextCtx = (font: string, color: string, customAlign?: CanvasTextAlign) => {
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = customAlign ?? textAlign;
    ctx.textBaseline = 'alphabetic';
    ctx.font = font;
    ctx.fillStyle = color;
  };

  let cursorY = isPortraitLayout && showPosterBox ? textBox.y : textBox.y + 18;

  // TOP HEADER STRIP (Portrait places top label above poster; Landscape places it in text column)
  const topLabelY = isPortraitLayout ? pad + 42 : cursorY;
  const topLabelX = isPortraitLayout ? W / 2 : anchorX;
  const topLabelAlign: CanvasTextAlign = isPortraitLayout ? 'center' : textAlign;

  setTextCtx(`800 20px ${fontDisplay}`, prefs.accentColor, topLabelAlign);
  ctx.fillText(content.topLabel.toUpperCase(), topLabelX, topLabelY, W - pad * 2);

  if (!isPortraitLayout) {
    cursorY += 26;
    // Accent hairline divider under top label
    ctx.save();
    ctx.fillStyle = hexToRgba(prefs.accentColor, 75);
    const barW = 74;
    const barX = isAr ? anchorX - barW : anchorX;
    ctx.fillRect(barX, cursorY - 12, barW, 3);
    ctx.restore();
    cursorY += 42;
  }

  // GAME TITLE (Wrapped up to 2 lines, guaranteed inside textBox.w!)
  const titleFontSize =
    prefs.aspect === '9:16'
      ? 62
      : prefs.aspect === '1:1'
        ? showPosterBox
          ? 50
          : 64
        : showPosterBox
          ? 56
          : 68;
  setTextCtx(`900 ${titleFontSize}px ${fontDisplay}`, prefs.textColor);
  const titleLines = wrapCanvasText(ctx, content.title, textBox.w, 2);
  for (const line of titleLines) {
    ctx.fillText(line, anchorX, cursorY, textBox.w);
    cursorY += titleFontSize * 1.18;
  }

  cursorY += 12;

  // CUSTOM TAG + RATING BADGE ROW
  const pills: Array<{ text: string; bg: string; fg: string; border?: string }> = [];
  if (prefs.visibility.rating && !content.isWrapped) {
    pills.push({
      text: formatCertificateRating(content.rating, prefs.ratingStyle),
      bg: prefs.accentColor,
      fg: '#090a0e',
    });
  }
  if (prefs.visibility.tag && content.customTag.trim()) {
    pills.push({
      text: content.customTag.trim(),
      bg: hexToRgba(prefs.accentColor, 18),
      fg: prefs.accentColor,
      border: hexToRgba(prefs.accentColor, 48),
    });
  }

  if (pills.length > 0) {
    ctx.save();
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.font = `800 22px ${fontBody}`;
    const measured = pills.map((p) => ({
      ...p,
      pw: Math.min(textBox.w, ctx.measureText(p.text).width + 40),
    }));
    const totalW = measured.reduce((s, m) => s + m.pw, 0) + (measured.length - 1) * 14;
    const ph = 46;
    let px = alignCenter ? W / 2 - totalW / 2 : isAr ? anchorX - measured[0].pw : anchorX;

    for (let i = 0; i < measured.length; i++) {
      const m = measured[i];
      if (!alignCenter && isAr && i > 0) {
        px -= m.pw + 14;
      }
      roundRectPath(ctx, px, cursorY, m.pw, ph, 12);
      ctx.fillStyle = m.bg;
      ctx.fill();
      if (m.border) {
        ctx.strokeStyle = m.border;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = m.fg;
      ctx.fillText(m.text, px + m.pw / 2, cursorY + ph / 2 + 1, m.pw - 16);

      if (alignCenter || !isAr) {
        px += m.pw + 14;
      }
    }
    ctx.restore();
    cursorY += ph + 28;
  }

  // STATS ROW (Hours Played | Completion Date | Achievements — or Wrapped stats)
  const statItems: Array<{ label: string; value: string }> = [];
  if (content.isWrapped) {
    statItems.push(
      { label: isAr ? 'ألعاب مختمة' : 'COMPLETED', value: String(content.wrappedCompletedCount ?? 0) },
      { label: isAr ? 'ساعات اللعب' : 'HOURS LOGGED', value: `${content.hoursPlayed}${isAr ? ' س' : 'h'}` },
      { label: isAr ? 'نقاط الخبرة' : 'TOTAL XP', value: `${content.wrappedXp ?? 0} XP` }
    );
    if (content.wrappedRank) {
      statItems.push({ label: isAr ? 'الرتبة' : 'RANK', value: content.wrappedRank });
    }
  } else {
    if (prefs.visibility.hours && content.hoursPlayed.trim()) {
      statItems.push({
        label: isAr ? 'مدة اللعب' : 'PLAYTIME',
        value: isAr ? `${content.hoursPlayed} ساعة` : `${content.hoursPlayed} hrs`,
      });
    }
    if (prefs.visibility.date && content.completionDate.trim()) {
      statItems.push({
        label: isAr ? 'تاريخ التختيم' : 'COMPLETED',
        value: content.completionDate.trim(),
      });
    }
    if (
      prefs.visibility.achievements &&
      typeof content.achievementsTotal === 'number' &&
      content.achievementsTotal > 0
    ) {
      const unlocked = content.achievementsUnlocked ?? 0;
      const pct = Math.round((unlocked / content.achievementsTotal) * 100);
      statItems.push({
        label: isAr ? 'الإنجازات' : 'ACHIEVEMENTS',
        value: `${unlocked}/${content.achievementsTotal} (${pct}%)`,
      });
    }
  }

  if (statItems.length > 0) {
    const cols = Math.min(statItems.length, isPortraitLayout ? 2 : 3);
    const gap = 16;
    const cardW = (textBox.w - gap * (cols - 1)) / cols;
    const cardH = 88;
    const rows = Math.ceil(statItems.length / cols);

    for (let idx = 0; idx < statItems.length; idx++) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const visualCol = isAr && !alignCenter ? cols - 1 - col : col;
      const cx = textBox.x + visualCol * (cardW + gap);
      const cy = cursorY + row * (cardH + gap);

      ctx.save();
      roundRectPath(ctx, cx, cy, cardW, cardH, 14);
      ctx.fillStyle =
        prefs.template === 'minimal-editorial'
          ? 'rgba(255, 255, 255, 0.04)'
          : 'rgba(0, 0, 0, 0.42)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 1;
      ctx.stroke();

      const itemAnchorX = isAr ? cx + cardW - 18 : cx + 18;
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = isAr ? 'right' : 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `700 15px ${fontBody}`;
      ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
      ctx.fillText(statItems[idx].label, itemAnchorX, cy + 31, cardW - 36);

      ctx.font = `800 24px ${fontDisplay}`;
      ctx.fillStyle = prefs.textColor;
      ctx.fillText(statItems[idx].value, itemAnchorX, cy + 66, cardW - 36);
      ctx.restore();
    }

    cursorY += rows * (cardH + gap) + 12;
  }

  // PLATINUM ACHIEVEMENTS PROGRESS BAR (Platinum template highlight)
  if (
    prefs.template === 'platinum-trophy' &&
    prefs.visibility.achievements &&
    !content.isWrapped &&
    typeof content.achievementsTotal === 'number' &&
    content.achievementsTotal > 0
  ) {
    const pct = Math.min(1, (content.achievementsUnlocked ?? 0) / content.achievementsTotal);
    ctx.save();
    roundRectPath(ctx, textBox.x, cursorY, textBox.w, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    roundRectPath(ctx, textBox.x, cursorY, Math.max(10, textBox.w * pct), 10, 5);
    ctx.fillStyle = prefs.accentColor;
    ctx.fill();
    ctx.restore();
    cursorY += 28;
  }

  // PERSONAL QUOTE / REVIEW BLOCK
  if (prefs.visibility.quote && content.quote.trim()) {
    const quoteFont = `italic 500 23px ${fontBody}`;
    setTextCtx(quoteFont, hexToRgba(prefs.textColor, 90));
    const qLines = wrapCanvasText(ctx, `«${content.quote.trim()}»`, textBox.w - 36, isPortraitLayout ? 4 : 3);
    if (qLines.length > 0) {
      const qBoxH = qLines.length * 34 + 30;
      ctx.save();
      roundRectPath(ctx, textBox.x, cursorY, textBox.w, qBoxH, 14);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fill();
      // Left/Right accent quote bar
      ctx.fillStyle = prefs.accentColor;
      const barX = isAr ? textBox.x + textBox.w - 5 : textBox.x;
      ctx.fillRect(barX, cursorY + 10, 5, qBoxH - 20);
      ctx.restore();

      setTextCtx(quoteFont, hexToRgba(prefs.textColor, 92));
      const qAnchorX = alignCenter ? W / 2 : isAr ? textBox.x + textBox.w - 22 : textBox.x + 22;
      let qy = cursorY + 38;
      for (const ql of qLines) {
        ctx.fillText(ql, qAnchorX, qy, textBox.w - 44);
        qy += 34;
      }
      cursorY += qBoxH + 18;
    }
  }

  // 6. FOOTER: PLAYER AVATAR + NAME/HANDLE & QUESTA GEOMETRIC BRAND MARK
  const footerY = H - pad - 56;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, footerY - 18);
  ctx.lineTo(W - pad, footerY - 18);
  ctx.stroke();
  ctx.restore();

  // Player info side
  const avatarSize = 54;
  const playerStartX = isAr ? W - pad : pad;
  let textStartX = playerStartX;

  if (prefs.visibility.avatar) {
    const ax = isAr ? W - pad - avatarSize : pad;
    if (avatarImg) {
      drawCoverImage(ctx, avatarImg, ax, footerY, avatarSize, avatarSize, 14);
    } else {
      ctx.save();
      roundRectPath(ctx, ax, footerY, avatarSize, avatarSize, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fill();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 24px ${fontDisplay}`;
      ctx.fillStyle = prefs.textColor;
      ctx.fillText((content.playerName || 'Q').slice(0, 1).toUpperCase(), ax + avatarSize / 2, footerY + avatarSize / 2 + 1);
      ctx.restore();
    }
    ctx.save();
    roundRectPath(ctx, ax, footerY, avatarSize, avatarSize, 14);
    ctx.strokeStyle = hexToRgba(prefs.accentColor, 65);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    textStartX = isAr ? ax - 16 : ax + avatarSize + 16;
  }

  setTextCtx(`800 22px ${fontBody}`, prefs.textColor, isAr ? 'right' : 'left');
  ctx.fillText(content.playerName || 'Player', textStartX, footerY + 24, W * 0.45);
  if (content.playerHandle.trim()) {
    ctx.direction = 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 16px ${fontBody}`;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.92)';
    ctx.fillText(content.playerHandle.trim(), textStartX, footerY + 48, W * 0.45);
  }

  // Brand mark opposite side
  if (prefs.visibility.brandMark) {
    const markSize = 44;
    const markX = isAr ? pad : W - pad - markSize;
    const markY = footerY + 5;
    drawQuestaMonogram(ctx, markX, markY, markSize, prefs.accentColor);

    const brandTextX = isAr ? markX + markSize + 14 : markX - 14;
    setTextCtx(`900 20px ${fontDisplay}`, prefs.textColor, isAr ? 'left' : 'right');
    ctx.fillText(isAr ? 'كويستا' : 'QUESTA', brandTextX, markY + 21);
    setTextCtx(`600 13px ${fontBody}`, 'rgba(148, 163, 184, 0.85)', isAr ? 'left' : 'right');
    ctx.fillText(isAr ? 'شهادة تختيم موثّقة' : 'COMPLETION CERTIFICATE', brandTextX, markY + 40);
  }

  ctx.restore();
}
