import type { BackloggdImportItem, GameItem, GameStatus } from './types.js';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB cap

export function mapBackloggdStatus(rawStatus: string): GameStatus {
  const s = (rawStatus || '').trim().toLowerCase();
  if (s.includes('play') && !s.includes('played')) return 'playing';
  if (s === 'playing' || s === 'current') return 'playing';
  if (s === 'played' || s === 'completed' || s === 'finished' || s === 'beaten') {
    return 'completed';
  }
  if (s === 'shelved' || s === 'paused' || s === 'on hold' || s === 'on_hold') {
    return 'on_hold';
  }
  if (s === 'abandoned' || s === 'dropped' || s === 'retired') {
    return 'dropped';
  }
  return 'up_next';
}

function normalizeRating(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  // Backloggd uses 0.5..5 stars; normalize <=5 scale to 1..10
  if (n <= 5) return Math.min(10, Math.round(n * 2 * 10) / 10);
  return Math.min(10, Math.round(n * 10) / 10);
}

/**
 * Parses Toolkittd / Backloggd JSON export safely.
 */
export function parseBackloggdJson(raw: string): BackloggdImportItem[] {
  if (!raw || raw.length > MAX_IMPORT_BYTES) {
    throw new Error('Backloggd JSON payload exceeds allowed 2MB size or is empty');
  }
  const parsed: unknown = JSON.parse(raw);
  const rows: unknown[] = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as Record<string, unknown>).games)
      ? ((parsed as Record<string, unknown>).games as unknown[])
      : [];

  const items: BackloggdImportItem[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const obj = row as Record<string, unknown>;
    const title = String(obj.title ?? obj.name ?? obj.game ?? '').trim();
    if (!title) continue;

    const rawStatus = String(
      obj.status ?? obj.list ?? obj.category ?? 'backlog'
    );
    items.push({
      title: title.slice(0, 200),
      status: mapBackloggdStatus(rawStatus),
      rating: normalizeRating(obj.rating ?? obj.score),
      memoryNote: obj.review
        ? String(obj.review).slice(0, 500)
        : obj.notes
          ? String(obj.notes).slice(0, 500)
          : undefined,
      completedAt: obj.completedAt ? String(obj.completedAt).slice(0, 10) : undefined,
    });
  }
  return items;
}

/**
 * RFC-4180 CSV parser supporting quoted fields and commas inside quotes.
 */
export function parseBackloggdCsv(raw: string): BackloggdImportItem[] {
  if (!raw || raw.length > MAX_IMPORT_BYTES) {
    throw new Error('Backloggd CSV payload exceeds allowed 2MB size or is empty');
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.toLowerCase());
  const titleIdx = headers.findIndex((h) => h === 'title' || h === 'name' || h === 'game');
  const statusIdx = headers.findIndex((h) => h === 'status' || h === 'list' || h === 'category');
  const ratingIdx = headers.findIndex((h) => h === 'rating' || h === 'score');
  const notesIdx = headers.findIndex((h) => h === 'review' || h === 'notes' || h === 'note');

  if (titleIdx === -1) return [];

  const items: BackloggdImportItem[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const title = (cols[titleIdx] ?? '').trim();
    if (!title) continue;
    items.push({
      title: title.slice(0, 200),
      status: mapBackloggdStatus(statusIdx >= 0 ? cols[statusIdx] ?? '' : 'backlog'),
      rating: ratingIdx >= 0 ? normalizeRating(cols[ratingIdx]) : undefined,
      memoryNote: notesIdx >= 0 && cols[notesIdx] ? cols[notesIdx].slice(0, 500) : undefined,
    });
  }
  return items;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Safe DOM-free HTML extractor for public `backloggd.com/u/<username>/games` pages.
 */
export function parseBackloggdPublicHtml(
  html: string,
  defaultStatus: GameStatus = 'up_next'
): BackloggdImportItem[] {
  if (!html || html.length > MAX_IMPORT_BYTES) return [];

  const items: BackloggdImportItem[] = [];
  const seen = new Set<string>();

  // Match Backloggd game cards: alt="Game Title" inside game-cover or data-game-name / game-text-centered
  const cardPattern =
    /<div[^>]+class="[^"]*game-cover[^"]*"[^>]*>[\s\S]*?<img[^>]+alt="([^"]{1,200})"[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = cardPattern.exec(html)) !== null) {
    const title = decodeHtmlEntities(match[1]).trim();
    if (title && !seen.has(title.toLowerCase())) {
      seen.add(title.toLowerCase());
      items.push({ title, status: defaultStatus });
    }
  }

  // Fallback pattern: <div class="game-text-centered">Title</div>
  if (items.length === 0) {
    const textPattern = /<div[^>]+class="[^"]*game-text-centered[^"]*"[^>]*>([^<]{1,200})<\/div>/gi;
    while ((match = textPattern.exec(html)) !== null) {
      const title = decodeHtmlEntities(match[1]).trim();
      if (title && !seen.has(title.toLowerCase())) {
        seen.add(title.toLowerCase());
        items.push({ title, status: defaultStatus });
      }
    }
  }

  return items;
}

export function normalizeGameTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[™®©:'’"!?.,\-–—]/g, ' ')
    .replace(
      /\b(goty|game of the year|definitive edition|complete edition|enhanced edition|remastered|hd|director s cut)\b/g,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export interface BackloggdMatchResult {
  matched: Array<{ item: BackloggdImportItem; steamGame: GameItem }>;
  unmatched: BackloggdImportItem[];
}

export function matchBackloggdToSteam(
  imported: BackloggdImportItem[],
  steamGames: GameItem[]
): BackloggdMatchResult {
  const byNormalized = new Map<string, GameItem>();
  for (const g of steamGames) {
    byNormalized.set(normalizeGameTitle(g.title), g);
  }

  const matched: Array<{ item: BackloggdImportItem; steamGame: GameItem }> = [];
  const unmatched: BackloggdImportItem[] = [];

  for (const item of imported) {
    const norm = normalizeGameTitle(item.title);
    const hit = byNormalized.get(norm);
    if (hit) {
      matched.push({ item, steamGame: hit });
    } else {
      unmatched.push(item);
    }
  }

  return { matched, unmatched };
}

export function slugifyBackloggdTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getBackloggdGameUrl(title: string): string {
  return `https://www.backloggd.com/games/${slugifyBackloggdTitle(title)}/`;
}

export function getBackloggdProfileUrl(username: string): string {
  const clean = username.trim().replace(/[^a-zA-Z0-9_.-]/g, '');
  return `https://www.backloggd.com/u/${clean}/`;
}
