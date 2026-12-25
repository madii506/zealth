// ZEALTH: a private vault on Solana. Live board (Jupiter), vault keys made in this browser, routes through NEAR Intents
// and Zcash, buys signed here, a portfolio read straight from the chain. The hero coin and the dust are two canvases.
import * as Sol from './sol.js?v=1';
import * as WS from './connect.js?v=1';

// The coin's address and links. Empty until $ZEALTH exists; set ca here and in the pinned post at the same moment.
const CONFIG = { ca: '', x: '' };
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const usd = v => (v == null || !isFinite(v) ? '—' : v >= 1000 ? '$' + num(v, 0) : v >= 1 ? '$' + num(v, 2) : '$' + Number(v).toPrecision(3));
const cmp = v => (v == null || !isFinite(v) ? '—' : Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
const sol = lam => (Number(lam) / 1e9).toLocaleString('en-US', { maximumFractionDigits: 4 });
const pct = c => (c == null || !isFinite(c) ? '' : `${c > 0 ? '+' : ''}${Number(c).toFixed(2)}%`);
let toastT = 0;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200); }
async function copy(text, label = 'Copied') { try { await navigator.clipboard.writeText(text); toast(label); } catch { toast('Copy failed'); } }
async function api(a, { q = '', body = null } = {}) {
  const r = await fetch(`/api/zealth?a=${a}${q}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error((j && j.error) || `Request failed (${r.status})`);
  return j;
}
const say = (el, text, kind = '') => { el.textContent = text || ''; el.className = 'msg' + (kind ? ' ' + kind : ''); };
const pInt = v => { const n = Number(String(v || '').replace(',', '.')); return isFinite(n) && n > 0 ? n : 0; };
const go = sel => { const el = $(sel); if (el) el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); };

// ---------------------------------------------------------------- the contract address (hidden until it exists)
function renderCA() {
  if (!CONFIG.ca) return;
  const h = $('#heroCA'); h.hidden = false; h.querySelector('code').textContent = CONFIG.ca; h.addEventListener('click', () => copy(CONFIG.ca, 'Contract address copied'));
  const p = $('#caPill'); p.hidden = false; p.querySelector('code').textContent = Sol.short(CONFIG.ca);
  const box = $('#caBox'); box.classList.add('set');
  box.innerHTML = `<div><b>$ZEALTH contract address</b><span>This address, and no other, is ZEALTH.</span></div><code>${esc(CONFIG.ca)}</code><div class="cab"><button class="btn sm gold" type="button" id="caCopy">Copy</button><a class="btn sm line" href="https://pump.fun/coin/${esc(CONFIG.ca)}" target="_blank" rel="noopener">pump.fun</a><a class="btn sm line" href="https://dexscreener.com/solana/${esc(CONFIG.ca)}" target="_blank" rel="noopener">Chart</a><a class="btn sm line" href="https://solscan.io/token/${esc(CONFIG.ca)}" target="_blank" rel="noopener">Solscan</a>${CONFIG.x ? `<a class="btn sm line" href="${esc(CONFIG.x)}" target="_blank" rel="noopener">𝕏</a>` : ''}</div>`;
  $('#caCopy').addEventListener('click', () => copy(CONFIG.ca, 'Contract address copied'));
}
renderCA();

// ---------------------------------------------------------------- motion: split headings, reveals, nav, scroll progress
function split(el) {
  let i = 0; const out = [];
  const words = (text, wrap) => text.split(/(\s+)/).forEach(w => { if (!w) return; if (/^\s+$/.test(w)) { out.push(' '); return; } out.push(`<span class="w"><span style="--i:${i++}">${wrap ? `<em>${esc(w)}</em>` : esc(w)}</span></span>`); });
  el.childNodes.forEach(n => (n.nodeType === 3 ? words(n.textContent, false) : n.nodeName === 'BR' ? out.push('<br>') : words(n.textContent, true)));
  el.innerHTML = out.join('');
}
$$('.split').forEach(split);
const revealEls = $$('.rv, .split');
const show = el => el.classList.add('vis');
if (reduced || !('IntersectionObserver' in window)) revealEls.forEach(show);
else {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { show(e.target); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
  revealEls.forEach(el => io.observe(el));
}
// after an anchor jump the observer may never see what was skipped: reveal everything above the fold
const sweep = () => { const h = innerHeight; revealEls.forEach(el => { if (!el.classList.contains('vis') && el.getBoundingClientRect().top < h) show(el); }); };
addEventListener('hashchange', () => setTimeout(sweep, 60));
requestAnimationFrame(() => $$('#top .rv, #top .split').forEach(show));

const nav = $('#nav'), links = $$('#links a').filter(a => (a.getAttribute('href') || '').startsWith('#'));
const secs = links.map(a => $(a.getAttribute('href'))).filter(Boolean);
const steps = $$('#steps .stp'), stepsBox = $('#steps'), hprog = $('#hprog');
let scrollQ = false;
function onScroll() {
  scrollQ = false;
  const y = scrollY, h = innerHeight;
  nav.classList.toggle('solid', y > 30);
  let cur = null; for (const s of secs) if (s.getBoundingClientRect().top < h * 0.4) cur = s.id;
  links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + cur));
  if (stepsBox) {
    const r = stepsBox.getBoundingClientRect(), p = Math.max(0, Math.min(1, (h * 0.62 - r.top) / r.height));
    hprog.style.width = (p * 100).toFixed(1) + '%';
    steps.forEach(s => s.classList.toggle('lit', s.getBoundingClientRect().top < h * 0.66));
  }
  sweep();
}
addEventListener('scroll', () => { if (!scrollQ) { scrollQ = true; requestAnimationFrame(onScroll); } }, { passive: true });
onScroll();

// cards lean toward the pointer
if (fine && !reduced) {
  $$('.card.info, .lim, .stp, .stats').forEach(el => {
    let raf = 0;
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { el.style.transform = `perspective(900px) rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg) translateY(-2px)`; });
    });
    el.addEventListener('pointerleave', () => { cancelAnimationFrame(raf); el.style.transform = ''; });
  });
}

// ---------------------------------------------------------------- background: drifting gold dust and falling trails
(function dust() {
  const c = $('#dust'); if (!c || reduced) return;
  const x = c.getContext('2d'); let W = 0, H = 0, D = 1, P = [], T = [];
  const size = () => { D = Math.min(devicePixelRatio || 1, 1.5); W = c.width = innerWidth * D; H = c.height = innerHeight * D; };
  size(); addEventListener('resize', size);
  const n = innerWidth < 700 ? 46 : 90;
  for (let i = 0; i < n; i++) P.push({ x: Math.random(), y: Math.random(), v: 0.00004 + Math.random() * 0.00012, s: Math.random() < 0.15 ? 2 : 1, ph: Math.random() * 6.28, w: 0.4 + Math.random() * 1.2 });
  const trail = () => ({ x: Math.random(), y: -0.1 - Math.random() * 0.6, v: 0.00012 + Math.random() * 0.00028, len: 40 + Math.random() * 120, a: 0.10 + Math.random() * 0.16 });
  for (let i = 0; i < (innerWidth < 700 ? 4 : 9); i++) { const t = trail(); t.y = Math.random(); T.push(t); }
  let last = 0;
  const frame = now => {
    requestAnimationFrame(frame);
    if (document.hidden || now - last < 40) return;
    const dt = Math.min(80, now - last || 40); last = now;
    x.clearRect(0, 0, W, H);
    for (const t of T) {
      t.y += t.v * dt; if (t.y > 1.15) Object.assign(t, trail());
      const hx = t.x * W, hy = t.y * H, l = t.len * D;
      const g = x.createLinearGradient(hx, hy - l, hx, hy); g.addColorStop(0, 'rgba(255,190,60,0)'); g.addColorStop(1, `rgba(255,205,90,${t.a})`);
      x.fillStyle = g; x.fillRect(hx, hy - l, D, l);
      x.fillStyle = `rgba(255,235,180,${t.a * 2.2})`; x.fillRect(hx - D * 0.5, hy - D, D * 2, D * 2);
    }
    for (const p of P) {
      p.y -= p.v * dt; p.ph += 0.0011 * dt; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(p.ph * p.w));
      x.fillStyle = p.s > 1 ? `rgba(255,214,120,${0.5 * tw})` : `rgba(255,236,200,${0.28 * tw})`;
      const px = (p.x + Math.sin(p.ph * 0.3) * 0.006) * W, py = p.y * H; x.fillRect(px, py, p.s * D, p.s * D);
    }
  };
  requestAnimationFrame(frame);
})();

// ---------------------------------------------------------------- hero: a gold Z coin made of particles
(function coin() {
  const c = $('#coin'); if (!c) return;
  const x = c.getContext('2d');
  let W = 0, H = 0, D = 1;
  const size = () => { const r = c.getBoundingClientRect(); D = Math.min(devicePixelRatio || 1, 1.6); W = c.width = Math.max(10, r.width * D); H = c.height = Math.max(10, r.height * D); };
  size(); addEventListener('resize', size);
  const TH = 0.14;                      // coin thickness, radius 1
  const P = [];                          // [x, y, z, nx, ny, nz, kind, scatterX, scatterY, scatterZ, base brightness]
  const rnd = (a, b) => a + Math.random() * (b - a);
  const add = (px, py, pz, nx, ny, nz, k, b) => { const a = Math.random() * 6.283, e = Math.acos(rnd(-1, 1)), m = rnd(0.6, 2.2); P.push([px, py, pz, nx, ny, nz, k, Math.sin(e) * Math.cos(a) * m, Math.sin(e) * Math.sin(a) * m, Math.cos(e) * m, b]); };
  // the Z: three strokes in face units, matching the emblem's rounded Z
  const ZW = 0.115, Zs = [[-0.36, -0.36, 0.36, -0.36], [0.36, -0.36, -0.36, 0.36], [-0.36, 0.36, 0.36, 0.36]];
  const segD = (px, py, [x1, y1, x2, y2]) => { const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - x1 - t * dx, py - y1 - t * dy); };
  const zDist = (px, py) => Math.min(...Zs.map(s => segD(px, py, s)));
  const dense = innerWidth < 700 ? 0.7 : 1;
  for (const side of [1, -1]) {
    const z = side * TH / 2;
    // the face, with the Z cut out of it and a bright lip around the cut
    for (let i = 0; i < 2300 * dense; i++) {
      const r = Math.sqrt(Math.random()) * 0.8, a = Math.random() * 6.283, px = Math.cos(a) * r, py = Math.sin(a) * r;
      const d = zDist(side > 0 ? px : -px, py);
      if (d < ZW) continue;
      add(px, py, z, 0, 0, side, d < ZW + 0.04 ? 2 : 0, d < ZW + 0.04 ? 1 : 0.62);
    }
    // raised rim on the face
    for (let i = 0; i < 1300 * dense; i++) { const r = rnd(0.84, 1), a = Math.random() * 6.283; add(Math.cos(a) * r, Math.sin(a) * r, z + side * 0.025, 0, 0, side, 1, 0.9); }
    // 48 ticks on the rim, like the emblem
    for (let t = 0; t < 48; t++) { const a = t / 48 * 6.283; for (let j = 0; j < 7 * dense + 2; j++) { const r = rnd(0.88, 0.96); add(Math.cos(a) * r, Math.sin(a) * r, z + side * 0.03, 0, 0, side, 3, 1.15); } }
  }
  // the edge band
  for (let i = 0; i < 1100 * dense; i++) { const a = Math.random() * 6.283, z = rnd(-TH / 2, TH / 2); add(Math.cos(a), Math.sin(a), z, Math.cos(a), Math.sin(a), 0, 4, 0.75); }
  // dust in orbit, and drops falling from the coin
  const ORB = [], DROP = [];
  for (let i = 0; i < 520 * dense; i++) ORB.push({ a: Math.random() * 6.283, r: rnd(1.22, 1.62), y: rnd(-0.05, 0.05), v: rnd(0.05, 0.16) * (Math.random() < 0.5 ? 1 : 1), b: rnd(0.25, 0.8) });
  const drop = () => ({ x: rnd(-0.7, 0.7), y: rnd(0.6, 1.0), z: rnd(-0.3, 0.3), v: rnd(0.05, 0.16), life: 0, max: rnd(4, 9) });
  for (let i = 0; i < 160 * dense; i++) { const d = drop(); d.life = Math.random() * d.max; DROP.push(d); }
  // colour buckets: the face gradient #FFE36E → #FFB627 → #F2810F, shaded by light
  const NB = 14, BK = [];
  const lerp = (a, b, t) => a + (b - a) * t;
  const ramp = t => { const A = [255, 227, 110], B = [255, 182, 39], C = [242, 129, 15]; const [p, q, u] = t < 0.55 ? [A, B, t / 0.55] : [B, C, (t - 0.55) / 0.45]; return [lerp(p[0], q[0], u), lerp(p[1], q[1], u), lerp(p[2], q[2], u)]; };
  for (let b = 0; b < NB; b++) BK.push({ col: ramp(b / (NB - 1)) });
  const L = (() => { const v = [-0.45, -0.6, 0.66], m = Math.hypot(...v); return v.map(k => k / m); })();
  let mx = 0, my = 0, tx = 0, ty = 0, spin = 0, last = 0, vis = true, scrollP = 0;
  if (fine) addEventListener('pointermove', e => { tx = (e.clientX / innerWidth - 0.5); ty = (e.clientY / innerHeight - 0.5); }, { passive: true });
  addEventListener('scroll', () => { const h = $('#top').offsetHeight || innerHeight; scrollP = Math.max(0, Math.min(1, scrollY / (h * 0.9))); }, { passive: true });
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { vis = es[0].isIntersecting; }).observe(c);
  const paths = Array.from({ length: NB * 3 }, () => null);
  function draw(now) {
    const dt = Math.min(50, now - last || 16) / 1000; last = now;
    mx += (tx - mx) * Math.min(1, dt * 3); my += (ty - my) * Math.min(1, dt * 3);
    spin += dt * (0.32 + scrollP * 2.4);
    const ry = spin + mx * 0.9, rx = -0.22 + my * 0.55 + Math.sin(now / 2600) * 0.08, rz = Math.sin(now / 3900) * 0.06;
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
    const rot = (X, Y, Z) => { let x1 = X * cy + Z * sy, z1 = -X * sy + Z * cy; let y2 = Y * cx - z1 * sx, z2 = Y * sx + z1 * cx; return [x1 * cz - y2 * sz, x1 * sz + y2 * cz, z2]; };
    const S = Math.min(W, H) * 0.34, ox = W / 2, oy = H * 0.47 + Math.sin(now / 1800) * H * 0.008, F = 3.4;
    const scat = scrollP * scrollP * 1.6, fade = 1 - scrollP * 0.75;
    x.clearRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < paths.length; i++) paths[i] = null;
    const put = (b, layer, px, py, s) => { const k = layer * NB + b; (paths[k] || (paths[k] = new Path2D())).rect(px, py, s, s); };
    for (const p of P) {
      const [X, Y, Z] = rot(p[0] + p[7] * scat, p[1] + p[8] * scat, p[2] + p[9] * scat);
      const [nX, nY, nZ] = rot(p[3], p[4], p[5]);
      const facing = nZ;                                        // + toward the viewer
      const shade = 0.32 + 0.68 * Math.max(0, nX * L[0] + nY * L[1] + nZ * L[2]);
      let br = p[10] * shade * (p[6] === 4 ? 0.85 : facing > -0.15 ? 1 : 0.35);
      const s = F / (F - Z), px = ox + X * S * s, py = oy + Y * S * s;
      const t = Math.max(0, Math.min(1, (Y + 1) / 2 + (p[6] === 4 ? 0.25 : 0)));
      const b = Math.max(0, Math.min(NB - 1, Math.round(t * (NB - 1))));
      const layer = br > 0.82 ? 2 : br > 0.5 ? 1 : 0;
      const sz = (p[6] === 2 || p[6] === 3 ? 2.6 : 2.0) * s * D;
      put(b, layer, px - sz / 2, py - sz / 2, sz);
    }
    const A = [0.32, 0.58, 0.95];
    for (let l = 0; l < 3; l++) for (let b = 0; b < NB; b++) { const pth = paths[l * NB + b]; if (!pth) continue; const [r, g, bl] = BK[b].col; x.fillStyle = `rgba(${r | 0},${g | 0},${bl | 0},${A[l] * fade})`; x.fill(pth); }
    // orbit dust on a tilted ring, and drops
    const op = new Path2D(), dp = new Path2D();
    for (const o of ORB) {
      o.a += o.v * dt;
      const ox3 = Math.cos(o.a) * o.r, oz3 = Math.sin(o.a) * o.r;
      const [X, Y, Z] = rot(ox3 * (1 + scat * 0.4), o.y + oz3 * 0.32, oz3 * 0.94);
      const s = F / (F - Z), q = 1.3 * s * D; op.rect(ox + X * S * s - q / 2, oy + Y * S * s - q / 2, q, q);
    }
    x.fillStyle = `rgba(255,214,130,${0.5 * fade})`; x.fill(op);
    for (const d of DROP) {
      d.life += dt; d.y += d.v * dt; if (d.life > d.max) Object.assign(d, drop());
      const k = Math.sin(Math.PI * d.life / d.max);
      const s = F / (F - d.z), q = 1.4 * s * D; if (k > 0.05) dp.rect(ox + d.x * S * s, oy + (d.y + 0.3) * S * s, q, q * (1 + k * 2.5));
    }
    x.fillStyle = `rgba(255,190,70,${0.55 * fade})`; x.fill(dp);
    // two glints on the rim
    x.globalCompositeOperation = 'source-over';
    for (let g = 0; g < 2; g++) {
      const ph = (now / 2200 + g * 0.5) % 1, k = Math.max(0, Math.sin(ph * Math.PI)) ** 6; if (k < 0.02) continue;
      const a = -2.2 + g * 2.6, [X, Y, Z] = rot(Math.cos(a) * 0.93, Math.sin(a) * 0.93, TH / 2 + 0.03); const s = F / (F - Z), gx = ox + X * S * s, gy = oy + Y * S * s, R = 16 * D * k;
      x.strokeStyle = `rgba(255,250,235,${0.9 * k * fade})`; x.lineWidth = 1.2 * D; x.beginPath(); x.moveTo(gx - R, gy); x.lineTo(gx + R, gy); x.moveTo(gx, gy - R); x.lineTo(gx, gy + R); x.stroke();
    }
  }
  const loop = now => { requestAnimationFrame(loop); if (!vis || document.hidden) { last = now; return; } draw(now); };
  if (reduced) { size(); draw(1000); addEventListener('resize', () => { size(); draw(1000); }); }
  else requestAnimationFrame(loop);
})();

// ---------------------------------------------------------------- live data: count-ups, Zcash, the board, the marquee
function tick(el, to, fmt) {
  if (!el || to == null || !isFinite(to)) return;
  const from = Number(el.dataset.v || 0), t0 = performance.now(), d = from ? 600 : 1100;
  if (from && from !== to && el.parentElement && !reduced) { const c = el.parentElement; c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1100); }
  el.dataset.v = to;
  if (reduced) { el.innerHTML = fmt(to); return; }
  const step = now => { const u = Math.min(1, (now - t0) / d), e = 1 - (1 - u) ** 3; el.innerHTML = fmt(from + (to - from) * e); if (u < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
const chg = (el, c) => { if (!el) return; el.textContent = pct(c); el.className = c != null && c < 0 ? 'dn' : ''; };
let NET = null, ASSETS = [];
const ZB = { t: null };
const ago = s => (s < 60 ? `${Math.round(s)} s ago` : s < 3600 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s ago` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min ago`);
setInterval(() => { if (!document.hidden && ZB.t) $('#zAgo').textContent = ago(Math.max(0, Date.now() / 1000 - ZB.t)); }, 1000);
const stamp = () => new Date().toISOString().slice(11, 19) + ' UTC';
function srcLine() {
  const parts = [];
  if (ASSETS.length) parts.push('Jupiter');
  if (NET && NET.zec && NET.zec.usd) parts.push('CoinGecko');
  $('#statsSrc').textContent = parts.length ? `Live · ${parts.join(' and ')} · ${stamp()}` : 'Prices offline · retrying';
}
function marquee() {
  const it = [];
  for (const a of ASSETS) if (a.price != null) it.push(`<span><i></i>${esc(a.label)} <b>${usd(a.price)}</b>${a.ch != null ? ` <em class="${a.ch < 0 ? 'dn' : ''}">${pct(a.ch)}</em>` : ''}</span>`);
  if (NET && NET.zec && NET.zec.usd) it.push(`<span><i></i>ZEC <b>${usd(NET.zec.usd)}</b>${NET.zec.ch != null ? ` <em class="${NET.zec.ch < 0 ? 'dn' : ''}">${pct(NET.zec.ch)}</em>` : ''}</span>`);
  if (NET && NET.sol && NET.sol.usd) it.push(`<span><i></i>SOL <b>${usd(NET.sol.usd)}</b></span>`);
  if (NET && NET.zcash && NET.zcash.height) it.push(`<span><i></i>Zcash block <b>${num(NET.zcash.height)}</b></span>`);
  $('#mAssets').innerHTML = it.length ? it.join('') + it.join('') : '<span>Prices offline · retrying</span>'.repeat(8);
}
async function loadNet() {
  try {
    const n = NET = await api('net');
    if (n.zec && n.zec.usd) { tick($('#sZec'), n.zec.usd, usd); chg($('#sZecC'), n.zec.ch); $('#zP').textContent = usd(n.zec.usd); }
    if (n.zcash) {
      ZB.t = n.zcash.time || null;
      if (n.zcash.height) tick($('#zH'), n.zcash.height, v => num(v));
      if (ZB.t) $('#zAgo').textContent = ago(Math.max(0, Date.now() / 1000 - ZB.t));
      if (n.zcash.tx24 != null) tick($('#zTx'), n.zcash.tx24, v => num(v));
      if (n.zcash.mempool != null) $('#zMp').textContent = num(n.zcash.mempool) + ' tx';
      $('#zState').textContent = n.zcash.height ? 'Live' : 'Zcash offline';
    }
    pfPrices();
  } catch { $('#zState').textContent = 'Zcash offline · retrying'; }
  srcLine(); marquee();
}
loadNet(); setInterval(() => { if (!document.hidden) loadNet(); }, 30000);

let earnKind = 'stock', pick = null, eq = null;
const byId = id => ASSETS.find(a => a.id === id);
function renderAssets() {
  const list = ASSETS.filter(a => a.k === earnKind);
  $('#assets').innerHTML = list.length ? list.map((a, k) => `<div class="asset${pick && pick.id === a.id ? ' on' : ''}${list.length === 1 ? ' wide' : ''}" data-id="${a.id}" style="--d:${k * 45}ms" role="button" tabindex="0"><b>${esc(a.label)}</b><span class="p">${usd(a.price)}${a.ch != null ? `<i class="${a.ch < 0 ? 'dn' : ''}">${pct(a.ch)}</i>` : ''}</span><small>${esc(a.sym || '—')} · ${esc(a.note)}</small><span class="l">${a.liq ? 'liq $' + cmp(a.liq) : '—'}${a.holders ? ' · ' + cmp(a.holders) + ' holders' : ''}</span></div>`).join('')
    : `<div class="empty">${ASSETS.length ? 'Nothing in this tab.' : 'The board could not be read just now. Retrying.'}</div>`;
}
function renderPick() {
  const b = $('#pickBox');
  if (!pick) { b.innerHTML = '<span class="dim">Pick an asset on the board.</span>'; return; }
  b.innerHTML = `<div><b>${esc(pick.label)}</b><small>${esc(pick.sym)} · ${esc(pick.note)} · <a href="https://solscan.io/token/${esc(pick.id)}" target="_blank" rel="noopener">${esc(Sol.short(pick.id))}</a></small></div><div class="pv">${usd(pick.price)}<small class="${pick.ch < 0 ? 'dn' : ''}">${pct(pick.ch)}</small></div>`;
}
async function loadAssets() {
  try {
    const r = await api('assets'); ASSETS = (r.assets || []).filter(a => a && a.id);
    $('#earnState').textContent = 'Live from Jupiter';
    const f = l => ASSETS.find(a => a.label === l && a.k !== 'pre') || ASSETS.find(a => a.label === l);
    const spy = f('S&P 500'), oai = ASSETS.find(a => a.label === 'OpenAI'), nv = f('NVIDIA');
    if (spy && spy.price != null) { tick($('#sSpy'), spy.price, usd); chg($('#sSpyC'), spy.ch); }
    if (oai && oai.price != null) { tick($('#sOai'), oai.price, usd); chg($('#sOaiC'), oai.ch); }
    if (nv && nv.price != null) { tick($('#sNvda'), nv.price, usd); chg($('#sNvdaC'), nv.ch); }
    if (pick) { pick = byId(pick.id) || pick; renderPick(); }
    pfPrices();
  } catch { $('#earnState').textContent = 'Board offline · retrying'; }
  renderAssets(); srcLine(); marquee();
}
loadAssets(); setInterval(() => { if (!document.hidden) loadAssets(); }, 60000);
$('#earnTabs').addEventListener('click', e => { const c = e.target.closest('[data-k]'); if (!c) return; earnKind = c.dataset.k; $$('#earnTabs .chip').forEach(x => x.classList.toggle('on', x === c)); renderAssets(); });
const choose = el => { pick = byId(el.dataset.id); if (!pick) return; renderAssets(); renderPick(); eq = null; $('#eGo').disabled = true; $('#eOut').innerHTML = ''; say($('#earnMsg'), ''); if (innerWidth < 1080) go('#pickBox'); };
$('#assets').addEventListener('click', e => { const a = e.target.closest('.asset'); if (a) choose(a); });
$('#assets').addEventListener('keydown', e => { const a = e.target.closest('.asset'); if (a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(a); } });

// ---------------------------------------------------------------- vault keys (made and kept in this browser)
const KEY = 'zealth:keys';
const store = { get() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { toast('This browser will not store keys'); } } };
let keys = store.get();
const bal = new Map();
const KEY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#f7a21c"/><circle cx="12" cy="12" r="8.4" fill="#ffd25a"/><path d="M8.6 8.4h6.8L8.6 15.6h6.8" fill="none" stroke="#1a1205" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function keyOpts(sel) {
  const el = $(sel); if (!el) return;
  const cur = el.value;
  el.innerHTML = keys.length ? keys.map(g => `<option value="${g.pub}">${esc(g.name)} · ${Sol.short(g.pub)}${bal.has(g.pub) ? ' · ' + sol(bal.get(g.pub)) + ' SOL' : ''}</option>`).join('') : '<option value="">Make a vault key first (03)</option>';
  if (cur && keys.some(g => g.pub === cur)) el.value = cur;
}
function renderKeys() {
  $('#ghostCount').textContent = keys.length ? `${keys.length} in this browser` : 'In this browser';
  $('#ghostList').innerHTML = keys.length ? keys.map((g, i) => `
    <div class="gk" data-i="${i}">
      <div class="gi">${KEY_ICON}</div>
      <div><div class="gn">${esc(g.name)}</div><div class="ga">${g.pub}</div></div>
      <div class="gb">${bal.has(g.pub) ? sol(bal.get(g.pub)) + ' SOL' : '—'}</div>
      <div class="gx">
        <button class="btn sm line" type="button" data-act="copy">Copy address</button>
        <button class="btn sm line" type="button" data-act="key">Key file</button>
        <button class="btn sm line" type="button" data-act="send">Send SOL</button>
        <a class="btn sm line" href="${Sol.solscan(g.pub, 'account')}" target="_blank" rel="noopener">Explorer</a>
        <button class="btn sm line" type="button" data-act="del">${g._del ? 'Delete for good?' : 'Delete'}</button>
      </div>
    </div>`).join('') : '<div class="empty">No vault keys yet. Making one takes a millisecond, and it never leaves this browser.</div>';
  ['#hopGhost', '#eGhost'].forEach(keyOpts);
}
async function refreshBalances() {
  await Promise.all(keys.map(async g => { try { bal.set(g.pub, await Sol.balance(g.pub)); } catch {} }));
  renderKeys(); loadPortfolio();
}
const keyNames = ['Stocks', 'Pre-IPO', 'Yield', 'Cash-out', 'Quiet', 'Night', 'Spare', 'Reserve'];
$('#ghostNew').addEventListener('click', () => {
  const k = Sol.newKey();
  keys.push({ name: `Vault ${keys.length + 1} · ${keyNames[keys.length % keyNames.length]}`, pub: k.pub, secret: k.secret, t: Date.now() });
  store.set(keys.map(({ _del, ...x }) => x)); bal.set(k.pub, 0); renderKeys(); loadPortfolio();
  say($('#ghostMsg'), `New vault key ${Sol.short(k.pub)}. Download its key file before you fund it.`, 'ok');
});
$('#ghostFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  try {
    const arr = JSON.parse(await f.text()); const k = Sol.keyFromSecret(Array.isArray(arr) ? arr : arr.secretKey || []);
    if (keys.some(g => g.pub === k.pub)) throw new Error('That key is already here');
    keys.push({ name: f.name.replace(/\.json$/i, '').slice(0, 28) || 'Imported', pub: k.pub, secret: k.secret, t: Date.now() });
    store.set(keys.map(({ _del, ...x }) => x)); renderKeys(); refreshBalances(); say($('#ghostMsg'), `Imported ${Sol.short(k.pub)}.`, 'ok');
  } catch (err) { say($('#ghostMsg'), err.message || 'Not a key file', 'warn'); }
  e.target.value = '';
});
let sendIdx = -1;
$('#ghostList').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const i = Number(b.closest('.gk').dataset.i), g = keys[i], act = b.dataset.act;
  if (act === 'copy') copy(g.pub, 'Address copied');
  if (act === 'key') {
    const blob = new Blob([JSON.stringify(g.secret)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `zealth-vault-${g.pub.slice(0, 6)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Key file saved. Keep it offline.');
  }
  if (act === 'send') { sendIdx = i; $('#sendBox').hidden = false; $('#sendFrom').textContent = g.name; $('#sendTo').focus(); }
  if (act === 'del') {
    if (!g._del) { g._del = true; renderKeys(); setTimeout(() => { if (keys[i] === g) { delete g._del; renderKeys(); } }, 4000); return; }
    keys.splice(i, 1); store.set(keys.map(({ _del, ...x }) => x)); renderKeys(); loadPortfolio(); say($('#ghostMsg'), 'Deleted from this browser.');
  }
});
$('#sendX').addEventListener('click', () => { $('#sendBox').hidden = true; sendIdx = -1; });
$('#sendGo').addEventListener('click', async () => {
  const g = keys[sendIdx], to = $('#sendTo').value.trim(), amt = pInt($('#sendAmt').value), m = $('#ghostMsg');
  if (!g) return; if (!Sol.isAddr(to)) return say(m, 'That is not a Solana address.', 'warn'); if (!amt) return say(m, 'Enter an amount.', 'warn');
  try {
    say(m, 'Signing in this browser…');
    const tx = Sol.signedTransfer(g, to, Math.round(amt * 1e9), await Sol.blockhash());
    const sig = await Sol.send(tx); say(m, 'Sent. Confirming…'); await Sol.confirm(sig);
    m.innerHTML = `Confirmed. <a href="${Sol.solscan(sig)}" target="_blank" rel="noopener">View on Solscan</a>`; m.className = 'msg ok';
    $('#sendBox').hidden = true; refreshBalances();
  } catch (err) { say(m, err.message, 'warn'); }
});
const keyBy = pub => keys.find(g => g.pub === pub);

