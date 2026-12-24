import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getSteamLibraryPaths,
  parseVdf,
  readSteamHiddenAppIds,
  scanInstalledSteamGames,
} from '../electron/steamLocal.js';

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'questa-steam-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const manifest = (lib: string, id: number, name: string) =>
  write(
    path.join(lib, 'steamapps', `appmanifest_${id}.acf`),
    `"AppState"\n{\n\t"appid"\t\t"${id}"\n\t"name"\t\t"${name}"\n\t"installdir"\t\t"dir${id}"\n\t"SizeOnDisk"\t\t"1024"\n}\n`
  );
const escaped = (p: string) => p.replace(/\\/g, '\\\\');

describe('Steam folder scan', () => {
  it('finds games in several libraries, with Arabic folders and a missing drive', () => {
    const steam = path.join(root, 'Steam');
    const second = path.join(root, 'ألعاب ستيم');
    manifest(steam, 10, 'First');
    manifest(second, 20, 'لعبة \\"الثانية\\"');
    manifest(second, 10, 'First again');
    write(
      path.join(steam, 'steamapps', 'libraryfolders.vdf'),
      `"libraryfolders"\n{\n"0"\n{\n"path" "${escaped(steam)}"\n}\n"1"\n{\n"path" "${escaped(second)}"\n}\n"2"\n{\n"path" "Q:\\\\Gone"\n}\n}`
    );
    expect(getSteamLibraryPaths(steam)).toEqual([steam, second]);
    const games = scanInstalledSteamGames(steam);
    expect(games.map((g) => [g.appId, g.title])).toEqual([
      [10, 'First'],
      [20, 'لعبة "الثانية"'],
    ]);
  });

  it('skips broken manifests and keeps the rest', () => {
    write(path.join(root, 'steamapps', 'appmanifest_1.acf'), '"AppState" { "appid" "1" "name');
    write(path.join(root, 'steamapps', 'appmanifest_2.acf'), '\u0000\u0000\u0000');
    write(path.join(root, 'steamapps', 'appmanifest_3.acf'), '');
    manifest(root, 40, 'Good');
    expect(scanInstalledSteamGames(root).map((g) => g.title)).toContain('Good');
  });

  it('still scans the main library when libraryfolders.vdf cannot be read', () => {
    manifest(root, 50, 'Main');
    fs.mkdirSync(path.join(root, 'steamapps', 'libraryfolders.vdf'));
    expect(scanInstalledSteamGames(root).map((g) => g.title)).toEqual(['Main']);
  });

  it('answers an empty list for a folder that does not exist', () => {
    expect(scanInstalledSteamGames(path.join(root, 'nope'))).toEqual([]);
    expect(readSteamHiddenAppIds(path.join(root, 'nope')).size).toBe(0);
  });

  it('survives unbalanced braces and deep nesting', () => {
    expect(parseVdf('}}}"a" "1"')).toEqual({ a: '1' });
    expect(parseVdf('"a" { "b" "2"')).toEqual({ a: { b: '2' } });
    expect(() => parseVdf('"k" {'.repeat(50_000))).not.toThrow();
  });
});
