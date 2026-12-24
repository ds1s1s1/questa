import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatSteamLastPlayed,
  sanitizeScopedProfileCss,
  validateProfileThemeImport,
  type SyncPayload,
} from '@khatma/shared';
import { KhatmaDatabase } from '../electron/db.js';
import {
  resolveDistAssetPath,
  validateExternalUrl,
  validateHttpsLink,
  validateSafeImagePath,
  validateSteamId,
  validateUsername,
} from '../electron/security.js';
import { decryptBackup, encryptBackup } from '../electron/backup.js';
import {
  isNonGameSteamTool,
  parseSteamHiddenFromSources,
  parseVdf,
} from '../electron/steamLocal.js';
import { parseSteamProfileHtml } from '../electron/steamApi.js';
import { DiskImageCache, validateCacheImageUrl } from '../electron/imageCache.js';
import {
  estimateHoursHeuristic,
  normalizeGameTitleForHltb,
  scoreHltbMatch,
} from '../electron/metadataHydrator.js';

describe('desktop security validators', () => {
  it('allows safe steam://run and whitelisted https URLs only', () => {
    expect(validateExternalUrl('steam://run/367520')).toBe('steam://run/367520');
    expect(validateExternalUrl('https://www.backloggd.com/u/player/')).toBe(
      'https://www.backloggd.com/u/player/'
    );
    expect(validateExternalUrl('https://store.steampowered.com/app/367520')).toBe(
      'https://store.steampowered.com/app/367520'
    );

    expect(() => validateExternalUrl('javascript:alert(1)')).toThrow();
    expect(() => validateExternalUrl('file:///C:/Windows/System32/calc.exe')).toThrow();
    expect(() => validateExternalUrl('steam://run/367520;calc')).toThrow();
    expect(() => validateExternalUrl('https://evil.example.com/phish')).toThrow();
  });

  it('accepts other links only over https and without a hidden login part', () => {
    expect(validateHttpsLink('https://www.twitch.tv/someone')).toBe('https://www.twitch.tv/someone');
    for (const bad of [
      'http://example.com',
      'javascript:alert(1)',
      'file:///C:/Windows/System32/calc.exe',
      'ms-settings:privacy',
      'https://store.steampowered.com@evil.example/login',
      `https://example.com/${'a'.repeat(600)}`,
      '',
      undefined as unknown as string,
    ]) {
      expect(() => validateHttpsLink(bad), bad).toThrow('https');
    }
  });

  it('prevents path traversal outside Steam screenshot directories', () => {
    const allowed = ['C:\\Program Files (x86)\\Steam\\userdata'];
    const valid = 'C:\\Program Files (x86)\\Steam\\userdata\\12345\\760\\remote\\367520\\screenshots\\shot.jpg';
    expect(validateSafeImagePath(valid, allowed)).toBe(path.resolve(valid));

    expect(() =>
      validateSafeImagePath(
        'C:\\Program Files (x86)\\Steam\\userdata\\..\\..\\Windows\\win.ini',
        allowed
      )
    ).toThrow();
    expect(() =>
      validateSafeImagePath(
        'C:\\Program Files (x86)\\Steam\\userdata\\12345\\payload.exe',
        allowed
      )
    ).toThrow();
  });

  it('validates 17-digit SteamID64 and clean usernames', () => {
    expect(validateSteamId('76561198000000000')).toBe('76561198000000000');
    expect(() => validateSteamId('12345')).toThrow();
    expect(() => validateSteamId('7656119800000000a')).toThrow();

    expect(validateUsername('khatma_player.1')).toBe('khatma_player.1');
    expect(() => validateUsername('../admin')).toThrow();
  });

  it('resolves questa-app:// assets strictly inside dist root', () => {
    const distRoot = 'A:\\steam sch\\apps\\desktop\\dist';
    expect(resolveDistAssetPath('questa-app://app/', distRoot)).toBe(
      path.resolve(distRoot, 'index.html')
    );
    expect(resolveDistAssetPath('questa-app://app/assets/index-123.js', distRoot)).toBe(
      path.resolve(distRoot, 'assets', 'index-123.js')
    );
    expect(() =>
      resolveDistAssetPath('questa-app://app/../../electron/main.js', distRoot)
    ).toThrow();
    expect(() => resolveDistAssetPath('questa-app://app/..%5C..%5Csecrets.bin', distRoot)).toThrow();
    // A drive letter has no '..' or backslash, so only the final folder check stops it
    expect(() => resolveDistAssetPath('questa-app://app/C:/Windows/win.ini', distRoot)).toThrow();
    expect(() => resolveDistAssetPath('questa-app://evil/index.html', distRoot)).toThrow();
  });

  it('filters non-game Steam tools like SteamVR and Proton', () => {
    expect(isNonGameSteamTool(250820, 'SteamVR')).toBe(true);
    expect(isNonGameSteamTool(228980, 'Steamworks Common Redistributables')).toBe(true);
    expect(isNonGameSteamTool(250820, 'appid_250820')).toBe(true);
    expect(isNonGameSteamTool(1493710, 'Proton Experimental')).toBe(true);
    expect(isNonGameSteamTool(999999, 'An Eggstremely Hard Game: Demo', true)).toBe(true);
    expect(isNonGameSteamTool(590830, 's&box editor')).toBe(true);
    expect(isNonGameSteamTool(1946160, 'Starfield Creation Kit')).toBe(true);
    expect(isNonGameSteamTool(444444, 'Hollow Knight Official Soundtrack')).toBe(true);
    expect(isNonGameSteamTool(444445, 'Cyberpunk 2077 Benchmark')).toBe(true);
    expect(isNonGameSteamTool(444446, 'Game Wallpapers')).toBe(true);
    expect(isNonGameSteamTool(444447, 'Source Dedicated Server')).toBe(true);
    expect(isNonGameSteamTool(367520, 'Hollow Knight')).toBe(false);
    expect(isNonGameSteamTool(1082430, 'Before Your Eyes')).toBe(false);
  });

  it('extracts Steam hidden games from sharedconfig.vdf and cloudstorage JSON', () => {
    const vdf = `"UserRoamingConfigStore" { "Software" { "Valve" { "Steam" { "apps" { "12345" { "Hidden" "1" } "67890" { "tags" { "0" "hidden" } } "367520" { "LastPlayed" "1" } } } } } }`;
    const cloud = JSON.stringify([
      ['user-collections.hidden', { value: JSON.stringify({ id: 'hidden', added: [55555, 77777] }) }],
      ['user-collections.fav', { value: JSON.stringify({ id: 'fav', added: [367520] }) }],
    ]);
    const hidden = parseSteamHiddenFromSources(vdf, cloud);
    expect(hidden.has(12345)).toBe(true);
    expect(hidden.has(67890)).toBe(true);
    expect(hidden.has(55555)).toBe(true);
    expect(hidden.has(77777)).toBe(true);
    expect(hidden.has(367520)).toBe(false);
  });
});

