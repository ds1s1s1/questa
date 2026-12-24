import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GameItem, LocalScreenshot } from '@khatma/shared';

const execFileAsync = promisify(execFile);

export interface VdfObject {
  [key: string]: string | VdfObject;
}

/**
 * Lightweight iterative parser for Valve VDF/ACF key-value files.
 */
export function parseVdf(content: string): VdfObject {
  const root: VdfObject = {};
  const stack: VdfObject[] = [root];
  let currentKey: string | null = null;

  const tokenRegex = /"([^"\\]*(?:\\.[^"\\]*)*)"|\{|\}/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(content)) !== null) {
    const token = match[0];
    if (token === '{') {
      if (currentKey !== null) {
        const child: VdfObject = {};
        stack[stack.length - 1][currentKey] = child;
        stack.push(child);
        currentKey = null;
      }
    } else if (token === '}') {
      if (stack.length > 1) stack.pop();
      currentKey = null;
    } else {
      const val = match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      if (currentKey === null) {
        currentKey = val;
      } else {
        stack[stack.length - 1][currentKey] = val;
        currentKey = null;
      }
    }
  }

  return root;
}

export async function detectSteamInstallPath(): Promise<string | null> {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync(
        path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'),
        ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
        { timeout: 3000 }
      );
      const match = stdout.match(/SteamPath\s+REG_SZ\s+(.+)/i);
      if (match?.[1]) {
        const candidate = path.normalize(match[1].trim());
        if (fs.existsSync(candidate)) return candidate;
      }
    } catch {
      // Fallback to standard locations below
    }
  }

  const candidates = [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'D:\\Steam',
    'A:\\Steam',
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'steamapps'))) return c;
  }
  return null;
}

export function getSteamLibraryPaths(steamRoot: string): string[] {
  const libs = new Set<string>();
  const primaryApps = path.join(steamRoot, 'steamapps');
  if (fs.existsSync(primaryApps)) libs.add(steamRoot);

  const vdfPath = path.join(primaryApps, 'libraryfolders.vdf');
  let vdf = '';
  try {
    vdf = fs.readFileSync(vdfPath, 'utf8');
  } catch {
    // Missing or locked: the main library still works
  }
  if (vdf) {
    const parsed = parseVdf(vdf);
    const foldersObj = (parsed.libraryfolders ?? parsed.LibraryFolders ?? {}) as VdfObject;
    for (const val of Object.values(foldersObj)) {
      if (typeof val === 'string' && fs.existsSync(val)) {
        libs.add(path.normalize(val));
      } else if (val && typeof val === 'object' && typeof val.path === 'string') {
        const p = path.normalize(val.path);
        if (fs.existsSync(p)) libs.add(p);
      }
    }
  }

  return Array.from(libs);
}

const NON_GAME_STEAM_APP_IDS = new Set([
  228980, // Steamworks Common Redistributables
  250820, // SteamVR
  1070560, // Steam Linux Runtime - Soldier
  1391110, // Steam Linux Runtime - Sniper
  1493710, // Proton Experimental
  1628350, // Steam Linux Runtime 3.0
  1887720, // Proton 7.0
  2348590, // Proton 8.0
  2805730, // Proton 9.0
  2180100, // Proton Hotfix
  1420170, // Proton EasyAntiCheat Runtime
  1826330, // Proton BattlEye Runtime
]);

