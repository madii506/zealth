// Wallet Standard, by hand: finds Phantom, Solflare, Backpack and any other standard Solana wallet, connects one, and
// asks it to sign and send a transaction. Used only to pay a NEAR Intents deposit address from your main wallet.
const wallets = new Map();
const listeners = new Set();
const ok = w => w && w.features && w.features['standard:connect'] && w.features['solana:signAndSendTransaction'] && (w.chains || []).some(c => String(c).startsWith('solana:'));
const api = { register: (...ws) => { for (const w of ws) if (ok(w)) wallets.set(w.name, w); listeners.forEach(f => f()); return () => {}; } };
window.addEventListener('wallet-standard:register-wallet', e => { try { e.detail(api); } catch {} });
try { window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api })); } catch {}

export const list = () => [...wallets.values()];
export const onChange = f => { listeners.add(f); return () => listeners.delete(f); };
let current = null;
export const connected = () => current;
export async function connect(name) {
  const w = wallets.get(name); if (!w) throw new Error('That wallet is not in this browser');
  const r = await w.features['standard:connect'].connect();
  const acc = (r && r.accounts && r.accounts[0]) || (w.accounts && w.accounts[0]);
  if (!acc) throw new Error('The wallet shared no account');
  current = { wallet: w, account: acc, address: acc.address, name: w.name, icon: w.icon };
  return current;
}
export async function disconnect() { try { current && current.wallet.features['standard:disconnect'] && await current.wallet.features['standard:disconnect'].disconnect(); } catch {} current = null; }
// the wallet signs and sends; returns the signature as base58
export async function signAndSend(txBytes, b58e) {
  if (!current) throw new Error('Connect a wallet first');
  const f = current.wallet.features['solana:signAndSendTransaction'];
  const chain = (current.account.chains || []).find(c => c === 'solana:mainnet') || 'solana:mainnet';
  const out = await f.signAndSendTransaction({ account: current.account, chain, transaction: txBytes });
  const r = Array.isArray(out) ? out[0] : out;
  const sig = r && r.signature;
  if (!sig) throw new Error('The wallet returned no signature');
  return typeof sig === 'string' ? sig : b58e(sig);
}