describe('AES-256-GCM encrypted backup', () => {
  it('encrypts and decrypts payload and rejects wrong passphrase', () => {
    const sample: SyncPayload = {
      profile: {
        uid: 'u1',
        username: 'tester',
        displayName: 'Tester',
        avatarUrl: '',
        bannerUrl: '',
        bio: 'hi',
        themeAccent: '#22d3ee',
        steamId: '76561198000000000',
        backloggdUsername: 'tester',
        isPublic: true,
        showcaseAppIds: [],
        stats: {
          completedCount: 1,
          totalHoursLogged: 10,
          xp: 200,
          rankTitleAr: 'مبتدئ',
          rankTitleEn: 'Rookie',
          streakDays: 1,
        },
        updatedAt: '2026-11-28T00:00:00Z',
      },
      games: [],
      seasons: [],
      sessions: [],
      exportedAt: '2026-11-28T00:00:00Z',
    };

    const encrypted = encryptBackup(sample, 'super-secret-pass');
    expect(encrypted).not.toContain('76561198000000000');

    const restored = decryptBackup(encrypted, 'super-secret-pass');
    expect(restored.profile.username).toBe('tester');

    expect(() => decryptBackup(encrypted, 'wrong-passphrase')).toThrow();
  });
});

describe('Steam VDF/ACF parser', () => {
  it('parses appmanifest ACF files accurately', () => {
    const acf = `
"AppState"
{
  "appid" "367520"
  "name" "Hollow Knight"
  "installdir" "Hollow Knight"
  "SizeOnDisk" "9500000000"
}`;
    const parsed = parseVdf(acf) as { AppState: Record<string, string> };
    expect(parsed.AppState.appid).toBe('367520');
    expect(parsed.AppState.name).toBe('Hollow Knight');
    expect(parsed.AppState.SizeOnDisk).toBe('9500000000');
  });
});

