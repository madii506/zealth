// Solana, by hand: base58, keypairs (tweetnacl), SOL transfers built byte by byte, signing transactions that other
// services build (Jupiter, PumpPortal), and JSON-RPC through ZEALTH's own relay. No web3.js.
const nacl = window.nacl;
const ALPH = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const MAP = new Int8Array(128).fill(-1); for (let i = 0; i < ALPH.length; i++) MAP[ALPH.charCodeAt(i)] = i;
export function b58e(src) {
  if (!src.length) return '';
  let z = 0; while (z < src.length && src[z] === 0) z++;
  const size = (((src.length - z) * 138) / 100 + 1) >>> 0, b58 = new Uint8Array(size);
  let length = 0;
  for (let i = z; i < src.length; i++) {
    let carry = src[i], k = 0;
    for (let it = size - 1; (carry !== 0 || k < length) && it >= 0; it--, k++) { carry += 256 * b58[it]; b58[it] = carry % 58; carry = (carry / 58) | 0; }
    length = k;
  }
  let it = size - length; while (it !== size && b58[it] === 0) it++;
  let s = '1'.repeat(z); for (; it < size; it++) s += ALPH[b58[it]];
  return s;
}
export function b58d(str) {
  if (!str.length) return new Uint8Array(0);
  let z = 0; while (z < str.length && str[z] === '1') z++;
  const size = (((str.length - z) * 733) / 1000 + 1) >>> 0, b256 = new Uint8Array(size);
  let length = 0;
  for (let i = z; i < str.length; i++) {
    const c = str.charCodeAt(i), v = c < 128 ? MAP[c] : -1;
    if (v < 0) throw new Error('Not base58: ' + str[i]);
    let carry = v, k = 0;
    for (let it = size - 1; (carry !== 0 || k < length) && it >= 0; it--, k++) { carry += 58 * b256[it]; b256[it] = carry % 256; carry = (carry / 256) | 0; }
    length = k;
  }
  let it = size - length; while (it !== size && b256[it] === 0) it++;
  const out = new Uint8Array(z + (size - it)); out.set(b256.subarray(it), z);
  return out;
}
export const isAddr = s => { try { return typeof s === 'string' && s.length >= 32 && s.length <= 44 && b58d(s).length === 32; } catch { return false; } };
export const b64e = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
export const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const short = a => (a ? a.slice(0, 4) + '…' + a.slice(-4) : '');
export const LAMPORTS = 1e9;
const sv = n => { const o = []; for (;;) { let b = n & 0x7f; n >>= 7; if (n) { o.push(b | 0x80); } else { o.push(b); return o; } } };
function readSv(u8, i) { let n = 0, s = 0, b; do { b = u8[i++]; n |= (b & 0x7f) << s; s += 7; } while (b & 0x80); return [n, i]; }

// ---------- keys
export function newKey() { const k = nacl.sign.keyPair(); return { pub: b58e(k.publicKey), secret: Array.from(k.secretKey) }; }
export function keyFromSecret(arr) { const sk = Uint8Array.from(arr); if (sk.length !== 64) throw new Error('A key file holds 64 numbers'); const k = nacl.sign.keyPair.fromSecretKey(sk); return { pub: b58e(k.publicKey), secret: Array.from(k.secretKey) }; }
export const signBytes = (msg, secret) => nacl.sign.detached(msg, Uint8Array.from(secret));

// ---------- a plain SOL transfer (legacy message), fee payer = from
export function transferMessage(from, to, lamports, blockhash) {
  const f = b58d(from), t = b58d(to), sys = new Uint8Array(32), bh = b58d(blockhash);
  const data = new Uint8Array(12); const v = new DataView(data.buffer); v.setUint32(0, 2, true); v.setBigUint64(4, BigInt(lamports), true);
  const keys = from === to ? [f, sys] : [f, t, sys];
  const header = from === to ? [1, 0, 1] : [1, 0, 1];
  const ix = from === to ? [1, ...sv(2), 0, 0, ...sv(12), ...data] : [2, ...sv(2), 0, 1, ...sv(12), ...data];
  return Uint8Array.from([...header, ...sv(keys.length), ...keys.flatMap(k => [...k]), ...bh, ...sv(1), ...ix]);
}
export const wrapTx = (msg, sigs) => Uint8Array.from([...sv(sigs.length), ...sigs.flatMap(s => [...s]), ...msg]);
export function signedTransfer(key, to, lamports, blockhash) {
  const m = transferMessage(key.pub, to, lamports, blockhash);
  return wrapTx(m, [signBytes(m, key.secret)]);
}
export const unsignedTransfer = (from, to, lamports, blockhash) => wrapTx(transferMessage(from, to, lamports, blockhash), [new Uint8Array(64)]);

// ---------- sign a serialized transaction someone else built (legacy or v0); each key signs its own slot
export function signSerialized(u8, keys) {
  const tx = Uint8Array.from(u8);
  const [nSig, p0] = readSv(tx, 0);
  const msgStart = p0 + 64 * nSig;
  const msg = tx.subarray(msgStart);
  let i = (msg[0] & 0x80) ? 1 : 0;
  const nReq = msg[i]; i += 3;
  const [nKeys, p1] = readSv(msg, i);
  const signers = [];
  for (let k = 0; k < Math.min(nReq, nKeys); k++) signers.push(b58e(msg.subarray(p1 + 32 * k, p1 + 32 * k + 32)));
  for (const key of keys) {
    const slot = signers.indexOf(key.pub);
    if (slot < 0) throw new Error(`The transaction does not ask ${short(key.pub)} to sign`);
    tx.set(signBytes(msg, key.secret), p0 + 64 * slot);
  }
  return { tx, signers, firstSig: b58e(tx.subarray(p0, p0 + 64)) };
}

// ---------- JSON-RPC through /api/zealth (the relay allows a short list of methods)
export async function rpc(method, params = []) {
  const r = await fetch('/api/zealth?a=rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params }) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error((j && j.error) || `RPC ${r.status}`);
  if (j.error) throw new Error(j.error.message || String(j.error));
  return j.result;
}
export const balance = async a => (await rpc('getBalance', [a, { commitment: 'confirmed' }])).value;
export const blockhash = async () => (await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }])).value.blockhash;
export async function send(u8) {
  return rpc('sendTransaction', [b64e(u8), { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 }]);
}
export async function confirm(sig, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const r = await rpc('getSignatureStatuses', [[sig]]).catch(() => null);
    const s = r && r.value && r.value[0];
    if (s && s.err) throw new Error('The transaction failed on chain');
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return s;
    await new Promise(res => setTimeout(res, 1500));
  }
  throw new Error('Not confirmed yet; check the explorer link');
}
export const solscan = (sig, kind = 'tx') => `https://solscan.io/${kind}/${sig}`;
