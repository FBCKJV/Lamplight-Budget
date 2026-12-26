// Keeps the budget in a file in the person's own Google Drive. Everyone signed in to the same
// Google account shares it. The app can only see the one file it made (the drive.file permission).
import * as C from './core.js';
import { CLIENT_ID } from './config.js';
import { inside, keyOf, ask } from './home.js';
const KEY = keyOf('lb_google'), FILE = 'Lamplight Budget (do not edit).json', API = 'https://www.googleapis.com/';
const get = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, set = v => localStorage.setItem(KEY, JSON.stringify(v));
export const linked = () => inside ? get() || {} : CLIENT_ID ? get() : null;
export const syncReady = () => { if (inside) return true; const l = linked(); return !!l?.token && l.exp > Date.now() + 60e3; };
/** After a restore: what's on this phone was chosen on purpose, so it can't be merged as if it were ordinary changes. */
export function forgetBase() { const l = get(); if (l) { delete l.base; set(l); } }
/** This phone turned up empty, or was linked by a version before 1.3: combine at the next save, and remove nothing. */
export function reunite() { const l = get(); if (l) { delete l.base; delete l.safe; set(l); } }
export function disconnect() { try { localStorage.removeItem(KEY); } catch { /* nothing saved */ } }

/* ---------- Signing in: a trip to Google's own page and back ---------- */
const home = () => location.origin + location.pathname.replace(/index\.html$/, '');
export function connect(quiet) {
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''), l = get();
  sessionStorage.setItem('lb_state', state);
  const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: home(), response_type: 'token', scope: 'https://www.googleapis.com/auth/drive.file', state });
  if (quiet) q.set('prompt', 'none'); else if (!l) q.set('prompt', 'select_account'); if (l?.email) q.set('login_hint', l.email);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
}
/** What to tell the person if they came back from Google without finishing. */
export let signInNote = '';
(function back() {
  const q = new URLSearchParams(location.hash.slice(1)); if (inside || !CLIENT_ID || !q.has('state')) return;
  history.replaceState(history.state, '', location.pathname);                       // the key never stays in the address
  const want = sessionStorage.getItem('lb_state'); sessionStorage.removeItem('lb_state');
  if (!want || q.get('state') !== want) return;
  if (q.get('error') === 'access_denied' || (q.has('scope') && !q.get('scope').includes('drive.file'))) { signInNote = 'Google Drive wasn’t allowed, so the budget can’t be saved there. Sign in again and allow it, or just use this phone.'; return; }
  if (!q.get('access_token')) return;
  set({ ...(get() || {}), token: q.get('access_token'), exp: Date.now() + Number(q.get('expires_in') || 3600) * 1000 });
})();

/* ---------- The file ---------- */
async function call(path, o = {}) {
  const r = await fetch(API + path, { ...o, cache: 'no-store', headers: { Authorization: 'Bearer ' + get()?.token, ...o.headers } });
  if (r.status === 401) { const l = get(); if (l) set({ ...l, token: '', exp: 0 }); throw new Error('signin'); }
  if (!r.ok) throw Object.assign(new Error('drive'), { status: r.status }); return r.json();
}
const fields = 'fields=id,headRevisionId';
async function findDrive() {
  const q = encodeURIComponent(`name = '${FILE}' and trashed = false`);
  return (await call(`drive/v3/files?q=${q}&orderBy=createdTime&pageSize=5&fields=files(id,headRevisionId)`)).files[0] || null;
}
const uploadDrive = (id, st) => call(`upload/drive/v3/files/${id}?uploadType=media&${fields}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(st) });
async function create(st) {
  const b = 'lamplight' + C.newId(), body = `--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ name: FILE, mimeType: 'application/json', description: 'Your Lamplight Budget. The app keeps this up to date.' })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(st)}\r\n--${b}--`;
  return call(`upload/drive/v3/files?uploadType=multipart&${fields}`, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body });
}
/* Inside Lamplight its script does the reading and saving. It refuses a save if the file changed since it was read. */
let last = null;
const find = async () => { if (!inside) return findDrive(); last = await ask('get'); return { id: 'shared', headRevisionId: last.rev }; };
const read = async f => inside ? JSON.parse(last.data) : call(`drive/v3/files/${f.id}?alt=media`);
const upload = async (f, st) => { if (!inside) return uploadDrive(f.id, st); const r = await ask('put', { rev: f.headRevisionId, data: JSON.stringify(st) }); return { headRevisionId: r.rev, changed: !!r.changed }; };
/** Brings in the other phone's changes and saves this one's. Gives back the combined budget. */
export async function sync(mine, today, has, base, force) {
  let l = get() || {}; mine = JSON.parse(JSON.stringify(mine));
  const who = inside ? '' : (await call('drive/v3/about?fields=user(emailAddress)')).user?.emailAddress || '';
  if (l.email && l.email !== who) { delete l.base; delete l.rev; }                   // signed in to a different account: start fresh with it
  l.email = who; base ||= l.base;
  const joinUp = has && !l.safe && l.at; if (!has || joinUp) base = null;                                                             // an empty phone takes the shared budget; it never means "everything was deleted"
  for (let turn = 0; turn < 4; turn++) {
    const f = await find(); let theirs = null, out = mine, rev = f?.headRevisionId;
    if (f) theirs = C.clean(await read(f), today);
    if (theirs && has && !C.hasAny(theirs)) out = mine;                                // an empty file is repaired from this phone
    else if (theirs && !base) { if (JSON.stringify(theirs) === JSON.stringify(C.clean(mine, today))) out = theirs; else if (joinUp && C.unite(theirs, mine, today)) out = C.unite(theirs, mine, today); else if (has) return { ask: theirs }; out = theirs; }
    else if (theirs) out = force ? mine : C.merge(base, mine, theirs, today);
    else if (!has) { set({ ...get(), email: who, at: Date.now() }); return { state: null }; }
    if (!theirs || JSON.stringify(out) !== JSON.stringify(theirs)) {
      const w = f ? await upload(f, out) : await create(out); rev = w.headRevisionId;
      if (w.changed) continue;                                                        // nothing was saved: read the newer one and combine again
      await new Promise(y => setTimeout(y, 1200));                                    // if the other phone saved at the same moment, combine again
      const now = await find(); if (!now || now.headRevisionId !== rev) { base = base || out; mine = out; force = false; continue; }
    }
    set({ ...get(), email: who, safe: true, base: out, at: Date.now() }); return { state: out };
  }
  throw new Error('busy');
}
