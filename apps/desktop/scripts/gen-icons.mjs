import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopAssetsDir = path.resolve(__dirname, '..', 'assets');
const webPublicDir = path.resolve(__dirname, '..', '..', 'web', 'public');

fs.mkdirSync(desktopAssetsDir, { recursive: true });
fs.mkdirSync(webPublicDir, { recursive: true });

// Pure, ultra-clean geometric Questa "Q" monogram SVG
// Warm Obsidian (#0D0E12) rounded tile + Desert Gold (#E5A93C) open ring & detached tail (zero crossing lines)
export const QUESTA_MONOGRAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect x="24" y="24" width="464" height="464" rx="112" fill="#0D0E12"/>
  <rect x="28" y="28" width="456" height="456" rx="108" stroke="#E5A93C" stroke-opacity="0.24" stroke-width="8"/>
  <path d="M 345 345 A 126 126 0 1 1 367 197" stroke="#E5A93C" stroke-width="44" stroke-linecap="round"/>
  <path d="M 345 345 L 400 400" stroke="#E5A93C" stroke-width="44" stroke-linecap="round"/>
  <circle cx="256" cy="256" r="34" fill="#F3C969"/>
</svg>
`;

// Minimal CRC32 for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/**
 * Analytic 4x4 supersampled rasterizer matching QUESTA_MONOGRAM_SVG cleanly at any size.
 */
function renderMonogramPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = size <= 64 ? 4 : 2;
  const invSs2 = 1 / (ss * ss);

  // Colors
  const bg = [13, 14, 18]; // #0D0E12 Warm Obsidian
  const gold = [229, 169, 60]; // #E5A93C Desert Gold
  const brightGold = [243, 201, 105]; // #F3C969 Center dot

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          // Map to 0..512 coordinate space
          const ux = ((x + (sx + 0.5) / ss) / size) * 512;
          const uy = ((y + (sy + 0.5) / ss) / size) * 512;
          const cx = ux - 256;
          const cy = uy - 256;

          const tileDist = sdRoundedBox(cx, cy, 232, 232, 112);
          if (tileDist > 0) continue; // transparent outside rounded square

          let cr = bg[0];
          let cg = bg[1];
          let cb = bg[2];

          // Subtle specular gold border inside tile
          const borderDist = Math.abs(tileDist + 6);
          if (borderDist < 4) {
            const blend = 0.24 * (1 - borderDist / 4);
            cr = cr * (1 - blend) + gold[0] * blend;
            cg = cg * (1 - blend) + gold[1] * blend;
            cb = cb * (1 - blend) + gold[2] * blend;
          }

          // Open circular Q ring (radius 126, half-width 22, gap between -28 deg and +45 deg)
          const rad = Math.hypot(cx, cy);
          const ang = (Math.atan2(cy, cx) * 180) / Math.PI; // -180..180
          const inGap = ang > -28 && ang < 45;

          let ringHit = false;
          if (!inGap && Math.abs(rad - 126) <= 22) {
            ringHit = true;
          } else {
            // Rounded caps at gap ends (-28 deg and +45 deg)
            const a1 = (-28 * Math.PI) / 180;
            const a2 = (45 * Math.PI) / 180;
            const dCap1 = Math.hypot(cx - 126 * Math.cos(a1), cy - 126 * Math.sin(a1));
            const dCap2 = Math.hypot(cx - 126 * Math.cos(a2), cy - 126 * Math.sin(a2));
            if (dCap1 <= 22 || dCap2 <= 22) ringHit = true;
          }

          // Seamless geometric tail extending outward from exact +45 deg cap (345.1, 345.1) -> (400, 400)
          const tailDist = sdSegment(ux, uy, 345.1, 345.1, 400, 400);
          const tailHit = tailDist <= 22;

          // Center warm gold core dot
          const dotHit = rad <= 34;

          if (ringHit || tailHit) {
            cr = gold[0];
            cg = gold[1];
            cb = gold[2];
          } else if (dotHit) {
            cr = brightGold[0];
            cg = brightGold[1];
            cb = brightGold[2];
          }

          rAcc += cr;
          gAcc += cg;
          bAcc += cb;
          aAcc += 255;
        }
      }

      const outIdx = (y * size + x) * 4;
      const a = Math.round(aAcc * invSs2);
      if (a > 0) {
        const coveredSamples = aAcc / 255;
        rgba[outIdx] = Math.min(255, Math.round(rAcc / coveredSamples));
        rgba[outIdx + 1] = Math.min(255, Math.round(gAcc / coveredSamples));
        rgba[outIdx + 2] = Math.min(255, Math.round(bAcc / coveredSamples));
        rgba[outIdx + 3] = a;
      }
    }
  }

  return encodePng(size, size, rgba);
}

function buildIco(pngEntries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(pngEntries.length, 4);

  const dirBuffers = [];
  let offset = 6 + pngEntries.length * 16;
  for (const { size, buf } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirBuffers.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...pngEntries.map((e) => e.buf)]);
}

// 1. Delete ALL legacy raster icons in desktop assets & web public
for (const dir of [desktopAssetsDir, webPublicDir]) {
  for (const f of fs.readdirSync(dir)) {
    if (/\.(png|ico|jpg|jpeg)$/i.test(f)) {
      fs.rmSync(path.join(dir, f), { force: true });
    }
  }
}

// 2. Write clean geometric SVG
fs.writeFileSync(path.join(desktopAssetsDir, 'icon.svg'), QUESTA_MONOGRAM_SVG, 'utf8');
fs.writeFileSync(path.join(webPublicDir, 'icon.svg'), QUESTA_MONOGRAM_SVG, 'utf8');

// 3. Render multi-resolution PNGs + multi-layer Windows .ico
const sizes = [16, 32, 48, 64, 128, 256, 512];
const icoEntries = [];
for (const size of sizes) {
  const png = renderMonogramPng(size);
  fs.writeFileSync(path.join(desktopAssetsDir, `icon-${size}.png`), png);
  if (size <= 256) {
    icoEntries.push({ size, buf: png });
  }
  if (size === 512) {
    fs.writeFileSync(path.join(desktopAssetsDir, 'icon.png'), png);
    fs.writeFileSync(path.join(webPublicDir, 'icon.png'), png);
  }
}

const icoBuf = buildIco(icoEntries);
fs.writeFileSync(path.join(desktopAssetsDir, 'icon.ico'), icoBuf);
fs.writeFileSync(path.join(webPublicDir, 'favicon.ico'), icoBuf);

console.log(`Generated clean geometric Questa icons (${sizes.join(', ')}px + icon.ico).`);
