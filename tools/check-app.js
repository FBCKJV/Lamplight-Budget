// Uses the real app in a phone-size browser, with every outside address blocked.
//   node tools/check-app.js            (needs Playwright)
//   node tools/check-app.js --shots DIR   also saves pictures of each screen
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const ROOT = path.resolve(import.meta.dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : ''; if (shots) fs.mkdirSync(shots, { recursive: true });
const serve = () => new Promise(ok => { const s = http.createServer((q, r) => { const u = new URL(q.url, 'http://x').pathname.replace(/^\/Lamplight-Budget/, ''), f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f)); }).listen(0, '127.0.0.1', () => ok(s)); });
const browser = await pw.chromium.launch(), results = [];
async function run(name, f, o = {}) {
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}/Lamplight-Budget/`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false, deviceScaleFactor: shots ? 2 : 1, serviceWorkers: o.sw ? 'allow' : 'block', acceptDownloads: true, ...o.ctx });
  const p = await ctx.newPage(), bad = []; p.setDefaultTimeout(6000);
  p.on('pageerror', e => bad.push('error: ' + e.message)); p.on('console', c => { if (c.type() === 'error') bad.push(c.text()); }); p.on('request', q => { if (!q.url().startsWith(base) && !/^(data|blob):/.test(q.url())) bad.push('outside request ' + q.url()); });
  if (!o.sw) await p.clock.setFixedTime(new Date('2026-12-26T12:00:00'));
  const t = {
    p, ctx, base, server, open: () => p.goto(base), act: (a, id) => p.locator(`${id ? `[data-act="${a}"][data-id="${id}"]` : `[data-act="${a}"]`}`).last().click(), tab: x => p.click(`[data-tab=${x}]`),
    fill: async v => { for (const [k, x] of Object.entries(v)) { const pick = p.locator(`.sheet [data-pick="${k}"] button[data-v=${JSON.stringify(x)}]`); if (await pick.count()) await pick.click(); else await p.fill(`.sheet [name="${k}"]`, x); } }, save: () => p.click('.sheet .body>.btn:not([type=button])'),
    text: () => p.locator('#main').innerText(), sheet: () => p.locator('.sheet').innerText(), data: () => p.evaluate(() => JSON.parse(localStorage.getItem('lb_budget_v1'))), big: () => p.locator('.check .big').innerText(),
    shot: async n => { if (shots) { await p.waitForTimeout(260); await p.screenshot({ path: `${shots}/${n}.png` }); } },
  };
  try { await f(t); assert.deepEqual(bad, []); results.push(1); console.log('✓ ' + name); } catch (e) { results.push(0); console.log('✗ ' + name + '\n    ' + String(e.message).split('\n').slice(0, 9).join('\n    ')); if (shots) await p.screenshot({ path: `${shots}/FAIL-${name.slice(0, 12)}.png` }); }
  await ctx.close(); server.closeAllConnections(); server.close();
}
const pays = async t => { await t.open(); await t.act('paynew'); await t.fill({ name: 'Dad', amount: '1,450', freq: 'biweekly', next: '2026-12-25' }); await t.save(); await t.act('paynew'); await t.fill({ name: 'Mom', amount: '980', freq: 'biweekly', next: '2027-01-01' }); await t.save(); };
const bill = async (t, v) => { await t.act('billnew'); await t.fill(v); await t.save(); };

const all = [
  ['a new person: two paychecks, a bill, spending, and what’s left is right', async t => {
    await t.open(); await t.shot('welcome'); await pays(t); assert.equal(await t.big(), '$1,450');
    await bill(t, { name: 'Big one', amount: '1100', due: '2027-01-05' }); assert.match(await t.text(), /\$120 short[\s\S]*Keep \$120 of what’s left/); await t.act('go', '1'); await t.p.locator('.open').first().click(); await t.act('billdel'); await t.act('billdel'); await t.act('go', '-1');
    await bill(t, { name: 'Electric', amount: '142.18', due: '2026-12-29' }); assert.equal(await t.big(), '$1,307.82');
    await t.act('envnew'); await t.fill({ name: 'Groceries', amount: '200' }); await t.save(); assert.equal(await t.big(), '$1,107.82'); await t.shot('setup');
    await t.act('spend'); await t.shot('spend'); await t.fill({ amount: '87.42' }); await t.save(); assert.match(await t.text(), /\$112\.58 left/); assert.equal(await t.big(), '$1,107.82');
    await t.p.reload(); assert.equal(await t.big(), '$1,107.82'); await t.act('go', '1'); assert.match(await t.text(), /Next paycheck[\s\S]*Pay from Mom/);
  }],
  ['bills: tick, untick, move to a later check, late warning, delete', async t => {
    await pays(t); await bill(t, { name: 'Rent', amount: '900', due: '2026-12-30' }); let id = (await t.data()).bills[0].id;
    await t.act('tickbill', id); let d = await t.data(); assert.equal(d.bills.length, 2); assert.equal(d.bills[1].due, '2027-01-30'); assert.equal(await t.big(), '$550');
    await t.act('tickbill', id); assert.equal((await t.data()).bills.length, 1);
    await t.act('bill', id); await t.fill({ payOn: '2027-01-01' }); assert.match(await t.sheet(), /after the bill is late/); await t.shot('bill'); await t.fill({ grace: '5' }); assert.doesNotMatch(await t.sheet(), /after the bill is late/); await t.save();
    assert.equal(await t.big(), '$1,450'); await t.act('go', '1'); assert.equal(await t.big(), '$80');
    await t.act('bill', id); await t.act('billdel'); assert.equal((await t.data()).bills.length, 1); await t.act('billdel'); assert.equal((await t.data()).bills.length, 0);
  }],
  ['a bill that changes asks for the amount', async t => {
    await pays(t); await t.act('billnew'); await t.fill({ name: 'Water', due: '2026-12-28' }); await t.p.click('[data-sw=varies]'); await t.save(); assert.match(await t.text(), /1 bill with no amount yet/);
    await t.p.locator('.box').first().click(); await t.fill({ amount: '51' }); await t.save(); const d = await t.data(); assert.deepEqual(d.bills.map(b => b.amount), [5100, null]);
  }],
  ['mistakes in a form are explained and nothing is saved', async t => {
    await pays(t); await t.act('billnew'); await t.save(); assert.match(await t.sheet(), /Pick the due date/); await t.fill({ name: 'X', amount: 'abc', due: '2026-12-30' }); await t.save(); assert.match(await t.sheet(), /Enter the amount/); assert.equal((await t.data()).bills.length, 0);
  }],
  ['goals and debts: add, tick, pay, correct, delete', async t => {
    await pays(t); await t.tab('goals'); await t.act('goalnew'); await t.fill({ name: 'Christmas', target: '600', start: '100', per: '50', by: '2027-12-01' }); assert.match(await t.sheet(), /each paycheck gets you there/); await t.save(); assert.match(await t.text(), /done around (Feb|Mar) 2027/);
    await t.act('debtnew'); await t.fill({ name: 'Card', bal: '640', rate: '26.9', min: '35', due: '2026-12-30' }); await t.save(); await t.act('debtplan'); await t.fill({ extra: '30' }); await t.save(); assert.match(await t.text(), /Debt-free around[\s\S]*sooner/); await t.shot('goals-own');
    await t.tab('plan'); assert.equal(await t.big(), '$1,335'); for (const i of [1, 2]) await t.p.locator('[data-act=aside]').nth(i - 1).click(); assert.equal(await t.big(), '$1,335');
    await t.p.locator('[data-act=tickbill]').first().click(); let d = await t.data(); assert.equal(d.glog[0].amount, 5000); assert.equal(d.dlog.length, 2);
    await t.tab('goals'); await t.act('debt', d.debts[0].id); await t.act('debtedit'); await t.fill({ bal: '500' }); await t.save(); assert.match(await t.text(), /\$500/);
    await t.act('debt', d.debts[0].id); await t.act('debtedit'); await t.act('debtdel'); await t.act('debtdel'); d = await t.data(); assert.equal(d.debts.length + d.dlog.length, 0); assert(d.bills.every(b => b.paid && !b.debt));
  }],
  ['one check comes out different; giving by percent follows it', async t => {
    await pays(t); await t.act('envnew'); await t.fill({ name: 'Giving', kind: 'pct', pct: '10' }); await t.save(); assert.equal(await t.big(), '$1,305'); await t.act('got'); await t.fill({ got: '1000' }); await t.save(); assert.equal(await t.big(), '$900'); await t.act('got'); await t.act('gotreset'); assert.equal(await t.big(), '$1,305');
  }],
  ['next payday arrives: new plan, unpaid bill follows, past one is kept', async t => {
    await pays(t); await bill(t, { name: 'Late one', amount: '100', due: '2026-12-30' }); await t.act('spend'); await t.fill({ amount: '20', env: '-' }); await t.save();
    await t.p.clock.setFixedTime(new Date('2027-01-02T09:00:00')); await t.p.reload(); assert.match(await t.text(), /Pay from Mom[\s\S]*Late: was due/); assert.equal(await t.big(), '$880'); await t.act('go', '-1'); assert.match(await t.text(), /Past paycheck[\s\S]*\$1,430/);
  }],
  ['backup and restore bring everything back; wrong files are refused; undo works', async t => {
    await pays(t); await bill(t, { name: 'Rent', amount: '900', due: '2026-12-30' }); await t.act('settings'); await t.shot('settings'); const [dl] = await Promise.all([t.p.waitForEvent('download'), t.act('backup')]); const file = await dl.path(), before = await t.data(); assert.equal(dl.suggestedFilename(), 'lamplight-budget-2026-12-26.json');
    const pick = async f => { const [c] = await Promise.all([t.p.waitForEvent('filechooser'), t.act('restore')]); await c.setFiles(f); };
    await t.act('settings'); await pick({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await t.p.waitForFunction(() => /isn’t a Lamplight/.test(document.querySelector('#toast').textContent)); assert.deepEqual(await t.data(), before);
    await t.act('erase'); assert(await t.data()); await t.act('erase'); assert.equal(await t.data(), null); await pick(file); await t.p.waitForSelector('.sheet'); await t.save(); assert.deepEqual(await t.data(), before);
    await bill(t, { name: 'New', amount: '1', due: '2026-12-30' }); await t.act('settings'); await pick(file); await t.p.waitForSelector('text=Restore this backup?'); await t.save(); assert.equal((await t.data()).bills.length, 1); await t.act('settings'); await t.act('unrestore'); assert.equal((await t.data()).bills.length, 2);
  }],
  ['names with code in them are shown as text', async t => {
    await pays(t); const x = '<img src=x onerror=alert(1)>"\''; await bill(t, { name: x, amount: '5', due: '2026-12-30', note: x }); await t.act('envnew'); await t.fill({ name: x, amount: '5' }); await t.save(); await t.act('spend'); await t.fill({ amount: '1', note: x }); await t.save();
    for (const k of ['bills', 'spending', 'goals', 'plan']) { await t.tab(k); assert.equal(await t.p.locator('#main img').count(), 0); } await t.p.locator('.open').first().click(); assert.equal(await t.p.locator('.sheet img').count(), 0); assert.equal(await t.p.inputValue('[name=name]'), x);
  }],
  ['damaged saved data: the app still opens and keeps the damaged copy; a newer format is never overwritten', async t => {
    await t.open(); await t.p.evaluate(() => localStorage.setItem('lb_budget_v1', '{oops')); await t.p.reload(); assert.match(await t.text(), /couldn’t be read/); assert.equal(await t.p.evaluate(() => localStorage.getItem('lb_unreadable')), '{oops');
    await t.p.evaluate(() => localStorage.setItem('lb_budget_v1', '{"app":"lamplight-budget","v":2,"z":1}')); await t.p.reload(); assert.match(await t.text(), /newer version/); assert.equal((await t.data()).z, 1);
  }],
  ['the phone’s Back button closes a sheet, not the app', async t => { await pays(t); await t.act('billnew'); await t.p.goBack(); assert.equal(await t.p.locator('.sheet').count(), 0); assert.equal(await t.big(), '$1,450'); await t.act('settings'); assert.equal(await t.p.locator('.sheet').count(), 1); await t.p.keyboard.press('Escape'); assert.equal(await t.p.locator('.sheet').count(), 0); }],
  ['opens and works with no signal, and leaves other apps’ offline files alone', async t => {
    await t.open(); await t.p.evaluate(async () => { for (const k of ['fbckjv-bible-v65.02', 'ifb-hymns-downloads-v1', 'lamplight-budget-v0']) await caches.open(k); }); await t.p.evaluate(async () => { const r = await navigator.serviceWorker.ready; while (r.active.state !== 'activated' || !navigator.serviceWorker.controller) await new Promise(y => setTimeout(y, 50)); });
    const k = await t.p.evaluate(() => caches.keys()); assert((await t.p.evaluate(async () => (await (await caches.open('lamplight-budget-v1')).keys()).length)) >= 14); assert(k.includes('fbckjv-bible-v65.02') && k.includes('ifb-hymns-downloads-v1')); t.server.closeAllConnections(); t.server.close(); await t.ctx.setOffline(true); await t.p.reload(); await t.act('example'); assert.match(await t.text(), /Groceries/); assert(await t.p.evaluate(() => document.fonts.check('16px Literata')));
  }, { sw: true }],
  ...[['light', 390, 1], ['dark', 390, 1], ['light', 320, 1.35]].map(([scheme, width, zoom]) => [`every screen fits: ${scheme}, ${width} wide${zoom > 1 ? ', large text' : ''}`, async t => {
    const tag = `${scheme}-${width}`; await t.open(); await t.p.addStyleTag({ content: `html{font-size:${zoom * 100}%}` }).catch(() => {}); await t.p.evaluate(z => { document.documentElement.style.fontSize = z * 100 + '%'; }, zoom); await t.act('example'); assert.equal(await t.data(), null);
    const ok = async n => { assert(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.sheet .body')].every(e => e.scrollWidth <= e.clientWidth)), n + ' is wider than the screen');
      assert(await t.p.evaluate(() => { const b = document.querySelector('.check .big'); return !b || b.scrollWidth <= b.clientWidth; }), n + ': the big number is cut off'); const small = await t.p.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetWidth && !b.closest('[inert]') && (b.offsetHeight < 44 || b.offsetWidth < 44)).map(b => b.innerText || b.ariaLabel)); assert.deepEqual(small, [], n + ': buttons too small');
      const low = await t.p.evaluate(() => { const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, rgb = s => s.match(/[\d.]+/g).map(Number); const out = []; for (const e of document.querySelectorAll('#app *,#tabs *,.sheet *')) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.offsetWidth || e.closest(':disabled,.est,.box')) continue; let b = e, bg; while (b && (bg = rgb(getComputedStyle(b).backgroundColor), (bg[3] ?? 1) < 1)) b = b.parentElement; if (!b) continue; const x = lum(rgb(getComputedStyle(e).color).slice(0, 3)), y = lum(bg.slice(0, 3)), r = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (r < 4.5) out.push(e.textContent.slice(0, 30) + ' ' + r.toFixed(1)); } return out; }); assert.deepEqual(low, [], n + ': text too faint'); await t.shot(`${tag}-${n}`); };
    for (const k of ['plan', 'bills', 'spending', 'goals']) { await t.tab(k); await ok(k); } await t.tab('bills'); await t.act('billview', 'ahead'); await ok('ahead');
    await t.act('spend'); await ok('spend'); await t.act('close'); await t.tab('plan'); await t.act('billnew'); await ok('billnew'); await t.act('close'); await t.act('settings'); await ok('settings'); await t.act('close'); await t.tab('goals'); for (const a of ['goal', 'debt', 'goalnew', 'debtnew', 'debtplan']) { await t.p.locator(`#main [data-act=${a}]`).first().click(); await ok(a); await t.act('close'); }
    await t.tab('plan'); await t.act('go', '1'); await ok('next'); if (shots) { await t.act('go', '-1'); await t.p.screenshot({ path: `${shots}/${tag}-plan-full.png`, fullPage: true }); }
  }, { ctx: { colorScheme: scheme, viewport: { width, height: 844 } } }]),
];
const queue = [...all]; await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) await run(...queue.shift()); }));
await browser.close(); console.log(results.every(Boolean) ? `\nAll ${results.length} checks passed` : `\n${results.filter(x => !x).length} of ${results.length} failed`); process.exitCode = results.every(Boolean) ? 0 : 1;
