import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { SyncPayload } from '@khatma/shared';
import { UserFacingError } from './errors.js';

const MAGIC_HEADER = 'QUESTA_BACKUP_V1';
const LEGACY_MAGIC_HEADER = 'KHATMA_BACKUP_V1';

export interface EncryptedBackupEnvelope {
  magic: string;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

const notABackup = () =>
  new UserFacingError(
    'هذا الملف ليس نسخة احتياطية من كويستا.',
    'This file does not contain a Questa backup'
  );

export function encryptBackup(payload: SyncPayload, passphrase: string): string {
  if (!passphrase || passphrase.length < 6) {
    throw new UserFacingError(
      'كلمة مرور النسخة 6 أحرف على الأقل.',
      'Passphrase must be at least 6 characters'
    );
  }

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedBackupEnvelope = {
    magic: MAGIC_HEADER,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
  return JSON.stringify(envelope, null, 2);
}

export function decryptBackup(rawEnvelope: string, passphrase: string): SyncPayload {
  if (!rawEnvelope || rawEnvelope.length > 128 * 1024 * 1024) throw notABackup();
  if (!passphrase || passphrase.length < 6) {
    throw new UserFacingError(
      'كلمة مرور النسخة 6 أحرف على الأقل.',
      'Passphrase must be at least 6 characters'
    );
  }

  let parsed: Partial<EncryptedBackupEnvelope>;
  try {
    parsed = JSON.parse(rawEnvelope) as Partial<EncryptedBackupEnvelope>;
  } catch {
    throw notABackup();
  }
  if (
    !parsed ||
    (parsed.magic !== MAGIC_HEADER && parsed.magic !== LEGACY_MAGIC_HEADER) ||
    !parsed.salt ||
    !parsed.iv ||
    !parsed.tag ||
    !parsed.ciphertext
  ) {
    throw notABackup();
  }

  const salt = Buffer.from(parsed.salt, 'base64');
  const iv = Buffer.from(parsed.iv, 'base64');
  const tag = Buffer.from(parsed.tag, 'base64');
  const ciphertext = Buffer.from(parsed.ciphertext, 'base64');

  const key = crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as SyncPayload;
  } catch {
    throw new UserFacingError(
      'كلمة المرور غير صحيحة أو الملف تالف.',
      'The passphrase is wrong or the file is damaged.'
    );
  }
}

export function writeAtomicFile(filePath: string, content: string | Buffer): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  // flush: without it a power cut can leave a renamed file full of zeros
  fs.writeFileSync(tmpPath, content, { flush: true });
  fs.renameSync(tmpPath, filePath);
}

export async function writeAtomicFileAsync(
  filePath: string,
  content: string | Buffer,
  isStillNewest: () => boolean = () => true
): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.promises.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
  try {
    await fs.promises.writeFile(tmpPath, content, { flush: true });
    // Check and rename in one synchronous step, so an older write can never replace a newer one
    if (isStillNewest()) fs.renameSync(tmpPath, filePath);
  } finally {
    fs.rmSync(tmpPath, { force: true });
  }
}