describe('Steam profile HTML mirror parser & XSS sanitization', () => {
  it('extracts ordered dynamic showcases, strips script/XSS tags, and excludes Inventory', () => {
    const sampleHtml = `
      <div class="profile_page MidnightTheme">
        <div class="header_real_name"><bdi>Tariq <script>alert(1)</script></bdi></div>
        <div class="profile_summary">Completionist &amp; RPG fan<script>evil()</script></div>
        <div class="favorite_badge">
          <img src="https://community.fastly.steamstatic.com/public/images/badges/13_gamecollector/500_80.png" />
          <div class="name">Director of Acquisitions</div>
          <div class="xp">450 XP</div>
        </div></div>
        <div class="profile_customization myfavoritegame">
          <div class="profile_customization_header">Favorite Game</div>
          <div class="favoritegame_showcase_game">
            <a class="whiteLink" href="https://store.steampowered.com/app/367520">Hollow Knight</a>
            <img src="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/367520/capsule_184x69.jpg" />
          </div>
          <div class="showcase_stat"><div class="value">82</div><div class="label">Hours played</div></div>
        </div>
        <div class="profile_customization customtext">
          <div class="profile_customization_header">Custom Info Box</div>
          <div class="showcase_notes">Hello<br/><img src=x onerror=alert(1)>Safe Line</div>
        </div>
        <span class="count_link_label">Badges</span><span class="profile_count_link_total">231</span>
        <span class="count_link_label">Games</span><span class="profile_count_link_total">584</span>
        <span class="count_link_label">Friends</span><span class="profile_count_link_total">57</span>
        <span class="count_link_label">Inventory</span><span class="profile_count_link_total">999</span>
      </div>
    `;

    const parsed = parseSteamProfileHtml(sampleHtml);
    expect(parsed.privacyState).toBe('public');
    expect(parsed.themeColor).toBe('#38bdf8');
    expect(parsed.realName).toBe('Tariq');
    expect(parsed.bioSummary).toBe('Completionist & RPG fan');
    expect(parsed.featuredBadge?.title).toBe('Director of Acquisitions');
    expect(parsed.showcases.map((s) => s.type)).toEqual(['favorite_game', 'custom_info_box']);
    expect(parsed.showcases[0].items[0].title).toBe('Hollow Knight');
    expect(parsed.showcases[1].textLines?.join(' ')).not.toContain('<script');
    expect(parsed.showcases[1].textLines?.join(' ')).not.toContain('onerror');
    expect(parsed.sidebarCounts.games).toBe(584);
    expect(parsed.sidebarCounts.badges).toBe(231);
    expect(parsed.sidebarCounts.friends).toBe(57);
    expect('inventory' in parsed.sidebarCounts).toBe(false);
  });

  it('detects private profiles gracefully', () => {
    const privateHtml = `<div class="profile_private_info">This profile is private.</div>`;
    expect(parseSteamProfileHtml(privateHtml).privacyState).toBe('private_or_friends_only');
  });

  it('extracts top friends from friendBlock, review showcase real game title, artwork showcase, workshop/artwork counts, and empty bio', () => {
    const html = `
      <div class="profile_page DarkModeTheme">
        <div class="profile_summary">No information given.</div>
        <div class="profile_customization review_showcase">
          <div class="profile_customization_header">Review Showcase</div>
          <div class="showcase_item_detail_title"><a href="https://store.steampowered.com/app/22380">Fallout: New Vegas</a></div>
          <div class="hours">112.4 hrs on record</div>
          <div class="title">Recommended</div>
          <div class="showcase_notes">Patrolling the Mojave almost makes you wish for a nuclear winter.</div>
        </div>
        <div class="profile_customization artwork_showcase">
          <div class="profile_customization_header">Featured Artwork Showcase</div>
          <div class="screenshot_showcase_primary">
            <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=12345">
              <img src="https://steamuserimages-a.akamaihd.net/ugc/999/ART1/" />
            </a>
          </div>
        </div>
        <span class="count_link_label">Games</span><span class="profile_count_link_total">584</span>
        <span class="count_link_label">Screenshots</span><span class="profile_count_link_total">7</span>
        <span class="count_link_label">Workshop Items</span><span class="profile_count_link_total">2</span>
        <span class="count_link_label">Reviews</span><span class="profile_count_link_total">31</span>
        <span class="count_link_label">Artwork</span><span class="profile_count_link_total">2</span>
        <div class="profile_friend_links">
          <span class="profile_count_link_total">57</span>
          <div class="friendBlock persona in-game" data-miniprofile="101">
            <a class="friendBlockLinkOverlay" href="https://steamcommunity.com/profiles/76561198000000101"></a>
            <div class="playerAvatar"><img src="https://avatars.fastly.steamstatic.com/abc_medium.jpg" /></div>
            <div class="friendBlockContent">MahaV<br><span class="friendSmallText">In-Game<br>FINAL FANTASY VII REMAKE</span></div>
            <span class="friendPlayerLevelNum">91</span>
          </div>
          <div class="friendBlock persona online" data-miniprofile="102">
            <a class="friendBlockLinkOverlay" href="https://steamcommunity.com/id/anubis"></a>
            <div class="playerAvatar"><img src="https://avatars.fastly.steamstatic.com/def_medium.jpg" /></div>
            <div class="friendBlockContent">Anubis<br><span class="friendSmallText">Online</span></div>
            <span class="friendPlayerLevelNum">70</span>
          </div>
        </div>
      </div>
    `;

    const parsed = parseSteamProfileHtml(html);
    expect(parsed.bioSummary).toBeUndefined();
    expect(parsed.sidebarCounts.games).toBe(584);
    expect(parsed.sidebarCounts.screenshots).toBe(7);
    expect(parsed.sidebarCounts.workshopItems).toBe(2);
    expect(parsed.sidebarCounts.reviews).toBe(31);
    expect(parsed.sidebarCounts.artwork).toBe(2);
    expect(parsed.sidebarCounts.friends).toBe(57);

    expect(parsed.topFriends).toHaveLength(2);
    expect(parsed.topFriends[0].name).toBe('MahaV');
    expect(parsed.topFriends[0].level).toBe(91);
    expect(parsed.topFriends[0].personaState).toBe(1);
    expect(parsed.topFriends[0].currentGame).toContain('FINAL FANTASY VII REMAKE');
    expect(parsed.topFriends[1].name).toBe('Anubis');
    expect(parsed.topFriends[1].level).toBe(70);

    const review = parsed.showcases.find((s) => s.type === 'review_showcase');
    expect(review?.items[0]?.appId).toBe(22380);
    expect(review?.items[0]?.title).toBe('Fallout: New Vegas');
    expect(review?.reviewRecommended).toBe(true);
    expect(review?.textLines?.join(' ')).toContain('Patrolling the Mojave');

    const artwork = parsed.showcases.find((s) => s.type === 'artwork_showcase');
    expect(artwork?.items).toHaveLength(1);
    expect(artwork?.items[0]?.imageUrl).toContain('ART1');
  });

  it('parses real Steam inline background, myart 506+100 artwork, recommendation_showcase with nested favoritegame_showcase_game, and data-miniprofile before class', () => {
    const realStyleHtml = `
      <div class="no_header profile_page has_profile_background" style="background-image: url( 'https://shared.fastly.steamstatic.com/community_assets/images/items/323720/bg.jpg' );">
        <div class="profile_customization_area">
          <div class="profile_customization myart">
            <div class="profile_customization_header">Artwork Showcase</div>
            <div class="profile_customization_block">
              <div class="screenshot_showcase">
                <div class="screenshot_showcase_primary">
                  <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=111">
                    <img src="https://images.steamusercontent.com/ugc/1/MAIN506/" />
                  </a>
                </div>
                <div class="screenshot_showcase_rightcol">
                  <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=222">
                    <img src="https://images.steamusercontent.com/ugc/2/SIDE100/" />
                  </a>
                </div>
              </div>
            </div>
          </div>
          <div data-panel="{}" class="profile_customization">
            <div class="profile_customization_header">Review Showcase</div>
            <div class="profile_customization_block">
              <div class="recommendation_showcase">
                <div class="favoritegame_showcase_game">
                  <div class="favorite_game_cap"><a href="https://steamcommunity.com/app/22380"><img src="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22380/capsule_184x69.jpg" /></a></div>
                  <div class="showcase_item_detail_title"><a class="whiteLink" href="https://steamcommunity.com/app/22380">Fallout: New Vegas</a></div>
                  <div class="favorite_game_playtime">89 Hours played</div>
                </div>
                <div class="showcase_notes">Best RPG choice and consequence ever made.</div>
              </div>
            </div>
          </div>
        </div>
        <div class="profile_badges_badge" data-tooltip-html="Director of Acquisitions<br>584 games">
          <img src="https://community.fastly.steamstatic.com/public/images/badges/13_gamecollector/500_80.png" />
        </div>
        <div data-miniprofile="555" class="friendBlock persona online">
          <a href="https://steamcommunity.com/id/pal1"></a>
          <div class="playerAvatar online"><img src="https://avatars.fastly.steamstatic.com/pal1.jpg" /></div>
          <div class="friendBlockContent">PalOne<br><span class="friendSmallText">Online</span></div>
          <span class="friendPlayerLevelNum">64</span>
        </div>
      </div>
    `;

    const parsed = parseSteamProfileHtml(realStyleHtml);
    expect(parsed.backgroundUrl).toBe('https://shared.fastly.steamstatic.com/community_assets/images/items/323720/bg.jpg');
    expect(parsed.showcases.map((s) => s.type)).toEqual(['artwork_showcase', 'review_showcase']);
    expect(parsed.showcases[0].items).toHaveLength(2);
    expect(parsed.showcases[0].items[0].imageUrl).toContain('MAIN506');
    expect(parsed.showcases[0].items[1].imageUrl).toContain('SIDE100');
    expect(parsed.showcases[1].items[0].title).toBe('Fallout: New Vegas');
    expect(parsed.showcases[1].reviewHours).toBe('89 Hours played');
    expect(parsed.showcases[1].textLines?.[0]).toContain('Best RPG');
    expect(parsed.topBadges[0]?.title).toBe('Director of Acquisitions');
    expect(parsed.topFriends[0]?.name).toBe('PalOne');
    expect(parsed.topFriends[0]?.level).toBe(64);
  });

  it('never leaks raw ">" text or duplicate Recent Activity blocks into showcases[]', () => {
    const htmlWithRecent = `
      <div class="profile_page">
        <div class="profile_customization myart">
          <div class="profile_customization_header">Artwork Showcase</div>
          <div class="screenshot_showcase_primary">
            <img src="https://images.steamusercontent.com/ugc/1/ART/" />
          </div>
        </div>
        <div class="profile_customization">
          <div class="profile_recentgame_header profile_customization_header">
            <div>Recent Activity</div>
            <div class="recentgame_quicklinks">17.3 hours past 2 weeks</div>
          </div>
          <div class="recent_games">
            <div class="recent_game">
              <div class="game_name"><a href="https://steamcommunity.com/app/367520">Hollow Knight</a></div>
              <div class="game_info_details">131 hrs on record<br>last played on 25 Nov</div>
            </div>
          </div>
        </div>
      </div>
    `;

    const parsed = parseSteamProfileHtml(htmlWithRecent);
    expect(parsed.showcases.map((s) => s.type)).toEqual(['artwork_showcase']);
    expect(
      parsed.showcases.some(
        (s) =>
          /recent activity/i.test(s.title) ||
          (s.textLines ?? []).some((l) => l.trim() === '>' || /hours past 2 weeks/i.test(l))
      )
    ).toBe(false);
    expect(formatSteamLastPlayed('25 Nov', 'ar')).toBe('25 نوفمبر');
    expect(formatSteamLastPlayed('27 Nov, 2026', 'ar')).toBe('27 نوفمبر 2026');
    expect(formatSteamLastPlayed('25 Nov', 'en')).toBe('Nov 25');
  });
});

