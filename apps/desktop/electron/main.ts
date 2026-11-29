import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  protocol,
  session,
  shell,
  Tray,
} from 'electron';
import {
  getRemainingHours,
  type AppSettings,
  type GameItem,
  type PlaySession,
  type Season,
  type UserProfile,
} from '@khatma/shared';
import { KhatmaDatabase } from './db.js';
import { SecretsVault } from './secrets.js';
import { decryptBackup, encryptBackup } from './backup.js';
import {
  resolveDistAssetPath,
  validateExternalUrl,
  validateSafeImagePath,
  validateSteamId,
  validateUsername,
} from './security.js';
import {
  detectSteamInstallPath,
  getScreenshotAllowedRoots,
  isNonGameSteamTool,
  readSteamHiddenAppIds,
  scanInstalledSteamGames,
  scanLocalSteamScreenshots,
} from './steamLocal.js';
import {
  fetchBackloggdProfileHtml,
  fetchFullSteamProfile,
  fetchOwnedSteamGames,
  fetchPlayerAchievements,
  fetchSteamFriendsList,
  fetchSteamGridDbCover,
  fetchSteamStoreDetails,
  resolveSteamInput,
} from './steamApi.js';
import { SessionTracker } from './sessionTracker.js';
import { DiscordRpcClient } from './discordRpc.js';
import { DiskImageCache } from './imageCache.js';
import { MetadataHydrator } from './metadataHydrator.js';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'questa-app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: 'questa-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

const DIST_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let db: KhatmaDatabase;
let secrets: SecretsVault;
let tracker: SessionTracker;
let imageCache: DiskImageCache;
let hydrator: MetadataHydrator;
const discordRpc = new DiscordRpcClient();
let reminderInterval: NodeJS.Timeout | null = null;
let lastReminderDate = '';
let isQuitting = false;

function getAssetPath(fileName: string): string {
  return path.join(__dirname, '..', 'assets', fileName);
}

