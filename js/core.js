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
/** An id worked out from what it's about, so two phones doing the same thing make one record, not two. */
export const tie = (id, k, date) => id.replace(/x[a-z]\d{8}$/, '').slice(0, 28) + 'x' + k + date.replaceAll('-', '');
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
   freq: weekly (dow) · biweekly (next: any one payday) · twice (days: [15, 31]) · monthly (day)
         gig (no set payday: amount is what a slow week brings; dow is the day its week starts)
   varies: the check is different every time, so amount is a low, safe guess until the real one is entered.
   What really came in is in st.income: { pay: paycheck id, on: that payday } for a check, pay + no 'on'
   for gig money, no pay at all for one-time money (a tax refund, a yard sale). */
export function payDates(p, s, e) {
  const out = [];
  for (let n = toNum(s), end = toNum(e); n < end; n++) {
    const v = fromNum(n);
    if (p.freq === 'weekly' || p.freq === 'gig') { if (dowOf(v) === p.dow) out.push(v); }
    else if (p.freq === 'biweekly') { if ((((n - toNum(p.next)) % 14) + 14) % 14 === 0) out.push(v); }
    else {
      const [y, m, d] = v.split('-').map(Number), last = lastDay(y, m);
      if ((p.freq === 'monthly' ? [p.day] : p.days).some(x => Math.min(x, last) === d)) out.push(v);
    }
  }
  return out;
}
const slotsIn = (st, s, e) => st.paychecks.flatMap(p => payDates(p, s, e).map(d => ({ pay: p.id, name: p.name, on: d, amount: p.amount, gig: p.freq === 'gig', varies: !!p.varies })));
/** Everything coming in from s up to e. `slots` is given for a past period, whose expected checks were written down at the time. */
export function incomeIn(st, s, e, slots = slotsIn(st, s, e), past = false) {
  const who = [], used = new Set(), gigs = {};
  for (const x of slots) {
    if (x.gig) { (gigs[x.pay] ||= { ...x, amount: 0 }).amount += x.amount; continue; }
    const real = st.income.find(i => i.pay === x.pay && i.on === x.on); if (real) used.add(real.id);
    who.push({ ...x, date: x.on, expected: x.amount, amount: real ? real.amount : x.amount, real: real ? real.id : '' });
  }
  const loose = st.income.filter(i => !used.has(i.id) && i.date >= s && i.date < e && (!i.on || !slots.some(x => x.pay === i.pay)));
  for (const g of Object.values(gigs)) {                       // gig money: what's come in so far, or the slow-week guess if that's more
    const got = sum(loose.filter(i => i.pay === g.pay), i => i.amount);
    if (!past && g.amount > got) who.push({ ...g, date: addDays(e, -1), expected: g.amount, got, amount: g.amount - got, real: '', rest: true });
  }
  for (const i of loose) who.push({ pay: i.pay, name: i.name, date: i.date, amount: i.amount, expected: i.amount, real: i.id, once: !i.pay, carry: !!i.carry });
  who.sort((a, b) => a.date.localeCompare(b.date));
  return { total: sum(who, w => w.amount), who };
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
  const set = st.paychecks.filter(p => p.freq !== 'gig');       // gig money never starts a plan if there's a regular payday to go by
  st = { paychecks: set.length ? set : st.paychecks.slice(0, 1) };
  // Paydays so close together that none stands alone: go by the first paycheck
  const usable = rawStarts(st.paychecks, '2024-01-01', '2024-04-01').length ? st.paychecks : st.paychecks.slice(0, 1);
  return rawStarts(usable, s, e);
}
const nextStart = (st, after) => starts(st, addDays(after, 1), addDays(after, 70))[0] || addDays(after, 14);
const startOnOrBefore = (st, day) => starts(st, addDays(day, -69), addDays(day, 1)).pop() || day;