export function isNonGameSteamTool(
  appId: number,
  title: string,
  excludeDemos = true
): boolean {
  if (NON_GAME_STEAM_APP_IDS.has(appId)) return true;
  const clean = (title || '').trim();
  if (!clean) return true;
  if (/^appid_\d+$/i.test(clean)) return true;
  if (
    /\b(steamvr|steamworks|proton\b|steam linux runtime|dedicated server|redistributable|sdk|benchmark|soundtrack|wallpapers?|editor|authoring tools?|mod tools?|level editor|map editor|creation kit)\b/i.test(
      clean
    )
  ) {
    return true;
  }
  if (excludeDemos && /\b(demo|playtest|remote play|beta test|public test)\b/i.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Extracts Steam Hidden Games from both legacy `sharedconfig.vdf`
 * and modern Steam `cloud-storage-namespace-1.json` files.
 */
export function parseSteamHiddenFromSources(
  sharedConfigContent?: string,
  cloudStorageContent?: string
): Set<number> {
  const hidden = new Set<number>();

  if (sharedConfigContent) {
    try {
      const parsed = parseVdf(sharedConfigContent);
      const userConfig = (parsed.UserRoamingConfigStore ??
        parsed.userroamingconfigstore ??
        parsed) as VdfObject;
      const software = (userConfig.Software ?? userConfig.software ?? {}) as VdfObject;
      const valve = (software.Valve ?? software.valve ?? {}) as VdfObject;
      const steam = (valve.Steam ?? valve.steam ?? {}) as VdfObject;
      const apps = (steam.apps ?? steam.Apps ?? {}) as VdfObject;

      for (const [appIdKey, entry] of Object.entries(apps)) {
        const appId = Number(appIdKey);
        if (!Number.isInteger(appId) || appId <= 0 || !entry || typeof entry !== 'object') {
          continue;
        }
        const entryObj = entry as VdfObject;
        const hiddenVal = entryObj.Hidden ?? entryObj.hidden;
        if (hiddenVal === '1') {
          hidden.add(appId);
          continue;
        }
        const tags = (entryObj.tags ?? entryObj.Tags) as VdfObject | undefined;
        if (tags && typeof tags === 'object') {
          for (const tagName of Object.values(tags)) {
            if (typeof tagName === 'string' && tagName.trim().toLowerCase() === 'hidden') {
              hidden.add(appId);
            }
          }
        }
      }
    } catch {
      // ignore malformed sharedconfig.vdf
    }
  }

  if (cloudStorageContent) {
    try {
      const entries = JSON.parse(cloudStorageContent) as Array<
        [string, { value?: string }]
      >;
      if (Array.isArray(entries)) {
        for (const row of entries) {
          if (!Array.isArray(row) || row.length < 2) continue;
          const [key, meta] = row;
          if (typeof key !== 'string' || !key.startsWith('user-collections')) continue;
          if (!meta?.value || typeof meta.value !== 'string') continue;
          try {
            const col = JSON.parse(meta.value) as { id?: string; added?: unknown[] };
            if (col.id === 'hidden' && Array.isArray(col.added)) {
              for (const rawId of col.added) {
                const appId = Number(rawId);
                if (Number.isInteger(appId) && appId > 0) hidden.add(appId);
              }
            }
          } catch {
            // skip malformed collection value
          }
        }
      }
    } catch {
      // ignore malformed cloud-storage JSON
    }
  }

  return hidden;
}

export function readSteamHiddenAppIds(steamRoot: string): Set<number> {
  const combined = new Set<number>();
  if (!steamRoot) return combined;
  const userdata = path.join(steamRoot, 'userdata');
  if (!fs.existsSync(userdata)) return combined;

  let accountDirs: string[] = [];
  try {
    accountDirs = fs.readdirSync(userdata);
  } catch {
    return combined;
  }

  for (const acc of accountDirs) {
    if (!/^\d+$/.test(acc)) continue;
    const sharedPath = path.join(userdata, acc, '7', 'remote', 'sharedconfig.vdf');
    const cloudPath = path.join(
      userdata,
      acc,
      'config',
      'cloudstorage',
      'cloud-storage-namespace-1.json'
    );

    const sharedRaw = fs.existsSync(sharedPath) ? fs.readFileSync(sharedPath, 'utf8') : undefined;
    const cloudRaw = fs.existsSync(cloudPath) ? fs.readFileSync(cloudPath, 'utf8') : undefined;

    for (const id of parseSteamHiddenFromSources(sharedRaw, cloudRaw)) {
      combined.add(id);
    }
  }

  return combined;
}

export function scanInstalledSteamGames(
  steamRoot: string,
  options?: { excludeDemos?: boolean; hiddenAppIds?: Set<number> }
): GameItem[] {
  const libraries = getSteamLibraryPaths(steamRoot);
  const found: GameItem[] = [];
  const seenAppIds = new Set<number>();
  const now = new Date().toISOString();

  for (const lib of libraries) {
    const steamapps = path.join(lib, 'steamapps');
    if (!fs.existsSync(steamapps)) continue;

    let files: string[];
    try {
      files = fs.readdirSync(steamapps);
    } catch {
      continue;
    }

    for (const file of files) {
      if (!/^appmanifest_\d+\.acf$/i.test(file)) continue;
      try {
        const raw = fs.readFileSync(path.join(steamapps, file), 'utf8');
        const parsed = parseVdf(raw);
        const state = (parsed.AppState ?? parsed.appstate) as VdfObject | undefined;
        if (!state || typeof state !== 'object') continue;

        const appId = Number(state.appid);
        const title = String(state.name ?? '').trim();
        if (
          !Number.isFinite(appId) ||
          appId <= 0 ||
          isNonGameSteamTool(appId, title, options?.excludeDemos ?? true) ||
          options?.hiddenAppIds?.has(appId)
        ) {
          continue;
        }
        if (seenAppIds.has(appId)) continue;
        seenAppIds.add(appId);

        const sizeOnDiskBytes = Number(state.SizeOnDisk ?? 0) || 0;
        const installDirName = String(state.installdir ?? '');
        const installDir = installDirName
          ? path.join(steamapps, 'common', installDirName)
          : undefined;

        let executableName: string | undefined;
        if (installDir && fs.existsSync(installDir)) {
          try {
            const exes = fs
              .readdirSync(installDir)
              .filter(
                (f) =>
                  f.toLowerCase().endsWith('.exe') &&
                  !/crash|unins|setup|redist|ueprereq/i.test(f)
              );
            if (exes.length > 0) executableName = exes[0];
          } catch {
            // ignore inaccessible install dir
          }
        }

        found.push({
          id: `steam-${appId}`,
          appId,
          title,
          status: 'up_next',
          inSchedule: false,
          order: found.length + 1,
          playtimeMinutes: 0,
          estimatedHours: 14,
          completionStyle: 'main',
          genres: ['Steam'],
          tags: ['Installed'],
          coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`,
          heroUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero.jpg`,
          isInstalled: true,
          installDir,
          executableName,
          sizeOnDiskBytes,
          whereLeftOff: '',
          source: 'steam_local',
          updatedAt: now,
        });
      } catch {
        // skip malformed manifest
      }
    }
  }

  return found;
}

export function getScreenshotAllowedRoots(steamRoot: string): string[] {
  if (!steamRoot) return [];
  const userdata = path.join(steamRoot, 'userdata');
  if (!fs.existsSync(userdata)) return [];
  return [userdata];
}

export function scanLocalSteamScreenshots(
  steamRoot: string,
  filterAppId?: number
): LocalScreenshot[] {
  const userdata = path.join(steamRoot, 'userdata');
  if (!fs.existsSync(userdata)) return [];

  const screenshots: LocalScreenshot[] = [];
  let accountDirs: string[] = [];
  try {
    accountDirs = fs.readdirSync(userdata);
  } catch {
    return [];
  }

  for (const acc of accountDirs) {
    if (!/^\d+$/.test(acc)) continue;
    const remoteDir = path.join(userdata, acc, '760', 'remote');
    if (!fs.existsSync(remoteDir)) continue;

    let appDirs: string[] = [];
    try {
      appDirs = fs.readdirSync(remoteDir);
    } catch {
      continue;
    }

    for (const appDir of appDirs) {
      if (!/^\d+$/.test(appDir)) continue;
      const appId = Number(appDir);
      if (filterAppId && appId !== filterAppId) continue;

      const shotsDir = path.join(remoteDir, appDir, 'screenshots');
      if (!fs.existsSync(shotsDir)) continue;

      let files: string[] = [];
      try {
        files = fs.readdirSync(shotsDir);
      } catch {
        continue;
      }

      for (const f of files) {
        if (!/\.(png|jpe?g|webp)$/i.test(f)) continue;
        const fullPath = path.join(shotsDir, f);
        try {
          const stat = fs.statSync(fullPath);
          screenshots.push({
            id: `${appId}-${f}`,
            appId,
            filePath: fullPath,
            mediaUrl: `questa-media://screenshot?path=${encodeURIComponent(fullPath)}`,
            createdAt: stat.mtime.toISOString(),
          });
        } catch {
          // ignore unreadable screenshot
        }
      }
    }
  }

  return screenshots
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 120);
}