describe('No mock friends in runtime code & debounced async SQLite persistence', () => {
  it('ensures zero fake/mock friend names exist in runtime desktop/web source code', () => {
    const srcDirs = [
      path.resolve(__dirname, '..', 'src'),
      path.resolve(__dirname, '..', '..', 'web', 'src'),
    ];
    const forbidden = [/فهد\s*[—–-]\s*صياد السولز/, /عمر\s*[—–-]\s*عشاق الإندي/, /SAMPLE_FRIENDS/];

    const walk = (dir: string): string[] => {
      if (!fs.existsSync(dir)) return [];
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    for (const root of srcDirs) {
      for (const file of walk(root)) {
        const content = fs.readFileSync(file, 'utf8');
        for (const pattern of forbidden) {
          expect(content, `Mock pattern ${pattern} leaked in ${file}`).not.toMatch(pattern);
        }
      }
    }
  });

  it('flushes sql.js asynchronously via debounced atomic write without data loss', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'questa-db-async-'));
    try {
      const db1 = new KhatmaDatabase(tmpDir);
      await db1.init();
      db1.saveProfile({ ...db1.getProfile(), displayName: 'AsyncPersistCheck', bio: '' });
      await db1.flushAsync();
      db1.close();

      const db2 = new KhatmaDatabase(tmpDir);
      await db2.init();
      expect(db2.getProfile().displayName).toBe('AsyncPersistCheck');
      expect(db2.getProfile().bio).toBe('');
      db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Profile Customizer CSS sanitizer & .questaprofile.json validation', () => {
  it('strips @import, javascript:, url(), expression(), and scopes valid CSS inside .questa-profile-root', () => {
    const hostile = `
      @import url("https://evil.example/x.css");
      .questa-profile-name { color: #ffd700; background-image: url("https://evil.example/track.png"); }
      body { width: expression(alert(1)); }
      </style><script>alert(1)</script>
      .card, .box { letter-spacing: 0.05em; }
    `;
    const safe = sanitizeScopedProfileCss(hostile);
    expect(safe).not.toContain('@import');
    expect(safe).not.toContain('evil.example');
    expect(safe).not.toContain('expression(');
    expect(safe).not.toContain('<script');
    expect(safe).toContain('.questa-profile-root .questa-profile-name');
    expect(safe).toContain('color: #ffd700');
    expect(safe).toContain('.questa-profile-root .card, .questa-profile-root .box');
  });

  it('validates and clamps imported .questaprofile.json themes and rejects malformed/oversized payloads', () => {
    const valid = validateProfileThemeImport(
      JSON.stringify({
        schemaVersion: 1,
        customization: {
          preset: 'steam-transparent',
          headerOpacity: 999,
          backgroundOffsetY: -999,
          avatarSize: 20,
          customCss: '@import "x"; .title { color: #ffffff; }',
        },
      })
    );
    expect(valid.headerOpacity).toBe(100);
    expect(valid.backgroundOffsetY).toBe(-150);
    expect(valid.avatarSize).toBe(112);
    expect(valid.customCss).toBe('.questa-profile-root .title { color: #ffffff; }');

    expect(() => validateProfileThemeImport('not json')).toThrow();
    expect(() => validateProfileThemeImport(JSON.stringify({ hello: 'world' }))).toThrow();
    expect(() => validateProfileThemeImport('a'.repeat(210_000))).toThrow();
  });
});

describe('DiskImageCache SSRF guard & HLTB fallback helpers', () => {
  it('blocks non-HTTPS, localhost, private IPs, and untrusted hosts', () => {
    expect(
      validateCacheImageUrl(
        'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/367520/library_600x900.jpg'
      )
    ).toContain('367520');
    expect(() => validateCacheImageUrl('http://shared.fastly.steamstatic.com/a.jpg')).toThrow();
    expect(() => validateCacheImageUrl('https://127.0.0.1/secret.png')).toThrow();
    expect(() => validateCacheImageUrl('https://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateCacheImageUrl('https://localhost/image.png')).toThrow();
    expect(() => validateCacheImageUrl('https://evil.example.com/cover.jpg')).toThrow();
  });

  it('evicts oldest cached images when exceeding LRU ceiling', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'questa-cache-test-'));
    try {
      const cache = new DiskImageCache(tmpDir, 120);
      const dir = path.join(tmpDir, 'image-cache');
      fs.writeFileSync(path.join(dir, 'old.img'), Buffer.alloc(80));
      fs.writeFileSync(
        path.join(dir, 'old.json'),
        JSON.stringify({ url: 'https://a', mime: 'image/jpeg', size: 80, lastAccessMs: 1000 })
      );
      fs.writeFileSync(path.join(dir, 'new.img'), Buffer.alloc(80));
      fs.writeFileSync(
        path.join(dir, 'new.json'),
        JSON.stringify({ url: 'https://b', mime: 'image/jpeg', size: 80, lastAccessMs: 9000 })
      );
      await cache.evictIfNeeded();
      expect(fs.existsSync(path.join(dir, 'old.img'))).toBe(false);
      expect(fs.existsSync(path.join(dir, 'new.img'))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('normalizes titles and provides genre-aware HLTB heuristic fallbacks', () => {
    expect(normalizeGameTitleForHltb('The Witcher 3: Wild Hunt - GOTY™')).toBe(
      'The Witcher 3 Wild Hunt'
    );
    const rpg = estimateHoursHeuristic('Elden Ring', ['RPG'], ['Open World']);
    const puzzle = estimateHoursHeuristic('Inside', ['Puzzle', 'Indie'], []);
    expect(rpg.mainHours).toBeGreaterThan(puzzle.mainHours);
    expect(scoreHltbMatch('Before Your Eyes', 'Before Your Eyes')).toBe(100);
    expect(scoreHltbMatch('DREDGE', 'Dredge')).toBe(100);
    expect(scoreHltbMatch('Unpacking', 'Unpacking')).toBe(100);
    expect(scoreHltbMatch('Before Your Eyes', 'Eyes of War')).toBeLessThan(60);
    expect(rpg.completionistHours).toBeGreaterThan(rpg.extrasHours);
  });
});