const fillOf = (env, income) => env.track ? 0 : env.pct != null ? Math.round(income * env.pct / 100) : env.amount;
export const recIncome = (st, rec) => incomeIn(st, rec.start, rec.end, rec === current(st) ? undefined : rec.slots, rec !== current(st));
/** Giving by percent counts new money, not last paycheck's leftovers. */
const pctBase = inc => sum(inc.who.filter(w => !w.carry), w => w.amount);
function refill(st, rec) {
  rec.slots = slotsIn(st, rec.start, rec.end);
  const base = pctBase(incomeIn(st, rec.start, rec.end, rec.slots));
  rec.fills = {};
  for (const env of st.envelopes) if (!env.gone) rec.fills[env.id] = fillOf(env, base);
}
/** Opens a record for every period up to today. Past records are never recalculated. */
export function rollForward(st, today) {
  const add = (start, end) => { const r = { start, end, slots: [], fills: {}, done: {} }; refill(st, r); st.periods.push(r); };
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
/** Records money that came in (or corrects it), then reworks anything set by percent. */
export function putIncome(st, today, entry) {
  const old = st.income.find(i => i.id === entry.id || (entry.on && i.pay === entry.pay && i.on === entry.on));
  if (old) Object.assign(old, entry, { id: old.id }); else st.income.push({ id: entry.on ? tie(entry.pay, 'i', entry.on) : newId(), pay: '', on: '', name: '', ...entry });
  repct(st, today);
}
export function dropIncome(st, today, id) { st.income = st.income.filter(i => i.id !== id); repct(st, today); }
function repct(st, today) {
  const cur = rollForward(st, today); refill(st, cur);
  for (const rec of st.periods.slice(-4, -1)) {                 // a check entered a little late still counts in its own paycheck
    const base = pctBase(recIncome(st, rec));
    for (const e of st.envelopes) if (e.pct != null && !e.gone && rec.fills[e.id] != null) rec.fills[e.id] = fillOf(e, base);
  }
}
/** What a finished paycheck didn't use. Money still sitting in a carry-over amount isn't counted as unused. */
export function summary(st, rec) {
  const inside = v => v >= rec.start && v < rec.end, inc = recIncome(st, rec);
  const bills = sum(st.bills.filter(b => b.paid && inside(b.paidOn)), b => b.amount || 0), spends = st.spends.filter(x => !x.move && inside(x.date));
  const kept = sum(st.envelopes.filter(e => e.roll && !e.gone), e => (rec.fills[e.id] || 0) - sum(spends.filter(x => x.env === e.id), x => x.amount));
  const spent = sum(spends, x => x.amount), saving = sum(st.glog.filter(l => l.src !== 'other' && inside(l.date)), l => l.amount), debt = sum(st.dlog.filter(l => !l.bill && inside(l.date)), l => l.amount || 0);
  return { income: inc.total, who: inc.who, bills, spent, saving, debt, kept, unused: inc.total - bills - spent - saving - debt - kept };
}
/** Leftover money from the last paycheck that hasn't been dealt with yet. */
export function leftover(st) {
  if (st.periods.length < 2) return 0;
  const cur = current(st); if (cur.done.carry) return 0;
  return Math.max(0, summary(st, st.periods.at(-2)).unused);
}
export function settleLeftover(st, today, use) {
  const cur = current(st), amount = leftover(st); cur.done.carry = 'yes';
  if (use && amount) putIncome(st, today, { id: tie('carry', 'c', cur.start), name: 'Left from last paycheck', amount, date: cur.start, carry: true });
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
    st.dlog.push({ id: tie(b.id, 'p', b.due), debt: debt.id, date: today, amount: b.amount, interest: Math.round(Math.max(0, bal) * rate), bill: b.id });
  }
  if (b.every) addNext(st, b, nextDue(b.due, b.every, b.day));
  return b;
}
function addNext(st, b, due) {
  const next = tie(b.id, 'n', due), debt = b.debt && st.debts.find(d => d.id === b.debt);
  if (!st.bills.some(x => x.from === b.id || x.id === next || (x.name === b.name && x.due === due)) && !(debt && balance(st, debt) <= 0))
    st.bills.push({ ...b, id: next, due, payOn: '', paid: false, paidOn: '', amount: b.varies ? null : b.amount, from: b.id, edited: false });
}
export const newerBill = (st, b) => st.bills.find(x => x.name.toLowerCase() === b.name.toLowerCase() && x.due > b.due);
/** Repeat turned on after a bill was paid: adds the first one due from today on. */
export function repeatPaid(st, id, every, varies, today) {
  const b = st.bills.find(x => x.id === id); if (!b || !b.paid || newerBill(st, b)) return;
  b.every = every; b.varies = varies; b.edited = true; if (!every) return;
  let due = nextDue(b.due, every, b.day); while (due < today) due = nextDue(due, every, b.day);
  addNext(st, b, due);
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
  const id = tie(key, 's', c.start);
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
  const inc = incomeIn(st, per.start, per.end), income = inc.total;
  const inside = v => v >= per.start && v < per.end;
  const pool = st.bills.concat(estimates(st, per.end));   // a weekly bill can fall twice in one period
  const bills = pool.filter(b => b.paid ? isCur && inside(b.paidOn) : inside(planDate(b)) || (isCur && planDate(b) < per.start))
    .sort((a, b) => a.paid - b.paid || planDate(a).localeCompare(planDate(b)) || a.name.localeCompare(b.name));
  const envs = st.envelopes.filter(e => !e.gone).map(e => ({ env: e, spent: isCur ? spentIn(st, e.id, per.start, per.end) : 0, fill: isCur ? cur.fills[e.id] || 0 : fillOf(e, pctBase(inc)) }));
  // An envelope removed part-way through still spent real money
  const gone = isCur ? sum(st.envelopes.filter(e => e.gone), e => spentIn(st, e.id, per.start, per.end)) : 0;
  const tracked = new Set(st.envelopes.filter(e => e.track && !e.gone).map(e => e.id));
  const loose = isCur ? sum(st.spends.filter(x => !x.env && inside(x.date)), x => x.amount) : 0;
  const watched = isCur ? sum(st.spends.filter(x => tracked.has(x.env) && !x.move && inside(x.date)), x => x.amount) : 0;
  const asides = st.goals.map(g => {
    const log = isCur && cur.done[g.id] && st.glog.find(l => l.id === cur.done[g.id]);
    return { key: g.id, goal: g, name: g.name, icon: g.icon, amount: log ? log.amount : goalAsk(st, g, k, cur), done: !!log };
  }).filter(a => a.amount > 0);
  const dl = isCur && cur.done.debt && st.dlog.find(l => l.id === cur.done.debt);
  const open = openDebts(st), t = dl ? st.debts.find(d => d.id === dl.debt) : open[0];
  const extra = dl ? { key: 'debt', name: t ? t.name : 'Debt', amount: dl.amount, done: true }
    : t && st.debtExtra > 0 ? { key: 'debt', name: t.name, amount: Math.min(st.debtExtra, t.bal), done: false } : null;
  const totals = { bills: sum(bills, b => b.amount || 0), spending: sum(envs, e => e.fill) + gone + loose + watched, savings: sum(asides, a => a.amount), debt: extra ? extra.amount : 0 };
  return { ...per, k, isCur, income, who: inc.who, bills, envs, loose, asides, extra, totals,
    unknown: bills.filter(b => b.amount == null).length, unpaid: sum(bills.filter(b => !b.paid), b => b.amount || 0),
    left: income - totals.bills - totals.spending - totals.savings - totals.debt };
}

