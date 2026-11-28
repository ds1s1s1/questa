import fs from 'node:fs';
import path from 'node:path';
import { safeStorage } from 'electron';
import { writeAtomicFile } from './backup.js';

export interface StoredSecrets {
  steamApiKey?: string;
  steamGridDbKey?: string;
}

export interface SecretStatus {
  hasSteamApiKey: boolean;
  hasSteamGridDbKey: boolean;
}

export class SecretsVault {
  private readonly filePath: string;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, 'secrets.bin');
  }

  private readAll(): StoredSecrets {
    if (!fs.existsSync(this.filePath)) return {};
    try {
      const raw = fs.readFileSync(this.filePath);
      if (safeStorage.isEncryptionAvailable()) {
        const json = safeStorage.decryptString(raw);
        return JSON.parse(json) as StoredSecrets;
      }
      return {};
    } catch {
      return {};
    }
  }

  private writeAll(secrets: StoredSecrets): void {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('OS encryption (DPAPI safeStorage) is unavailable');
    }
    const encrypted = safeStorage.encryptString(JSON.stringify(secrets));
    writeAtomicFile(this.filePath, encrypted);
  }

  getStatus(): SecretStatus {
    const s = this.readAll();
    return {
      hasSteamApiKey: Boolean(s.steamApiKey),
      hasSteamGridDbKey: Boolean(s.steamGridDbKey),
    };
  }

  getSteamApiKey(): string | undefined {
    return this.readAll().steamApiKey;
  }

  getSteamGridDbKey(): string | undefined {
    return this.readAll().steamGridDbKey;
  }

  setSecrets(update: Partial<StoredSecrets>): SecretStatus {
    const current = this.readAll();
    const next: StoredSecrets = { ...current };
    if (update.steamApiKey !== undefined) {
      const clean = update.steamApiKey.trim();
      if (clean) next.steamApiKey = clean;
      else delete next.steamApiKey;
    }
    if (update.steamGridDbKey !== undefined) {
      const clean = update.steamGridDbKey.trim();
      if (clean) next.steamGridDbKey = clean;
      else delete next.steamGridDbKey;
    }
    this.writeAll(next);
    return {
      hasSteamApiKey: Boolean(next.steamApiKey),
      hasSteamGridDbKey: Boolean(next.steamGridDbKey),
    };
  }
}
