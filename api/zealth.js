// ZEALTH API, one function. Live chain data, NEAR Intents 1Click quotes and status, a Solana RPC relay with a short list
// of methods, a wallet trace, PumpPortal and Jupiter relays, and the metadata and image for coins launched here.
// It never sees a private key: every transaction is signed in the browser.
import { coinPng } from './_png.js';
const env = process.env;
const clean = v => String(v ?? '').trim();
const ONECLICK = () => clean(env.ONECLICK_BASE) || 'https://1click.chaindefuser.com';
const JUP = () => clean(env.JUP_BASE) || 'https://lite-api.jup.ag';
const PUMP = () => clean(env.PUMPPORTAL_BASE) || 'https://pumpportal.fun';
const CG = () => clean(env.CG_BASE) || 'https://api.coingecko.com';
const BC = () => clean(env.BC_BASE) || 'https://api.blockchair.com';
const RPCS = () => (clean(env.ZEALTH_RPC) ? clean(env.ZEALTH_RPC).split(',').map(clean) : []).concat(['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']);
const SOL_ASSET = 'nep141:sol.omft.near', ZEC_ASSET = 'nep141:zec.omft.near';
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ZEC_RE = [/^(t1|t3)[1-9A-HJ-NP-Za-km-z]{33}$/, /^u1[02-9ac-hj-np-z]{100,300}$/, /^zs1[02-9ac-hj-np-z]{60,}$/];
const isZec = a => ZEC_RE.some(r => r.test(a));

async function get(url, { method = 'GET', body = null, headers = {}, timeout = 12000, raw = false } = {}) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
  try {
    const r = await fetch(url, { method, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body), headers: { accept: 'application/json', ...(body != null ? { 'content-type': 'application/json' } : {}), ...headers }, signal: c.signal });
    if (raw) return r;
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    if (!r.ok) { const e = new Error((j && (j.message || j.error)) || text.slice(0, 160) || r.status); e.status = r.status; throw e; }
    return j;
  } finally { clearTimeout(t); }
}
// ---------- RPC with fallbacks
async function rpcCall(method, params) {
  let last;
  for (const u of RPCS()) {
    try { const j = await get(u, { method: 'POST', body: { jsonrpc: '2.0', id: 1, method, params }, timeout: 10000 }); if (j && j.error && /429|rate/i.test(j.error.message || '')) { last = new Error(j.error.message); continue; } return j; }
    catch (e) { last = e; }
  }
  throw last || new Error('No RPC answered');
}
async function rpcBatch(calls) {
  for (const u of RPCS()) {
    try { const j = await get(u, { method: 'POST', body: calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: c[0], params: c[1] })), timeout: 15000 }); if (Array.isArray(j)) return j.sort((a, b) => a.id - b.id).map(x => x.result ?? null); } catch {}
  }
  const out = []; for (const c of calls) { try { out.push((await rpcCall(c[0], c[1])).result ?? null); } catch { out.push(null); } } return out;
}
const RPC_OK = new Set(['getBalance', 'getLatestBlockhash', 'sendTransaction', 'getSignatureStatuses', 'getTokenAccountsByOwner', 'getAccountInfo', 'getSlot', 'getMultipleAccounts', 'getSignaturesForAddress']);

// ---------- small in-memory cache (per warm instance)
const cache = new Map();
async function cached(key, ms, fn) { const c = cache.get(key); if (c && Date.now() - c.t < ms) return c.v; const v = await fn(); cache.set(key, { t: Date.now(), v }); return v; }