/* ---------- Reports ---------- */
export function report(st, from, to, today) {
  const inside = v => v >= from && v < to, spends = st.spends.filter(x => !x.move && inside(x.date)), first = st.periods[0]?.start || to;
  const income = [];
  for (const rec of st.periods) for (const w of recIncome(st, rec).who) if (inside(w.date) && !w.carry && !w.rest && (w.real || w.date <= today)) income.push(w);
  const cats = st.envelopes.map(e => ({ id: e.id, name: e.name, icon: e.icon, gone: e.gone, amount: sum(spends.filter(x => x.env === e.id), x => x.amount), n: spends.filter(x => x.env === e.id).length }));
  const other = spends.filter(x => !st.envelopes.some(e => e.id === x.env)); if (other.length) cats.push({ id: '', name: 'Other', icon: '', amount: sum(other, x => x.amount), n: other.length });
  const bills = st.bills.filter(b => b.paid && inside(b.paidOn)).sort((a, b) => a.paidOn.localeCompare(b.paidOn));
  const t = { income: sum(income, w => w.amount), billed: sum(bills, b => b.amount || 0), spent: sum(spends, x => x.amount), saved: sum(st.glog.filter(l => inside(l.date)), l => l.amount), debt: sum(st.dlog.filter(l => !l.bill && inside(l.date)), l => l.amount || 0) };
  return { from, to, first, ins: income.sort((a, b) => a.date.localeCompare(b.date)), cats: cats.filter(c => c.amount).sort((a, b) => b.amount - a.amount), bills, spends: spends.sort((a, b) => a.date.localeCompare(b.date)), ...t, net: t.income - t.billed - t.spent - t.saved - t.debt };
}
/** Whether there's anything of the person's in it. An empty budget is never allowed to replace one that isn't. */
export const hasAny = st => ['paychecks', 'bills', 'envelopes', 'goals', 'debts', 'spends', 'income'].some(k => st[k].length);
export const monthStart = (v, n = 0) => { const [y, m] = v.split('-').map(Number), k = y * 12 + m - 1 + n; return `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}-01`; };
/** The same numbers as a file a spreadsheet can open. */
export function csv(rep) {
  const cell = v => { let t = String(v ?? ''); if (/^[=+\-@\t]/.test(t) && !/^-?\d+\.\d\d$/.test(t)) t = "'" + t; return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; }, d = c => (c / 100).toFixed(2);
  const rows = [['Date', 'Kind', 'What', 'Category', 'Amount'], ...rep.ins.map(w => [w.date, 'Income', w.name, '', d(w.amount)]), ...rep.bills.map(b => [b.paidOn, 'Bill', b.name, '', d(-(b.amount || 0))]), ...rep.spends.map(x => [x.date, 'Spending', x.note, x.cat || '', d(-x.amount)])];
  return '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/* ---------- Two phones, one budget ----------
   base is what both had at the last sync. A change made on one side wins over no change on the other. */
const plain = v => v && typeof v === 'object' && !Array.isArray(v), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function mergeAny(b, m, t) {
  if (same(m, t) || same(b, t)) return m;
  if (same(b, m)) return t;
  if (!plain(m) || !plain(t)) return m;
  const out = {};
  for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) { const v = mergeAny(b?.[k], m[k], t[k]); if (v !== undefined) out[k] = v; }
  return out;
}
export function merge(base, mine, theirs, today) {
  const out = { ...mine };
  for (const k of Object.keys(blank(today))) {
    if (!Array.isArray(mine[k])) { out[k] = mergeAny(base[k], mine[k], theirs[k]); continue; }
    const key = x => x.id || x.start, map = l => new Map((l || []).map(x => [key(x), x])), b = map(base[k]), m = map(mine[k]), t = map(theirs[k]);
    out[k] = [...new Set([...t.keys(), ...m.keys()])].map(id => {
      const B = b.get(id), M = m.get(id), T = t.get(id);
      if (M && T) return mergeAny(B, M, T);
      const only = M || T; return B && same(B, only) ? null : only;      // deleted on one side, unless the other changed it since
    }).filter(Boolean);
  }
  out.periods.sort((a, b) => a.start.localeCompare(b.start)).forEach((p, i, l) => { if (l[i + 1]) p.end = l[i + 1].start; });
  return clean(JSON.parse(JSON.stringify(out)), today);
}