// ---------------------------------------------------------------- buy from a vault key (Jupiter, signed here)
const SOLM = 'So11111111111111111111111111111111111111112';
const jupQuote = (inputMint, outputMint, amount) => api('jq', { q: `&in=${inputMint}&out=${outputMint}&amt=${amount}&bps=150` });
async function jupSwap(quote, key) {
  const r = await api('jswap', { body: { quoteResponse: quote, userPublicKey: key.pub } });
  const { tx } = Sol.signSerialized(Sol.b64d(r.tx), [key]);
  const sig = await Sol.send(tx); await Sol.confirm(sig, 90000); return sig;
}
$('#eQuote').addEventListener('click', async () => {
  const m = $('#earnMsg');
  try {
    if (!pick) throw new Error('Pick an asset on the board.');
    const g = keyBy($('#eGhost').value); if (!g) throw new Error('Make a vault key first (03).');
    const a = pInt($('#eAmt').value); if (!a) throw new Error('Enter how much SOL to spend.');
    const have = bal.has(g.pub) ? bal.get(g.pub) : null;
    if (have != null && have < Math.round((a + 0.003) * 1e9)) throw new Error(`This key holds ${sol(have)} SOL. Fund it first (04).`);
    say(m, 'Quoting on Jupiter…');
    const q = await jupQuote(SOLM, pick.id, String(Math.round(a * 1e9))); eq = { q, g };
    const out = Number(q.outAmount) / 10 ** pick.dec;
    $('#eOut').innerHTML = `<dl class="kv"><dt>You get about</dt><dd>${num(out, out < 1 ? 6 : 4)} ${esc(pick.sym)}</dd><dt>Worth about</dt><dd>${usd(out * (pick.price || 0))}</dd><dt>Price impact</dt><dd>${(Number(q.priceImpactPct || 0) * 100).toFixed(2)}%</dd><dt>Route</dt><dd>${esc((q.routePlan || []).map(r => r.swapInfo && r.swapInfo.label).filter(Boolean).join(' → ') || 'Jupiter')}</dd></dl>`;
    say(m, ''); $('#eGo').disabled = false;
  } catch (err) { say(m, err.message, 'warn'); }
});
$('#eGo').addEventListener('click', async () => {
  const m = $('#earnMsg'); if (!eq) return;
  try { say(m, 'Signing in this browser…'); const sig = await jupSwap(eq.q, eq.g); m.innerHTML = `Bought. <a href="${Sol.solscan(sig)}" target="_blank" rel="noopener">View on Solscan</a>`; m.className = 'msg ok'; eq = null; $('#eGo').disabled = true; refreshBalances(); }
  catch (err) { say(m, err.message, 'warn'); }
});

