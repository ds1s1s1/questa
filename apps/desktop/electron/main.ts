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
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import {
  getRemainingHours,
  localDateKey,
  type AppSettings,
  type GameItem,
  type PlaySession,
  type Season,
  type UserProfile,
} from '@khatma/shared';
import { KhatmaDatabase } from './db.js';
import { SecretsVault } from './secrets.js';
import { decryptBackup, encryptBackup, writeAtomicFile } from './backup.js';
import {
  resolveDistAssetPath,
  validateExternalUrl,
  validateHttpsLink,
  validateSafeImagePath,
  validateSteamId,
  validateUsername,
} from './security.js';
import {
  detectSteamInstallPath,
  getScreenshotAllowedRoots,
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
import { mergeGames, pickNowPlaying } from './gameMerge.js';
import { SessionTracker } from './sessionTracker.js';
import { DiscordRpcClient } from './discordRpc.js';
import { UserFacingError } from './errors.js';
import { DiskImageCache } from './imageCache.js';
import { applyHydration, MetadataHydrator } from './metadataHydrator.js';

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
// The installer's "start with Windows" entry passes --minimized
let startMinimized = process.argv.includes('--minimized');

function getAssetPath(fileName: string): string {
  return path.join(__dirname, '..', 'assets', fileName);
}

function tr(ar: string, en: string): string {
  return db.getSettings().language === 'en' ? en : ar;
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function sendToWindow(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function missingSteamKeyMessage(): string {
  return tr('أضف مفتاح Steam Web API من الإعدادات أولًا', 'Add your Steam Web API key in Settings first');
}

/** Registers an IPC handler that only answers Questa's own page. */
function handle<Args extends unknown[]>(
  channel: string,
  listener: (event: Electron.IpcMainInvokeEvent, ...args: Args) => unknown
): void {
  ipcMain.handle(channel, async (event, ...args) => {
    const origin = process.env.VITE_DEV_SERVER_URL ?? 'questa-app://app/';
    if (!event.senderFrame?.url.startsWith(origin)) throw new Error('Blocked IPC sender');
    try {
      return await listener(event, ...(args as Args));
    } catch (err) {
      if (err instanceof UserFacingError) throw new Error(tr(err.ar, err.en));
      throw err;
    }
  });
}

function updateTrayAndPresence(): void {
  const games = db.getGames();
  const settings = db.getSettings();
  const isAr = settings.language !== 'en';
  const nowPlaying = pickNowPlaying(games);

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
        click: showMainWindow,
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
          showMainWindow();
          sendToWindow('ui:focusQuickNote');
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
  tray.on('double-click', showMainWindow);
  updateTrayAndPresence();
}

function setupPlayReminderLoop(): void {
  if (reminderInterval) clearInterval(reminderInterval);
  reminderInterval = setInterval(() => {
    const settings = db.getSettings();
    if (!settings.playReminderEnabled || !Notification.isSupported()) return;

    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const today = now.toDateString();
    if (hhmm === settings.playReminderTime && lastReminderDate !== today) {
      lastReminderDate = today;
      const first = pickNowPlaying(db.getGames());
      if (first) {
        const hours = getRemainingHours(first, settings.defaultCompletionStyle);
        new Notification({
          title: tr('موعد التختيم اليومي — كويستا', 'Time to play — Questa'),
          body: tr(
            `جاهز تكمل ${first.title}؟ متبقي ${hours} ساعة للتختيم!`,
            `Ready for more ${first.title}? ${hours}h left to finish it.`
          ),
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

  // The app only needs to copy certificate images. Everything else (camera, location, ...) is refused.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) =>
    callback(permission === 'clipboard-sanitized-write')
  );
  session.defaultSession.setPermissionCheckHandler(
    (_wc, permission) => permission === 'clipboard-sanitized-write'
  );
}

function createWindow(): void {
  const icoPath = getAssetPath('icon.ico');
  const pngPath = getAssetPath('icon.png');
  const iconPath = fs.existsSync(icoPath) ? icoPath : pngPath;
  Menu.setApplicationMenu(null);

  // On a small or heavily scaled screen the fixed minimum size would not fit the desktop
  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width: Math.min(1400, screenWidth),
    height: Math.min(880, screenHeight),
    minWidth: Math.min(1024, screenWidth),
    minHeight: Math.min(680, screenHeight),
    show: !startMinimized,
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

  startMinimized = false;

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

function mergeGamesIntoDb(incoming: GameItem[], source: 'local' | 'api', settings: AppSettings): GameItem[] {
  db.replaceAllGames(
    mergeGames(db.getGames(), incoming, {
      source,
      hiddenAppIds: getCombinedHiddenSet(settings),
      excludeDemos: settings.excludeDemosAndTools ?? true,
      getStoreDetails: (appId) => db.getStoreCache(appId),
    })
  );
  updateTrayAndPresence();
  return db.getGames();
}

/** Changes one game on top of the current data, so edits made meanwhile are kept. */
function patchGame(match: (g: GameItem) => boolean, patch: (g: GameItem) => Partial<GameItem>): GameItem | null {
  const game = db.getGames().find(match);
  if (!game) return null;
  const next: GameItem = { ...game, ...patch(game), updatedAt: new Date().toISOString() };
  db.upsertGames([next]);
  return next;
}

function registerIpcHandlers(): void {
  handle('app:getState', () => ({
    games: db.getGames(),
    seasons: db.getSeasons(),
    sessions: db.getSessions(),
    profile: db.getProfile(),
    settings: db.getSettings(),
    secrets: secrets.getStatus(),
    friendsCache: db.getFriendsCache(),
  }));

  handle('games:saveAll', (_e, games: GameItem[]) => {
    if (!Array.isArray(games) || games.length > 100_000) {
      throw new Error('Invalid games payload');
    }
    db.replaceAllGames(games);
    updateTrayAndPresence();
    return db.getGames();
  });

  handle('games:delete', (_e, id: string) => {
    if (typeof id !== 'string' || !id.trim() || id.length > 128) {
      throw new Error('Invalid game id');
    }
    db.deleteGame(id);
    updateTrayAndPresence();
  });

  handle('seasons:save', (_e, season: Season) => {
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

  handle('seasons:delete', (_e, id: string) => {
    if (typeof id !== 'string' || !id.trim() || id.length > 128) {
      throw new Error('Invalid season id');
    }
    db.deleteSeason(id);
    return db.getSeasons();
  });

  handle('sessions:add', (_e, playSession: PlaySession) => {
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

  handle('profile:save', (_e, profile: UserProfile) => {
    if (!profile || typeof profile !== 'object' || typeof profile.username !== 'string') {
      throw new Error('Invalid profile payload');
    }
    return db.saveProfile(profile);
  });

  handle('settings:save', (_e, nextSettings: AppSettings) => {
    if (!nextSettings || typeof nextSettings !== 'object') {
      throw new Error('Invalid settings payload');
    }
    const saved = db.saveSettings(nextSettings);
    if (saved.autoTrackSessions) tracker.start();
    else tracker.stop();
    updateTrayAndPresence();
    return saved;
  });

  handle(
    'secrets:save',
    (_e, update: { steamApiKey?: string; steamGridDbKey?: string }) => {
      return secrets.setSecrets(update);
    }
  );

  handle('steam:detectPath', async () => {
    const found = await detectSteamInstallPath();
    if (found) {
      const s = db.getSettings();
      if (!s.steamPath) db.saveSettings({ ...s, steamPath: found });
    }
    return found;
  });

  handle('steam:browsePath', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: tr('اختر مجلد تثبيت Steam', 'Choose your Steam folder'),
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const selected = res.filePaths[0];
    const s = db.getSettings();
    db.saveSettings({ ...s, steamPath: selected });
    return selected;
  });

  handle('steam:scanLocal', async () => {
    let settings = db.getSettings();
    let steamPath = settings.steamPath;
    if (!steamPath) {
      steamPath = (await detectSteamInstallPath()) ?? '';
      if (steamPath) {
        settings = db.saveSettings({ ...settings, steamPath });
      }
    }
    if (!steamPath) {
      throw new Error(
        tr(
          'لم نجد مجلد Steam تلقائيًا. حدّده من الإعدادات.',
          'Could not find your Steam folder. Choose it in Settings.'
        )
      );
    }

    const hiddenSet = getCombinedHiddenSet(settings);
    const prevCount = db.getGames().length;
    const scanned = scanInstalledSteamGames(steamPath, {
      excludeDemos: settings.excludeDemosAndTools ?? true,
      hiddenAppIds: hiddenSet,
    });
    const merged = mergeGamesIntoDb(scanned, 'local', settings);
    return {
      addedCount: Math.max(0, merged.length - prevCount),
      updatedCount: scanned.length,
      games: merged,
    };
  });

  handle('steam:syncApi', async () => {
    const settings = db.getSettings();
    const steamId = validateSteamId(settings.steamId);
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey) throw new Error(missingSteamKeyMessage());

    const hiddenSet = getCombinedHiddenSet(settings);
    const prevCount = db.getGames().length;
    const apiGames = await fetchOwnedSteamGames(steamId, apiKey, {
      excludeDemos: settings.excludeDemosAndTools ?? true,
      hiddenAppIds: hiddenSet,
    });
    const merged = mergeGamesIntoDb(apiGames, 'api', settings);

    // Enrich top 12 uncached games cleanly with rate-limiting
    let enriched = 0;
    for (const g of merged) {
      if (enriched >= 12) break;
      if (!g.appId || db.getStoreCache(g.appId)) continue;
      const details = await fetchSteamStoreDetails(g.appId);
      if (details) {
        db.setStoreCache(g.appId, details);
        patchGame(
          (x) => x.id === g.id,
          (x) => ({ genres: details.genres, tags: details.tags, heroUrl: details.heroUrl ?? x.heroUrl })
        );
      }
      enriched++;
      await new Promise((r) => setTimeout(r, 350));
    }

    updateTrayAndPresence();
    return {
      addedCount: Math.max(0, merged.length - prevCount),
      updatedCount: apiGames.length,
      games: db.getGames(),
    };
  });

  handle('steam:achievements', async (_e, appId: number) => {
    const numId = Number(appId);
    if (!Number.isInteger(numId) || numId <= 0) throw new Error('Invalid AppID');
    const fresh = db.getAchievementsCache(numId, 6 * 60 * 60 * 1000);
    if (fresh) return fresh;

    const stale = db.getAchievementsCache(numId) ?? [];
    const settings = db.getSettings();
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey || !settings.steamId) return stale;

    try {
      const list = await fetchPlayerAchievements(settings.steamId, numId, apiKey);
      db.setAchievementsCache(numId, list);
      return list;
    } catch (err) {
      if (stale.length > 0) return stale;
      throw err;
    }
  });

  handle('steam:friends', async () => {
    const settings = db.getSettings();
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey || !settings.steamId) return [];
    return fetchSteamFriendsList(settings.steamId, apiKey);
  });

  handle('steam:resolveId', async (_e, input: string) => {
    if (typeof input !== 'string' || input.length > 256) {
      throw new Error('Invalid Steam input');
    }
    const apiKey = secrets.getSteamApiKey();
    return resolveSteamInput(input, apiKey);
  });

  handle('steam:fetchFullProfile', async () => {
    const settings = db.getSettings();
    const steamId = validateSteamId(settings.steamId);
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey) throw new Error(missingSteamKeyMessage());
    const hiddenSet = getCombinedHiddenSet(settings);
    const full = await fetchFullSteamProfile(steamId, apiKey, {
      excludeDemos: settings.excludeDemosAndTools ?? true,
      hiddenAppIds: hiddenSet,
    });
    const mergedGames = mergeGamesIntoDb(full.ownedGames, 'api', settings);
    const prioritized = mergedGames
      .slice()
      .sort((a, b) => Number(Boolean(b.inSchedule)) - Number(Boolean(a.inSchedule)) || a.order - b.order);
    hydrator.enqueue(prioritized.slice(0, 60));
    return {
      ...full,
      games: mergedGames,
    };
  });

  handle('steam:fetchProfileById', async (_e, targetSteamId: string) => {
    const validId = validateSteamId(targetSteamId);
    const apiKey = secrets.getSteamApiKey();
    if (!apiKey) throw new Error(missingSteamKeyMessage());
    return fetchFullSteamProfile(validId, apiKey);
  });

  handle('steam:launch', async (_e, appId: number) => {
    const numId = Number(appId);
    if (!Number.isInteger(numId) || numId <= 0 || numId > 999_999_999) {
      throw new Error('Invalid Steam AppID');
    }
    const safeUrl = validateExternalUrl(`steam://run/${numId}`);
    await shell.openExternal(safeUrl);
  });

  handle('metadata:hydrateGames', () => {
    const games = db.getGames();
    hydrator.enqueue(games.slice(0, 120), false);
    return { queued: games.length };
  });

  handle('metadata:refreshHltb', async (_e, gameId: string) => {
    if (typeof gameId !== 'string' || !gameId.trim() || gameId.length > 128) {
      throw new Error('Invalid gameId');
    }
    const game = db.getGames().find((g) => g.id === gameId);
    if (!game) return null;
    await hydrator.hydrateOneNow(game, true);
    return db.getGames().find((g) => g.id === gameId) ?? null;
  });

  handle(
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

  handle('imageCache:stats', () => imageCache.getStats());
  handle('imageCache:clear', () => {
    imageCache.clear();
    return imageCache.getStats();
  });

  handle('files:pickAvatarDataUrl', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: tr('اختر صورة أفاتار لحسابك في كويستا', 'Choose an avatar image'),
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 512 * 1024) {
      throw new Error(
        tr('حجم الصورة أكبر من 512 كيلوبايت. اختر صورة أصغر.', 'The image is larger than 512 KB. Choose a smaller one.')
      );
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const b64 = fs.readFileSync(filePath).toString('base64');
    return `data:${mime};base64,${b64}`;
  });

  handle('files:pickProfileMedia', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: tr('اختر صورة أو GIF أو فيديو للبروفايل', 'Choose an image, GIF or video for your profile'),
      filters: [
        { name: 'Profile Media', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm'] },
      ],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 25 * 1024 * 1024) {
      throw new Error(
        tr('حجم الملف أكبر من 25 ميجابايت. اختر ملفًا أصغر.', 'The file is larger than 25 MB. Choose a smaller one.')
      );
    }
    const ext = path.extname(filePath).toLowerCase();
    const allowedExt = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm']);
    if (!allowedExt.has(ext)) {
      throw new Error(tr('صيغة الملف غير مدعومة', 'This file type is not supported'));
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

  handle('steam:screenshots', (_e, appId?: number) => {
    const steamPath = db.getSettings().steamPath;
    if (!steamPath) return [];
    return scanLocalSteamScreenshots(steamPath, appId);
  });

  handle('steam:sgdbCover', async (_e, appId: number) => {
    const key = secrets.getSteamGridDbKey();
    if (!key) {
      throw new Error(tr('أضف مفتاح SteamGridDB من الإعدادات أولًا', 'Add your SteamGridDB key in Settings first'));
    }
    const numId = Number(appId);
    if (!Number.isInteger(numId) || numId <= 0) throw new Error('Invalid AppID');
    const result = await fetchSteamGridDbCover(numId, key);
    if (!result) return null;

    return patchGame(
      (g) => g.appId === numId,
      (g) => ({ coverUrl: result.coverUrl ?? g.coverUrl, heroUrl: result.heroUrl ?? g.heroUrl })
    );
  });

  handle('backloggd:fetchProfileHtml', async (_e, username: string) => {
    const clean = validateUsername(username);
    return fetchBackloggdProfileHtml(clean);
  });

  handle('shell:openExternal', async (_e, rawUrl: string) => {
    let safeUrl: string;
    try {
      safeUrl = validateExternalUrl(rawUrl);
    } catch {
      // Not one of our own links: a social link from a profile or an imported theme
      safeUrl = validateHttpsLink(rawUrl);
      if (!mainWindow) return;
      const { response } = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        message: tr('فتح هذا الرابط في المتصفح؟', 'Open this link in your browser?'),
        detail: safeUrl,
        buttons: [tr('فتح', 'Open'), tr('إلغاء', 'Cancel')],
        defaultId: 1,
        cancelId: 1,
      });
      if (response !== 0) return;
    }
    await shell.openExternal(safeUrl);
  });

  handle('files:exportIcs', async (_e, icsContent: string) => {
    if (!mainWindow) return false;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: tr('حفظ جدول التختيم (.ics)', 'Save the schedule (.ics)'),
      defaultPath: 'questa-schedule.ics',
      filters: [{ name: 'Calendar File', extensions: ['ics'] }],
    });
    if (res.canceled || !res.filePath) return false;
    fs.writeFileSync(res.filePath, icsContent, 'utf8');
    return true;
  });

  handle('backup:export', async (_e, passphrase: string) => {
    if (!mainWindow) return false;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: tr('حفظ نسخة احتياطية مشفرة', 'Save an encrypted backup'),
      defaultPath: `questa-backup-${localDateKey(new Date())}.khatma`,
      filters: [{ name: 'Questa Encrypted Backup', extensions: ['khatma'] }],
    });
    if (res.canceled || !res.filePath) return false;
    const encrypted = encryptBackup(db.exportPayload(), passphrase);
    writeAtomicFile(res.filePath, encrypted);
    return true;
  });

  handle('backup:import', async (_e, passphrase: string) => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: tr('استعادة نسخة احتياطية مشفرة', 'Restore an encrypted backup'),
      filters: [{ name: 'Questa Encrypted Backup', extensions: ['khatma', 'json'] }],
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

// Two running copies would overwrite each other's questa.db, so a second start only shows the first one
const isFirstInstance = app.requestSingleInstanceLock();
// The setup and the uninstaller start "Questa.exe --quit" to close a running copy the normal way
const isQuitRequest = process.argv.includes('--quit');
if (!isFirstInstance || isQuitRequest) app.quit();
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--quit')) app.quit();
  else if (db) showMainWindow();
});

app.whenReady().then(async () => {
  if (!isFirstInstance || isQuitRequest) return;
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
      const merged = applyHydration(current[idx], patch);
      db.upsertGames([merged]);
      sendToWindow('metadata:updated', merged);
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
        const updated = patchGame(
          (g) => g.id === finishedSession.gameId,
          (g) => ({ playtimeMinutes: (g.playtimeMinutes || 0) + finishedSession.durationMinutes })
        );
        // Without this the window keeps the old play time and writes it back on its next save
        if (updated) sendToWindow('metadata:updated', updated);
        const settings = db.getSettings();
        const apiKey = secrets.getSteamApiKey();
        if (finishedSession.appId && apiKey && settings.steamId) {
          void fetchPlayerAchievements(settings.steamId, finishedSession.appId, apiKey)
            .then((list) => db.setAchievementsCache(finishedSession.appId!, list))
            .catch(() => {});
        }
        updateTrayAndPresence();
        sendToWindow('session:ended', finishedSession);
      },
      (game, minutesPlayed) => {
        if (!Notification.isSupported()) return;
        const hours = Number((minutesPlayed / 60).toFixed(1));
        new Notification({
          title: tr('تنبيه جلسة طويلة — كويستا', 'Long session — Questa'),
          body: tr(
            `مدة لعبك لـ ${game.title} حتى الآن: ${hours} ساعة. خذ استراحة قصيرة!`,
            `You have been playing ${game.title} for ${hours}h. Take a short break!`
          ),
        }).show();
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
});

// After the windows are gone, so nothing asks a closed database for data
app.on('will-quit', () => db?.close());

app.on('window-all-closed', () => app.quit());
