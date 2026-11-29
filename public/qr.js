/* Minimal QR code encoder: byte mode, error correction level M, versions 1 to 5 (up to 84 bytes).
   Enough for the short card and ticket codes used here. Plain JS, no packages. */
(function (root) {
  'use strict';
  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  // version: [data codewords per block, blocks, ec codewords per block, alignment centres]
  const V = { 1: [16, 1, 10, []], 2: [28, 1, 16, [6, 18]], 3: [44, 1, 26, [6, 22]], 4: [32, 2, 18, [6, 26]], 5: [43, 2, 24, [6, 30]] };
  function rsRemainder(data, n) {
    let g = [1];
    for (let i = 0; i < n; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); } g = next; }
    const r = new Array(n).fill(0);
    for (const b of data) { const f = b ^ r.shift(); r.push(0); for (let i = 0; i < n; i++) r[i] ^= mul(g[i + 1], f); }
    return r;
  }
  function encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let ver = 0;
    for (let v = 1; v <= 5; v++) if (bytes.length <= (V[v][0] * V[v][1] * 8 - 12) >> 3) { ver = v; break; }
    if (!ver) throw new Error('Text too long for the QR encoder');
    const [dpb, nb, ecn, align] = V[ver], total = dpb * nb;
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8));
    put(0, Math.min(4, total * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; cw.length < total; pad ^= 0xec ^ 0x11) cw.push(pad);
    const blocks = [], ecs = [];
    for (let i = 0; i < nb; i++) { const d = cw.slice(i * dpb, (i + 1) * dpb); blocks.push(d); ecs.push(rsRemainder(d, ecn)); }
    const final = [];
    for (let i = 0; i < dpb; i++) for (const b of blocks) final.push(b[i]);
    for (let i = 0; i < ecn; i++) for (const e of ecs) final.push(e[i]);
    const n = ver * 4 + 17;
    const m = Array.from({ length: n }, () => new Array(n).fill(false)), fn = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    for (let i = 0; i < n; i++) { if (!fn[6][i]) set(i, 6, i % 2 === 0); if (!fn[i][6]) set(6, i, i % 2 === 0); }
    for (const cy of align) for (const cx of align) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    for (let i = 0; i < 9; i++) { if (!fn[8][i]) set(i, 8, false); if (!fn[i][8]) set(8, i, false); }
    for (let i = 0; i < 8; i++) { set(n - 1 - i, 8, false); set(8, n - 1 - i, false); }
    set(8, n - 8, true);
    const data = [];
    for (const b of final) for (let i = 7; i >= 0; i--) data.push((b >>> i) & 1);
    let k = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let v = 0; v < n; v++) for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - v : v;
        if (!fn[y][x] && k < data.length) m[y][x] = data[k++] === 1;
      }
    }
    const masks = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
    const withMask = (mk) => {
      const g = m.map((row, y) => row.map((v, x) => (fn[y][x] ? v : v !== masks[mk](x, y))));
      const bitsF = ((0 << 3) | mk); let rem = bitsF; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const fmt = (((bitsF << 10) | rem) ^ 0x5412);
      const bit = (i) => ((fmt >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) g[i][8] = bit(i);
      g[7][8] = bit(6); g[8][8] = bit(7); g[8][7] = bit(8);
      for (let i = 9; i < 15; i++) g[8][14 - i] = bit(i);
      for (let i = 0; i < 8; i++) g[8][n - 1 - i] = bit(i);
      for (let i = 8; i < 15; i++) g[n - 15 + i][8] = bit(i);
      g[n - 8][8] = true;
      return g;
    };
    const penalty = (g) => {
      let p = 0, dark = 0;
      for (let y = 0; y < n; y++) for (let t = 0; t < 2; t++) { let run = 1; for (let x = 1; x < n; x++) { const a = t ? g[x][y] : g[y][x], b = t ? g[x - 1][y] : g[y][x - 1]; if (a === b) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = g[y][x]; if (c === g[y][x + 1] && c === g[y + 1][x] && c === g[y + 1][x + 1]) p += 3; }
      for (const row of g) for (const v of row) if (v) dark++;
      return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
    };
    let best = null, bp = Infinity;
    for (let mk = 0; mk < 8; mk++) { const g = withMask(mk), p = penalty(g); if (p < bp) { bp = p; best = g; } }
    return best;
  }
  function svg(text, px) {
    const g = encode(text), n = g.length, q = 4;
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (g[y][x]) d += 'M' + (x + q) + ' ' + (y + q) + 'h1v1h-1z';
    const s = n + q * 2;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + s + ' ' + s + '" width="' + (px || 180) + '" height="' + (px || 180) + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }
  const api = { encode, svg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MIS_QR = api;
})(typeof window !== 'undefined' ? window : this);