// ---------------------------------------------------------------- routes through NEAR Intents 1Click and Zcash
let route = 'direct', hopBusy = false;
$('#routes').addEventListener('click', e => {
  const b = e.target.closest('.route'); if (!b) return;
  route = b.dataset.r; $$('#routes .route').forEach(x => x.classList.toggle('on', x === b));
  $('#zField').hidden = !(route === 'zcash' || route === 'exit');
  $('#hopGhostL').textContent = route === 'exit' ? 'From vault key' : 'To vault key';
  $('#hopStart').disabled = true; $('#hopOut').innerHTML = ''; $('#hopSteps').innerHTML = ''; hopMap(null); say($('#hopMsg'), '');
});
const zecOk = a => /^(t1|t3)[1-9A-HJ-NP-Za-km-z]{33}$/.test(a) || /^u1[02-9ac-hj-np-z]{100,300}$/.test(a) || /^zs1[02-9ac-hj-np-z]{60,}$/.test(a);
function hopInputs() {
  const amt = pInt($('#hopAmt').value), key = $('#hopGhost').value, zec = $('#hopZec').value.trim();
  if (!amt) throw new Error('Enter an amount in SOL.');
  if (!key) throw new Error('Make a vault key first (03).');
  if ((route === 'zcash' || route === 'exit') && !zecOk(zec)) throw new Error('Paste your Zcash address: u1… (shielded) from your Zcash wallet.');
  return { amt, key, zec };
}
function quoteBody({ amt, key, zec }, dry, refundTo) {
  if (route === 'direct') return { pair: 'sol-sol', amount: String(Math.round(amt * 1e9)), recipient: key, refundTo: refundTo || key, dry };
  if (route === 'zcash') return { pair: 'sol-zec', amount: String(Math.round(amt * 1e9)), recipient: zec, refundTo: refundTo || key, dry };
  return { pair: 'sol-zec', amount: String(Math.round(amt * 1e9)), recipient: zec, refundTo: key, dry };
}
function hopMap(q) {
  const box = $('#hopMap'); if (!q) { box.hidden = true; box.innerHTML = ''; return; }
  const secs = `about ${num(q.timeEstimate)} s`;
  const N = route === 'direct' ? [['You', `${q.amountInFormatted} SOL`], ['Deposit address', 'one-time'], ['Solver', secs], ['Vault key', `${Number(q.amountOutFormatted).toFixed(4)} SOL`]]
    : route === 'zcash' ? [['You', `${q.amountInFormatted} SOL`], ['Deposit address', 'one-time'], ['Shielded ZEC', `${Number(q.amountOutFormatted).toFixed(4)} ZEC`], ['Leg two', 'when you choose'], ['Vault key', 'SOL']]
    : [['Vault key', `${q.amountInFormatted} SOL`], ['Deposit address', 'one-time'], ['Solver', secs], ['Shielded ZEC', `${Number(q.amountOutFormatted).toFixed(4)} ZEC`]];
  const n = N.length - 1, T = 1.1 * n;
  box.innerHTML = N.map(([b, s], k) => `<div class="rn${k === 0 ? ' lit' : ''}"><i></i><b>${b}</b><span>${esc(s)}</span></div>` + (k < n ? `<div class="rl" style="--T:${T}s;--dl:${(T * k / n).toFixed(2)}s"></div>` : '')).join('');
  box.hidden = false;
}
const hopMapLit = done => $$('#hopMap .rn').forEach((el, k) => el.classList.toggle('lit', k < Math.max(1, done)));
const showQuote = (q, label) => {
  $('#hopOut').innerHTML = `<dl class="kv">
    <dt>${label || 'You send'}</dt><dd>${esc(q.amountInFormatted)} ${esc(q.inSym)} · ${usd(Number(q.amountInUsd))}</dd>
    <dt>Arrives</dt><dd>${esc(q.amountOutFormatted)} ${esc(q.outSym)} · ${usd(Number(q.amountOutUsd))}</dd>
    <dt>Route cost</dt><dd>${Number(q.amountInUsd) ? ((1 - Number(q.amountOutUsd) / Number(q.amountInUsd)) * 100).toFixed(2) + '%' : '—'}</dd>
    <dt>Time estimate</dt><dd>about ${num(q.timeEstimate)} s</dd>
    ${q.depositAddress ? `<dt>Deposit address</dt><dd>${esc(q.depositAddress)}</dd>` : ''}</dl>`;
};
$('#hopQuote').addEventListener('click', async () => {
  const m = $('#hopMsg');
  try {
    const inp = hopInputs(); say(m, 'Asking NEAR Intents for a live quote…');
    const q = await api('quote', { body: quoteBody(inp, true) });
    showQuote(q); hopMap(q); $('#hopStart').disabled = false;
    say(m, route === 'zcash' ? 'This is leg one. Leg two starts after the ZEC lands in your Zcash wallet.' : 'Quotes move with the market; Start asks for a fresh one.');
  } catch (err) { say(m, err.message, 'warn'); }
});
function stepList(list, state) {
  $('#hopSteps').innerHTML = list.map((s, k) => `<li class="${k < state.done ? 'done' : k === state.done ? (state.bad ? 'bad' : 'now') : ''}"><i></i><span>${s}</span></li>`).join('');
  hopMapLit(state.done);
}
async function pollHop(dep, list, at, onDone) {
  const t0 = Date.now();
  for (;;) {
    let s; try { s = await api('status', { q: '&d=' + encodeURIComponent(dep) }); } catch { s = null; }
    const st = s && s.status;
    if (st === 'SUCCESS') { stepList(list, { done: list.length }); onDone && onDone(s); return s; }
    if (st === 'REFUNDED' || st === 'FAILED') { stepList(list, { done: at + 1, bad: true }); say($('#hopMsg'), `NEAR Intents says ${st.toLowerCase()}. ${st === 'REFUNDED' ? 'The deposit went back to the refund address.' : ''}`, 'warn'); return s; }
    stepList(list, { done: st === 'PROCESSING' || st === 'KNOWN_DEPOSIT_TX' ? at + 1 : at });
    if (Date.now() - t0 > 30 * 60e3) { say($('#hopMsg'), 'Still waiting after 30 minutes. The status keeps updating at NEAR Intents.', 'warn'); return s; }
    await new Promise(r => setTimeout(r, 5000));
  }
}
function pickWallet() {
  return new Promise((resolve, reject) => {
    const ws = WS.list();
    const sh = document.createElement('div'); sh.className = 'sheet';
    sh.innerHTML = `<div class="box"><h4>Pay from your main wallet</h4><p class="small dim">Here it only ever signs one SOL transfer to a route's deposit address. It never buys, holds or signs anything else.</p><div class="wl">${ws.length ? ws.map(w => `<button type="button" data-n="${esc(w.name)}"><img src="${esc(w.icon || '')}" alt="">${esc(w.name)}</button>`).join('') : '<p class="small">No Solana wallet found in this browser. Install Phantom, Solflare or Backpack and reload.</p>'}</div><button class="btn sm line" type="button" data-x>Cancel</button></div>`;
    document.body.append(sh);
    sh.addEventListener('click', async e => {
      if (e.target === sh || e.target.closest('[data-x]')) { sh.remove(); reject(new Error('No wallet picked')); return; }
      const b = e.target.closest('[data-n]'); if (!b) return;
      try { const c = await WS.connect(b.dataset.n); sh.remove(); resolve(c); } catch (err) { sh.remove(); reject(err); }
    });
  });
}
$('#hopStart').addEventListener('click', async () => {
  if (hopBusy) return; const m = $('#hopMsg');
  try {
    hopBusy = true; const inp = hopInputs();
    if (route === 'exit') {
      const g = keyBy(inp.key); if (!g) throw new Error('Pick a vault key.');
      const list = ['Fresh quote and deposit address', 'The vault key pays the deposit address', 'NEAR Intents swaps SOL into ZEC', 'ZEC arrives at your Zcash address'];
      stepList(list, { done: 0 }); const q = await api('quote', { body: quoteBody(inp, false) }); showQuote(q, 'The vault key sends'); hopMap(q);
      stepList(list, { done: 1 });
      const tx = Sol.signedTransfer(g, q.depositAddress, Number(q.amountIn), await Sol.blockhash());
      const sig = await Sol.send(tx); api('submit', { body: { txHash: sig, depositAddress: q.depositAddress } }).catch(() => {});
      stepList(list, { done: 2 });
      await pollHop(q.depositAddress, list, 2, () => { say(m, 'Done. The trail ends in the shielded pool.', 'ok'); refreshBalances(); });
      return;
    }
    const w = WS.connected() || await pickWallet(); wRender();
    const list = route === 'direct'
      ? ['Fresh quote and deposit address', 'Your wallet pays the deposit address', 'A solver fills the swap', 'SOL lands in the vault key']
      : ['Fresh quote for leg one', 'Your wallet pays the deposit address', 'NEAR Intents swaps SOL into ZEC', 'ZEC lands in your Zcash wallet', 'Leg two: send the ZEC on to the vault key'];
    stepList(list, { done: 0 }); say(m, 'Getting a fresh quote…');
    const q = await api('quote', { body: quoteBody(inp, false, w.address) }); showQuote(q); hopMap(q);
    stepList(list, { done: 1 }); say(m, 'Approve one SOL transfer in your wallet.');
    const raw = Sol.unsignedTransfer(w.address, q.depositAddress, Number(q.amountIn), await Sol.blockhash());
    const sig = await WS.signAndSend(raw, Sol.b58e);
    api('submit', { body: { txHash: sig, depositAddress: q.depositAddress } }).catch(() => {});
    stepList(list, { done: 2 }); say(m, 'Paid. Waiting for NEAR Intents…');
    await pollHop(q.depositAddress, list, 2, async () => {
      if (route === 'direct') { say(m, 'Done. The vault key was paid by a solver, not by you.', 'ok'); refreshBalances(); return; }
      stepList(list, { done: 4 });
      $('#hopOut').insertAdjacentHTML('beforeend', `<div class="note2" id="leg2"><b>Leg one is done.</b> Let the ZEC rest shielded for a while, then send part of it on. <div class="row"><input class="in" id="leg2Amt" inputmode="decimal" placeholder="ZEC to send on" autocomplete="off"><button class="btn gold" type="button" id="leg2Go">Make the leg two address</button></div></div>`);
      $('#leg2Go').addEventListener('click', async () => {
        try {
          const z = pInt($('#leg2Amt').value); if (!z) throw new Error('Enter how much ZEC to send on.');
          const q2 = await api('quote', { body: { pair: 'zec-sol', amount: String(Math.round(z * 1e8)), recipient: inp.key, refundTo: inp.zec, dry: false } });
          $('#leg2').innerHTML = `<b>Send exactly ${esc(q2.amountInFormatted)} ZEC</b> from your shielded wallet to<br><span class="addr">${esc(q2.depositAddress)}</span> <button class="btn sm line" type="button" id="leg2Copy">Copy</button><br><span class="small dim">About ${esc(q2.amountOutFormatted)} SOL lands in the vault key, roughly ${num(q2.timeEstimate)} s after the ZEC confirms.</span>`;
          $('#leg2Copy').addEventListener('click', () => copy(q2.depositAddress, 'Deposit address copied'));
          const l2 = ['You send ZEC to the deposit address', 'NEAR Intents swaps ZEC into SOL', 'SOL lands in the vault key'];
          await pollHop(q2.depositAddress, l2, 0, () => { say(m, 'Both legs done. The vault key was funded through the shielded pool.', 'ok'); refreshBalances(); });
        } catch (err) { say(m, err.message, 'warn'); }
      });
    });
  } catch (err) { say(m, err.message, 'warn'); }
  finally { hopBusy = false; }
});