// ---------- live chains
const bcTime = v => { if (!v) return null; const t = Date.parse(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z')); return isFinite(t) ? Math.floor(t / 1000) : null; };
async function net() {
  const [px, bc, sol] = await Promise.all([
    cached('px', 30000, () => get(`${CG()}/api/v3/simple/price?ids=zcash,monero,solana&vs_currencies=usd&include_24hr_change=true`).catch(() => null)),
    // Blockchair's free tier is about one request a minute, so its stats are read at most every 90 seconds
    cached('bc', 90000, async () => { const [z, x] = await Promise.allSettled([get(`${BC()}/zcash/stats`), get(`${BC()}/monero/stats`)]); return { z: z.status === 'fulfilled' ? z.value : null, x: x.status === 'fulfilled' ? x.value : null }; }),
    cached('sol', 15000, async () => { const [slot, perf] = await Promise.allSettled([rpcCall('getSlot', [{ commitment: 'confirmed' }]), rpcCall('getRecentPerformanceSamples', [1])]); return { slot: slot.status === 'fulfilled' && slot.value ? slot.value.result : null, perf: perf.status === 'fulfilled' && perf.value && Array.isArray(perf.value.result) ? perf.value.result[0] : null }; }),
  ]);
  const p = px || {};
  const coin = k => (p[k] ? { usd: p[k].usd, ch: p[k].usd_24h_change } : null);
  const stats = v => (v && v.data ? { height: v.data.best_block_height ?? (v.data.blocks ? v.data.blocks - 1 : null), time: bcTime(v.data.best_block_time), tx24: v.data.transactions_24h ?? null, mempool: v.data.mempool_transactions ?? null } : null);
  const pf = sol && sol.perf, secs = pf && pf.samplePeriodSecs;
  return {
    zec: coin('zcash'), xmr: coin('monero'), sol: coin('solana'), zcash: stats(bc && bc.z), monero: stats(bc && bc.x),
    solana: sol && (sol.slot || pf) ? { slot: sol.slot, tps: secs ? Math.round(pf.numTransactions / secs) : null, nonVote: secs && pf.numNonVoteTransactions != null ? Math.round(pf.numNonVoteTransactions / secs) : null } : null,
    t: Math.floor(Date.now() / 1000),
  };
}
// ---------- NEAR Intents 1Click
const PAIRS = { 'sol-sol': [SOL_ASSET, SOL_ASSET, 'SOL', 'SOL'], 'sol-zec': [SOL_ASSET, ZEC_ASSET, 'SOL', 'ZEC'], 'zec-sol': [ZEC_ASSET, SOL_ASSET, 'ZEC', 'SOL'] };
async function quote(b) {
  const pair = PAIRS[b.pair]; if (!pair) throw new Error('Unknown route');
  const amount = clean(b.amount); if (!/^\d{1,20}$/.test(amount) || amount === '0') throw new Error('Bad amount');
  const okAddr = (a, asset) => (asset === ZEC_ASSET ? isZec(a) : B58.test(a));
  if (!okAddr(clean(b.recipient), pair[1])) throw new Error('The recipient address does not fit this route');
  if (!okAddr(clean(b.refundTo), pair[0])) throw new Error('The refund address does not fit this route');
  const dry = b.dry !== false;
  const j = await get(`${ONECLICK()}/v0/quote`, { method: 'POST', timeout: 20000, headers: clean(env.ONECLICK_JWT) ? { authorization: `Bearer ${clean(env.ONECLICK_JWT)}` } : {}, body: {
    dry, swapType: 'EXACT_INPUT', slippageTolerance: 100, originAsset: pair[0], depositType: 'ORIGIN_CHAIN', destinationAsset: pair[1], amount,
    refundTo: clean(b.refundTo), refundType: 'ORIGIN_CHAIN', recipient: clean(b.recipient), recipientType: 'DESTINATION_CHAIN',
    deadline: new Date(Date.now() + 2 * 3600e3).toISOString(), quoteWaitingTimeMs: 3000,
  } });
  const q = j && j.quote; if (!q || !q.amountOut) throw new Error('NEAR Intents had no quote for that');
  if (!dry && !q.depositAddress) throw new Error('NEAR Intents gave no deposit address');
  return { pair: b.pair, inSym: pair[2], outSym: pair[3], amountIn: q.amountIn, amountInFormatted: q.amountInFormatted, amountInUsd: q.amountInUsd, amountOut: q.amountOut, amountOutFormatted: q.amountOutFormatted, amountOutUsd: q.amountOutUsd, minAmountOut: q.minAmountOut, timeEstimate: q.timeEstimate, depositAddress: q.depositAddress || null, deadline: q.deadline || null };
}
async function status(dep) {
  const j = await get(`${ONECLICK()}/v0/status?depositAddress=${encodeURIComponent(dep)}`);
  const d = (j && j.swapDetails) || {};
  return { status: j && j.status, amountOut: d.amountOutFormatted || d.amountOut || null, originTxs: (d.originChainTxHashes || []).map(x => x.hash || x), destinationTxs: (d.destinationChainTxHashes || []).map(x => x.hash || x), refunded: d.refundedAmountFormatted || d.refundedAmount || null };
}
// ---------- trace: funding trail (up to three hops back) and the wallets it moved SOL with
function transfers(tx) {
  const out = [];
  const ixs = ((tx && tx.transaction && tx.transaction.message && tx.transaction.message.instructions) || []).concat(...(((tx && tx.meta && tx.meta.innerInstructions) || []).map(x => x.instructions || [])));
  for (const ix of ixs) { const p = ix && ix.parsed; if (ix && ix.program === 'system' && p && (p.type === 'transfer' || p.type === 'transferWithSeed') && p.info) out.push({ from: p.info.source, to: p.info.destination, lamports: Number(p.info.lamports) }); }
  return out;
}
async function sigsOf(a) { const r = await rpcCall('getSignaturesForAddress', [a, { limit: 1000, commitment: 'confirmed' }]); return (r && r.result) || []; }
async function funder(a, sigs) {
  const oldest = sigs.slice(-4).reverse().filter(s => !s.err);
  const txs = await rpcBatch(oldest.map(s => ['getTransaction', [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]]));
  for (let i = 0; i < txs.length; i++) { const t = transfers(txs[i]).find(x => x.to === a && x.from !== a && x.lamports > 0); if (t) return { ...t, sig: oldest[i].signature, t: oldest[i].blockTime }; }
  return null;
}
async function trace(w, all = false) {
  const sigs = await sigsOf(w);
  const res = { sigs: sigs.length, more: sigs.length >= 1000, first: sigs.length ? sigs[sigs.length - 1].blockTime : null, last: sigs.length ? sigs[0].blockTime : null, trail: [], peers: [] };
  if (!sigs.length) return res;
  // the wallets it moved SOL with, from its newest 40 transactions
  const recent = sigs.slice(0, 40).filter(s => !s.err);
  const txs = await rpcBatch(recent.map(s => ['getTransaction', [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]]));
  const peers = new Map();
  for (const t of txs) for (const x of transfers(t)) {
    if (x.from === w && x.to !== w) { const p = peers.get(x.to) || { addr: x.to, n: 0, in: 0, out: 0 }; p.n++; p.out += x.lamports; peers.set(x.to, p); }
    if (x.to === w && x.from !== w) { const p = peers.get(x.from) || { addr: x.from, n: 0, in: 0, out: 0 }; p.n++; p.in += x.lamports; peers.set(x.from, p); }
  }
  const sorted = [...peers.values()].sort((a, b) => b.n - a.n || (b.in + b.out) - (a.in + a.out));
  res.peers = sorted.slice(0, 12); if (all) res.allPeers = sorted;
  // funding trail
  if (!res.more) {
    let cur = w, s = sigs;
    for (let hop = 0; hop < 3; hop++) {
      const f = await funder(cur, s); if (!f) break;
      res.trail.push(f); cur = f.from;
      s = await sigsOf(cur); if (s.length >= 1000) break;
    }
  }
  return res;
}
// ---------- link check: two wallets read like a terminal would, then compared
async function linkCheck(a, b) {
  const [A, B] = await Promise.all([trace(a, true), trace(b, true)]);
  const pa = new Map((A.allPeers || []).map(x => [x.addr, x])), pb = new Map((B.allPeers || []).map(x => [x.addr, x]));
  const d1 = pa.get(b), d2 = pb.get(a);
  const direct = d1 || d2 ? { n: Math.max(d1 ? d1.n : 0, d2 ? d2.n : 0), lamports: Math.max(d1 ? d1.in + d1.out : 0, d2 ? d2.in + d2.out : 0) } : null;
  const fa = A.trail.map(h => h.from), fb = B.trail.map(h => h.from);
  const fundedBy = fb.includes(a) ? 'a' : fa.includes(b) ? 'b' : null;
  const sharedFunders = fa.filter(x => fb.includes(x) && x !== a && x !== b);
  const sharedPeers = [...pa.keys()].filter(k => pb.has(k) && k !== a && k !== b).map(k => ({ addr: k, a: pa.get(k).n, b: pb.get(k).n })).sort((x, y) => y.a + y.b - (x.a + x.b)).slice(0, 8);
  const verdict = direct || fundedBy ? 'linked' : sharedFunders.length ? 'funder' : sharedPeers.length ? 'overlap' : 'none';
  const sum = t => ({ sigs: t.sigs, more: t.more, first: t.first, last: t.last, funders: t.trail.length });
  return { verdict, direct, fundedBy, sharedFunders, sharedPeers, a: sum(A), b: sum(B) };
}
// ---------- Jupiter
const ASSETS = [
  ['XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', 'stock', 'S&P 500', 'xStock'], ['Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ', 'stock', 'Nasdaq 100', 'xStock'],
  ['Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', 'stock', 'NVIDIA', 'xStock'], ['XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', 'stock', 'Tesla', 'xStock'],
  ['Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8', 'stock', 'SpaceX', 'xStock'], ['XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN', 'stock', 'Alphabet', 'xStock'],
  ['Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu', 'stock', 'Meta', 'xStock'], ['XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1', 'stock', 'Circle', 'xStock'],
  ['PreweJYECqtQwBtpxHL171nL2K6umo692gTm7Q3rpgF', 'pre', 'OpenAI', 'PreStocks'], ['Pren1FvFX6J3E4kXhJuCiAD5aDmGEb7qJRncwA8Lkhw', 'pre', 'Anthropic', 'PreStocks'],
  ['PresTj4Yc2bAR197Er7wz4UUKSfqt6FryBEdAriBoQB', 'pre', 'Anduril', 'PreStocks'], ['PrekqLJvJ3qVdXmBGDiexvwUTF4rLFDa6HWS4HJbw9S', 'pre', 'Neuralink', 'PreStocks'],
  ['Pre8AREmFPtoJFT8mQSXQLh56cwJmM7CFDRuoGBZiUP', 'pre', 'Polymarket', 'PreStocks'],
  ['A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6', 'yield', 'US Dollar Yield', 'Ondo · Treasuries'],
];
async function assets() {
  return cached('assets', 55000, async () => {
    const j = await get(`${JUP()}/tokens/v2/search?query=${ASSETS.map(a => a[0]).join(',')}`);
    const by = new Map((Array.isArray(j) ? j : []).map(t => [t.id, t]));
    return ASSETS.map(([id, k, label, note]) => { const t = by.get(id) || {}; return { id, k, label, note, sym: t.symbol || '', dec: t.decimals ?? 8, price: t.usdPrice ?? null, liq: t.liquidity ?? null, mcap: t.mcap ?? null, ch: t.stats24h && t.stats24h.priceChange != null ? t.stats24h.priceChange : null, holders: t.holderCount ?? null }; });
  });
}
async function search(q) {
  const j = await get(`${JUP()}/tokens/v2/search?query=${encodeURIComponent(q)}`);
  return (Array.isArray(j) ? j : []).slice(0, 6).map(t => ({ id: t.id, symbol: t.symbol, name: t.name, icon: t.icon || null, decimals: t.decimals, price: t.usdPrice ?? null, mcap: t.mcap ?? null, liq: t.liquidity ?? null, verified: !!t.isVerified, launchpad: t.launchpad || null }));
}
// ---------- coin metadata for launches made here (the URL carries every field, so it can never change)
function meta(q, origin) {
  const name = clean(q.n).slice(0, 32), symbol = clean(q.s).slice(0, 10), desc = clean(q.d).slice(0, 200), img = clean(q.i);
  if (!name || !symbol) throw new Error('name and symbol');
  const image = /^https:\/\/\S{6,}$/.test(img) ? img : `${origin}/api/zealth?a=img&s=${encodeURIComponent(symbol)}`;
  return { name, symbol, description: desc, image, showName: true, createdOn: origin };
}
const originOf = req => { const h = req.headers || {}; const host = clean(h['x-forwarded-host'] || h.host); const proto = clean(h['x-forwarded-proto']) || (host.startsWith('127.') || host.startsWith('localhost') ? 'http' : 'https'); return `${proto}://${host}`; };

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  let s = ''; for await (const c of req) { s += c; if (s.length > 200000) break; } try { return JSON.parse(s || '{}'); } catch { return {}; }
}
function send(res, code, body, maxAge = 0) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', maxAge ? `public, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 2}` : 'no-store');
  res.end(JSON.stringify(body));
}
export default async function handler(req, res) {
  const u = new URL(req.url, 'http://x'), q = Object.fromEntries(u.searchParams), a = q.a;
  try {
    if (a === 'net') return send(res, 200, await net(), 15);
    if (a === 'assets') return send(res, 200, { assets: await assets() }, 60);
    if (a === 'search') { if (!clean(q.q)) throw new Error('Empty search'); return send(res, 200, { tokens: await search(clean(q.q).slice(0, 64)) }, 30); }
    if (a === 'link') { const A = clean(q.w1), Bw = clean(q.w2); if (!B58.test(A) || !B58.test(Bw)) throw new Error('Not a Solana address'); if (A === Bw) throw new Error('That is the same wallet twice'); return send(res, 200, await linkCheck(A, Bw), 20); }
    if (a === 'trace') { if (!B58.test(clean(q.w))) throw new Error('Not a Solana address'); return send(res, 200, await trace(clean(q.w)), 20); }
    if (a === 'status') { if (!clean(q.d)) throw new Error('No deposit address'); return send(res, 200, await status(clean(q.d))); }
    if (a === 'jq') {
      if (!B58.test(clean(q.in)) || !B58.test(clean(q.out)) || !/^\d{1,20}$/.test(clean(q.amt))) throw new Error('Bad quote request');
      const j = await get(`${JUP()}/swap/v1/quote?inputMint=${q.in}&outputMint=${q.out}&amount=${q.amt}&slippageBps=${Math.min(1000, Math.max(10, Number(q.bps) || 100))}&restrictIntermediateTokens=true`);
      if (!j || !j.outAmount) throw new Error('No route');
      return send(res, 200, j);
    }
    if (a === 'm') return send(res, 200, meta(q, originOf(req)), 31536000);
    if (a === 'img') { const png = coinPng(clean(q.s).slice(0, 10) || 'ZEALTH'); res.statusCode = 200; res.setHeader('content-type', 'image/png'); res.setHeader('cache-control', 'public, max-age=31536000, immutable'); return res.end(png); }
    if (a === 'icon') {
      const src = clean(q.u); let url; try { url = new URL(src); } catch { throw new Error('Bad icon'); }
      if (url.protocol !== 'https:' || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/.test(url.hostname)) throw new Error('Bad icon');
      const r = await get(url.href, { raw: true, timeout: 8000, headers: { accept: 'image/*' } });
      const type = r.headers.get('content-type') || ''; if (!r.ok || !/^image\//.test(type)) throw new Error('Not an image');
      const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 600000) throw new Error('Too big');
      res.statusCode = 200; res.setHeader('content-type', type); res.setHeader('cache-control', 'public, max-age=86400'); return res.end(buf);
    }
    if (req.method !== 'POST') throw new Error('Unknown request');
    const b = await readBody(req);
    if (a === 'rpc') {
      if (!RPC_OK.has(b.method)) throw new Error('That RPC method is not relayed');
      let params = Array.isArray(b.params) ? b.params : [];
      if (b.method === 'getSignaturesForAddress') { if (!B58.test(clean(params[0]))) throw new Error('Not a Solana address'); params = [clean(params[0]), { limit: Math.min(20, Math.max(1, Number(params[1] && params[1].limit) || 10)), commitment: 'confirmed' }]; }
      const j = await rpcCall(b.method, params);
      return send(res, 200, { result: j.result ?? null, error: j.error || null });
    }
    if (a === 'quote') return send(res, 200, await quote(b));
    if (a === 'submit') { if (!clean(b.txHash) || !clean(b.depositAddress)) throw new Error('Missing'); await get(`${ONECLICK()}/v0/deposit/submit`, { method: 'POST', body: { txHash: clean(b.txHash), depositAddress: clean(b.depositAddress) } }).catch(() => null); return send(res, 200, { ok: true }); }
    if (a === 'jswap') {
      if (!b.quoteResponse || !B58.test(clean(b.userPublicKey))) throw new Error('Bad swap request');
      const j = await get(`${JUP()}/swap/v1/swap`, { method: 'POST', timeout: 20000, body: { quoteResponse: b.quoteResponse, userPublicKey: clean(b.userPublicKey), wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1000000, priorityLevel: 'medium' } } } });
      if (!j || !j.swapTransaction) throw new Error('Jupiter built no transaction');
      return send(res, 200, { tx: j.swapTransaction });
    }
    if (a === 'trade') {
      const act = clean(b.action); if (!['buy', 'sell', 'create'].includes(act)) throw new Error('Bad action');
      if (!B58.test(clean(b.publicKey)) || !B58.test(clean(b.mint))) throw new Error('Bad address');
      const body = { publicKey: clean(b.publicKey), action: act, mint: clean(b.mint), denominatedInSol: b.denominatedInSol === 'false' ? 'false' : 'true', amount: b.amount, slippage: Math.min(50, Math.max(1, Number(b.slippage) || 10)), priorityFee: Math.min(.01, Math.max(0, Number(b.priorityFee) || .0005)), pool: clean(b.pool) || 'auto' };
      if (act === 'create') {
        const m = b.tokenMetadata || {}; const name = clean(m.name).slice(0, 32), symbol = clean(m.symbol).slice(0, 10), uri = clean(m.uri);
        if (!name || !symbol || !/^https?:\/\//.test(uri) || uri.length > 200) throw new Error('Bad coin metadata');
        body.tokenMetadata = { name, symbol, uri }; body.pool = 'pump'; body.amount = Math.max(0, Number(b.amount) || 0);
      }
      const r = await get(`${PUMP()}/api/trade-local`, { method: 'POST', body, raw: true, timeout: 20000 });
      const buf = Buffer.from(await r.arrayBuffer());
      if (r.status !== 200) throw new Error(`PumpPortal refused: ${buf.toString('utf8').slice(0, 120) || r.status}${/bad request/i.test(buf.toString('utf8')) ? ' (often: the ghost has too little SOL)' : ''}`);
      return send(res, 200, { tx: buf.toString('base64') });
    }
    throw new Error('Unknown request');
  } catch (e) {
    return send(res, e.status && e.status >= 400 && e.status < 500 ? 400 : (/^(Bad|Not|Unknown|Empty|Missing|That|The|No |name)/.test(e.message) ? 400 : 502), { error: String(e.message || e).slice(0, 220) });
  }
}
