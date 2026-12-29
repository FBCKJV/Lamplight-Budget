// Checks the link with Lamplight: its real Code.gs and phone page, with a stand-in Google account.
//   node tools/check-lamplight.js /path/to/Lamplight [--shots DIR]
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import vm from 'node:vm'; import crypto from 'node:crypto'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
import * as C from '../js/core.js';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const ROOT = path.resolve(import.meta.dirname, '..'), LAMP = process.argv[2]; if (!LAMP) { console.log('Give the path to a copy of the Lamplight repo.'); process.exit(1); }
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : ''; if (shots) fs.mkdirSync(shots, { recursive: true });
const today = C.localToday(), D = n => C.addDays(today, n), plain = x => JSON.parse(JSON.stringify(x));

/** Google, as far as Code.gs can tell. */
function family(budget) {
  const props = {}, cache = {}, sheets = {}, events = new Map(), files = []; let n = 0;
  const g = { props, sheets, events, files, notes: [], writes: 0, down: false, onWrite: null, titles: () => [...events.values()].map(e => `${e.day} ${e.title}`).sort(),
    put: st => { const f = files[0] || (files[0] = { id: 'F1', name: 'Lamplight Budget (do not edit).json', trashed: false }); f.text = JSON.stringify(st); f.headRevisionId = 'r' + ++n; }, budget: () => JSON.parse(files[0].text) };
  if (budget) g.put(budget);
  const sheet = name => ({ getLastColumn: () => (sheets[name][0] || []).length, getLastRow: () => sheets[name].length, appendRow: r => sheets[name].push(r.map(String)), setFrozenRows() {}, deleteRow: i => sheets[name].splice(i - 1, 1),
    getDataRange: () => ({ getValues: () => sheets[name].map(r => [...r]) }), getRange: (r, c, h, w) => ({ setNumberFormat() {}, getValues: () => [sheets[name][r - 1].slice(c - 1, c - 1 + w)], setValues: v => v[0].forEach((x, i) => { sheets[name][r - 1][c - 1 + i] = String(x); }) }) });
  const ymd = d => C.localToday(d), cal = { createAllDayEvent: (title, d) => { const id = 'e' + ++n; events.set(id, { title, day: ymd(d) }); return { getId: () => id, addPopupReminder() {}, removeAllReminders() {} }; }, getEventById: id => events.has(id) ? { deleteEvent: () => events.delete(id) } : null };
  const need = id => { if (g.down) throw new Error('Service unavailable'); const f = files.find(x => x.id === id); if (!f) throw new Error('File not found: ' + id); return f; };
  const box = { console, Logger: { log: m => g.notes.push(String(m)) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; }, removeAll: ks => ks.forEach(k => delete cache[k]) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: () => crypto.randomUUID(), sleep() {}, newBlob: t => ({ t }), formatDate: (d, z, f) => f === 'yyyy-MM-dd' ? ymd(d) : f === 'u' ? String(d.getDay() || 7) : ymd(d) },
    Session: { getScriptTimeZone: () => 'x' }, ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: k => sheets[k] ? sheet(k) : null, insertSheet: k => { sheets[k] = []; return sheet(k); } }) },
    CalendarApp: { getCalendarsByName: () => [cal], getDefaultCalendar: () => cal },
    DriveApp: { getFileById: id => ({ getBlob: () => ({ getDataAsString: () => need(id).text }) }) },
    Drive: { Files: { list: () => { if (g.down) throw new Error('Service unavailable'); return { files: files.filter(f => !f.trashed).map(plain) }; }, get: id => plain(need(id)), update: (o, id, blob) => { const f = need(id); f.text = blob.t; f.headRevisionId = 'r' + ++n; g.writes++; const out = plain(f); if (g.onWrite) { const w = g.onWrite; g.onWrite = null; w(); } return out; } } },
    UrlFetchApp: { fetch: (u, o) => { g.notes.push(o.headers.Title + ' | ' + o.payload); return { getResponseCode: () => 200 }; } } };
  props.SHEET_ID = 's'; props.NTFY_BILLS = 't'; props.KEYS = JSON.stringify({ mom: { name: 'Mom', role: 'parent' }, sam: { name: 'Sam', role: 'student' }, wall: { name: 'Board', role: 'board' } });
  vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(LAMP, 'Code.gs'), 'utf8'), box);
  // The parts that have nothing to do with bills
  vm.runInContext(`calendarData_ = () => ({ calendars: [{ key: 'c4', name: 'Bills', color: '#0F8A9A' }, { key: 'c3', name: 'Family', color: '#178A62' }], events: [], countdowns: [], meals: [] }); getLists_ = () => []; getStaples_ = () => null; taskByMap_ = () => ({}); homeworkFor_ = homeworkForDisplay_ = () => ({ classes: [], items: [] }); photoSummary_ = () => ({ count: 0, recent: [] }); starsForPhone_ = starsData_ = () => ({ on: false, kids: [], pending: [] }); notesData_ = () => []; getReminders_ = () => ({}); saveTimers_ = () => {}; makeCelebrationsYearly = () => {};`, box);
  const fresh = () => vm.runInContext('BUDGET_VIEW_ = null', box);                    // every request starts a new copy of the script
  g.run = code => { fresh(); return vm.runInContext(code, box); };
  g.post = (key, b) => { fresh(); return JSON.parse(box.doPost({ postData: { contents: JSON.stringify({ key, ...b }) } })); };
  g.get = (key, action) => { fresh(); return JSON.parse(box.doGet({ parameter: { key, action } })); };
  g.oldBill = (name, amount, due, o = {}) => g.post('mom', { action: 'addBill', bill: { name, amount, due, every: 'm1', ...o } }).bill.id;
  return g;
}
const bill = (id, name, amount, due, o = {}) => ({ id, name, amount, due, payOn: '', grace: 0, every: 'm1', day: +due.slice(8), varies: false, autopay: false, note: '', paid: false, paidOn: '', debt: '', from: '', edited: false, ...o });
function budget(bills, more = {}) { const st = C.clean({ ...C.blank(today), paychecks: [{ id: 'p1', name: 'Dad', amount: 145000, freq: 'biweekly', next: D(-1) }, { id: 'p2', name: 'Mom', amount: 98000, freq: 'biweekly', next: D(6) }], bills, ...more }, today); C.rollForward(st, today); return st; }
const linkedFamily = (bills, more) => { const g = family(budget(bills, more)); assert.equal(g.post('mom', { action: 'budgetLink' }).error, undefined); return g; };
const byName = (g, name) => g.budget().bills.filter(b => b.name === name);

