'use strict';
// Draws the app icon (a white "M" on the brand green) as a PNG, no image library needed.
const zlib = require('node:zlib');
const crcTable = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
const distSeg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
function icon(size) {
  const bg = [15, 92, 77], fg = [255, 255, 255];
  // "M" inside the central 56 percent (safe zone for maskable icons), as 4 thick strokes
  const L = 0.24, R = 0.76, T = 0.26, B = 0.74, MX = 0.5, MY = 0.56, w = 0.075;
  const segs = [[L, B, L, T], [L, T, MX, MY], [MX, MY, R, T], [R, T, R, B]];
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) / size, py = (y + 0.5) / size;
      const d = Math.min(...segs.map((s) => distSeg(px, py, s[0], s[1], s[2], s[3])));
      const cov = Math.max(0, Math.min(1, (w - d) * size / 1.5 + 0.5));
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let k = 0; k < 3; k++) raw[o + k] = Math.round(bg[k] + (fg[k] - bg[k]) * cov);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const SIZES = [180, 192, 512];
module.exports = { icon, SIZES };
