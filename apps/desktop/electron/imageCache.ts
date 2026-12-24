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

  private evictTimer: NodeJS.Timeout | null = null;

  private async readMetaAsync(metaPath: string): Promise<CacheMeta | null> {
    try {
      const raw = await fs.promises.readFile(metaPath, 'utf8');
      return JSON.parse(raw) as CacheMeta;
    } catch {
      return null;
    }
  }

  private scheduleEviction(): void {
    if (this.evictTimer) return;
    this.evictTimer = setTimeout(() => {
      this.evictTimer = null;
      void this.evictIfNeeded();
    }, 15_000);
    this.evictTimer.unref?.();
  }

  private touchMetaAsync(metaPath: string, meta: CacheMeta): void {
    meta.lastAccessMs = Date.now();
    void fs.promises.writeFile(metaPath, JSON.stringify(meta), 'utf8').catch(() => {});
  }

  async getOrFetch(rawUrl: string): Promise<{ data: Buffer; mime: string } | null> {
    const safeUrl = validateCacheImageUrl(rawUrl);
    const key = this.getKey(safeUrl);
    const { binPath, metaPath } = this.getPaths(key);

    const existingMeta = await this.readMetaAsync(metaPath);
    if (existingMeta) {
      const data = await fs.promises.readFile(binPath).catch(() => null);
      if (data) {
        const ageMs = Date.now() - existingMeta.lastAccessMs;
        // Avoid writing metadata on every single image read; refresh at most hourly
        if (ageMs > 60 * 60 * 1000) {
          this.touchMetaAsync(metaPath, existingMeta);
        }
        // Fresh for 24h without network round-trip; revalidate in background if older
        if (ageMs < 24 * 60 * 60 * 1000) {
          return { data, mime: existingMeta.mime };
        }
        void this.fetchOnce(safeUrl, key, existingMeta.etag);
        return { data, mime: existingMeta.mime };
      }
    }

    return this.fetchOnce(safeUrl, key, existingMeta?.etag);
  }

  private fetchOnce(
    safeUrl: string,
    key: string,
    etag?: string
  ): Promise<{ data: Buffer; mime: string } | null> {
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const job = this.fetchAndStore(safeUrl, key, etag).finally(() => {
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

      if (res.status === 304) {
        const data = await fs.promises.readFile(binPath).catch(() => null);
        if (data) {
          const meta = await this.readMetaAsync(metaPath);
          if (meta) this.touchMetaAsync(metaPath, meta);
          return { data, mime: meta?.mime ?? 'image/jpeg' };
        }
      }
      if (!res.ok) return null;

      const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!contentType.startsWith('image/')) return null;

      const arr = await res.arrayBuffer();
      if (arr.byteLength === 0 || arr.byteLength > MAX_SINGLE_IMAGE_BYTES) return null;

      const buf = Buffer.from(arr);
      const tmpBin = `${binPath}.tmp`;
      await fs.promises.writeFile(tmpBin, buf);
      await fs.promises.rename(tmpBin, binPath);

      const meta: CacheMeta = {
        url: safeUrl,
        etag: res.headers.get('etag') ?? undefined,
        mime: contentType,
        size: buf.byteLength,
        lastAccessMs: Date.now(),
      };
      await fs.promises.writeFile(metaPath, JSON.stringify(meta), 'utf8');
      this.scheduleEviction();
      return { data: buf, mime: contentType };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Async on purpose: reading thousands of files at once would freeze every window. */
  async evictIfNeeded(): Promise<void> {
    try {
      const files = (await fs.promises.readdir(this.cacheDir)).filter((f) => f.endsWith('.json'));
      const entries: Array<{ key: string; meta: CacheMeta }> = [];
      let totalBytes = 0;

      for (const f of files) {
        const meta = await this.readMetaAsync(path.join(this.cacheDir, f));
        if (!meta) continue;
        entries.push({ key: f.replace(/\.json$/, ''), meta });
        totalBytes += meta.size;
      }

      if (totalBytes <= this.maxBytes) return;
      entries.sort((a, b) => a.meta.lastAccessMs - b.meta.lastAccessMs);

      for (const entry of entries) {
        if (totalBytes <= this.maxBytes * 0.85) break;
        const { binPath, metaPath } = this.getPaths(entry.key);
        await fs.promises.rm(binPath, { force: true });
        await fs.promises.rm(metaPath, { force: true });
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
