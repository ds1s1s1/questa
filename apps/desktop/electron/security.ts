import path from 'node:path';
import { UserFacingError } from './errors.js';

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'www.backloggd.com',
  'backloggd.com',
  'store.steampowered.com',
  'steamcommunity.com',
]);

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export function validateExternalUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new Error('Invalid URL type');
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > 512) {
    throw new Error('URL length out of range');
  }

  // Allow safe Steam launcher protocol ONLY for numeric AppIDs
  if (/^steam:\/\/run\/\d{1,10}$/.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Malformed external URL');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Blocked non-HTTPS external protocol: ${parsed.protocol}`);
  }

  if (!ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Blocked external host: ${parsed.hostname}`);
  }

  return parsed.toString();
}

/** Any other https link. The caller must show it to the player and ask before opening it. */
export function validateHttpsLink(rawUrl: string): string {
  const parsed = URL.canParse(String(rawUrl)) ? new URL(rawUrl) : null;
  if (parsed?.protocol !== 'https:' || parsed.username || parsed.password || parsed.href.length > 512) {
    throw new UserFacingError('يفتح كويستا روابط https فقط.', 'Questa only opens https links.');
  }
  return parsed.href;
}

export function validateSteamId(steamId: string): string {
  const clean = (steamId || '').trim();
  if (!/^\d{17}$/.test(clean)) {
    throw new UserFacingError(
      'أدخل SteamID64 المكوّن من 17 رقمًا في الإعدادات.',
      'SteamID64 must be exactly 17 digits. Add it in Settings.'
    );
  }
  return clean;
}

export function validateUsername(username: string): string {
  const clean = (username || '').trim();
  if (!/^[a-zA-Z0-9_.-]{1,32}$/.test(clean)) {
    throw new UserFacingError(
      'اسم المستخدم من 1 إلى 32 حرفًا إنجليزيًا أو رقمًا، ويقبل . و_ و-.',
      'Username must be 1-32 alphanumeric, _, ., or - characters'
    );
  }
  return clean;
}

export function validateSafeImagePath(
  targetPath: string,
  allowedRoots: string[]
): string {
  if (typeof targetPath !== 'string' || targetPath.length === 0 || targetPath.length > 512) {
    throw new Error('Invalid image path');
  }
  if (targetPath.includes('\0')) {
    throw new Error('Null byte in image path');
  }

  const resolvedTarget = path.resolve(targetPath);
  const ext = path.extname(resolvedTarget).toLowerCase();
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported image extension: ${ext}`);
  }

  const normalizedTarget = resolvedTarget.toLowerCase();
  const isInsideAllowedRoot = allowedRoots.some((root) => {
    const resolvedRoot = path.resolve(root).toLowerCase();
    const prefix = resolvedRoot.endsWith(path.sep)
      ? resolvedRoot
      : resolvedRoot + path.sep;
    return normalizedTarget.startsWith(prefix);
  });

  if (!isInsideAllowedRoot) {
    throw new Error('Image path escapes allowed screenshot directories');
  }

  return resolvedTarget;
}

export function resolveDistAssetPath(requestUrl: string, distRoot: string): string {
  if (typeof requestUrl !== 'string' || requestUrl.includes('\0')) {
    throw new Error('Invalid app asset request URL');
  }

  let decodedRaw = '';
  try {
    decodedRaw = decodeURIComponent(requestUrl);
  } catch {
    throw new Error('Malformed percent-encoding in app asset URL');
  }
  if (decodedRaw.includes('..') || decodedRaw.includes('\\')) {
    throw new Error('Path traversal in app asset request');
  }

  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    throw new Error('Malformed app asset URL');
  }

  if (parsed.protocol !== 'questa-app:' || parsed.hostname !== 'app') {
    throw new Error('Unsupported app asset origin');
  }

  let relPath = decodeURIComponent(parsed.pathname || '/');
  if (relPath === '/' || relPath === '') {
    relPath = 'index.html';
  } else {
    relPath = relPath.replace(/^\/+/, '');
  }

  if (relPath.includes('\0') || relPath.split('/').some((seg) => seg === '..')) {
    throw new Error('Path traversal in app asset request');
  }

  const resolvedRoot = path.resolve(distRoot);
  const resolvedTarget = path.resolve(resolvedRoot, relPath);
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;

  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(prefix)) {
    throw new Error('Resolved app asset escapes dist directory');
  }

  return resolvedTarget;
}