function updateTrayAndPresence(): void {
  const games = db.getGames();
  const settings = db.getSettings();
  const isAr = settings.language !== 'en';
  const nowPlaying =
    games.find((g) => g.status === 'playing') ??
    games.filter((g) => g.status === 'up_next').sort((a, b) => a.order - b.order)[0];

  const completedCount = games.filter((g) => g.status === 'completed').length;

  if (tray) {
    const label = nowPlaying
      ? `${nowPlaying.title} (${getRemainingHours(nowPlaying, settings.defaultCompletionStyle)}h)`
      : isAr
        ? 'لا توجد لعبة نشطة'
        : 'No active game';
    const menu = Menu.buildFromTemplate([
      { label, enabled: false },
      {
        label: isAr ? 'فتح كويستا' : 'Open Questa',
        click: () => {
          mainWindow?.show();
          mainWindow?.focus();
        },
      },
      ...(nowPlaying?.appId
        ? [
            {
              label: isAr ? 'تشغيل اللعبة الحالية في Steam' : 'Launch Current Main Game',
              click: () => {
                const url = validateExternalUrl(`steam://run/${nowPlaying.appId}`);
                void shell.openExternal(url);
              },
            },
          ]
        : []),
      {
        label: isAr ? 'ملاحظة سريعة (وين وقفت؟)' : 'Quick Note (Where I Left Off)',
        click: () => {
          mainWindow?.show();
          mainWindow?.focus();
          mainWindow?.webContents.send('ui:focusQuickNote');
        },
      },
      { type: 'separator' },
      {
        label: isAr ? 'إغلاق نهائي' : 'Quit Questa',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.setToolTip(`Questa — ${label}`);
  }

  if (settings.discordRpcEnabled && settings.discordClientId && nowPlaying) {
    void discordRpc.updateActivity(
      settings.discordClientId,
      isAr ? `يلعب الآن: ${nowPlaying.title}` : `Playing: ${nowPlaying.title}`,
      isAr
        ? `متبقي ${getRemainingHours(nowPlaying, settings.defaultCompletionStyle)} ساعة • ${completedCount} تختيمة`
        : `${getRemainingHours(nowPlaying, settings.defaultCompletionStyle)}h left • ${completedCount} completed`
    );
  } else {
    discordRpc.disconnect();
  }
}

function setupTray(): void {
  const icoPath = getAssetPath('icon.ico');
  const pngPath = getAssetPath('icon.png');
  const iconPath = fs.existsSync(icoPath) ? icoPath : pngPath;
  const img = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();

  tray = new Tray(img);
  tray.on('double-click', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
  updateTrayAndPresence();
}

function setupPlayReminderLoop(): void {
  if (reminderInterval) clearInterval(reminderInterval);
  reminderInterval = setInterval(() => {
    const settings = db.getSettings();
    if (!settings.playReminderEnabled || !Notification.isSupported()) return;

    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const today = now.toISOString().slice(0, 10);
    if (hhmm === settings.playReminderTime && lastReminderDate !== today) {
      lastReminderDate = today;
      const games = db.getGames();
      const first =
        games.find((g) => g.status === 'playing') ??
        games.filter((g) => g.status === 'up_next').sort((a, b) => a.order - b.order)[0];
      if (first) {
        new Notification({
          title: 'موعد التختيم اليومي — كويستا',
          body: `جاهز تكمل #1 ${first.title}؟ متبقي ${getRemainingHours(first)} ساعة للتختيم!`,
        }).show();
      }
    }
  }, 30000);
}

function registerSecurityHeaders(): void {
  const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = isDev
      ? "default-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:* ws://localhost:*; img-src 'self' data: https: questa-media:; media-src 'self' https: questa-app: questa-media:; connect-src 'self' http://localhost:* ws://localhost:* https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com;"
      : "default-src 'self' questa-app:; script-src 'self' questa-app:; style-src 'self' 'unsafe-inline' questa-app:; img-src 'self' data: https: questa-app: questa-media:; media-src 'self' https: questa-app: questa-media:; font-src 'self' data: questa-app:; connect-src 'self' questa-app: https://*.googleapis.com https://*.firebaseio.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none';";

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

function createWindow(): void {
  const icoPath = getAssetPath('icon.ico');
  const pngPath = getAssetPath('icon.png');
  const iconPath = fs.existsSync(icoPath) ? icoPath : pngPath;
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    transparent: false,
    backgroundColor: '#090a0e',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    title: 'كويستا — Questa',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#090a0e',
      symbolColor: '#d4d8e4',
      height: 40,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl && targetUrl.startsWith(devUrl)) return;
    if (targetUrl.startsWith('questa-app://app/')) return;
    event.preventDefault();
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, validatedUrl) => {
    console.error(`[Questa] Failed to load ${validatedUrl}: (${code}) ${desc}`);
  });

  mainWindow.on('minimize', () => {
    const settings = db?.getSettings();
    if (settings?.minimizeToTray && tray) {
      mainWindow?.hide();
    }
  });

  mainWindow.on('close', (event) => {
    const settings = db?.getSettings();
    const shouldHide = settings?.closeToTray ?? true;
    // Hide immediately for 0ms visual closure whether minimizing to tray or quitting
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
    if (!isQuitting && shouldHide && tray) {
      event.preventDefault();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadURL('questa-app://app/index.html');
  }
}

function getCombinedHiddenSet(settings: AppSettings): Set<number> {
  const hidden = new Set<number>(settings.hiddenAppIds ?? []);
  if ((settings.excludeSteamHiddenGames ?? true) && settings.steamPath) {
    for (const id of readSteamHiddenAppIds(settings.steamPath)) {
      hidden.add(id);
    }
  }
  return hidden;
}

function mergeGamesIntoDb(incoming: GameItem[], markInstalled: boolean, settings: AppSettings): GameItem[] {
  const hiddenSet = getCombinedHiddenSet(settings);
  const excludeDemos = settings.excludeDemosAndTools ?? true;
  const existing = db.getGames().filter(
    (g) =>
      !g.appId ||
      (!hiddenSet.has(g.appId) && !isNonGameSteamTool(g.appId, g.title, excludeDemos))
  );
  const byId = new Map(existing.map((g) => [g.id, g]));
  let maxOrder = existing.reduce((m, g) => Math.max(m, g.order), 0);

  for (const item of incoming) {
    if (item.appId && (hiddenSet.has(item.appId) || isNonGameSteamTool(item.appId, item.title, excludeDemos))) {
      continue;
    }
    const cachedStore = item.appId ? db.getStoreCache(item.appId) : null;
    const prev = byId.get(item.id);
    if (prev) {
      byId.set(item.id, {
        ...prev,
        isInstalled: markInstalled ? true : prev.isInstalled,
        installDir: item.installDir ?? prev.installDir,
        executableName: item.executableName ?? prev.executableName,
        sizeOnDiskBytes: item.sizeOnDiskBytes || prev.sizeOnDiskBytes,
        playtimeMinutes: Math.max(prev.playtimeMinutes, item.playtimeMinutes),
        genres: cachedStore?.genres ?? prev.genres,
        tags: cachedStore?.tags ?? prev.tags,
        heroUrl: cachedStore?.heroUrl ?? prev.heroUrl,
        updatedAt: new Date().toISOString(),
      });
    } else {
      maxOrder += 1;
      byId.set(item.id, {
        ...item,
        inSchedule: item.inSchedule ?? false,
        order: maxOrder,
        genres: cachedStore?.genres ?? item.genres,
        tags: cachedStore?.tags ?? item.tags,
        heroUrl: cachedStore?.heroUrl ?? item.heroUrl,
      });
    }
  }

  const merged = Array.from(byId.values());
  db.replaceAllGames(merged);
  updateTrayAndPresence();
  return db.getGames();
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:getState', () => ({
    games: db.getGames(),
    seasons: db.getSeasons(),
    sessions: db.getSessions(),
    profile: db.getProfile(),
    settings: db.getSettings(),
    secrets: secrets.getStatus(),
    friendsCache: db.getFriendsCache(),
  }));

  ipcMain.handle('games:saveAll', (_e, games: GameItem[]) => {
    if (!Array.isArray(games) || games.length > 5000) {
      throw new Error('Invalid games payload');
    }
    db.replaceAllGames(games);
    updateTrayAndPresence();
    return db.getGames();
  });

  ipcMain.handle('games:delete', (_e, id: string) => {
    if (typeof id !== 'string' || !id.trim() || id.length > 128) {
      throw new Error('Invalid game id');
    }
    db.deleteGame(id);
    updateTrayAndPresence();
  });

  ipcMain.handle('seasons:save', (_e, season: Season) => {
    if (
      !season ||
      typeof season !== 'object' ||
      typeof season.id !== 'string' ||
      !season.id.trim() ||
      typeof season.name !== 'string' ||
      !season.name.trim()
    ) {
      throw new Error('Invalid season payload');
    }
    db.upsertSeason(season);
    return db.getSeasons();
  });

  ipcMain.handle('seasons:delete', (_e, id: string) => {
    if (typeof id !== 'string' || !id.trim() || id.length > 128) {
      throw new Error('Invalid season id');
    }
    db.deleteSeason(id);
    return db.getSeasons();
  });

  ipcMain.handle('sessions:add', (_e, playSession: PlaySession) => {
    if (
      !playSession ||
      typeof playSession !== 'object' ||
      typeof playSession.id !== 'string' ||
      !playSession.id.trim() ||
      typeof playSession.durationMinutes !== 'number' ||
      !Number.isFinite(playSession.durationMinutes) ||
      playSession.durationMinutes < 0
    ) {
      throw new Error('Invalid session payload');
    }
    db.insertSession(playSession);
    return db.getSessions();
  });

  ipcMain.handle('profile:save', (_e, profile: UserProfile) => {
    if (!profile || typeof profile !== 'object' || typeof profile.username !== 'string') {
      throw new Error('Invalid profile payload');
    }
    return db.saveProfile(profile);
  });

  ipcMain.handle('settings:save', (_e, nextSettings: AppSettings) => {
    if (!nextSettings || typeof nextSettings !== 'object') {
      throw new Error('Invalid settings payload');
    }
    const saved = db.saveSettings(nextSettings);
    if (saved.autoTrackSessions) tracker.start();
    else tracker.stop();
    updateTrayAndPresence();
    return saved;
  });

  ipcMain.handle(
    'secrets:save',
    (_e, update: { steamApiKey?: string; steamGridDbKey?: string }) => {
      return secrets.setSecrets(update);
    }
  );

  ipcMain.handle('steam:detectPath', async () => {
    const found = await detectSteamInstallPath();
    if (found) {
      const s = db.getSettings();
      if (!s.steamPath) db.saveSettings({ ...s, steamPath: found });
    }
    return found;
  });

  ipcMain.handle('steam:browsePath', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر مجلد تثبيت Steam',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const selected = res.filePaths[0];
    const s = db.getSettings();
    db.saveSettings({ ...s, steamPath: selected });
    return selected;
  });

  ipcMain.handle('steam:scanLocal', async () => {
    let settings = db.getSettings();
    let steamPath = settings.steamPath;
    if (!steamPath) {
      steamPath = (await detectSteamInstallPath()) ?? '';
      if (steamPath) {
        settings = db.saveSettings({ ...settings, steamPath });
      }
    }
    if (!steamPath) {
      throw new Error('لم يتم العثور على مجلد Steam تلقائيًا — حدده من الإعدادات');
    }

    const hiddenSet = getCombinedHiddenSet(settings);
    const prevCount = db.getGames().length;
    const scanned = scanInstalledSteamGames(steamPath, {
      excludeDemos: settings.excludeDemosAndTools ?? true,
      hiddenAppIds: hiddenSet,
    });
    const merged = mergeGamesIntoDb(scanned, true, settings);
    return {
      addedCount: Math.max(0, merged.length - prevCount),
      updatedCount: scanned.length,
      games: merged,
    };
  });

  ipcMain.handle('steam:syncApi', async () => {
    const settings = db.getSettings();
    const steamId = validateSteamId(settings.steamId);
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey) {
      throw new Error('أضف Steam Web API Key في الإعدادات أولاً');
    }

    const hiddenSet = getCombinedHiddenSet(settings);
    const prevCount = db.getGames().length;
    const apiGames = await fetchOwnedSteamGames(steamId, apiKey, {
      excludeDemos: settings.excludeDemosAndTools ?? true,
      hiddenAppIds: hiddenSet,
    });
    const merged = mergeGamesIntoDb(apiGames, false, settings);

    // Enrich top 12 uncached games cleanly with rate-limiting
    let enriched = 0;
    for (const g of merged) {
      if (enriched >= 12) break;
      if (!g.appId || db.getStoreCache(g.appId)) continue;
      const details = await fetchSteamStoreDetails(g.appId);
      if (details) {
        db.setStoreCache(g.appId, details);
        g.genres = details.genres;
        g.tags = details.tags;
        g.heroUrl = details.heroUrl ?? g.heroUrl;
      }
      enriched++;
      await new Promise((r) => setTimeout(r, 350));
    }

    db.replaceAllGames(merged);
    updateTrayAndPresence();
    return {
      addedCount: Math.max(0, merged.length - prevCount),
      updatedCount: apiGames.length,
      games: db.getGames(),
    };
  });

  ipcMain.handle('steam:achievements', async (_e, appId: number) => {
    const numId = Number(appId);
    if (!Number.isInteger(numId) || numId <= 0) throw new Error('Invalid AppID');
    const cached = db.getAchievementsCache(numId);
    if (cached) return cached;

    const settings = db.getSettings();
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey || !settings.steamId) return [];

    const list = await fetchPlayerAchievements(settings.steamId, numId, apiKey);
    db.setAchievementsCache(numId, list);
    return list;
  });

  ipcMain.handle('steam:friends', async () => {
    const settings = db.getSettings();
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey || !settings.steamId) return [];
    return fetchSteamFriendsList(settings.steamId, apiKey);
  });

  ipcMain.handle('steam:resolveId', async (_e, input: string) => {
    if (typeof input !== 'string' || input.length > 256) {
      throw new Error('Invalid Steam input');
    }
    const apiKey = secrets.getSteamApiKey();
    return resolveSteamInput(input, apiKey);
  });

  ipcMain.handle('steam:fetchFullProfile', async () => {
    const settings = db.getSettings();
    const steamId = validateSteamId(settings.steamId);
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey) {
      throw new Error('أضف Steam Web API Key في الإعدادات أولاً');
    }
    const hiddenSet = getCombinedHiddenSet(settings);
    const full = await fetchFullSteamProfile(steamId, apiKey, {
      excludeDemos: settings.excludeDemosAndTools ?? true,
      hiddenAppIds: hiddenSet,
    });
    const mergedGames = mergeGamesIntoDb(full.ownedGames, false, settings);
    const prioritized = mergedGames
      .slice()
      .sort((a, b) => Number(Boolean(b.inSchedule)) - Number(Boolean(a.inSchedule)) || a.order - b.order);
    hydrator.enqueue(prioritized.slice(0, 60));
    return {
      ...full,
      games: mergedGames,
    };
  });

  ipcMain.handle('steam:fetchProfileById', async (_e, targetSteamId: string) => {
    const validId = validateSteamId(targetSteamId);
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey) {
      throw new Error('أضف Steam Web API Key في الإعدادات أولاً');
    }
    return fetchFullSteamProfile(validId, apiKey);
  });

  ipcMain.handle('steam:launch', async (_e, appId: number) => {
    const numId = Number(appId);
    if (!Number.isInteger(numId) || numId <= 0 || numId > 999_999_999) {
      throw new Error('Invalid Steam AppID');
    }
    const safeUrl = validateExternalUrl(`steam://run/${numId}`);
    await shell.openExternal(safeUrl);
  });

  ipcMain.handle('metadata:hydrateGames', () => {
    const games = db.getGames();
    hydrator.enqueue(games.slice(0, 120), false);
    return { queued: games.length };
  });

  ipcMain.handle('metadata:refreshHltb', async (_e, gameId: string) => {
    if (typeof gameId !== 'string' || !gameId.trim() || gameId.length > 128) {
      throw new Error('Invalid gameId');
    }
    const game = db.getGames().find((g) => g.id === gameId);
    if (!game) return null;
    await hydrator.hydrateOneNow(game, true);
    return db.getGames().find((g) => g.id === gameId) ?? null;
  });

  ipcMain.handle(
    'window:setThemeOverlay',
    (_e, payload: { color: string; symbolColor: string }) => {
      if (
        !payload ||
        !/^#[0-9a-fA-F]{6}$/.test(payload.color || '') ||
        !/^#[0-9a-fA-F]{6}$/.test(payload.symbolColor || '')
      ) {
        return;
      }
      try {
        mainWindow?.setBackgroundColor(payload.color);
        mainWindow?.setTitleBarOverlay?.({
          color: payload.color,
          symbolColor: payload.symbolColor,
          height: 40,
        });
      } catch {
        // Ignore on platforms where titleBarOverlay is unavailable
      }
    }
  );

  ipcMain.handle('imageCache:stats', () => imageCache.getStats());
  ipcMain.handle('imageCache:clear', () => {
    imageCache.clear();
    return imageCache.getStats();
  });

  ipcMain.handle('files:pickAvatarDataUrl', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر صورة أفاتار لحسابك في كويستا',
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 512 * 1024) {
      throw new Error('حجم الصورة يجب أن يكون أقل من 512 كيلوبايت');
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const b64 = fs.readFileSync(filePath).toString('base64');
    return `data:${mime};base64,${b64}`;
  });

  ipcMain.handle('files:pickProfileMedia', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر صورة أو GIF أو فيديو لخلفية أو بانر البروفايل',
      filters: [
        { name: 'Profile Media', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm'] },
      ],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 25 * 1024 * 1024) {
      throw new Error('حجم الملف يجب أن يكون أقل من 25 ميجابايت');
    }
    const ext = path.extname(filePath).toLowerCase();
    const allowedExt = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm']);
    if (!allowedExt.has(ext)) {
      throw new Error('صيغة الملف غير مدعومة');
    }
    const mediaDir = path.join(app.getPath('userData'), 'profile-media');
    fs.mkdirSync(mediaDir, { recursive: true });
    const safeName = `bg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    fs.copyFileSync(filePath, path.join(mediaDir, safeName));
    const mediaType: 'image' | 'video' = ext === '.mp4' || ext === '.webm' ? 'video' : 'image';
    return {
      url: `questa-media://profile-media?file=${encodeURIComponent(safeName)}`,
      mediaType,
    };
  });

  ipcMain.handle('steam:screenshots', (_e, appId?: number) => {
    const steamPath = db.getSettings().steamPath;
    if (!steamPath) return [];
    return scanLocalSteamScreenshots(steamPath, appId);
  });

  ipcMain.handle('steam:sgdbCover', async (_e, appId: number) => {
    const key = secrets.getSteamGridDbKey();
    if (!key) throw new Error('أضف SteamGridDB API Key في الإعدادات أولاً');
    const numId = Number(appId);
    const result = await fetchSteamGridDbCover(numId, key);
    if (!result) return null;

    const games = db.getGames();
    const updated = games.map((g) =>
      g.appId === numId
        ? {
            ...g,
            coverUrl: result.coverUrl ?? g.coverUrl,
            heroUrl: result.heroUrl ?? g.heroUrl,
            updatedAt: new Date().toISOString(),
          }
        : g
    );
    db.replaceAllGames(updated);
    return updated.find((g) => g.appId === numId) ?? null;
  });

  ipcMain.handle('backloggd:fetchProfileHtml', async (_e, username: string) => {
    const clean = validateUsername(username);
    return fetchBackloggdProfileHtml(clean);
  });

  ipcMain.handle('shell:openExternal', async (_e, rawUrl: string) => {
    const safeUrl = validateExternalUrl(rawUrl);
    await shell.openExternal(safeUrl);
  });

  ipcMain.handle('files:exportIcs', async (_e, icsContent: string) => {
    if (!mainWindow) return false;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'حفظ جدول التختيم (.ics)',
      defaultPath: 'khatma-schedule.ics',
      filters: [{ name: 'Calendar File', extensions: ['ics'] }],
    });
    if (res.canceled || !res.filePath) return false;
    fs.writeFileSync(res.filePath, icsContent, 'utf8');
    return true;
  });

  ipcMain.handle('backup:export', async (_e, passphrase: string) => {
    if (!mainWindow) return false;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'حفظ نسخة احتياطية مشفرة',
      defaultPath: `khatma-backup-${new Date().toISOString().slice(0, 10)}.khatma`,
      filters: [{ name: 'Khatma Encrypted Backup', extensions: ['khatma'] }],
    });
    if (res.canceled || !res.filePath) return false;
    const encrypted = encryptBackup(db.exportPayload(), passphrase);
    fs.writeFileSync(res.filePath, encrypted, 'utf8');
    return true;
  });

  ipcMain.handle('backup:import', async (_e, passphrase: string) => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'استعادة نسخة احتياطية مشفرة',
      filters: [{ name: 'Khatma Encrypted Backup', extensions: ['khatma', 'json'] }],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const raw = fs.readFileSync(res.filePaths[0], 'utf8');
    const payload = decryptBackup(raw, passphrase);
    db.importPayload(payload);
    updateTrayAndPresence();
    return payload;
  });
}