/** Two copies of the same budget with no record of what they last agreed on: keep everything from both.
    Gives back null if they don't look like the same budget. */
export function unite(shared, mine, today) {
  const ids = st => Object.values(st).filter(Array.isArray).flat().map(x => x.id).filter(Boolean), a = new Set(ids(shared)), b = ids(mine);
  if (b.filter(x => a.has(x)).length < Math.min(a.size, b.length) / 3) return null;
  const twin = x => shared.bills.some(y => y.id !== x.id && y.due === x.due && y.name.toLowerCase() === x.name.toLowerCase());
  return merge(blank(today), shared, { ...mine, bills: mine.bills.filter(x => a.has(x.id) || !twin(x)) }, today);
}

/* ---------- Bringing bills and pay in from Lamplight ----------
   Lamplight's "Copy to Budget" button makes 'LAMPLIGHT1.' plus base64 of { bills, pay } in its own shape
   (amounts in dollars). Doing it again only adds what isn't here yet. */
export function readLamplight(code) {
  const x = /LAMPLIGHT1\.([A-Za-z0-9+/=_-]+)/.exec(String(code).replace(/\s+/g, '')); if (!x) throw new Error('not-ours');
  try { const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(x[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); if (!Array.isArray(d.bills)) throw 0; return d; }
  catch { throw new Error('damaged'); }
}
export function fromLamplight(old, data, today) {
  const st = JSON.parse(JSON.stringify(old)), count = { pay: 0, due: 0, paid: 0, weeks: 0 }, c = v => Math.round(Number(v) * 100), low = v => String(v || '').trim().toLowerCase();
  const list = data.bills.filter(b => b && b.name && isDate(b.due)), known = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  for (const b of list) {
    const id = 'lm' + String(b.id || b.name + b.due).replace(/[^a-z0-9]/gi, '').slice(0, 24);
    if (st.bills.some(x => x.id === id || (low(x.name) === low(b.name) && x.due === b.due))) continue;
    const mates = list.filter(x => low(x.name) === low(b.name)), every = /^[wm][1-9]\d?$/.test(b.every) ? b.every : b.repeats ? 'm1' : '', d = Number(b.due.slice(8));
    const varies = mates.some(x => !known(x.amount)) || new Set(mates.map(x => Number(x.amount))).size > 1;
    // Due on a short month's last day: the other months show which day it's really due
    const day = addDays(b.due, 1).slice(8) === '01' ? Math.max(d, ...mates.map(x => Number(x.due.slice(8)))) : d;
    st.bills.push({ id, name: b.name, amount: known(b.amount) ? c(b.amount) : null, due: b.due, payOn: !b.paid && isDate(b.payOn) && b.payOn !== b.due ? b.payOn : '', grace: Number(b.grace) || 0, every, day, varies: !!every && varies, autopay: !!b.autopay, note: '',
      paid: !!b.paid, paidOn: b.paid ? (isDate(b.paidOn) ? b.paidOn : b.due) : '', debt: '', from: '', edited: true });
    count[b.paid ? 'paid' : 'due']++;
  }
  const pay = data.pay || {}, days = Array.isArray(pay.paydays) ? pay.paydays : [];
  days.forEach((p, i) => {
    const freq = p.freq || 'weekly'; if (st.paychecks.some(x => low(x.name) === low(p.name)) || (freq === 'biweekly' && !isDate(p.next))) return;
    st.paychecks.push({ id: 'lp' + (i + 1) + low(p.name).replace(/[^a-z0-9]/g, '').slice(0, 12), name: p.name || 'Paycheck', amount: c(p.amount || 0) || 0, varies: false, freq, dow: Number(p.dow ?? 5), next: p.next || '', days: p.days || [15, 31], day: p.day || 1 }); count.pay++;
  });
  // A week with its own total: when only one check lands in it, that's what the check came to
  for (const [s, total] of Object.entries(pay.overrides || {})) {
    if (!isDate(s) || !known(total) || addDays(s, 7) <= today) continue;
    const hits = st.paychecks.flatMap(p => p.freq === 'gig' ? [] : payDates(p, s, addDays(s, 7)).map(on => ({ p, on })));
    if (hits.length !== 1) { count.weeks++; continue; }
    const { p, on } = hits[0]; if (!st.income.some(i => i.pay === p.id && i.on === on)) st.income.push({ id: tie(p.id, 'i', on), pay: p.id, on, name: p.name, amount: c(total), date: on });
  }
  const out = clean(st, today); replan(out, today); return { st: out, count };
}

/* ---------- Saved data ---------- */
export const blank = today => ({ app: 'lamplight-budget', v: VERSION, created: today, lastBackup: '', method: 'small', debtExtra: 0,
  paychecks: [], income: [], periods: [], bills: [], envelopes: [], spends: [], goals: [], glog: [], debts: [], dlog: [] });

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
    if (!okId(p.id) || !['weekly', 'biweekly', 'twice', 'monthly', 'gig'].includes(p.freq) || (p.freq === 'biweekly' && !isDate(p.next))) return null;
    const days = Array.isArray(p.days) ? p.days.slice(0, 2).map(x => int(x, 1, 31, 1)) : [];
    return { id: p.id, name: text(p.name, 40) || 'Paycheck', amount: cents(p.amount), varies: !!p.varies, freq: p.freq, dow: int(p.dow, 0, 6, 5), next: date(p.next), days: days.length === 2 ? days : [15, 31], day: int(p.day, 1, 31, 1) };
  });
  list('income', i => okId(i.id) && isDate(i.date) ? { id: i.id, pay: okId(i.pay) ? i.pay : '', on: date(i.on), name: text(i.name, 60) || 'Money in', amount: cents(i.amount), date: i.date, ...(i.carry ? { carry: true } : {}) } : null);
  const map = (o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => okId(k)).map(([k, v]) => [k, f(v)]).filter(([, v]) => v !== null));
  list('periods', p => isDate(p.start) && isDate(p.end) && p.start < p.end ? { start: p.start, end: p.end, slots: (Array.isArray(p.slots) ? p.slots : []).filter(x => x && okId(x.pay) && isDate(x.on)).slice(0, 80).map(x => ({ pay: x.pay, name: text(x.name, 40), on: x.on, amount: cents(x.amount), gig: !!x.gig, varies: !!x.varies })), fills: map(p.fills, v => cents(v)), done: map(p.done, v => okId(v) ? v : null) } : null);
  st.periods.sort((a, b) => a.start.localeCompare(b.start));
  list('bills', b => okId(b.id) && isDate(b.due) ? { id: b.id, name: text(b.name, 80) || 'Bill', amount: b.amount == null ? null : cents(b.amount), due: b.due, payOn: date(b.payOn), grace: int(b.grace, 0, 60, 0),
    every: /^[wm][1-9]\d?$/.test(b.every) ? b.every : '', day: int(b.day, 1, 31, Number(b.due.slice(8))), varies: !!b.varies, autopay: !!b.autopay, note: text(b.note, 200),
    paid: !!b.paid && isDate(b.paidOn), paidOn: b.paid ? date(b.paidOn) : '', debt: okId(b.debt) ? b.debt : '', from: okId(b.from) ? b.from : '', edited: !!b.edited } : null);
  list('envelopes', e => okId(e.id) ? { id: e.id, name: text(e.name, 40) || 'Spending', icon: text(e.icon, 8), amount: cents(e.amount), pct: e.pct == null ? null : Math.max(0, Math.min(100, Number(e.pct) || 0)), roll: !!e.roll, track: !!e.track, gone: !!e.gone } : null);
  list('spends', s => okId(s.id) && isDate(s.date) ? { id: s.id, env: okId(s.env) ? s.env : '', amount: cents(s.amount, true), date: s.date, note: text(s.note, 120), ...(okId(s.move) ? { move: s.move } : {}) } : null);
  list('goals', g => okId(g.id) ? { id: g.id, name: text(g.name, 60) || 'Savings', icon: text(g.icon, 8), target: cents(g.target), start: cents(g.start), per: cents(g.per), by: date(g.by) } : null);
  list('glog', l => okId(l.id) && okId(l.goal) && isDate(l.date) ? { id: l.id, goal: l.goal, date: l.date, amount: cents(l.amount, true), ...(l.src === 'other' ? { src: 'other' } : {}) } : null);
  list('debts', d => okId(d.id) ? { id: d.id, name: text(d.name, 60) || 'Debt', start: cents(d.start), rate: Math.max(0, Math.min(100, Number(d.rate) || 0)) } : null);
  list('dlog', l => okId(l.id) && okId(l.debt) && isDate(l.date) ? { id: l.id, debt: l.debt, date: l.date, ...(l.amount != null ? { amount: cents(l.amount) } : {}), ...(l.interest != null ? { interest: cents(l.interest) } : {}), ...(l.adj != null ? { adj: cents(l.adj, true) } : {}), ...(okId(l.bill) ? { bill: l.bill } : {}) } : null);
  return st;
}
function sum(a, f) { return a.reduce((t, x) => t + f(x), 0); }

