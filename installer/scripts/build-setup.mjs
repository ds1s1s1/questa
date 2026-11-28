import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const [, , unpackedDirArg, outExeArg] = process.argv;
if (!unpackedDirArg || !outExeArg) {
  console.error('Usage: node build-setup.mjs <win-unpacked-dir> <output-setup-exe>');
  process.exit(1);
}

const installerDir = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(installerDir, '..');
const rootDir = path.resolve(unpackedDirArg);
const outExe = path.resolve(outExeArg);
const baseExe = path.resolve(installerDir, 'src-tauri', 'target', 'release', 'questa-setup.exe');

// Enforce strict 4-way version parity across desktop, installer, tauri.conf.json, and Cargo.toml
const desktopPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'apps', 'desktop', 'package.json'), 'utf8'));
const instPkg = JSON.parse(fs.readFileSync(path.join(installerDir, 'package.json'), 'utf8'));
const tauriConf = JSON.parse(fs.readFileSync(path.join(installerDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const cargoToml = fs.readFileSync(path.join(installerDir, 'src-tauri', 'Cargo.toml'), 'utf8');
const cargoMatch = cargoToml.match(/^\s*version\s*=\s*"([^"]+)"/m);
const cargoVer = cargoMatch ? cargoMatch[1] : '';

const versions = {
  'apps/desktop/package.json': desktopPkg.version,
  'installer/package.json': instPkg.version,
  'installer/src-tauri/tauri.conf.json': tauriConf.version,
  'installer/src-tauri/Cargo.toml': cargoVer,
};
const uniqueVersions = new Set(Object.values(versions));
if (uniqueVersions.size !== 1 || !desktopPkg.version) {
  console.error('[build-setup] Version parity mismatch:', versions);
  process.exit(1);
}
console.log(`[build-setup] Packaging Questa v${desktopPkg.version} SFX installer`);

if (!fs.existsSync(baseExe)) {
  console.error('[build-setup] Missing compiled Tauri setup stub:', baseExe);
  process.exit(1);
}
if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
  console.error('[build-setup] Missing win-unpacked directory:', rootDir);
  process.exit(1);
}
if (!fs.existsSync(path.join(rootDir, 'Questa.exe'))) {
  console.error('[build-setup] win-unpacked is missing Questa.exe:', rootDir);
  process.exit(1);
}

// Standard CRC32 table for zero-dependency streaming ZIP generation
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(dir, prefix = '') {
  const list = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) list.push(...collectFiles(abs, rel));
    else if (ent.isFile()) list.push({ abs, rel });
  }
  return list;
}

const files = collectFiles(rootDir);
const stubBuf = fs.readFileSync(baseExe);
fs.mkdirSync(path.dirname(outExe), { recursive: true });
const fd = fs.openSync(outExe, 'w');
const hasher = crypto.createHash('sha256');
const writeChunk = (buf) => {
  fs.writeSync(fd, buf);
  hasher.update(buf);
};

const cdRecords = [];
let offset = 0;

try {
  writeChunk(stubBuf);

  for (const { abs, rel } of files) {
    const raw = fs.readFileSync(abs);
    const crc = crc32(raw);
    const compressed = zlib.deflateRawSync(raw, { level: 6 });
    const useDeflate = compressed.length < raw.length;
    const payload = useDeflate ? compressed : raw;
    const method = useDeflate ? 8 : 0;
    const nameBuf = Buffer.from(rel, 'utf8');

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);

    writeChunk(lfh);
    writeChunk(nameBuf);
    writeChunk(payload);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);

    cdRecords.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(cdRecords);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  const zipLength = BigInt(offset) + BigInt(cdBuf.length) + BigInt(eocd.length);
  const trailer = Buffer.alloc(24);
  trailer.writeBigUInt64LE(BigInt(stubBuf.length), 0);
  trailer.writeBigUInt64LE(zipLength, 8);
  trailer.write('QSTASFX1', 16, 'ascii');

  writeChunk(cdBuf);
  writeChunk(eocd);
  writeChunk(trailer);
} finally {
  fs.closeSync(fd);
}

const sha256 = hasher.digest('hex');
const sumsPath = path.join(path.dirname(outExe), 'SHA256SUMS.txt');
fs.writeFileSync(sumsPath, `${sha256}  ${path.basename(outExe)}\n`, 'ascii');
console.log(
  `[build-setup] Built ${outExe} (${files.length} files, ${(fs.statSync(outExe).size / (1024 * 1024)).toFixed(1)} MB)`
);
console.log(`[build-setup] SHA256SUMS.txt -> ${sha256}  ${path.basename(outExe)}`);
