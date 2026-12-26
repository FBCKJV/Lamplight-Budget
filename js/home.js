// Where the app is running: on its own, or inside Lamplight's Bills tab. Inside Lamplight there's no Google
// sign-in here; Lamplight's page passes the shared budget in and out with that person's own Lamplight key.
// Anything kept on the phone is filed under the page that opened it, so one page can never read another's.
export const inside = window.parent !== window && new URLSearchParams(location.search).has('lamplight');
let host = '', n = 0; const waiting = new Map();
export const keyOf = k => inside ? `lb_in:${host}:${k}` : k;
/** Asks Lamplight's page for something: 'get', 'put' or 'leave'. */
export function ask(op, body = {}) {
  return new Promise((ok, no) => {
    const id = ++n, t = setTimeout(() => { waiting.delete(id); no(new Error('slow')); }, 45000);
    waiting.set(id, r => { clearTimeout(t); waiting.delete(id); r.ok ? ok(r) : no(Object.assign(new Error('lamplight'), { say: String(r.error || '').slice(0, 200) })); });
    window.parent.postMessage({ lamplightBudget: 1, id, op, ...body }, host);
  });
}
if (inside) await new Promise(ok => {
  addEventListener('message', e => {
    if (e.source !== window.parent || e.data?.lamplightBudget !== 1 || (host && e.origin !== host)) return;
    if (e.data.hello && !host) { host = e.origin; ok(); }
    else if (e.data.wake) dispatchEvent(new Event('lamplight-wake'));
    else waiting.get(e.data.id)?.(e.data);
  });
  document.documentElement.classList.add('inside');
  window.parent.postMessage({ lamplightBudget: 1, ready: true }, '*');               // carries nothing private
});
