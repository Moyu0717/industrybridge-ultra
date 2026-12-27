// qr.js · draws a QR code without a server and without a library: byte mode, error correction L, version 1 to 25 (about
// 1,270 characters). Written after ISO/IEC 18004. Plain ES module, no dependencies.
//   const rows = qr("https://…");       // an array of rows of booleans, or null when the text is too long
//   element.innerHTML = qrSvg("https://…");
const ECC = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26];      // error correction bytes in each block
const BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12];

/** How many bits of a version carry data, before they are split into blocks. */
function room(v) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n;
}
const dataBytes = (v) => Math.floor(room(v) / 8) - ECC[v] * BLOCKS[v];

// --- Reed-Solomon over GF(256) -----------------------------------------------------------------
const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function divisor(n) {
  const r = new Uint8Array(n); r[n - 1] = 1;
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) for (let j = 0; j < n; j++) r[j] = mul(r[j], root) ^ (r[j + 1] || 0);
  return r;
}
function remainder(data, div) {
  const r = new Array(div.length).fill(0);
  for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }
  return r;
}

function codewords(bytes, v) {
  const bits = [], put = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push((value >>> i) & 1); }, full = dataBytes(v) * 8;
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, full - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < full; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  const n = BLOCKS[v], e = ECC[v], all = Math.floor(room(v) / 8), short = n - (all % n), len = Math.floor(all / n) - e, div = divisor(e), blocks = [];
  for (let i = 0, k = 0; i < n; i++) { const part = data.slice(k, k + len + (i < short ? 0 : 1)); k += part.length; blocks.push([part, remainder(part, div)]); }
  const out = [];
  for (let i = 0; i <= len; i++) for (const [part] of blocks) if (i < part.length) out.push(part[i]);
  for (let i = 0; i < e; i++) for (const [, ec] of blocks) out.push(ec[i]);
  return out;
}

const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1; while (v <= 25 && bytes.length * 8 + 4 + (v < 10 ? 8 : 16) > dataBytes(v) * 8) v++;
  if (v > 25) return null;
  const size = v * 4 + 17, dark = Array.from({ length: size }, () => new Array(size).fill(false)), fixed = dark.map((r) => r.slice());
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size) { dark[y][x] = !!on; fixed[y][x] = true; } };
  // the marks that tell a camera where the code is
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  const n = Math.floor(v / 7) + 2, step = v === 1 ? 0 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, at = v === 1 ? [] : [6];
  if (v > 1) for (let p = size - 7; at.length < n; p -= step) at.splice(1, 0, p);
  at.forEach((x, i) => at.forEach((y, j) => { if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const format = (mask) => {
    const d = (1 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412, bit = (i) => (b >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const on = (b >>> i) & 1, p = size - 11 + (i % 3), q = Math.floor(i / 3); set(p, q, on); set(q, p, on); } }
  // the data, in a zigzag from the lower right corner
  const words = codewords(bytes, v); let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let s = 0; s < size; s++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - s : s;
      if (!fixed[y][x] && k < words.length * 8) { dark[y][x] = !!((words[k >>> 3] >>> (7 - (k & 7))) & 1); k++; }
    }
  }
  // of the eight patterns, the one that is easiest to read
  const flip = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[m](x, y) === 0) dark[y][x] = !dark[y][x]; };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++) { flip(m); format(m); const p = penalty(dark); if (p < least) { least = p; best = m; } flip(m); }
  flip(best); format(best);
  return dark;
}

function penalty(d) {
  const size = d.length; let p = 0, on = 0;
  const lines = [...d, ...d.map((_, x) => d.map((r) => r[x]))];
  for (const l of lines) {
    for (let i = 0; i < size;) { let j = i; while (j < size && l[j] === l[i]) j++; if (j - i >= 5) p += j - i - 2; i = j; }
    const s = l.map((b) => (b ? 1 : 0)).join("");
    for (const bad of ["10111010000", "00001011101"]) for (let i = s.indexOf(bad); i >= 0; i = s.indexOf(bad, i + 1)) p += 40;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (d[y][x]) on++; if (y && x && d[y][x] === d[y - 1][x] && d[y][x] === d[y][x - 1] && d[y][x] === d[y - 1][x - 1]) p += 3; }
  return p + Math.floor(Math.abs((on * 20) / (size * size) - 10)) * 10;
}

/** The code as a picture, or "" when the text is too long for one. A width of calc(var(--squares) * 3px) keeps every square sharp. */
export function qrSvg(text, { label = "QR code" } = {}) {
  const d = qr(text); if (!d) return "";
  const n = d.length + 8, path = d.map((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : "")).join("")).join("");
  return `<svg viewBox="0 0 ${n} ${n}" style="--squares:${n}" role="img" aria-label="${label}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${path}"/></svg>`;
}