app.whenReady().then(async () => {
  try {
    const userDataDir = app.getPath('userData');
    db = new KhatmaDatabase(userDataDir);
    await db.init();
    secrets = new SecretsVault(userDataDir);
    imageCache = new DiskImageCache(userDataDir);
    hydrator = new MetadataHydrator(db, (patch) => {
      const current = db.getGames();
      const idx = current.findIndex((g) => g.id === patch.id);
      if (idx === -1) return;
      const merged: GameItem = { ...current[idx], ...patch };
      db.upsertGames([merged]);
      mainWindow?.webContents.send('metadata:updated', merged);
    });

    // Auto-scan local Steam on first launch when DB is empty
    if (db.getGames().length === 0) {
      let steamPath = db.getSettings().steamPath;
      if (!steamPath) {
        steamPath = (await detectSteamInstallPath()) ?? '';
        if (steamPath) {
          db.saveSettings({ ...db.getSettings(), steamPath });
        }
      }
      if (steamPath) {
        const settings = db.getSettings();
        const scanned = scanInstalledSteamGames(steamPath, {
          excludeDemos: settings.excludeDemosAndTools ?? true,
          hiddenAppIds: getCombinedHiddenSet(settings),
        });
        if (scanned.length > 0) {
          db.replaceAllGames(scanned);
        }
      }
    }

    // Serve packaged Vite dist assets securely over questa-app:// (non-blocking I/O)
    const distRoot = path.join(__dirname, '..', 'dist');
    protocol.handle('questa-app', async (request) => {
      try {
        const safeAsset = resolveDistAssetPath(request.url, distRoot);
        const buf = await fs.promises.readFile(safeAsset).catch(() => null);
        if (!buf) {
          return new Response('Not Found', { status: 404 });
        }
        const ext = path.extname(safeAsset).toLowerCase();
        const mime = DIST_MIME_TYPES[ext] ?? 'application/octet-stream';
        return new Response(new Uint8Array(buf), { headers: { 'Content-Type': mime } });
      } catch {
        return new Response('Forbidden', { status: 403 });
      }
    });

    // Serve disk-cached Steam/SGDB covers (questa-media://cache?url=...), uploaded profile media, and local screenshots
    protocol.handle('questa-media', async (request) => {
      try {
        const reqUrl = new URL(request.url);
        if (reqUrl.hostname === 'cache') {
          const remoteUrl = reqUrl.searchParams.get('url') ?? '';
          const cached = await imageCache.getOrFetch(remoteUrl);
          if (!cached) return new Response('Not Found', { status: 404 });
          return new Response(new Uint8Array(cached.data), {
            headers: {
              'Content-Type': cached.mime,
              'Cache-Control': 'public, max-age=86400',
              'Access-Control-Allow-Origin': '*',
            },
          });
        }
        if (reqUrl.hostname === 'profile-media') {
          const fileName = reqUrl.searchParams.get('file') ?? '';
          if (!/^[a-zA-Z0-9._-]{3,80}$/.test(fileName) || fileName.includes('..')) {
            return new Response('Forbidden', { status: 403 });
          }
          const mediaDir = path.resolve(app.getPath('userData'), 'profile-media');
          const resolved = path.resolve(mediaDir, fileName);
          if (!resolved.startsWith(mediaDir + path.sep)) {
            return new Response('Not Found', { status: 404 });
          }
          const buf = await fs.promises.readFile(resolved).catch(() => null);
          if (!buf) {
            return new Response('Not Found', { status: 404 });
          }
          const ext = path.extname(resolved).toLowerCase();
          const mimeMap: Record<string, string> = {
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp',
            '.gif': 'image/gif',
            '.mp4': 'video/mp4',
            '.webm': 'video/webm',
          };
          return new Response(new Uint8Array(buf), {
            headers: {
              'Content-Type': mimeMap[ext] ?? 'application/octet-stream',
              'Cache-Control': 'public, max-age=86400',
              'Access-Control-Allow-Origin': '*',
            },
          });
        }
        const rawPath = reqUrl.searchParams.get('path') ?? '';
        const allowedRoots = getScreenshotAllowedRoots(db.getSettings().steamPath);
        const safePath = validateSafeImagePath(rawPath, allowedRoots);
        const buf = await fs.promises.readFile(safePath);
        const ext = path.extname(safePath).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        return new Response(new Uint8Array(buf), {
          headers: {
            'Content-Type': mime,
            'Access-Control-Allow-Origin': '*',
          },
        });
      } catch {
        return new Response('Forbidden', { status: 403 });
      }
    });

    registerSecurityHeaders();
    registerIpcHandlers();

    tracker = new SessionTracker(
      () => db.getGames(),
      () => db.getSettings().lateNightGuardMinutes,
      (finishedSession) => {
        db.insertSession(finishedSession);
        const games = db.getGames();
        const updated = games.map((g) =>
          g.id === finishedSession.gameId
            ? {
                ...g,
                playtimeMinutes: g.playtimeMinutes + finishedSession.durationMinutes,
                updatedAt: new Date().toISOString(),
              }
            : g
        );
        db.replaceAllGames(updated);
        const settings = db.getSettings();
        const apiKey = secrets.getSteamApiKey();
        if (finishedSession.appId && apiKey && settings.steamId) {
          void fetchPlayerAchievements(settings.steamId, finishedSession.appId, apiKey)
            .then((list) => db.setAchievementsCache(finishedSession.appId!, list))
            .catch(() => {});
        }
        updateTrayAndPresence();
        mainWindow?.webContents.send('session:ended', finishedSession);
      },
      (game, minutesPlayed) => {
        if (Notification.isSupported()) {
        new Notification({
          title: 'تنبيه جلسة طويلة — كويستا',
          body: `تلعب ${game.title} من ${Math.round(minutesPlayed / 60)} ساعات — خذ استراحة قصيرة!`,
        }).show();
      }
    }
  );
  if (db.getSettings().autoTrackSessions) tracker.start();

  createWindow();
  setupTray();
  setupPlayReminderLoop();
  // Defer background HLTB/store hydration until onboarding is complete so cold idle stays whisper-quiet
  setTimeout(() => {
    if (!db.getSettings().onboardingCompleted) return;
    const initial = db.getGames();
    if (initial.length > 0) {
      const prioritized = initial
        .slice()
        .sort((a, b) => Number(Boolean(b.inSchedule)) - Number(Boolean(a.inSchedule)) || a.order - b.order);
      hydrator.enqueue(prioritized.slice(0, 25), false);
    }
  }, 5000);
  } catch (err) {
    dialog.showErrorBox('Questa Startup Error', String(err));
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
  tracker?.stop();
  discordRpc.disconnect();
  if (reminderInterval) clearInterval(reminderInterval);
  db?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