const checks = [
  ['before it’s turned on, nothing about bills changes', () => {
    const g = family(budget([bill('b1', 'Electric', 14218, D(3))])), id = g.oldBill('Rent', 900, D(4)); assert.deepEqual(g.titles(), [`${D(4)} Rent $900.00`]);
    g.post('wall', { action: 'billPaid', id, paid: true }); assert.equal(g.sheets.Bills.length, 3); assert.equal(g.writes, 0); const d = g.get('mom', 'phone'); assert.equal(d.budget.on, false); assert.equal(d.bills.length, 2); g.run('checkReminders()'); assert.equal(g.writes, 0);
  }],
  ['turning it on: matching calendar events are kept, others come off, the old sheet stays', () => {
    const g = family(budget([bill('b1', 'Electric', 14218, D(3)), bill('b2', 'Internet', 6500, D(5), { autopay: true })])); g.oldBill('Electric', 142.18, D(3)); g.oldBill('Old thing', 5, D(8)); const keep = [...g.events.keys()][0];
    assert.equal(g.post('mom', { action: 'budgetLink' }).ok, true); assert.ok(g.events.has(keep)); assert.deepEqual(g.titles(), [`${D(3)} Electric $142.18`, `${D(5)} Internet $65.00 (autopay)`].sort()); assert.equal(g.sheets.Bills.length, 3); assert.equal(g.writes, 0);
    const d = g.get('mom', 'phone'); assert.equal(d.budget.on, true); assert.deepEqual(d.bills.map(b => [b.name, b.amount]), [['Electric', 142.18], ['Internet', 65]]); assert.deepEqual(d.pay.paydays.map(p => [p.name, p.freq, p.amount]), [['Dad', 'biweekly', 1450], ['Mom', 'biweekly', 980]]); assert.equal(Object.keys(d.pay.overrides).length, 0);
    assert.equal(g.post('mom', { action: 'budgetUnlink' }).ok, true); assert.deepEqual(g.titles(), [`${D(3)} Electric $142.18`, `${D(8)} Old thing $5.00`].sort()); assert.equal(g.get('mom', 'phone').bills.length, 2); assert.equal(g.writes, 0);
  }],
  ['the board: paid, unpaid, edited and deleted go into the shared budget and onto the calendar', () => {
    const g = linkedFamily([bill('b1', 'Electric', 14218, D(3))]); assert.equal(g.post('wall', { action: 'billPaid', id: 'b1', paid: true }).ok, true); let b = byName(g, 'Electric'); assert.deepEqual([b.length, b[0].paid, b[0].paidOn], [2, true, today]); assert.equal(g.events.size, 2); assert.match(g.titles()[0], /✓ Electric \$142\.18 paid/);
    g.post('wall', { action: 'billPaid', id: 'b1', paid: false }); assert.equal(byName(g, 'Electric').length, 1); assert.deepEqual(g.titles(), [`${D(3)} Electric $142.18`]);
    g.post('wall', { action: 'billUpdate', id: 'b1', name: 'Power', due: D(4), amount: 150.5, payOn: D(6), grace: 5, autopay: true, every: 'm3' }); b = g.budget().bills[0]; assert.deepEqual([b.name, b.due, b.amount, b.payOn, b.grace, b.autopay, b.every, b.day], ['Power', D(4), 15050, D(6), 5, true, 'm3', +D(4).slice(8)]); assert.deepEqual(g.titles(), [`${D(4)} Power $150.50 (autopay)`]);
    g.post('wall', { action: 'billUpdate', id: 'b1', due: D(4), payOn: D(4) }); assert.equal(g.budget().bills[0].payOn, ''); g.post('wall', { action: 'billDelete', id: 'b1' }); assert.equal(g.budget().bills.length, 0); C.clean(g.budget(), today);
  }],
  ['repeat turned on after a bill was paid adds the next one, with the full budget and without it', () => {
    for (const on of [true, false]) {
      const g = on ? linkedFamily([bill('b1', 'Water', 4000, D(-1), { every: '' })]) : family(), id = on ? 'b1' : g.oldBill('Water', 40, D(-1), { every: '' }), list = () => g.get('mom', 'phone').bills.filter(b => b.name === 'Water').sort((a, b) => a.due.localeCompare(b.due));
      g.post('mom', { action: 'billPaid', id, paid: true }); assert.equal(list().length, 1); const up = every => assert.equal(g.post('mom', { action: 'billUpdate', id, name: 'Water', due: D(-1), amount: 40, payOn: D(-1), grace: 0, autopay: false, every }).ok, true);
      up(''); assert.equal(list().length, 1); up('m1'); up('m1'); const l = list(); assert.deepEqual(l.map(b => [b.due, b.paid, b.amount, b.every]), [[D(-1), true, 40, 'm1'], [C.nextDue(D(-1), 'm1', +D(-1).slice(8)), false, 40, 'm1']]);
      g.post('mom', { action: 'billPaid', id: l[1].id, paid: true }); assert.equal(list().length, 3);
    }
  }],
  ['a bill with no amount asks for one instead of being marked paid', () => { const g = linkedFamily([bill('b1', 'Water', null, D(2), { varies: true })]); assert.match(g.post('wall', { action: 'billPaid', id: 'b1', paid: true }).error, /amount first/); assert.equal(g.budget().bills[0].paid, false); assert.deepEqual(g.titles(), [`${D(2)} Water`]); }],
  ['a bill changed in the budget app reaches the calendar at the next check, and only then does any work', () => {
    const g = linkedFamily([bill('b1', 'Electric', 14218, D(3)), bill('b2', 'Rent', 90000, D(9))]), st = g.budget(), kept = [...g.events.entries()].find(e => /Rent/.test(e[1].title))[0]; C.payBill(st, 'b1', today); st.bills.push(bill('b9', 'Dentist', 4000, D(12), { every: '' })); g.put(st); g.run('checkReminders()');
    assert.equal(g.events.size, 4); assert.ok(g.events.has(kept)); const ids = [...g.events.keys()].join(); g.run('checkReminders()'); assert.equal([...g.events.keys()].join(), ids); assert.equal(g.writes, 0);
  }],
  ['two at once: a phone saves in the same moment and both changes are kept', () => {
    const g = linkedFamily([bill('b1', 'Electric', 14218, D(3)), bill('b2', 'Rent', 90000, D(9))]), stale = g.budget(); stale.spends.push({ id: 's1', env: '', amount: 500, date: today, note: 'Milk' }); g.onWrite = () => g.put(stale);
    g.post('wall', { action: 'billPaid', id: 'b2', paid: true }); const now = g.budget(); assert.equal(now.spends.length, 1); assert.equal(now.bills.find(b => b.id === 'b2').paid, true); assert.equal(now.bills.length, 3);
    const got = g.post('mom', { action: 'budgetGet' }); g.put({ ...now, debtExtra: 5 }); assert.equal(g.post('mom', { action: 'budgetPut', rev: got.rev, data: got.data }).changed, true); assert.equal(g.budget().debtExtra, 5);
  }],
  ['it can’t be emptied, broken, or reached by a child', () => {
    const g = linkedFamily([bill('b1', 'Electric', 14218, D(3))]), before = g.files[0].text, { rev } = g.post('mom', { action: 'budgetGet' });
    for (const data of [JSON.stringify(C.blank(today)), '{}', 'junk', JSON.stringify({ ...g.budget(), v: 2 })]) assert.equal(g.post('mom', { action: 'budgetPut', rev, data }).ok, false); assert.equal(g.files[0].text, before);
    for (const action of ['budgetGet', 'budgetPut', 'budgetLink', 'budgetUnlink']) { assert.equal(g.post('sam', { action, rev, data: before }).error, 'not allowed'); assert.equal(g.post('nobody', { action }).error, 'unauthorized'); }
    const kid = g.get('sam', 'phone'); assert.deepEqual([kid.bills.length, kid.pay, kid.budget], [0, null, undefined]);
  }],
  ['Drive not answering: the last copy is shown and the calendar is left alone', () => {
    const g = linkedFamily([bill('b1', 'Electric', 14218, D(3))]); g.get('mom', 'phone'); g.down = true; g.run('clearDataCache_()'); assert.equal(g.get('mom', 'phone').bills.length, 1); g.run('checkReminders()'); assert.equal(g.events.size, 1); assert.equal(g.post('wall', { action: 'billPaid', id: 'b1', paid: true }).ok, false); g.down = false; assert.equal(g.budget().bills[0].paid, false);
    g.files[0].trashed = true; assert.equal(g.get('mom', 'phone').bills.length, 1); assert.match(g.post('mom', { action: 'budgetGet' }).error, /isn’t in Google Drive/); g.run('checkReminders()'); assert.equal(g.events.size, 1);
  }],
  ['morning jobs: autopay is marked paid, and alerts use the budget', () => {
    const g = linkedFamily([bill('b1', 'Internet', 6500, D(-1), { autopay: true }), bill('b2', 'Gas', null, D(-1), { autopay: true }), bill('b3', 'Rent', 90000, D(1))]); g.run('dailyJobs()'); assert.deepEqual(g.budget().bills.map(b => b.paid), [true, false, false, false]); g.notes.length = 0; g.run('billAlerts()'); assert.ok(g.notes.some(x => /Pay tomorrow: Rent \| \$900\.00/.test(x)), g.notes.join('\n'));
  }],
  ['an emailed bill updates the one in the budget, or adds a new one', () => {
    const g = linkedFamily([bill('b1', 'Electric', 10000, D(5))]), mail = (subject, body) => { g.run('0'); return g.run(`billFromEmail_({ getSubject: () => ${JSON.stringify(subject)}, getPlainBody: () => ${JSON.stringify(body)}, getBody: () => ${JSON.stringify(body)}, getFrom: () => 'x@example.com', getDate: () => new Date(), getAttachments: () => [] })`); };
    const [y, m, d] = D(7).split('-'), when = `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${+d}, ${y}`; assert.equal(mail('Bill Electric $142.18 ' + when, '').ok, true); assert.deepEqual(g.budget().bills.map(b => [b.name, b.amount, b.due]), [['Electric', 14218, D(7)]]);
    assert.equal(mail('Bill Plumber $80 ' + when, '').ok, true); assert.equal(byName(g, 'Plumber')[0].amount, 8000); C.clean(g.budget(), today); assert.equal(g.events.size, 2);
  }],
  ['paying and un-paying match the budget app exactly, on 400 random budgets', () => {
    const g = family(); let seed = 7; const R = n => (seed = seed * 16807 % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
      const every = ['', 'w1', 'w2', 'm1', 'm1', 'm3', 'm12'][R(7)], due = D(R(500) - 60), st = budget([bill('b' + i, 'A', R(5) ? R(90000) : 0, due, { every, day: R(3) ? +due.slice(8) : 31, varies: !R(3), debt: R(2) ? 'd1' : '' })], { debts: [{ id: 'd1', name: 'Loan', start: R(120000), rate: R(300) / 10 }] });
      const a = plain(st), b = plain(st); g.props.X = ''; for (const paid of [true, false, true]) { paid ? C.payBill(a, 'b' + i, today) : C.unpayBill(a, 'b' + i); g.run(`T_ = ${JSON.stringify(b)}; budgetPay_(T_, 'b${i}', ${paid})`); Object.assign(b, plain(g.run('T_'))); assert.deepEqual(b, a); }
    }
  }],
  ['what each week brings in matches the budget: real checks, gig work, one-time money', () => {
    const st = budget([bill('b1', 'A', 100, D(3))]); st.paychecks.push({ id: 'p3', name: 'Mowing', amount: 5000, varies: true, freq: 'gig', dow: 1, next: '', days: [15, 31], day: 1 }); st.income.push({ id: 'i1', pay: 'p1', on: D(-1), name: 'Dad', amount: 160000, date: D(-1) }, { id: 'i2', pay: 'p3', on: '', name: 'Mowing', amount: 8000, date: D(1) }, { id: 'i3', pay: '', on: '', name: 'Yard sale', amount: 2500, date: D(2) });
    const g = family(st); g.post('mom', { action: 'budgetLink' }); const w = k => g.run(`payWeek_(getPay_(), dateFromYmd_('${D(k)}')).income`); assert.equal(w(0), 1600 + 80 + 25); assert.equal(w(7), 980 + 50); assert.equal(w(14), 1450 + 50);
  }],
];
let bad = 0; const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
async function check(name, f) { if (only && !name.includes(only)) return; try { await f(); console.log('✓ ' + name); } catch (e) { bad++; console.log('✗ ' + name + '\n    ' + String(e.stack).split('\n').slice(0, 14).join('\n    ')); } }
for (const [n, f] of checks) await check(n, f);