/** Made-up numbers for "See an example". */
export function sample(today) {
  const st = blank(today); let n = 0; const id = () => 'ex' + (++n);
  const fri = addDays(today, -((dowOf(today) - 5 + 7) % 7)), due = k => addDays(today, k);
  st.paychecks = [{ id: id(), name: 'Dad', amount: 145000, varies: false, freq: 'biweekly', next: fri, dow: 5, days: [15, 31], day: 1 }, { id: id(), name: 'Mom', amount: 98000, varies: true, freq: 'biweekly', next: addDays(fri, 7), dow: 5, days: [15, 31], day: 1 }];
  const bill = (name, amount, d, o = {}) => ({ id: id(), name, amount, due: due(d), payOn: '', grace: 0, every: 'm1', day: Number(due(d).slice(8)), varies: false, autopay: false, note: '', paid: false, paidOn: '', debt: '', from: '', edited: false, ...o });
  const env = (icon, name, amount, roll, pct = null) => ({ id: id(), name, icon, amount, pct, roll, track: false, gone: false });
  st.envelopes = [env('🙏', 'Giving', 0, false, 10), env('🛒', 'Groceries', 16000, true), env('⛽', 'Gas', 5000, false), env('🍔', 'Eating out', 4000, false), env('🎬', 'Fun', 3000, false)];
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
