// Lamplight Budget: the money math. No screen code here, so tools/check-core.js can test it all.
// Money is whole cents everywhere. Dates are 'yyyy-mm-dd' text. Names match Lamplight's Bills sheet
// (name, amount, due, payOn, grace, every, autopay, paid, paidOn) so the two can be linked later.

export const VERSION = 1;
const DAY = 864e5;

/* ---------- Dates (counted in whole UTC days, so clock changes never shift one) ---------- */
export const toNum = v => { const [y, m, d] = v.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
export const fromNum = n => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (v, n) => fromNum(toNum(v) + n);
export const dowOf = v => (toNum(v) + 4) % 7;
export const daysBetween = (a, b) => toNum(b) - toNum(a);
export const localToday = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();          // m is 1-12
export function isDate(v) { return typeof v === 'string' && /^(19|20)\d\d-\d\d-\d\d$/.test(v) && fromNum(toNum(v)) === v; }
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- Money ---------- */
export function money(c, plus) {
  const n = Math.abs(c), whole = n % 100 === 0;
  const s = '$' + (n / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return (c < 0 ? '−' : plus ? '+' : '') + s;
}
/** Typed text to cents. '' → null; not an amount → NaN. */
export function parseMoney(t) {
  const s = String(t ?? '').replace(/[$,\s]/g, '');
  if (!s) return null;
  if (!/^(\d{1,7}(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}

/* ---------- Paychecks ----------
   freq: weekly (dow) · biweekly (next: any one payday) · twice (days: [15, 31]) · monthly (day) */
export function payDates(p, s, e) {
  const out = [];
  for (let n = toNum(s), end = toNum(e); n < end; n++) {
    const v = fromNum(n);
    if (p.freq === 'weekly') { if (dowOf(v) === p.dow) out.push(v); }
    else if (p.freq === 'biweekly') { if ((((n - toNum(p.next)) % 14) + 14) % 14 === 0) out.push(v); }
    else {
      const [y, m, d] = v.split('-').map(Number), last = lastDay(y, m);
      if ((p.freq === 'monthly' ? [p.day] : p.days).some(x => Math.min(x, last) === d)) out.push(v);
    }
  }
  return out;
}
export function incomeIn(st, s, e) {
  let total = 0; const who = [];
  for (const p of st.paychecks) for (const d of payDates(p, s, e)) { total += p.amount; who.push({ name: p.name, date: d, amount: p.amount }); }
  who.sort((a, b) => a.date.localeCompare(b.date));
  return { total, who };
}

/* ---------- Pay periods ----------
   A period runs from one payday to the next, whoever's payday it is. Paydays within three days of an
   earlier one share its period (Thursday and Friday checks are one plan, not two). With no paychecks
   entered yet, a period is a calendar month. */
function rawStarts(paychecks, s, e) {
  const days = new Set();
  for (const p of paychecks) payDates(p, addDays(s, -3), e).forEach(d => days.add(d));
  return [...days].filter(d => d >= s && ![1, 2, 3].some(k => days.has(addDays(d, -k)))).sort();
}
export function starts(st, s, e) {
  if (!st.paychecks.length) return payDates({ freq: 'monthly', day: 1 }, s, e);
  // Paydays so close together that none stands alone: go by the first paycheck
  const usable = rawStarts(st.paychecks, '2024-01-01', '2024-04-01').length ? st.paychecks : st.paychecks.slice(0, 1);
  return rawStarts(usable, s, e);
}
const nextStart = (st, after) => starts(st, addDays(after, 1), addDays(after, 70))[0] || addDays(after, 14);
const startOnOrBefore = (st, day) => starts(st, addDays(day, -69), addDays(day, 1)).pop() || day;

const fillOf = (env, income) => env.pct != null ? Math.round(income * env.pct / 100) : env.amount;
export const incomeOf = rec => rec.got != null ? rec.got : rec.exp;
function refill(st, rec) {
  rec.exp = incomeIn(st, rec.start, rec.end).total;
  rec.fills = {};
  for (const env of st.envelopes) if (!env.gone) rec.fills[env.id] = fillOf(env, incomeOf(rec));
}
/** Opens a record for every period up to today. Past records are never recalculated. */
export function rollForward(st, today) {
  const add = (start, end) => { const r = { start, end, got: null, exp: 0, fills: {}, done: {} }; refill(st, r); st.periods.push(r); };
  if (!st.periods.length) { const s = startOnOrBefore(st, today); add(s, nextStart(st, s)); }
  let n = 0;
  while (today >= st.periods.at(-1).end && n++ < 400) { const s = st.periods.at(-1).end; add(s, nextStart(st, s)); }
  return st.periods.at(-1);
}
export const current = st => st.periods.at(-1);
/** After paychecks, envelopes or this period's income change: only the current period is worked out again. */
export function replan(st, today) {
  const cur = rollForward(st, today);
  if (st.periods.length === 1) cur.start = startOnOrBefore(st, today);
  cur.end = nextStart(st, st.periods.length === 1 ? cur.start : (today > cur.start ? today : cur.start));
  refill(st, cur);
  return cur;
}
/** The current period and the ones after it. */
export function periodsAhead(st, count) {
  const c = current(st), out = [{ start: c.start, end: c.end, rec: c }];
  while (out.length < count) { const s = out.at(-1).end; out.push({ start: s, end: nextStart(st, s), rec: null }); }
  return out;
}
export const periodsPerYear = (st, today) => Math.max(1, starts(st, today, addDays(today, 365)).length);

/* ---------- Bills ----------
   every: '' once · 'wN' every N weeks · 'mN' every N months. day: the day of the month it is really
   due, so a bill due the 31st goes back to the 31st after February. */
export function nextDue(due, every, day) {
  const n = Number(every.slice(1)) || 1;
  if (every[0] === 'w') return addDays(due, 7 * n);
  let [y, m, d] = due.split('-').map(Number);
  m += n; y += Math.floor((m - 1) / 12); m = (m - 1) % 12 + 1;
  return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(day || d, lastDay(y, m))).padStart(2, '0')}`;
}
export const planDate = b => b.payOn || b.due;
export const graceEnd = b => addDays(b.due, b.grace || 0);
export function billState(b, today) {
  if (b.paid) return 'paid';
  if (today > graceEnd(b)) return 'late';
  if (daysBetween(today, b.due) <= 3) return 'soon';
  return '';
}
const cadenceDays = every => every[0] === 'w' ? Number(every.slice(1)) * 7 : Number(every.slice(1)) * 365 / 12;
export function payBill(st, id, today, amount) {
  const b = st.bills.find(x => x.id === id); if (!b || b.paid) return null;
  if (amount != null) b.amount = amount;
  if (b.amount == null) throw new Error('amount');
  b.paid = true; b.paidOn = today;
  const debt = b.debt && st.debts.find(d => d.id === b.debt);
  if (debt) {
    const bal = balance(st, debt), rate = debt.rate / 100 * (b.every ? cadenceDays(b.every) : 0) / 365;
    st.dlog.push({ id: newId(), debt: debt.id, date: today, amount: b.amount, interest: Math.round(Math.max(0, bal) * rate), bill: b.id });
  }
  if (b.every && !st.bills.some(x => x.from === b.id) && !(debt && balance(st, debt) <= 0))
    st.bills.push({ ...b, id: newId(), due: nextDue(b.due, b.every, b.day), payOn: '', paid: false, paidOn: '', amount: b.varies ? null : b.amount, from: b.id, edited: false });
  return b;
}
export function unpayBill(st, id) {
  const b = st.bills.find(x => x.id === id); if (!b) return;
  b.paid = false; b.paidOn = '';
  st.dlog = st.dlog.filter(l => l.bill !== id);
  st.bills = st.bills.filter(x => !(x.from === id && !x.paid && !x.edited));   // the next one it had added
}
/** Repeating bills projected ahead, so later paychecks show them before they exist. */
export function estimates(st, until) {
  const out = [];
  for (const b of st.bills) {
    if (b.paid || !b.every) continue;
    const debt = b.debt && st.debts.find(d => d.id === b.debt);
    let left = debt ? balance(st, debt) - (b.amount || 0) : Infinity;
    for (let due = nextDue(b.due, b.every, b.day), i = 0; due < until && i < 120 && left > 0; due = nextDue(due, b.every, b.day), i++) {
      out.push({ ...b, id: b.id + '~' + due, src: b.id, due, payOn: '', amount: b.varies ? null : b.amount, est: true });
      if (debt) left -= b.amount || 0;
    }
  }
  return out;
}

/* ---------- Spending envelopes ---------- */
export function envelopeLeft(st, env) {
  const c = current(st), mine = st.spends.filter(x => x.env === env.id);
  if (!env.roll) return (c.fills[env.id] || 0) - sum(mine.filter(x => x.date >= c.start), x => x.amount);
  return st.periods.reduce((t, p) => t + (p.fills[env.id] || 0), 0) - sum(mine, x => x.amount);
}
export const spentIn = (st, envId, s, e) => sum(st.spends.filter(x => x.env === envId && !x.move && x.date >= s && x.date < e), x => x.amount);
export function moveMoney(st, from, to, amount, today) {
  const move = newId();
  st.spends.push({ id: newId(), env: from, amount, date: today, note: '', move }, { id: newId(), env: to, amount: -amount, date: today, note: '', move });
}

/* ---------- Savings goals ---------- */
export const saved = (st, g) => g.start + sum(st.glog.filter(l => l.goal === g.id), l => l.amount);
/** What a goal still wants from a period: k is how many periods ahead it is. */
function goalAsk(st, g, k, cur) {
  const need = g.target - saved(st, g), before = k - (k && cur.done[g.id] ? 1 : 0);
  return Math.max(0, Math.min(g.per, need - g.per * before));
}
export function goalPace(st, g, today) {
  const need = g.target - saved(st, g); if (need <= 0) return { done: true };
  const c = current(st), out = { need };
  if (g.by && g.by > today) {
    const n = Math.max(1, starts(st, c.end, g.by).length + (c.done[g.id] ? 0 : 1));
    out.suggest = Math.ceil(need / n / 100) * 100;
  }
  if (g.per > 0) {
    let n = Math.ceil(need / g.per) - (c.done[g.id] ? 0 : 1);
    if (n > 260) out.far = true;
    else { let d = n <= 0 ? c.start : c.end; for (let i = 1; i < n; i++) d = nextStart(st, d); out.on = d; }
  }
  return out;
}

/* ---------- Debts ---------- */
export const balance = (st, d) => d.start + sum(st.dlog.filter(l => l.debt === d.id), l => (l.interest || 0) + (l.adj || 0) - (l.amount || 0));
export const debtBill = (st, d) => st.bills.find(b => b.debt === d.id && !b.paid);
export function debtMonthly(st, d) { const b = debtBill(st, d); return b && b.every ? Math.round((b.amount || 0) * 365 / 12 / cadenceDays(b.every)) : 0; }
export const byMethod = (list, method) => [...list].sort((a, b) => method === 'rate' ? b.rate - a.rate || a.bal - b.bal : a.bal - b.bal || b.rate - a.rate);
export function openDebts(st) { return byMethod(st.debts.map(d => ({ id: d.id, name: d.name, rate: d.rate, bal: balance(st, d), min: debtMonthly(st, d) })).filter(d => d.bal > 0), st.method); }
/** Month by month until everything is paid. As each debt ends, its payment moves to the next one. */
export function payoff(debts, extra, method, roll = true) {
  const ds = debts.map(d => ({ ...d })), pool = sum(ds, d => d.min) + extra, order = [];
  let months = 0, interest = 0;
  while (ds.some(d => d.bal > 0)) {
    if (++months > 600) return { ok: false };
    for (const d of ds) if (d.bal > 0) { const i = Math.round(d.bal * d.rate / 1200); d.bal += i; interest += i; }
    let left = pool;
    for (const d of ds) if (d.bal > 0) { const p = Math.min(d.min, d.bal); d.bal -= p; left -= p; }
    if (roll) for (const d of byMethod(ds.filter(x => x.bal > 0), method)) { const p = Math.min(left, d.bal); d.bal -= p; left -= p; if (left <= 0) break; }
    for (const d of ds) if (d.bal <= 0 && !order.some(o => o.id === d.id)) order.push({ id: d.id, months });
  }
  return { ok: true, months, interest, order };
}

/* ---------- Setting money aside from this paycheck (goals, and extra on a debt) ---------- */
export function setAside(st, key, amount, today) {
  const c = current(st); if (c.done[key]) return;
  const id = newId();
  if (key === 'debt') {
    const t = openDebts(st)[0]; if (!t) return;
    st.dlog.push({ id, debt: t.id, date: today, amount: Math.min(amount, t.bal) });
  } else st.glog.push({ id, goal: key, date: today, amount });
  c.done[key] = id;
}
export function undoAside(st, key) {
  const c = current(st), id = c.done[key]; if (!id) return;
  st.glog = st.glog.filter(l => l.id !== id); st.dlog = st.dlog.filter(l => l.id !== id);
  delete c.done[key];
}

/* ---------- One period's whole plan ---------- */
export function periodPlan(st, per, k, today) {
  const cur = current(st), isCur = k === 0;
  const inc = incomeIn(st, per.start, per.end);
  const income = isCur ? incomeOf(cur) : inc.total;
  const inside = v => v >= per.start && v < per.end;
  const pool = st.bills.concat(estimates(st, per.end));   // a weekly bill can fall twice in one period
  const bills = pool.filter(b => b.paid ? isCur && inside(b.paidOn) : inside(planDate(b)) || (isCur && planDate(b) < per.start))
    .sort((a, b) => a.paid - b.paid || planDate(a).localeCompare(planDate(b)) || a.name.localeCompare(b.name));
  const envs = st.envelopes.filter(e => !e.gone).map(e => ({ env: e, fill: isCur ? cur.fills[e.id] || 0 : fillOf(e, income) }));
  // An envelope removed part-way through still spent real money
  const gone = isCur ? sum(st.envelopes.filter(e => e.gone), e => spentIn(st, e.id, per.start, per.end)) : 0;
  const loose = isCur ? sum(st.spends.filter(x => !x.env && inside(x.date)), x => x.amount) : 0;
  const asides = st.goals.map(g => {
    const log = isCur && cur.done[g.id] && st.glog.find(l => l.id === cur.done[g.id]);
    return { key: g.id, goal: g, name: g.name, icon: g.icon, amount: log ? log.amount : goalAsk(st, g, k, cur), done: !!log };
  }).filter(a => a.amount > 0);
  const dl = isCur && cur.done.debt && st.dlog.find(l => l.id === cur.done.debt);
  const open = openDebts(st), t = dl ? st.debts.find(d => d.id === dl.debt) : open[0];
  const extra = dl ? { key: 'debt', name: t ? t.name : 'Debt', amount: dl.amount, done: true }
    : t && st.debtExtra > 0 ? { key: 'debt', name: t.name, amount: Math.min(st.debtExtra, t.bal), done: false } : null;
  const totals = { bills: sum(bills, b => b.amount || 0), spending: sum(envs, e => e.fill) + gone + loose, savings: sum(asides, a => a.amount), debt: extra ? extra.amount : 0 };
  return { ...per, k, isCur, income, expected: inc.total, who: inc.who, bills, envs, loose, asides, extra, totals,
    unknown: bills.filter(b => b.amount == null).length, unpaid: sum(bills.filter(b => !b.paid), b => b.amount || 0),
    left: income - totals.bills - totals.spending - totals.savings - totals.debt };
}

/* ---------- Saved data ---------- */
export const blank = today => ({ app: 'lamplight-budget', v: VERSION, created: today, lastBackup: '', method: 'small', debtExtra: 0,
  paychecks: [], periods: [], bills: [], envelopes: [], spends: [], goals: [], glog: [], debts: [], dlog: [] });

const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const cents = (v, neg) => Number.isFinite(v) ? Math.max(neg ? -1e9 : 0, Math.min(1e9, Math.round(v))) : 0;
const int = (v, lo, hi, d) => Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d;
const okId = v => typeof v === 'string' && /^[a-z0-9]{1,40}$/i.test(v);
const date = v => isDate(v) ? v : '';
/** Checks a backup or saved copy field by field, so a damaged or tampered file can't break the app. */
export function clean(raw, today) {
  if (!raw || raw.app !== 'lamplight-budget' || !Number.isInteger(raw.v)) throw new Error('not-ours');
  if (raw.v > VERSION) throw new Error('newer');
  const st = blank(today), list = (k, f) => { st[k] = (Array.isArray(raw[k]) ? raw[k] : []).filter(x => x && typeof x === 'object').map(f).filter(Boolean); };
  st.created = date(raw.created) || today; st.lastBackup = date(raw.lastBackup);
  st.method = raw.method === 'rate' ? 'rate' : 'small'; st.debtExtra = cents(raw.debtExtra);
  list('paychecks', p => {
    if (!okId(p.id) || !['weekly', 'biweekly', 'twice', 'monthly'].includes(p.freq) || (p.freq === 'biweekly' && !isDate(p.next))) return null;
    const days = Array.isArray(p.days) ? p.days.slice(0, 2).map(x => int(x, 1, 31, 1)) : [];
    return { id: p.id, name: text(p.name, 40) || 'Paycheck', amount: cents(p.amount), freq: p.freq, dow: int(p.dow, 0, 6, 5), next: date(p.next), days: days.length === 2 ? days : [15, 31], day: int(p.day, 1, 31, 1) };
  });
  const map = (o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => okId(k)).map(([k, v]) => [k, f(v)]).filter(([, v]) => v !== null));
  list('periods', p => isDate(p.start) && isDate(p.end) && p.start < p.end ? { start: p.start, end: p.end, got: p.got == null ? null : cents(p.got), exp: cents(p.exp), fills: map(p.fills, v => cents(v)), done: map(p.done, v => okId(v) ? v : null) } : null);
  st.periods.sort((a, b) => a.start.localeCompare(b.start));
  list('bills', b => okId(b.id) && isDate(b.due) ? { id: b.id, name: text(b.name, 80) || 'Bill', amount: b.amount == null ? null : cents(b.amount), due: b.due, payOn: date(b.payOn), grace: int(b.grace, 0, 60, 0),
    every: /^[wm][1-9]\d?$/.test(b.every) ? b.every : '', day: int(b.day, 1, 31, Number(b.due.slice(8))), varies: !!b.varies, autopay: !!b.autopay, note: text(b.note, 200),
    paid: !!b.paid && isDate(b.paidOn), paidOn: b.paid ? date(b.paidOn) : '', debt: okId(b.debt) ? b.debt : '', from: okId(b.from) ? b.from : '', edited: !!b.edited } : null);
  list('envelopes', e => okId(e.id) ? { id: e.id, name: text(e.name, 40) || 'Spending', icon: text(e.icon, 8), amount: cents(e.amount), pct: e.pct == null ? null : Math.max(0, Math.min(100, Number(e.pct) || 0)), roll: !!e.roll, gone: !!e.gone } : null);
  list('spends', s => okId(s.id) && isDate(s.date) ? { id: s.id, env: okId(s.env) ? s.env : '', amount: cents(s.amount, true), date: s.date, note: text(s.note, 120), ...(okId(s.move) ? { move: s.move } : {}) } : null);
  list('goals', g => okId(g.id) ? { id: g.id, name: text(g.name, 60) || 'Savings', icon: text(g.icon, 8), target: cents(g.target), start: cents(g.start), per: cents(g.per), by: date(g.by) } : null);
  list('glog', l => okId(l.id) && okId(l.goal) && isDate(l.date) ? { id: l.id, goal: l.goal, date: l.date, amount: cents(l.amount, true) } : null);
  list('debts', d => okId(d.id) ? { id: d.id, name: text(d.name, 60) || 'Debt', start: cents(d.start), rate: Math.max(0, Math.min(100, Number(d.rate) || 0)) } : null);
  list('dlog', l => okId(l.id) && okId(l.debt) && isDate(l.date) ? { id: l.id, debt: l.debt, date: l.date, ...(l.amount != null ? { amount: cents(l.amount) } : {}), ...(l.interest != null ? { interest: cents(l.interest) } : {}), ...(l.adj != null ? { adj: cents(l.adj, true) } : {}), ...(okId(l.bill) ? { bill: l.bill } : {}) } : null);
  return st;
}
function sum(a, f) { return a.reduce((t, x) => t + f(x), 0); }

/** Made-up numbers for "See an example". */
export function sample(today) {
  const st = blank(today); let n = 0; const id = () => 'ex' + (++n);
  const fri = addDays(today, -((dowOf(today) - 5 + 7) % 7)), due = k => addDays(today, k);
  st.paychecks = [{ id: id(), name: 'Dad', amount: 145000, freq: 'biweekly', next: fri, dow: 5, days: [15, 31], day: 1 }, { id: id(), name: 'Mom', amount: 98000, freq: 'biweekly', next: addDays(fri, 7), dow: 5, days: [15, 31], day: 1 }];
  const bill = (name, amount, d, o = {}) => ({ id: id(), name, amount, due: due(d), payOn: '', grace: 0, every: 'm1', day: Number(due(d).slice(8)), varies: false, autopay: false, note: '', paid: false, paidOn: '', debt: '', from: '', edited: false, ...o });
  const env = (icon, name, amount, roll, pct = null) => ({ id: id(), name, icon, amount, pct, roll, gone: false });
  st.envelopes = [env('🙏', 'Giving', 0, false, 10), env('🛒', 'Groceries', 16000, true), env('⛽', 'Gas', 5000, false), env('🍔', 'Eating out', 4000, false)];
  st.goals = [{ id: id(), name: 'Emergency fund', icon: '🛟', target: 100000, start: 42000, per: 4000, by: '' }, { id: id(), name: 'Christmas', icon: '🎄', target: 60000, start: 7500, per: 2500, by: '' }];
  st.debts = [{ id: id(), name: 'Store card', start: 64000, rate: 26.9 }, { id: id(), name: 'Car loan', start: 742000, rate: 6.4 }];
  st.bills = [bill('Electric', 14218, 1, { varies: true, grace: 5 }), bill('Internet', 6500, 3, { autopay: true }), bill('Car loan', 28900, 9, { debt: st.debts[1].id, grace: 10 }), bill('Mortgage', 91500, 12, { grace: 15 }), bill('Water', null, 16, { varies: true }), bill('Store card', 3500, 5, { debt: st.debts[0].id }), bill('Phones', 12000, 20)];
  st.debtExtra = 3000;
  rollForward(st, today);
  payBill(st, st.bills[1].id, today);
  const c = current(st), day = c.start;
  st.spends = [{ id: id(), env: st.envelopes[1].id, amount: 8742, date: day, note: 'Weekly shop' }, { id: id(), env: st.envelopes[2].id, amount: 3810, date: day, note: '' }];
  return st;
}