/* ---------- The real pages: the budget inside Lamplight's Bills tab ---------- */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const browser = await pw.chromium.launch();
async function phone(g, o = {}) {
  const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/exec') { let b = ''; q.on('data', c => b += c); q.on('end', () => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(q.method === 'POST' ? g.post(JSON.parse(b).key, JSON.parse(b)) : g.get(u.searchParams.get('key'), u.searchParams.get('action')))); }); return; } const f = path.join(LAMP, u.pathname); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f)); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${srv.address().port}`, ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', deviceScaleFactor: shots ? 2 : 1, ...o }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(e.message));
  await ctx.route(/^https:\/\/(?!fbckjv\.app\/Lamplight-Budget\/)/, r => r.abort()); await ctx.route('https://fbckjv.app/Lamplight-Budget/**', r => { const u = new URL(r.request().url()).pathname.replace('/Lamplight-Budget/', '') || 'index.html', f = path.join(ROOT, u); return fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || 'text/plain', body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); });
  await p.goto(`${base}/phone.html?api=${encodeURIComponent(base + '/exec')}&key=mom`); await p.waitForSelector('#tabbar button[data-tab=bills]');
  return { p, errs, ctx, frame: p.frameLocator('#budgetFrame'), end: async () => { await ctx.close(); srv.closeAllConnections(); srv.close(); } };
}
await check('on the phone: switch it on, pay a bill, log a purchase, get a change from the board, and switch back', async () => {
  const g = family(budget([bill('b1', 'Electric', 14218, D(3)), bill('b2', 'Rent', 30000, D(1))])); g.oldBill('Electric', 142.18, D(3)); const { p, errs, frame, end } = await phone(g);
  await p.click('#tabbar button[data-tab=bills]'); await p.waitForSelector('#budgetOn'); if (shots) await p.screenshot({ path: shots + '/before.png' }); await p.click('#budgetOn');
  await frame.locator('[data-act=tickbill]').first().waitFor(); if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: shots + '/plan.png' }); } assert.match(await p.locator('#tabbar').innerText(), /Budget/);
  const box = await p.locator('#budgetFrame').boundingBox(), bar = await p.locator('#tabbar').boundingBox(); assert.ok(Math.abs(box.y + box.height - bar.y) < 3, 'the budget runs under the tab bar');
  await frame.locator('[data-act=tickbill][data-id=b1]').click(); await frame.locator('[data-act=spend]').click(); if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: shots + '/spend.png' }); } await frame.locator('.sheet [name=amount]').fill('12.50'); await frame.locator('.sheet [data-pick=env] button').last().click(); await frame.locator('.sheet .body>.btn:not([type=button])').click();
  for (let i = 0; i < 60 && !g.budget().spends.length; i++) await p.waitForTimeout(150); assert.equal(g.budget().spends[0].amount, 1250); assert.equal(g.budget().bills.find(b => b.id === 'b1').paid, true); assert.ok(g.titles().some(t => /✓ Electric/.test(t)));
  await p.waitForTimeout(1500); g.post('wall', { action: 'billPaid', id: 'b2', paid: true }); await p.click('#tabbar button[data-tab=lists]'); await p.click('#tabbar button[data-tab=bills]'); await frame.locator('[data-act=tickbill][data-id=b2][aria-pressed=true]').waitFor(); assert.equal(g.budget().spends.length, 1);
  await frame.locator('[data-act=settings]').click(); assert.match(await frame.locator('.sheet').innerText(), /family’s Google Drive/); assert.equal(await frame.locator('.sheet [data-act=google], .sheet [data-act=erase]').count(), 0); if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: shots + '/settings.png' }); } await frame.locator('[data-act=leave]').click(); await frame.locator('[data-act=leaveyes]').click(); await p.waitForSelector('#billList .bill'); assert.equal(g.get('mom', 'phone').budget.on, false); assert.equal(g.budget().spends.length, 1); assert.deepEqual(errs, []); await end();
});
await check('on the phone: no signal, a script error, and a stranger’s page get nothing', async () => {
  const g = linkedFamily([bill('b1', 'Electric', 14218, D(3))]); g.down = true; const a = await phone(g); await a.p.click('#tabbar button[data-tab=bills]'); await a.frame.locator('text=didn’t open').waitFor(); g.down = false; await a.frame.locator('[data-act=syncnow]').click(); await a.frame.locator('[data-act=tickbill]').first().waitFor();
  // Another page framing the budget app sees only an empty one of its own
  const s = await a.ctx.newPage(); await s.route('https://evil.example/', r => r.fulfill({ contentType: 'text/html', body: '<iframe src="https://fbckjv.app/Lamplight-Budget/?lamplight"></iframe><script>window.got=[];onmessage=e=>{got.push(e.data);if(e.data.ready)e.source.postMessage({lamplightBudget:1,hello:true},"*")}</script>' })); await s.goto('https://evil.example/'); await s.waitForFunction(() => window.got.length > 1); assert.deepEqual((await s.evaluate(() => window.got)).slice(0, 2), [{ lamplightBudget: 1, ready: true }, { lamplightBudget: 1, id: 1, op: 'get' }]); assert.deepEqual(a.errs, []); await a.end();
});
await check('phone: a paid bill switched to monthly brings in the next one, and an estimate with nothing behind it opens the paid bill', async () => {
  const g = family(); g.oldBill('Water', 40, D(0), { every: '' }); const { p, errs, end } = await phone(g), pay = p.locator('#billList .bill:not(.est) .pay[aria-pressed=false]'), rows = n => p.waitForFunction(n => bills.length === n && !billSaves, n);
  await p.click('#tabbar button[data-tab=bills]'); await pay.click(); await p.waitForFunction(() => bills[0].paid && !billSaves); await p.evaluate(() => openBill(bills[0])); await p.click('#bdEvery [data-e=m1]'); assert.match(await p.innerText('#bdEveryHint'), /added when you save/); await p.click('#bdSave');
  await rows(2); assert.deepEqual(await p.evaluate(() => bills.map(b => b.paid).sort()), [false, true]); await p.evaluate(() => { const b = bills.find(x => !x.paid); document.querySelector(`#billList .bill[data-id="${b.id}"] .pay`).click(); }); await rows(3);
  await p.evaluate(() => { bills = bills.filter(b => b.paid); renderBills(); document.querySelector('#billList .bill.est').click(); }); assert.equal(await p.locator('#billDetail').isVisible(), true); assert.match(await p.innerText('#toast'), /Tap Save to add/); assert.deepEqual(errs, []); await end();
});
await check('board: ticking a bill with no amount opens it and says why', async () => {
  const g = linkedFamily([bill('b2', 'Gas', null, D(1), { varies: true })]), { p, errs, end } = await phone(g); const base = new URL(p.url()).origin; await p.route('**/exec?*action=board*', r => r.fulfill({ json: { ok: true, calendars: [], events: [], bills: g.get('mom', 'phone').bills } })); await p.goto(`${base}/index.html?api=${encodeURIComponent(base + '/exec')}&key=wall`); await p.waitForFunction(() => getBills().length === 1);
  await p.locator('button', { hasText: /^Bills$/ }).first().click(); await p.locator('#billList .pay').first().click(); await p.waitForFunction(() => /Put in the amount/.test(document.querySelector('#boardToast').textContent)); assert.deepEqual(errs, []); await end();
});
await check('the new phone page with a family script that hasn’t been updated yet', async () => {
  const g = family(); g.oldBill('Electric', 142.18, D(3)); const real = g.get; g.get = (...x) => { const d = real(...x); delete d.budget; return d; }; const { p, errs, end } = await phone(g); await p.click('#tabbar button[data-tab=bills]'); await p.waitForSelector('#billList .bill'); assert.equal(await p.locator('#useBudget').isVisible(), false); assert.equal(await p.locator('#budgetFrame').isVisible(), false); assert.ok(await p.locator('#copyBudget').isVisible()); assert.ok((await p.locator('#p-bills .brand').boundingBox()).width < 60); assert.deepEqual(errs, []); await end();
});
await check('dark mode and large text fit', async () => { const g = linkedFamily([bill('b1', 'Electric', 14218, D(3))]), a = await phone(g, { colorScheme: 'dark', viewport: { width: 360, height: 640 } }); await a.p.click('#tabbar button[data-tab=bills]'); await a.frame.locator('[data-act=tickbill]').first().waitFor(); assert.ok(await a.frame.locator('html').evaluate(e => e.scrollWidth <= e.clientWidth)); if (shots) { await a.p.waitForTimeout(400); await a.p.screenshot({ path: shots + '/dark.png' }); } await a.end(); });
await browser.close(); console.log(bad ? `\n${bad} failed` : '\nAll link checks passed'); process.exit(bad ? 1 : 0);
