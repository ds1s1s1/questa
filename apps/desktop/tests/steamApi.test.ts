import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@khatma/shared';
import {
  decodeHtmlEntities,
  fetchFullSteamProfile,
  fetchOwnedSteamGames,
  fetchPlayerAchievements,
  fetchSteamFriendsList,
  resolveSteamInput,
} from '../electron/steamApi.js';
import { errorText } from '../src/lib/errorText.js';
import { profileFromSteam } from '../src/lib/steamProfile.js';

const ID = '76561190000000001';
const KEY = 'FAKE-KEY-0123456789';

type Reply = { status?: number; json?: unknown; body?: string } | 'offline';

/** Answers every request from a list of URL parts, so no test touches the network. */
function steam(replies: Record<string, Reply | ((url: URL) => Reply)>): string[] {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    asked.push(input);
    const part = Object.keys(replies).find((k) => input.includes(k));
    let reply: Reply = part ? (replies[part] as Reply) : { status: 404 };
    if (typeof reply === 'function') reply = (reply as (url: URL) => Reply)(new URL(input));
    if (reply === 'offline') throw new TypeError('fetch failed');
    return new Response(reply.body ?? JSON.stringify(reply.json ?? {}), { status: reply.status ?? 200 });
  });
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe('Steam answers that are not a game list', () => {
  const cases: Array<[string, Reply, RegExp]> = [
    ['a wrong key (403)', { status: 403 }, /key/],
    ['an expired key (401)', { status: 401 }, /key/],
    ['too many requests (429)', { status: 429 }, /minute/],
    ['a Steam outage (503)', { status: 503 }, /not responding/],
    ['no internet', 'offline', /internet/],
    ['a web page instead of data', { body: '<html>maintenance</html>' }, /reach Steam/],
    ['a private library', { json: { response: {} } }, /Game details/],
  ];
  it.each(cases)('explains %s and never shows the key', async (_name, reply, expected) => {
    steam({ GetOwnedGames: reply });
    const err = await fetchOwnedSteamGames(ID, KEY).catch((e) => e);
    expect(err.message).toMatch(expected);
    expect(err.ar).toMatch(/[\u0600-\u06ff]/);
    expect(err.message + err.ar).not.toContain(KEY);
  });

  it('accepts an account that owns no games', async () => {
    steam({ GetOwnedGames: { json: { response: { game_count: 0 } } } });
    await expect(fetchOwnedSteamGames(ID, KEY)).resolves.toEqual([]);
  });

  it('skips games without a name', async () => {
    steam({
      GetOwnedGames: {
        json: { response: { game_count: 2, games: [{ appid: 10 }, { appid: 20, name: ' لعبة ' }] } },
      },
    });
    const games = await fetchOwnedSteamGames(ID, KEY);
    expect(games.map((g) => g.title)).toEqual(['لعبة']);
  });

  it('shows no achievements for a game that has none (400)', async () => {
    steam({ GetPlayerAchievements: { status: 400 }, GetSchemaForGame: { json: {} } });
    await expect(fetchPlayerAchievements(ID, 10, KEY)).resolves.toEqual([]);
  });
});

describe('friends', () => {
  it('loads every friend, 100 per request', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => String(76561190000000100n + BigInt(i)));
    const asked = steam({
      GetFriendList: { json: { friendslist: { friends: ids.map((steamid) => ({ steamid })) } } },
      GetPlayerSummaries: (url) => ({
        json: {
          response: {
            players: url.searchParams
              .get('steamids')!
              .split(',')
              .slice(0, 100)
              .map((steamid) => ({ steamid, personaname: steamid, avatarfull: '' })),
          },
        },
      }),
    });
    expect(await fetchSteamFriendsList(ID, KEY)).toHaveLength(250);
    expect(asked.filter((u) => u.includes('GetPlayerSummaries'))).toHaveLength(3);
  });
});

describe('profile sync with only part of the answers', () => {
  const summary = { json: { response: { players: [{ personaname: 'Tester', avatarfull: 'https://a/b.jpg' }] } } };
  const prev = {
    displayName: 'Old',
    bio: 'my bio',
    steamLevel: 42,
    steamXp: 9000,
    steamOwnedGamesCount: 300,
    steamTotalHours: 1234,
    steamFriendsCount: 17,
  } as UserProfile;

  it('keeps the last good numbers when Steam limits the other requests', async () => {
    steam({ GetPlayerSummaries: summary, 'api.steampowered.com': { status: 429 }, 'steamcommunity.com': 'offline' });
    const next = profileFromSteam((await fetchFullSteamProfile(ID, KEY)) as never, prev);
    expect(next).toMatchObject({
      displayName: 'Tester',
      bio: 'my bio',
      steamLevel: 42,
      steamXp: 9000,
      steamOwnedGamesCount: 300,
      steamTotalHours: 1234,
      steamFriendsCount: 17,
    });
  });

  it('takes the new numbers when Steam does answer, zero included', async () => {
    steam({
      GetPlayerSummaries: summary,
      GetSteamLevel: { json: { response: { player_level: 0 } } },
      GetOwnedGames: { json: { response: { game_count: 1, games: [{ appid: 5, name: 'A', playtime_forever: 120 }] } } },
      'api.steampowered.com': { json: { response: {} } },
      'steamcommunity.com': { body: '<html></html>' },
    });
    const next = profileFromSteam((await fetchFullSteamProfile(ID, KEY)) as never, prev);
    expect(next).toMatchObject({ steamLevel: 0, steamOwnedGamesCount: 1, steamTotalHours: 2, bio: '' });
  });

  it('says so when the account does not exist', async () => {
    steam({ GetPlayerSummaries: { json: { response: { players: [] } } }, steam: { json: {} } });
    await expect(fetchFullSteamProfile(ID, KEY)).rejects.toThrow('no Steam account');
  });
});

describe('Steam ID input', () => {
  it('finds the ID in a link without a request and explains the rest', async () => {
    const asked = steam({ ResolveVanityURL: { json: { response: { success: 42 } } } });
    await expect(resolveSteamInput(`https://steamcommunity.com/profiles/${ID}/`)).resolves.toBe(ID);
    await expect(resolveSteamInput('someone')).rejects.toThrow('Web API key');
    expect(asked).toEqual([]);
    await expect(resolveSteamInput('someone', KEY)).rejects.toThrow('no Steam account');
  });
});

describe('text helpers', () => {
  it('decodes an entity once, so shown text cannot turn into markup', () => {
    expect(decodeHtmlEntities('Tom &amp; Jerry &lt;3')).toBe('Tom & Jerry <3');
    expect(decodeHtmlEntities('&amp;lt;script&amp;gt;')).toBe('&lt;script&gt;');
  });

  it('removes the Electron wrapper from error messages', () => {
    const wrapped = new Error("Error invoking remote method 'steam:syncApi': Error: Try again later.");
    expect(errorText(wrapped)).toBe('Try again later.');
    expect(errorText('plain')).toBe('plain');
  });
});
