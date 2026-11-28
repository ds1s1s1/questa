import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_CACHE_BYTES = 256 * 1024 * 1024; // 256 MiB LRU ceiling
const MAX_SINGLE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB max per image
const FETCH_TIMEOUT_MS = 8000;

const ALLOWED_IMAGE_HOSTS = new Set([
  'shared.fastly.steamstatic.com',
  'shared.akamai.steamstatic.com',
  'cdn.akamai.steamstatic.com',
  'cdn.cloudflare.steamstatic.com',
  'avatars.steamstatic.com',
  'avatars.fastly.steamstatic.com',
  'avatars.akamai.steamstatic.com',
  'community.fastly.steamstatic.com',
  'community.akamai.steamstatic.com',
  'community.cloudflare.steamstatic.com',
  'steamcdn-a.akamaihd.net',
  'cdn2.steamgriddb.com',
]);

interface CacheMeta {
  url: string;
  etag?: string;
  mime: string;
  size: number;
  lastAccessMs: number;
}

export function validateCacheImageUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 1024) {
    throw new Error('Invalid image URL');
  }
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:') {
    throw new Error(`Blocked non-HTTPS image protocol: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
    host.includes(':')
  ) {
    throw new Error(`Blocked private/IP image host: ${host}`);
  }
  if (!ALLOWED_IMAGE_HOSTS.has(host)) {
    throw new Error(`Blocked untrusted image host: ${host}`);
  }
  return parsed.toString();
}

export class DiskImageCache {
  private readonly cacheDir: string;
  private readonly inflight = new Map<string, Promise<{ data: Buffer; mime: string } | null>>();

  constructor(userDataDir: string, private readonly maxBytes: number = MAX_CACHE_BYTES) {
    this.cacheDir = path.join(userDataDir, 'image-cache');
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  private getKey(url: string): string {
    return crypto.createHash('sha256').update(url).digest('hex');
  }

  private getPaths(key: string): { binPath: string; metaPath: string } {
    return {
      binPath: path.join(this.cacheDir, `${key}.img`),
      metaPath: path.join(this.cacheDir, `${key}.json`),
    };
  }

  private readMeta(metaPath: string): CacheMeta | null {
    try {
      if (!fs.existsSync(metaPath)) return null;
      return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as CacheMeta;
    } catch {
      return null;
    }
  }

  private touchMeta(metaPath: string, meta: CacheMeta): void {
    try {
      meta.lastAccessMs = Date.now();
      fs.writeFileSync(metaPath, JSON.stringify(meta), 'utf8');
    } catch {
      // Non-fatal metadata refresh
    }
  }

  async getOrFetch(rawUrl: string): Promise<{ data: Buffer; mime: string } | null> {
    const safeUrl = validateCacheImageUrl(rawUrl);
    const key = this.getKey(safeUrl);
    const { binPath, metaPath } = this.getPaths(key);

    const existingMeta = this.readMeta(metaPath);
    if (existingMeta && fs.existsSync(binPath)) {
      const ageMs = Date.now() - existingMeta.lastAccessMs;
      const data = fs.readFileSync(binPath);
      this.touchMeta(metaPath, existingMeta);
      // Fresh for 24h without network round-trip; revalidate in background if older
      if (ageMs < 24 * 60 * 60 * 1000) {
        return { data, mime: existingMeta.mime };
      }
      void this.fetchAndStore(safeUrl, key, existingMeta.etag);
      return { data, mime: existingMeta.mime };
    }

    const pending = this.inflight.get(key);
    if (pending) return pending;

    const job = this.fetchAndStore(safeUrl, key, existingMeta?.etag).finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, job);
    return job;
  }

  private async fetchAndStore(
    safeUrl: string,
    key: string,
    etag?: string
  ): Promise<{ data: Buffer; mime: string } | null> {
    const { binPath, metaPath } = this.getPaths(key);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const headers: Record<string, string> = {};
      if (etag) headers['If-None-Match'] = etag;
      const res = await fetch(safeUrl, { signal: controller.signal, headers });

      if (res.status === 304 && fs.existsSync(binPath)) {
        const meta = this.readMeta(metaPath);
        if (meta) this.touchMeta(metaPath, meta);
        return { data: fs.readFileSync(binPath), mime: meta?.mime ?? 'image/jpeg' };
      }
      if (!res.ok) return null;

      const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!contentType.startsWith('image/')) return null;

      const arr = await res.arrayBuffer();
      if (arr.byteLength === 0 || arr.byteLength > MAX_SINGLE_IMAGE_BYTES) return null;

      const buf = Buffer.from(arr);
      const tmpBin = `${binPath}.tmp`;
      fs.writeFileSync(tmpBin, buf);
      fs.renameSync(tmpBin, binPath);

      const meta: CacheMeta = {
        url: safeUrl,
        etag: res.headers.get('etag') ?? undefined,
        mime: contentType,
        size: buf.byteLength,
        lastAccessMs: Date.now(),
      };
      fs.writeFileSync(metaPath, JSON.stringify(meta), 'utf8');
      this.evictIfNeeded();
      return { data: buf, mime: contentType };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  evictIfNeeded(): void {
    try {
      const files = fs.readdirSync(this.cacheDir).filter((f) => f.endsWith('.json'));
      const entries: Array<{ key: string; meta: CacheMeta }> = [];
      let totalBytes = 0;

      for (const f of files) {
        const meta = this.readMeta(path.join(this.cacheDir, f));
        if (!meta) continue;
        entries.push({ key: f.replace(/\.json$/, ''), meta });
        totalBytes += meta.size;
      }

      if (totalBytes <= this.maxBytes) return;
      entries.sort((a, b) => a.meta.lastAccessMs - b.meta.lastAccessMs);

      for (const entry of entries) {
        if (totalBytes <= this.maxBytes * 0.85) break;
        const { binPath, metaPath } = this.getPaths(entry.key);
        fs.rmSync(binPath, { force: true });
        fs.rmSync(metaPath, { force: true });
        totalBytes -= entry.meta.size;
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  getStats(): { files: number; totalBytes: number } {
    try {
      const files = fs.readdirSync(this.cacheDir).filter((f) => f.endsWith('.img'));
      let totalBytes = 0;
      for (const f of files) {
        totalBytes += fs.statSync(path.join(this.cacheDir, f)).size;
      }
      return { files: files.length, totalBytes };
    } catch {
      return { files: 0, totalBytes: 0 };
    }
  }

  clear(): void {
    try {
      for (const f of fs.readdirSync(this.cacheDir)) {
        fs.rmSync(path.join(this.cacheDir, f), { force: true });
      }
    } catch {
      // Ignore clear errors
    }
  }
}
