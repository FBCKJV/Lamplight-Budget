// Uses the real app in a phone-size browser, with every outside address blocked.
//   node tools/check-app.js            (needs Playwright)
//   node tools/check-app.js --only scan   just the checks with that word in the name
//   node tools/check-app.js --shots DIR   also saves pictures of each screen
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const ROOT = path.resolve(import.meta.dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : ''; if (shots) fs.mkdirSync(shots, { recursive: true });
const serve = conf => new Promise(ok => { const s = http.createServer((q, r) => { const u = new URL(q.url, 'http://x').pathname.replace(/^\/Lamplight-Budget/, ''), f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'text/plain' }); r.end(f.endsWith('config.js') ? `export const CLIENT_ID = '${conf || ''}';` : fs.readFileSync(f)); }).listen(0, '127.0.0.1', () => ok(s)); });
const browser = await pw.chromium.launch(), results = [];
async function run(name, f, o = {}) {
  const server = await serve(o.google), base = `http://127.0.0.1:${server.address().port}/Lamplight-Budget/`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false, deviceScaleFactor: shots ? 2 : 1, serviceWorkers: o.sw ? 'allow' : 'block', acceptDownloads: true, ...o.ctx });
  const p = await ctx.newPage(), bad = []; p.setDefaultTimeout(6000);
  p.on('pageerror', e => bad.push('error: ' + e.message)); p.on('console', c => { if (c.type() === 'error') bad.push(c.text()); }); p.on('request', q => { if (!q.url().startsWith(base) && !/^(data|blob):/.test(q.url()) && !(o.google && /^https:\/\/(accounts\.google|www\.googleapis)\.com\//.test(q.url()))) bad.push('outside request ' + q.url()); });
  if (!o.sw) await p.clock.setFixedTime(new Date('2026-12-26T12:00:00'));
  const t = {
    p, ctx, base, server, open: () => p.goto(base), act: (a, id) => p.locator(`${id ? `[data-act="${a}"][data-id="${id}"]` : `[data-act="${a}"]`}`).last().click(), tab: x => p.click(`[data-tab=${x}]`),
    fill: async v => { for (const [k, x] of Object.entries(v)) { const pick = p.locator(`.sheet [data-pick="${k}"] button[data-v=${JSON.stringify(x)}]`); if (await pick.count()) await pick.click(); else await p.fill(`.sheet [name="${k}"]`, x); } }, save: () => p.click('.sheet .body>.btn:not([type=button])'),
    text: () => p.locator('#main').innerText(), sheet: () => p.locator('.sheet').innerText(), data: () => p.evaluate(() => JSON.parse(localStorage.getItem('lb_budget_v1'))), big: () => p.locator('.check .big').innerText(),
    shot: async n => { if (shots) { await p.waitForTimeout(260); await p.screenshot({ path: `${shots}/${n}.png` }); } },
  };
  try { await f(t); assert.deepEqual(bad.filter(x => !o.noise?.test(x)), []); results.push(1); console.log('✓ ' + name); } catch (e) { results.push(0); console.log('✗ ' + name + '\n    ' + String(e.message).split('\n').slice(0, 9).join('\n    ')); if (shots) await p.screenshot({ path: `${shots}/FAIL-${name.slice(0, 12)}.png` }); }
  await ctx.close(); server.closeAllConnections(); server.close();
}
const pays = async t => { await t.open(); await t.act('paynew'); await t.fill({ name: 'Dad', amount: '1,450', freq: 'biweekly', next: '2026-12-25' }); await t.save(); await t.act('paynew'); await t.fill({ name: 'Mom', amount: '980', freq: 'biweekly', next: '2027-01-01' }); await t.save(); };
const bill = async (t, v) => { await t.act('billnew'); await t.fill(v); await t.save(); };

const cat = async (t, v) => { await t.tab('spending'); await t.act('envnew'); await t.fill(v); await t.save(); await t.tab('plan'); };
// Pictures to scan: drawn as pages, then tilted and shaded like a phone photo
async function picture(html, { w = 620, photo = true, dark = false } = {}) {
  const p = await browser.newPage({ viewport: { width: w + 120, height: 700 }, deviceScaleFactor: 2 });
  await p.setContent(`<body style="margin:0;background:${photo ? '#5b5148' : dark ? '#111' : '#fff'}"><div style="width:${w}px;margin:${photo ? '50px' : '0'} auto;padding:30px;box-sizing:border-box;font:20px/1.6 ${photo ? 'monospace' : 'sans-serif'};color:${dark ? '#eee' : '#222'};background:${dark ? '#111' : photo ? 'linear-gradient(110deg,#fdfcf6,#cfcabd)' : '#fff'};${photo ? 'transform:rotate(1.2deg)' : ''}">${html}`);
  const b = await p.screenshot({ type: 'jpeg', quality: 70, fullPage: true }); await p.close(); return { name: 'pic.jpg', mimeType: 'image/jpeg', buffer: b };
}
const lr = (a, b) => `<div style="display:flex;justify-content:space-between"><span>${a}</span><span>${b}</span></div>`;
const scan = async (t, pic) => { const [c] = await Promise.all([t.p.waitForEvent('filechooser'), t.act('choose')]); await c.setFiles(pic); await t.p.waitForSelector('text=Check it over', { timeout: 45000 }); };
/** A stand-in for Google: one account's Drive, shared by every phone that signs in to it. */
function google() {
  const files = []; let rev = 0; const g = { files, calls: 0, down: false, async on(ctx) {
    await ctx.route('https://accounts.google.com/**', r => { const q = new URL(r.request().url()).searchParams; g.scope = q.get('scope'); r.fulfill({ status: 302, headers: { location: `${q.get('redirect_uri')}#state=${g.badState || q.get('state')}${g.deny ? '&error=access_denied' : '&access_token=tok&expires_in=3600&scope=' + encodeURIComponent(q.get('scope'))}` } }); });
    await ctx.route('https://www.googleapis.com/**', async r => { g.calls++; const q = r.request(), u = new URL(q.url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, ok = b => r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: typeof b === 'string' ? b : JSON.stringify(b) });
      if (g.down) return r.fulfill({ status: g.down, headers: cors, body: '{}' }); if (q.method() === 'OPTIONS') return ok({});
      if (u.pathname.endsWith('/about')) return ok({ user: { emailAddress: 'family@example.com' } });
      if (q.method() === 'POST') { const parts = q.postData().split(/\r\n\r\n/); files.push({ id: 'f' + files.length, body: parts[2].split('\r\n--')[0], headRevisionId: 'r' + ++rev }); return ok(files.at(-1)); }
      const f = files.find(x => u.pathname.endsWith('/' + x.id)); if (q.method() === 'PATCH') { f.body = q.postData(); f.headRevisionId = 'r' + ++rev; return ok(f); }
      if (f) return ok(f.body); return ok({ files }); }); } }; return g;
}
const drive = google(), all = [
  ['tips: search works and every button lands where it says', async t => {
    await t.open(); await t.act('settings'); await t.act('tips'); assert.equal(await t.p.locator('[data-act=tipgo]').count(), 5); await t.act('close'); await pays(t); await t.act('envstart'); await t.fill({ Groceries: '200', Gas: '80' }); await t.save();
    await t.act('settings'); await t.act('tips'); await t.shot('tips'); const go = await t.p.$$eval('[data-act=tipgo]', x => x.map(b => b.dataset.id)); assert.ok(go.length > 18);
    await t.p.fill('#tipfind', 'scan receipt'); assert.equal(await t.p.locator('.tip').count(), 1); await t.p.click('.tip summary'); await t.shot('tip'); await t.p.fill('#tipfind', 'zzz'); assert.match(await t.sheet(), /Nothing matches/); await t.p.press('#tipfind', 'Enter'); await t.act('close');
    const heads = { paynew: 'Add pay', moneynew: 'Add money', billnew: 'Add a bill', spend: 'What did you spend', goalnew: 'Add a savings goal', settings: 'Settings' };
    for (const id of [...new Set(go)]) { await t.act('settings'); await t.act('tips'); await t.p.evaluate(i => { document.querySelector(`[data-act=tipgo][data-id="${i}"]`).closest('details').open = true; }, id); await t.p.locator(`[data-act=tipgo][data-id="${id}"]`).first().click();
      const [k, a] = id.split(':'); if (k === 'tab') { assert.equal((await t.p.locator('#title').innerText()).toLowerCase(), a); assert.equal(await t.p.locator('.sheet').count(), 0); } else if (a === 'spendview') assert.match(await t.text(), /Print or save/); else { assert.ok((await t.p.locator('.sheet h2').innerText()).includes(heads[a].split(' ')[0]), id); await t.act('close'); } }
    await t.p.goBack(); await t.p.waitForFunction(() => document.querySelector('#title').textContent === 'Plan');
  }],
  ['a new person: two paychecks, a bill, spending, and what’s left is right', async t => {
    await t.open(); await t.shot('welcome'); await pays(t); assert.equal(await t.big(), '$1,450');
    await bill(t, { name: 'Big one', amount: '1100', due: '2027-01-05' }); assert.match(await t.text(), /\$120 short[\s\S]*Keep \$120 of what’s left/); await t.act('go', '1'); await t.p.locator('.open').first().click(); await t.act('billdel'); await t.act('billdel'); await t.act('go', '-1');
    await bill(t, { name: 'Electric', amount: '142.18', due: '2026-12-29' }); assert.equal(await t.big(), '$1,307.82');
    await cat(t, { name: 'Groceries', amount: '200' }); assert.equal(await t.big(), '$1,107.82'); await t.shot('setup');
    await t.act('spend'); await t.shot('spend'); await t.fill({ amount: '87.42' }); await t.save(); assert.match(await t.text(), /\$112\.58 left/); assert.equal(await t.big(), '$1,107.82');
    await t.p.reload(); assert.equal(await t.big(), '$1,107.82'); await t.act('go', '1'); assert.match(await t.text(), /Next paycheck[\s\S]*Pay from Mom/);
  }],
  ['bills: one that was already paid can be made to repeat', async t => {
    await pays(t); await bill(t, { name: 'Water', amount: '40', due: '2026-12-30', every: '' }); const id = (await t.data()).bills[0].id; await t.act('tickbill', id); assert.equal((await t.data()).bills.length, 1);
    await t.act('bill', id); assert.match(await t.sheet(), /isn’t a next one yet/); await t.shot('repeat-paid'); await t.fill({ every: 'm1' }); await t.save(); const d = await t.data(); assert.deepEqual(d.bills.map(b => [b.due, b.paid, b.every]), [['2026-12-30', true, 'm1'], ['2027-01-30', false, 'm1']]);
    await t.act('bill', id); assert.doesNotMatch(await t.sheet(), /isn’t a next one yet/);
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
    await pays(t); await cat(t, { name: 'Giving', kind: 'pct', pct: '10' }); assert.equal(await t.big(), '$1,305'); await t.p.locator('[data-act=money]').first().click(); await t.fill({ amount: '1000' }); await t.save(); assert.equal(await t.big(), '$900'); await t.p.locator('[data-act=money]').first().click(); await t.act('moneydel'); assert.equal(await t.big(), '$1,305');
  }],
  ['next payday arrives: new plan, unpaid bill follows, past one is kept', async t => {
    await pays(t); await bill(t, { name: 'Late one', amount: '100', due: '2026-12-30' }); await t.act('spend'); await t.fill({ amount: '20', env: '-' }); await t.save();
    await t.p.clock.setFixedTime(new Date('2027-01-02T09:00:00')); await t.p.reload(); assert.match(await t.text(), /Pay from Mom[\s\S]*Late: was due/); assert.match(await t.text(), /\$1,430 wasn’t used/); assert.equal(await t.big(), '$880'); await t.act('carry', 'y'); assert.equal(await t.big(), '$2,310'); await t.act('go', '-1'); assert.match(await t.text(), /Past paycheck[\s\S]*\$1,430/);
  }],
  ['backup and restore bring everything back; wrong files are refused; undo works', async t => {
    await pays(t); await bill(t, { name: 'Rent', amount: '900', due: '2026-12-30' }); await t.act('settings'); await t.shot('settings'); const [dl] = await Promise.all([t.p.waitForEvent('download'), t.act('backup')]); const file = await dl.path(), before = await t.data(); assert.equal(dl.suggestedFilename(), 'lamplight-budget-2026-12-26.json');
    const pick = async f => { const [c] = await Promise.all([t.p.waitForEvent('filechooser'), t.act('restore')]); await c.setFiles(f); };
    await t.act('settings'); await pick({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await t.p.waitForSelector('text=isn’t a Lamplight Budget backup'); assert.deepEqual(await t.data(), before); await pick({ name: 'e.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'lamplight-budget', v: 1 })) }); await t.p.waitForSelector('text=no budget in it'); await t.act('close'); await t.act('settings'); await t.act('days'); await t.act('goday', '0'); assert.match(await t.sheet(), /Restore this backup/); await t.act('close'); await t.act('settings');
    await t.act('erase'); assert(await t.data()); await t.act('erase'); assert.equal(await t.data(), null); await pick(file); await t.p.waitForSelector('text=Restore this backup?'); await t.save(); assert.deepEqual(await t.data(), before);
    await bill(t, { name: 'New', amount: '1', due: '2026-12-30' }); await t.act('settings'); await pick(file); await t.p.waitForSelector('text=Restore this backup?'); await t.save(); assert.equal((await t.data()).bills.length, 1); await t.act('settings'); await t.act('unrestore'); assert.equal((await t.data()).bills.length, 2);
  }],
  ['names with code in them are shown as text', async t => {
    await pays(t); const x = '<img src=x onerror=alert(1)>"\''; await bill(t, { name: x, amount: '5', due: '2026-12-30', note: x }); await cat(t, { name: x, amount: '5' }); await t.act('spend'); await t.fill({ amount: '1', note: x }); await t.save();
    for (const k of ['bills', 'spending', 'goals', 'plan']) { await t.tab(k); assert.equal(await t.p.locator('#main img').count(), 0); } await t.p.locator('.open').first().click(); assert.equal(await t.p.locator('.sheet img').count(), 0); assert.equal(await t.p.inputValue('[name=name]'), x);
  }],
  ['damaged saved data: the app still opens and keeps the damaged copy; a newer format is never overwritten', async t => {
    await t.open(); await t.p.evaluate(() => localStorage.setItem('lb_budget_v1', '{oops')); await t.p.reload(); assert.match(await t.text(), /couldn’t be read/); assert.equal(await t.p.evaluate(() => localStorage.getItem('lb_unreadable')), '{oops');
    await t.p.evaluate(() => localStorage.setItem('lb_budget_v1', '{"app":"lamplight-budget","v":2,"z":1}')); await t.p.reload(); assert.match(await t.text(), /newer version/); assert.equal((await t.data()).z, 1);
  }],
  ['uneven pay: a changing check, gig money, one-time money, all in what’s left', async t => {
    await t.open(); await t.act('paynew'); await t.fill({ name: 'Mom', freq: 'biweekly', next: '2026-12-25' }); await t.p.click('[data-sw=varies]'); assert.match(await t.sheet(), /low, safe guess/); await t.fill({ amount: '600' }); await t.save(); assert.match(await t.text(), /What did it come to/); assert.equal(await t.big(), '$600');
    await t.p.locator('[data-act=money]').first().click(); await t.fill({ amount: '812.50' }); await t.save(); assert.equal(await t.big(), '$812.50');
    await t.act('moneynew'); await t.fill({ amount: '75', name: 'Yard sale' }); await t.save(); assert.equal(await t.big(), '$887.50'); await t.act('moneynew'); await t.fill({ amount: '1000', name: 'Tax refund', date: '2027-01-12' }); await t.save(); await t.act('go', '1'); assert.equal(await t.big(), '$1,600'); await t.act('go', '-1');
    await t.act('settings'); await t.act('paynew'); await t.fill({ name: 'Rides', freq: 'gig', amount: '100' }); await t.save(); assert.equal(await t.big(), '$1,087.50'); await t.act('moneynew'); await t.fill({ amount: '250' }); await t.save(); assert.equal(await t.big(), '$1,137.50'); assert.equal((await t.data()).income.at(-1).name, 'Rides'); await t.shot('uneven');
  }],
  ['spending set up all at once, track-only, month report, print and spreadsheet', async t => {
    await pays(t); await t.act('envstart'); await t.fill({ Groceries: '200', 'Eating out': '60', Fun: '40' }); await t.shot('envstart'); await t.save(); assert.equal(await t.big(), '$1,150'); await t.act('hidesteps'); await t.tab('spending'); await t.act('envnew'); await t.fill({ name: 'Fishing', kind: 'track' }); await t.save();
    for (const [a, c] of [['82.10', 'Groceries'], ['23.45', 'Eating out'], ['15', 'Fishing']]) { await t.act('spend'); await t.fill({ amount: a, env: (await t.data()).envelopes.find(e => e.name === c).id, note: c + ' trip' }); await t.save(); } await t.tab('plan'); assert.equal(await t.big(), '$1,135');
    await t.tab('spending'); await t.act('spendview', 'report'); assert.match(await t.text(), /December 2026[\s\S]*\$120\.55/); await t.p.evaluate(() => { window.printed = 0; window.print = () => window.printed++; }); await t.act('print'); assert.equal(await t.p.evaluate(() => window.printed), 1);
    await t.p.emulateMedia({ media: 'print' }); assert.equal(await t.p.locator('#app').isVisible(), false); assert.match(await t.p.locator('#print').innerText(), /Expense sheet: December 2026[\s\S]*Fishing trip/); if (shots) await t.p.pdf({ path: `${shots}/month.pdf`, preferCSSPageSize: true, format: 'Letter' }); await t.act('printblank').catch(() => {}); await t.p.emulateMedia({ media: null }); await t.act('printblank'); if (shots) await t.p.pdf({ path: `${shots}/blank.pdf`, format: 'Letter' });
    const [d] = await Promise.all([t.p.waitForEvent('download'), t.act('csv')]); const text = fs.readFileSync(await d.path(), 'utf8'); assert.match(text, /2026-12-26,Spending,Fishing trip,Fishing,-15\.00/);
  }],
  ['scan a photo of a bill, fix it, and it’s added; scan the payment and it’s marked paid', async t => {
    await pays(t); await t.act('billnew'); await t.act('scan'); await scan(t, await picture('<b>VALLEY ELECTRIC</b><br>Account Number 4471-22<br>' + lr('Previous balance', '$131.02') + lr('Current charges', '$142.18') + lr('Total Amount Due', '$142.18') + lr('Due Date', '01/08/2027'))); await t.shot('scan-bill');
    assert.deepEqual([await t.p.inputValue('[name=amount]'), await t.p.inputValue('[name=date]')], ['142.18', '2027-01-08']); await t.fill({ name: 'Electric' }); await t.save(); let b = (await t.data()).bills[0]; assert.deepEqual([b.name, b.amount, b.due], ['Electric', 14218, '2027-01-08']);
    await t.act('billnew'); await t.act('scan'); await scan(t, await picture('Payment confirmation<br>Thank you for your payment<br>Valley Electric<br>Payment amount: $150.00<br>Date: Dec 26, 2026', { photo: false, dark: true, w: 420 })); assert.match(await t.sheet(), /A bill I paid/); await t.save(); const l = (await t.data()).bills; assert.deepEqual([l[0].paid, l[0].amount, l.length], [true, 15000, 2]);
  }],
  ['scan a grocery receipt: total, store and category, and a repeat is caught', async t => {
    await pays(t); await t.act('envstart'); await t.fill({ Groceries: '200' }); await t.save(); const pic = await picture('<center><b>ALDI</b><br>Store #44</center>12/24/2026 14:02<br>' + lr('MILK', '3.12') + lr('BREAD', '1.89') + lr('SUBTOTAL', '84.10') + lr('TAX', '3.32') + lr('TOTAL', '87.42') + lr('VISA', '87.42'), { w: 400 });
    await t.act('spend'); await t.act('scan'); await scan(t, pic); await t.shot('scan-receipt'); await t.save(); let s = (await t.data()).spends; assert.equal(s.length, 1); assert.deepEqual([s[0].amount, s[0].note], [8742, 'Aldi']); assert(s[0].env);
    await t.act('spend'); await t.act('scan'); await scan(t, pic); await t.save(); assert.match(await t.sheet(), /You already have \$87\.42/); assert.equal((await t.data()).spends.length, 1);
  }],
  ['Google: back up, join from a second phone, both add things, both see everything', async t => {
    await drive.on(t.ctx); await pays(t); await t.act('settings'); await t.shot('google'); await t.act('google'); await t.p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google') || '{}').base, null, { timeout: 9000 }); assert.equal(drive.scope, 'https://www.googleapis.com/auth/drive.file'); assert.equal(drive.files.length, 1); assert(!t.p.url().includes('access_token'));
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), p2 = await c2.newPage(); await drive.on(c2); await p2.clock.setFixedTime(new Date('2026-12-26T12:00:00')); await p2.goto(t.base); await p2.click('[data-act=google]'); await p2.waitForSelector('text=This paycheck', { timeout: 9000 });
    const add = async (p, n) => { await p.locator('[data-act=billnew]').last().click(); await p.fill('.sheet [name=name]', n); await p.fill('.sheet [name=amount]', '10'); await p.fill('.sheet [name=due]', '2026-12-30'); await p.click('.sheet .body>.btn:not([type=button])'); };
    await Promise.all([add(t.p, 'From Dad'), add(p2, 'From Mom')]); const both = p => p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_budget_v1')).bills.length === 2, null, { timeout: 6000 }).catch(() => {});
    await t.p.waitForTimeout(6500); for (const p of [t.p, p2]) { await p.evaluate(() => window.dispatchEvent(new Event('online'))); await both(p); await p.waitForTimeout(1500); } for (const p of [t.p, p2]) assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('lb_budget_v1')).bills.map(b => b.name).sort()), ['From Dad', 'From Mom']);
    drive.down = 401; await add(p2, 'While signed out'); await p2.waitForSelector('text=Sign in again to keep', { timeout: 9000 }); drive.down = false; await p2.click('.banner button'); await p2.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google')).base.bills.length === 3, null, { timeout: 9000 }); assert.equal(JSON.parse(drive.files[0].body).bills.length, 3);
    await p2.evaluate(() => { const l = JSON.parse(localStorage.getItem('lb_google')); localStorage.setItem('lb_google', JSON.stringify({ ...l, exp: 1 })); }); await p2.reload(); await p2.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google')).exp > Date.now() && !location.hash, null, { timeout: 9000 }); assert.equal(await p2.locator('.banner').count(), 0); await c2.close();
  }, { google: 'test-id', noise: /401/ }],
  ['Google: a phone with its own budget is asked first; a forged sign-in is ignored', async t => {
    const g = google(); await g.on(t.ctx); await pays(t); const other = await t.data(); other.paychecks.pop(); g.files.push({ id: 'f0', body: JSON.stringify(other), headRevisionId: 'r0' });
    g.badState = 'forged'; await t.act('settings'); await t.act('google'); await t.p.waitForSelector('text=This paycheck'); assert.equal(await t.p.evaluate(() => localStorage.getItem('lb_google')), null); assert.equal(g.calls, 0); g.badState = '';
    await t.act('settings'); await t.act('google'); await t.p.waitForSelector('text=Two budgets'); assert.equal((await t.data()).paychecks.length, 2); assert.equal(JSON.parse(g.files[0].body).paychecks.length, 1); await t.act('usetheirs'); await t.p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google')).base); assert.equal((await t.data()).paychecks.length, 1); await t.act('settings'); await t.act('unrestore'); assert.equal((await t.data()).paychecks.length, 2);
  }, { google: 'test-id' }],
  ['the example can always be left: Exit stays in reach, and Back steps out one level at a time', async t => {
    await t.open(); await t.act('example'); await t.p.evaluate(() => scrollTo(0, 1200)); await t.p.waitForTimeout(150); const y = await t.p.locator('.banner').evaluate(e => e.getBoundingClientRect().top); assert(y >= 0 && y < 60, 'Exit scrolled away: ' + y); await t.shot('exit'); await t.act('endexample'); assert.match(await t.text(), /Start my budget/);
    await t.act('example'); await t.tab('goals'); await t.act('goalnew'); const at = () => t.p.evaluate(() => [!!document.querySelector('.sheet'), document.querySelector('#title').textContent].join()); assert.equal(await at(), 'true,Goals');
    for (const want of ['false,Goals', 'false,Plan', 'false,Lamplight Budget']) { await t.p.goBack(); await t.p.waitForTimeout(80); assert.equal(await at(), want); }
    await t.act('example'); await t.act('billnew'); await t.p.mouse.click(195, 8); assert.equal(await t.p.locator('.sheet').count(), 0, 'tapping outside closes it'); await t.act('billnew'); await t.fill({ name: 'Half typed' }); await t.p.mouse.click(195, 8); assert.match(await t.sheet(), /Not saved yet/); await t.act('close');
  }],
  ['bring in from Lamplight by pasting its copy', async t => {
    const code = 'LAMPLIGHT1.' + Buffer.from(JSON.stringify({ bills: [{ id: '1', name: 'Electric', amount: 142.18, due: '2026-12-29', every: 'm1' }, { id: '2', name: 'Electric', amount: 130, due: '2026-11-29', every: 'm1', paid: true, paidOn: '2026-11-28' }], pay: { paydays: [{ name: 'Dad', freq: 'biweekly', next: '2026-12-25', amount: 1450 }], overrides: {} } })).toString('base64');
    await t.open(); await t.act('lamplight'); await t.fill({ code: 'nope' }); await t.save(); assert.match(await t.sheet(), /isn’t a copy from Lamplight/); await t.fill({ code }); await t.save(); assert.match(await t.sheet(), /1 paycheck, 1 bill to pay and 1 paid bill /); assert.equal(await t.data(), null); await t.save(); assert.equal(await t.big(), '$1,307.82');
    await t.act('settings'); await t.act('lamplight'); await t.fill({ code }); await t.save(); assert.match(await t.sheet(), /already here/);
  }],
  ['Google: a brand-new person signs in first, then starts, then opens it on a second phone; saying no is explained', async t => {
    const g = google(); await g.on(t.ctx); await t.open(); await t.shot('first'); await t.act('family'); assert.match(await t.sheet(), /same Google account/i); await t.shot('family'); g.deny = true; await t.act('google'); await t.p.waitForFunction(() => /wasn’t allowed/.test(document.querySelector('#toast').textContent)); assert.equal(await t.p.evaluate(() => localStorage.getItem('lb_google')), null);
    g.deny = false; await t.p.locator('#main [data-act=google]').click(); await t.p.waitForSelector('text=No budget is saved in that account'); await t.shot('signedin'); await t.act('paynew'); await t.fill({ name: 'Dad', amount: '900', freq: 'weekly', dow: '5' }); await t.save(); await t.p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google')).base, null, { timeout: 9000 }); assert.equal(JSON.parse(g.files[0].body).paychecks.length, 1);
    await t.p.evaluate(() => localStorage.clear()); await t.p.goto(t.base); await t.p.locator('#main [data-act=google]').click(); await t.p.waitForSelector('text=This paycheck'); assert.equal(await t.big(), '$900'); assert.equal(g.files.length, 1);
  }, { google: 'test-id' }],
  ['Google: a phone that comes up empty gets the budget back, and never empties the shared one', async t => {
    const g = google(); await g.on(t.ctx); await pays(t); await t.act('settings'); await t.act('google'); await t.p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google') || '{}').base, null, { timeout: 9000 });
    await t.p.evaluate(() => localStorage.removeItem('lb_budget_v1')); await t.p.reload(); await t.p.waitForTimeout(3500); assert.equal(JSON.parse(g.files[0].body).paychecks.length, 2, 'the shared budget was emptied'); assert.equal((await t.data())?.paychecks.length, 2, 'the phone stayed empty');
    const f = JSON.parse(g.files[0].body); for (const k in f) if (Array.isArray(f[k])) f[k] = []; g.files[0].body = JSON.stringify(f); g.files[0].headRevisionId = 'rX'; await t.p.reload(); await t.p.waitForTimeout(3500); assert.equal((await t.data()).paychecks.length, 2, 'an empty shared file emptied this phone'); assert.equal(JSON.parse(g.files[0].body).paychecks.length, 2, 'and it was not repaired');
  }, { google: 'test-id' }],
  ['Google: something added while a save is under way keeps the other phone’s changes', async t => {
    const g = google(); await g.on(t.ctx); await pays(t); await t.act('settings'); await t.act('google'); await t.p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google') || '{}').base, null, { timeout: 9000 });
    const f = JSON.parse(g.files[0].body); f.spends.push({ id: 'julie', env: '', amount: 500, date: '2026-12-26', note: 'From the other phone' }); g.files[0].body = JSON.stringify(f); g.files[0].headRevisionId = 'rJ';
    await t.act('spend'); await t.fill({ amount: '1', env: '-', note: 'one' }); await t.save(); await t.p.waitForTimeout(3000); await t.act('spend'); await t.fill({ amount: '2', env: '-', note: 'two' }); await t.save(); await t.p.waitForTimeout(6000);
    for (const [who, d] of [['phone', await t.data()], ['Drive', JSON.parse(g.files[0].body)]]) assert.deepEqual(d.spends.map(x => x.note).sort(), ['From the other phone', 'one', 'two'], who);
  }, { google: 'test-id' }],
  ['Google: restoring a backup on a linked phone sticks', async t => {
    const g = google(); await g.on(t.ctx); await pays(t); const file = { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(await t.data())) }; await t.act('settings'); await t.act('google'); await t.p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google') || '{}').base, null, { timeout: 9000 });
    const f = JSON.parse(g.files[0].body); f.paychecks.pop(); g.files[0].body = JSON.stringify(f); g.files[0].headRevisionId = 'rZ'; await t.p.reload(); await t.p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_budget_v1')).paychecks.length === 1, null, { timeout: 9000 });
    await t.act('settings'); const [c] = await Promise.all([t.p.waitForEvent('filechooser'), t.act('restore')]); await c.setFiles(file); await t.p.waitForSelector('text=Restore this backup?'); await t.save(); await t.p.waitForSelector('text=Two budgets', { timeout: 9000 }); assert.equal((await t.data()).paychecks.length, 2); await t.act('usemine'); await t.act('usemine'); await t.p.waitForTimeout(3000); assert.equal((await t.data()).paychecks.length, 2); assert.equal(JSON.parse(g.files[0].body).paychecks.length, 2);
  }, { google: 'test-id' }],
  ['Google: a phone that was emptied and refilled from Lamplight combines with the shared budget, removing nothing', async t => {
    const g = google(); await g.on(t.ctx); const code = 'LAMPLIGHT1.' + Buffer.from(JSON.stringify({ bills: [{ id: '1', name: 'Electric', amount: 142.18, due: '2026-12-29', every: 'm1' }, { id: '2', name: 'Water', amount: 50, due: '2027-01-04', every: 'm1' }], pay: { paydays: [{ name: 'Dad', freq: 'biweekly', next: '2026-12-25', amount: 1450 }], overrides: {} } })).toString('base64');
    const bring = async () => { await t.act('lamplight'); await t.fill({ code }); await t.save(); await t.save(); }; await t.open(); await bring(); await t.act('settings'); await t.act('google'); await t.p.waitForFunction(() => JSON.parse(localStorage.getItem('lb_google') || '{}').base, null, { timeout: 9000 });
    const f = JSON.parse(g.files[0].body); f.envelopes.push({ id: 'groc', name: 'Groceries', icon: '', amount: 20000, pct: null, roll: false, track: false, gone: false }); f.spends.push({ id: 'julie', env: 'groc', amount: 500, date: '2026-12-26', note: 'Small spend' }); f.bills[0].paid = true; f.bills[0].paidOn = '2026-12-26'; g.files[0].body = JSON.stringify(f); g.files[0].headRevisionId = 'rJ';
    // As version 1.2 left it: this phone had already seen those, came up empty, and was refilled by hand
    await t.p.evaluate(b => { const l = JSON.parse(localStorage.getItem('lb_google')); delete l.safe; l.base = JSON.parse(b); l.exp = 1; localStorage.setItem('lb_google', JSON.stringify(l)); localStorage.removeItem('lb_budget_v1'); sessionStorage.setItem('lb_quiet', '1'); }, g.files[0].body); await t.p.reload(); await bring(); assert.equal((await t.data()).spends.length, 0);
    await t.p.evaluate(() => { const l = JSON.parse(localStorage.getItem('lb_google')); l.exp = Date.now() + 3e6; localStorage.setItem('lb_google', JSON.stringify(l)); }); await t.p.reload(); await t.p.waitForTimeout(3500);
    for (const [who, d] of [['phone', await t.data()], ['Drive', JSON.parse(g.files[0].body)]]) assert.deepEqual([d.spends.length, d.envelopes.length, d.bills.length, d.paychecks.length, d.bills.find(b => b.name === 'Electric').paid], [1, 1, 2, 1, true], who);
  }, { google: 'test-id' }],
  ['the phone’s Back button closes a sheet, not the app', async t => { await pays(t); await t.act('billnew'); assert.equal(await t.p.locator('#toast.on').count(), 0); await t.p.goBack(); assert.equal(await t.p.locator('.sheet').count(), 0); assert.equal(await t.big(), '$1,450'); await t.act('settings'); assert.equal(await t.p.locator('.sheet').count(), 1); await t.p.keyboard.press('Escape'); assert.equal(await t.p.locator('.sheet').count(), 0); }],
  ['opens and works with no signal, and leaves other apps’ offline files alone', async t => {
    await t.open(); await t.p.evaluate(async () => { for (const k of ['fbckjv-bible-v65.02', 'ifb-hymns-downloads-v1', 'lamplight-budget-v0']) await caches.open(k); }); await t.p.evaluate(async () => { const r = await navigator.serviceWorker.ready; while (r.active.state !== 'activated' || !navigator.serviceWorker.controller) await new Promise(y => setTimeout(y, 50)); });
    const k = await t.p.evaluate(() => caches.keys()); assert((await t.p.evaluate(async () => (await (await caches.open('lamplight-budget-v7')).keys()).length)) >= 14); assert(k.includes('fbckjv-bible-v65.02') && k.includes('ifb-hymns-downloads-v1')); t.server.closeAllConnections(); t.server.close(); await t.ctx.setOffline(true); await t.p.reload(); await t.act('example'); assert.match(await t.text(), /Groceries/); assert(await t.p.evaluate(() => document.fonts.check('16px Literata')));
  }, { sw: true }],
  ...[['light', 390, 1], ['dark', 390, 1], ['light', 320, 1.35]].map(([scheme, width, zoom]) => [`every screen fits: ${scheme}, ${width} wide${zoom > 1 ? ', large text' : ''}`, async t => {
    const tag = `${scheme}-${width}`; await t.open(); await t.p.addStyleTag({ content: `html{font-size:${zoom * 100}%}` }).catch(() => {}); await t.p.evaluate(z => { document.documentElement.style.fontSize = z * 100 + '%'; }, zoom); await t.act('example'); assert.equal(await t.data(), null);
    const ok = async n => { assert(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.sheet .body')].every(e => e.scrollWidth <= e.clientWidth)), n + ' is wider than the screen');
      assert(await t.p.evaluate(() => { const b = document.querySelector('.check .big'); return !b || b.scrollWidth <= b.clientWidth; }), n + ': the big number is cut off'); const small = await t.p.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetWidth && !b.closest('[inert]') && (b.offsetHeight < 44 || b.offsetWidth < 44)).map(b => b.innerText || b.ariaLabel)); assert.deepEqual(small, [], n + ': buttons too small');
      const low = await t.p.evaluate(() => { const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, rgb = s => s.match(/[\d.]+/g).map(Number); const out = []; for (const e of document.querySelectorAll('#app *,#tabs *,.sheet *')) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.offsetWidth || e.closest(':disabled,.est,.box')) continue; let b = e, bg; while (b && (bg = rgb(getComputedStyle(b).backgroundColor), (bg[3] ?? 1) < 1)) b = b.parentElement; if (!b) continue; const x = lum(rgb(getComputedStyle(e).color).slice(0, 3)), y = lum(bg.slice(0, 3)), r = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (r < 4.5) out.push(e.textContent.slice(0, 30) + ' ' + r.toFixed(1)); } return out; }); assert.deepEqual(low, [], n + ': text too faint'); await t.shot(`${tag}-${n}`); };
    for (const k of ['plan', 'bills', 'spending', 'goals']) { await t.tab(k); await ok(k); } await t.tab('spending'); await t.act('spendview', 'report'); await ok('report'); await t.act('spendview', 'now'); await t.tab('bills'); await t.act('billview', 'ahead'); await ok('ahead');
    await t.act('spend'); await ok('spend'); await t.act('close'); await t.tab('plan'); await t.act('billnew'); await ok('billnew'); await t.act('scan'); await ok('scan'); await t.act('close'); for (const a of ['moneynew', 'paynew', 'envstart']) { if (a === 'moneynew') await t.act(a); else await t.p.evaluate(x => { const b = document.createElement('button'); b.dataset.act = x; document.querySelector('#main').append(b); b.click(); b.remove(); }, a); await ok(a); await t.act('close'); } await t.act('settings'); await ok('settings'); await t.act('close'); await t.tab('goals'); for (const a of ['goal', 'debt', 'goalnew', 'debtnew', 'debtplan']) { await t.p.locator(`#main [data-act=${a}]`).first().click(); await ok(a); await t.act('close'); }
    await t.tab('plan'); await t.act('go', '1'); await ok('next'); if (shots) { await t.act('go', '-1'); await t.p.screenshot({ path: `${shots}/${tag}-plan-full.png`, fullPage: true }); }
  }, { ctx: { colorScheme: scheme, viewport: { width, height: 844 } } }]),
];
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '', queue = all.filter(x => x[0].includes(only)); await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) await run(...queue.shift()); }));
await browser.close(); console.log(results.every(Boolean) ? `\nAll ${results.length} checks passed` : `\n${results.filter(x => !x).length} of ${results.length} failed`); process.exitCode = results.every(Boolean) ? 0 : 1;
