// A coin image with no image library: the L2P layer stack drawn as flat polygons into an RGBA buffer, 2x supersampled,
// with the top layer tinted by a hash of the ticker, then written out as a PNG with node's zlib.
import zlib from 'node:zlib';
const C30 = Math.cos(Math.PI / 6), S30 = Math.sin(Math.PI / 6);
const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); }
function encode(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; ih[10] = 0; ih[11] = 0; ih[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const hsl = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };
function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };

export function coinPng(sym = 'L2P', size = 512) {
  const SS = 2, W = size * SS, h = hash(String(sym).toUpperCase());
  // the top layer is a two-hue blend: L2P's own yellow into orange for L2P, an analogous pair from the ticker's hash otherwise
  const hue = h % 360, spread = 22 + ((h >> 9) % 38);
  const brand = String(sym).toUpperCase() === 'L2P';
  const top0 = brand ? [244, 183, 40] : hsl(hue, .84, .58), top1 = brand ? [242, 104, 34] : hsl((hue + spread) % 360, .84, .5), bg = brand ? [14, 12, 10] : hsl((hue + 180) % 360, .16, .06);
  const buf = new Float32Array(W * W * 3);
  for (let i = 0; i < W * W; i++) { const y = Math.floor(i / W), x = i % W; const r = Math.hypot(x - W / 2, y - W * .45) / W; const g = Math.max(0, 1 - r * 1.6); buf[i * 3] = bg[0] + 26 * g; buf[i * 3 + 1] = bg[1] + 22 * g; buf[i * 3 + 2] = bg[2] + 18 * g; }
  const L = W * .3, T = .15, G = .12, LIFT = .05, Q = [W / 2, W * .5 + (3 * T + 2 * G + LIFT) * L / 2];
  const iso = (x, y, z) => [Q[0] + ((x - .5) - (z - .5)) * C30 * L, Q[1] + ((x - .5) + (z - .5)) * S30 * L - y * L];
  const fill = (pts, col, mix) => {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(W - 1, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(W - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inPoly(x + .5, y + .5, pts)) {
      const c = mix ? mix(x, y) : col, k = (y * W + x) * 3; buf[k] = c[0]; buf[k + 1] = c[1]; buf[k + 2] = c[2];
    }
  };
  for (let i = 0; i < 3; i++) {
    const y0 = i * (T + G) + (i === 2 ? LIFT : 0), y1 = y0 + T, v = (x, y, z) => iso(x, y, z);
    const top = [v(0, y1, 0), v(1, y1, 0), v(1, y1, 1), v(0, y1, 1)], left = [v(0, y0, 1), v(1, y0, 1), v(1, y1, 1), v(0, y1, 1)], right = [v(1, y0, 0), v(1, y1, 0), v(1, y1, 1), v(1, y0, 1)];
    if (i < 2) { fill(left, [196, 188, 178]); fill(right, [150, 142, 132]); fill(top, [240, 233, 222]); }
    else {
      const ty = top.map(p => p[1]), a = Math.min(...ty), b = Math.max(...ty);
      fill(left, top1.map(c => c * .9)); fill(right, top1.map(c => c * .75));
      fill(top, null, (x, y) => { const f = Math.max(0, Math.min(1, (y - a) / (b - a) - .2)); return top0.map((c, n) => c + (top1[n] - c) * f); });
      // keyhole
      const r = .105, hx = .45, hz = .45, kp = [];
      for (let k = 0; k <= 40; k++) { const an = Math.PI / 4 + .5 + k / 40 * (Math.PI * 2 - 1); kp.push(v(hx + r * Math.cos(an), y1, hz + r * Math.sin(an))); }
      const ux = Math.SQRT1_2, uz = Math.SQRT1_2, px = -uz, pz = ux;
      kp.push(v(hx + ux * r * .5 - px * .05, y1, hz + uz * r * .5 - pz * .05), v(hx + ux * .29 - px * .082, y1, hz + uz * .29 - pz * .082), v(hx + ux * .29 + px * .082, y1, hz + uz * .29 + pz * .082), v(hx + ux * r * .5 + px * .05, y1, hz + uz * r * .5 + pz * .05));
      fill(kp, [12, 10, 9]);
    }
  }
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) { const k = ((y * SS + dy) * W + x * SS + dx) * 3; r += buf[k]; g += buf[k + 1]; b += buf[k + 2]; }
    const o = (y * size + x) * 4, n = SS * SS; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  return encode(size, size, out);
}