// ---------------------------------------------------------------- the private portfolio (Token and Token-2022 accounts)
const PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const HOLD = new Map();   // pub -> [{ mint, ui }]
let pfBusy = false;
async function holdings(owner) {
  const out = [];
  for (const programId of PROGRAMS) {
    const r = await Sol.rpc('getTokenAccountsByOwner', [owner, { programId }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
    for (const x of (r && r.value) || []) {
      const i = x.account && x.account.data && x.account.data.parsed && x.account.data.parsed.info; if (!i || !i.tokenAmount) continue;
      const ui = Number(i.tokenAmount.uiAmountString ?? i.tokenAmount.uiAmount); if (ui > 0) out.push({ mint: i.mint, ui });
    }
  }
  return out;
}
function pfPrices() {
  if (!keys.length) { $('#pfTotal').textContent = '—'; $('#pfKeys').textContent = '0'; $('#pfCount').textContent = '—'; $('#pfList').innerHTML = '<div class="empty">Make a vault key to see a portfolio here.</div>'; return; }
  const solPx = NET && NET.sol && NET.sol.usd;
  let total = 0, priced = true, count = 0;
  $('#pfList').innerHTML = keys.map(g => {
    const lam = bal.get(g.pub), h = HOLD.get(g.pub);
    const rows = [];
    if (lam != null) { const v = solPx ? lam / 1e9 * solPx : null; if (v != null) total += v; else priced = false; rows.push(`<div class="prow"><span>SOL</span><span class="q">${sol(lam)}</span><span class="v">${usd(v)}</span></div>`); }
    for (const t of h || []) {
      const a = byId(t.mint); count++;
      const v = a && a.price != null ? t.ui * a.price : null; if (v != null) total += v; else priced = false;
      rows.push(`<div class="prow"><span>${a ? esc(a.label) + ' <small class="dim">' + esc(a.sym) + '</small>' : esc(Sol.short(t.mint))}</span><span class="q">${num(t.ui, t.ui < 1 ? 6 : 4)}</span><span class="v">${usd(v)}</span></div>`);
    }
    return `<div class="pk"><h4>${esc(g.name)}<span>${Sol.short(g.pub)}</span></h4>${rows.length ? rows.join('') : '<div class="prow"><span class="dim">Reading the chain…</span><span></span><span></span></div>'}</div>`;
  }).join('');
  $('#pfKeys').textContent = String(keys.length);
  $('#pfCount').textContent = keys.every(g => HOLD.has(g.pub)) ? String(count) : '—';
  $('#pfTotal').textContent = keys.every(g => bal.has(g.pub) && HOLD.has(g.pub)) && (priced || total) ? usd(total) : '—';
}
async function loadPortfolio() {
  if (pfBusy) return; pfBusy = true;
  try {
    pfPrices(); if (!keys.length) return;
    $('#pfState').textContent = 'Reading Solana…';
    await Promise.all(keys.map(async g => {
      try { if (!bal.has(g.pub)) bal.set(g.pub, await Sol.balance(g.pub)); } catch {}
      try { HOLD.set(g.pub, await holdings(g.pub)); } catch {}
    }));
    $('#pfState').textContent = `Read from Solana · ${stamp()}`;
  } finally { pfBusy = false; pfPrices(); }
}
$('#pfRefresh').addEventListener('click', async () => { bal.clear(); HOLD.clear(); await refreshBalances(); toast('Portfolio refreshed'); });

// ---------------------------------------------------------------- wallet chip (Wallet Standard)
const wBtn = $('#wConnect'), wMenu = $('#wMenu');
async function wRender() {
  const c = WS.connected();
  if (!c) { wBtn.innerHTML = '<span class="dot"></span>Connect wallet'; wMenu.hidden = true; return; }
  wBtn.innerHTML = `${c.icon ? `<img src="${esc(c.icon)}" alt="">` : '<span class="dot"></span>'}<span>${Sol.short(c.address)}</span><small id="wBal">…</small>`;
  try { const b = await Sol.balance(c.address), el = $('#wBal'); if (el) el.textContent = sol(b) + ' SOL'; } catch { const el = $('#wBal'); if (el) el.textContent = ''; }
}
wBtn.addEventListener('click', async e => {
  e.stopPropagation();
  if (!WS.connected()) { try { await pickWallet(); await wRender(); toast('Connected. Here it only ever pays route deposit addresses.'); } catch {} return; }
  wMenu.hidden = !wMenu.hidden;
  if (!wMenu.hidden) wMenu.innerHTML = `<div class="wa">${esc(WS.connected().name)}<b>${esc(WS.connected().address)}</b></div><button type="button" data-w="fund">Fund a vault key</button><button type="button" data-w="copy">Copy address</button><button type="button" data-w="off">Disconnect</button>`;
});
wMenu.addEventListener('click', async e => {
  const b = e.target.closest('[data-w]'); if (!b) return; const c = WS.connected(); wMenu.hidden = true; if (!c) return;
  if (b.dataset.w === 'copy') copy(c.address, 'Address copied');
  if (b.dataset.w === 'fund') go('#fund');
  if (b.dataset.w === 'off') { await WS.disconnect(); wRender(); toast('Disconnected'); }
});
document.addEventListener('click', e => { if (!e.target.closest('#wchip')) wMenu.hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { wMenu.hidden = true; const sh = $('.sheet'); if (sh) sh.click(); } });

renderKeys(); renderPick();
if (keys.length) refreshBalances(); else pfPrices();
