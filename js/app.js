// Lamplight Budget: the screens. All the money math is in core.js.
import * as C from './core.js';
const APP_VERSION = '1.0';
const KEY = 'lb_budget_v1', KEY_UNDO = 'lb_before_restore', KEY_BAD = 'lb_unreadable', KEY_STEPS = 'lb_steps_hidden';
const $ = s => document.querySelector(s), m = C.money;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const md = v => `${MON[+v.slice(5, 7) - 1]} ${+v.slice(8)}`, day = v => `${DOW[C.dowOf(v)]}, ${md(v)}`;
const monthOf = v => `${MON[+v.slice(5, 7) - 1]} ${v.slice(0, 4)}`;
const near = v => ({ '-1': 'yesterday', 0: 'today', 1: 'tomorrow' })[C.daysBetween(today, v)] || day(v);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const TICK = '<i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>';

/* ===== Saved data ===== */
let today = C.localToday(), st, tab = 'plan', at = 0, billView = 'due', example = false, blocked = '', paidShown = 40;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(k); } catch { /* nothing to remove */ } } };
function load() {
  const raw = store.get(KEY); blocked = '';
  if (!raw) { st = C.blank(today); return; }
  try { st = C.clean(JSON.parse(raw), today); }
  catch (e) {
    st = C.blank(today);
    if (e.message === 'newer') blocked = 'This budget was saved by a newer version of the app. Close the app, get online, and open it again to update.';
    else store.set(KEY_BAD, raw);       // keep the unreadable copy instead of losing it
  }
  if (st.paychecks.length || st.periods.length) C.rollForward(st, today);
}
function save() {
  if (example || blocked) return;
  if (!store.set(KEY, JSON.stringify(st))) toast('Not saved: this phone’s storage is full or turned off for this site.');
}
const started = () => st.paychecks.length || st.bills.length || st.envelopes.length || st.goals.length || st.debts.length || st.spends.length;
function done(msg) { save(); closeSheet(); render(); if (msg) toast(msg); }

/* ===== Small pieces ===== */
let toastT; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 4200); }
const meter = (part, whole, cls = '') => `<div class="meter ${cls}"><i style="width:${whole > 0 ? Math.max(0, Math.min(100, part / whole * 100)).toFixed(1) : 0}%"></i></div>`;
const btn = (act, label, cls = '', id = '') => `<button type="button" class="btn ${cls}" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
const heading = (t, right = '') => `<h3><span>${t}</span>${right ? `<span class="num">${right}</span>` : ''}</h3>`;
const EVERY = [['', 'Once'], ['w1', 'Weekly'], ['w2', 'Every 2 weeks'], ['m1', 'Monthly'], ['m3', 'Every 3 months'], ['m12', 'Yearly']];
const everyLabel = e => (EVERY.find(x => x[0] === e) || [0, `Every ${e.slice(1)} ${e[0] === 'w' ? 'weeks' : 'months'}`])[1];

function billRow(b) {
  const state = C.billState(b, today), notes = [];
  if (b.paid) notes.push('Paid ' + near(b.paidOn));
  else {
    if (state === 'late') notes.push(`<span class="bad">Late: was due ${md(C.graceEnd(b))}</span>`);
    else if (today > b.due) notes.push(`<span class="bad">Due ${md(b.due)}, late after ${md(C.graceEnd(b))}</span>`);
    else notes.push('Due ' + near(b.due));
    if (b.payOn) notes.push(b.payOn > C.graceEnd(b) ? `<span class="bad">moved to ${md(b.payOn)}, after it’s late</span>` : `paying from the ${md(b.payOn)} check`);
    if (b.autopay) notes.push('autopay'); if (b.est) notes.push('expected');
  }
  const amt = b.amount == null ? 'Amount?' : m(b.amount);
  const open = `<button class="open" data-act="bill" data-id="${esc(b.est ? b.src : b.id)}"><span><b>${esc(b.name)}</b><small>${notes.join(' · ')}</small></span><span class="num">${amt}</span></button>`;
  return `<div class="row tick${b.paid ? ' paid' : ''}${b.est ? ' est' : ''}"><button class="box" data-act="tickbill" data-id="${esc(b.id)}" aria-pressed="${b.paid}" aria-label="${esc(b.name)} paid" ${b.est ? 'disabled' : ''}>${TICK}</button>${open}</div>`;
}
function envRow(env, fill) {
  const left = C.envelopeLeft(st, env), c = C.current(st), whole = Math.max(fill, left + C.spentIn(st, env.id, c.start, '9999-12-31'));
  return `<button class="env" data-act="env" data-id="${env.id}"><span class="l"><b>${esc(env.icon)} ${esc(env.name)}</b><span class="num ${left < 0 ? 'bad' : ''}">${left < 0 ? m(-left) + ' over' : m(left) + ' left'}</span></span>${meter(left < 0 ? 1 : left, left < 0 ? 1 : whole, left < 0 ? 'over' : '')}<small class="muted">${m(fill)} each paycheck${env.pct != null ? ` (${env.pct}%)` : ''}${env.roll ? ' · leftover carries over' : ''}</small></button>`;
}
const spendRow = s => { const e = st.envelopes.find(x => x.id === s.env); return `<button class="row" data-act="spendedit" data-id="${s.id}"><span><b>${esc(s.note || (e ? e.name : 'Other spending'))}</b><small>${near(s.date)} · ${e ? esc(e.icon + ' ' + e.name) : 'Other'}</small></span><span class="num">${m(s.amount)}</span></button>`; };

/* ===== Screens ===== */
const TITLES = { plan: 'Plan', bills: 'Bills', spending: 'Spending', goals: 'Goals' };
function render() {
  const setup = !example && !started();
  document.querySelectorAll('#tabs [data-tab]').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('#tabs').hidden = setup || !!blocked; $('#title').textContent = setup ? 'Lamplight Budget' : TITLES[tab]; $('#subtitle').textContent = setup ? '' : day(today);
  if (blocked) { $('#main').innerHTML = `<div class="card pad"><p>${blocked}</p></div>`; return; }
  if (setup) { $('#main').innerHTML = welcome(); return; }
  C.rollForward(st, today);
  $('#main').innerHTML = banner() + ({ plan: planScreen, bills: billsScreen, spending: spendingScreen, goals: goalsScreen })[tab]();
}
function welcome() {
  const bad = store.get(KEY_BAD) ? '<p class="bad">The saved budget on this phone couldn’t be read. If you have a backup file, restore it below.</p>' : '';
  return `<div class="hello"><img src="icons/icon-192.png" alt=""><h2>Know what’s left from every paycheck</h2><p class="muted">Plan your bills, spending, savings and debts one paycheck at a time. No account, no ads. Everything stays on this phone.</p>${bad}</div>
    ${btn('paynew', 'Start my budget')}${btn('example', 'See an example first', 'ghost')}${btn('restore', 'Restore a backup', 'ghost')}`;
}
function banner() {
  if (example) return `<div class="banner"><span>This is an example with made-up numbers.</span><button data-act="endexample">Start mine</button></div>`;
  if (C.daysBetween(st.lastBackup || st.created, today) >= 30) return `<div class="banner"><span>${st.lastBackup ? 'It’s been a month since your last backup.' : 'Your budget is only on this phone. Save a backup file.'}</span><button data-act="backup">Back up</button></div>`;
  return '';
}
function steps() {
  if (example || store.get(KEY_STEPS)) return '';
  const s = [['paynew', st.paychecks.length, 'Add your paychecks', 'Each person’s check, and when it comes'], ['billnew', st.bills.length, 'Add your bills', 'Start with the ones due next'], ['envnew', st.envelopes.length, 'Set aside spending money', 'Groceries, gas, giving'], ['goalsgo', st.goals.length + st.debts.length, 'Add a savings goal or a debt', 'If you have one']];
  if (s.every(x => x[1])) return '';
  return `${heading('Set up your budget')}<div class="card">${s.map(([a, ok, t, d], i) => `<button class="step${ok ? ' ok' : ''}" data-act="${a}"><i>${ok ? '✓' : i + 1}</i><span><b>${t}</b><small>${ok ? 'Added. Tap to add another' : d}</small></span></button>`).join('')}</div>${btn('hidesteps', 'Hide this list', 'ghost')}`;
}
const PARTS = [['bills', 'Bills'], ['spending', 'Spending'], ['savings', 'Savings'], ['debt', 'Extra on debt']];
function periodNav(per, k, last) {
  const name = !st.paychecks.length ? (k ? 'Later' : 'This month') : k < 0 ? 'Past paycheck' : ['This paycheck', 'Next paycheck'][k] || `${k} paychecks from now`;
  return `<div class="period"><button data-act="go" data-id="-1" aria-label="Earlier" ${at <= 1 - st.periods.length ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><div aria-live="polite"><b>${name}</b><span class="muted">${md(per.start)} to ${md(C.addDays(per.end, -1))}</span></div><button data-act="go" data-id="1" aria-label="Later" ${last ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>`;
}
function planScreen() {
  if (at < 0) return pastScreen();
  const ahead = C.periodsAhead(st, at + 1), per = ahead[at], p = C.periodPlan(st, per, at, today), t = p.totals;
  const parts = PARTS.filter(([k]) => t[k] > 0), who = [...new Set(p.who.map(w => w.name))].join(' and ');
  const legend = PARTS.filter(([k]) => t[k] > 0 || k === 'bills').map(([k, l]) => `<div><i style="background:var(--c-${k})"></i><span>${l}</span><span class="num">${m(t[k])}</span></div>`).join('');
  let h = periodNav(per, at, C.daysBetween(today, per.end) > 95) + `<section class="check"><div class="lab">${p.left < 0 ? 'Short by' : 'Left after everything'}</div><div class="num big ${p.left < 0 ? 'short' : ''}">${m(Math.abs(p.left))}</div>
    <div class="bar" aria-hidden="true">${parts.map(([k]) => `<i style="flex:${t[k]};background:var(--c-${k})"></i>`).join('')}${p.left > 0 ? `<i style="flex:${p.left};background:var(--c-left)"></i>` : ''}</div>
    <div class="legend">${p.isCur ? `<button data-act="got">` : '<div>'}<i style="background:#fff"></i><span>${p.isCur ? '<u>' : ''}${who ? 'Pay from ' + esc(who) : 'Pay'}${p.isCur ? '</u>' : ''}</span><span class="num">${m(p.income)}</span>${p.isCur ? '</button>' : '</div>'}${legend}</div></section>`;
  if (p.left < 0) h += `<p class="pad small">To cover it, tap a bill to pay it from a later check, or lower a spending amount.</p>`;
  if (p.left > 0) {      // a tight check coming up: say so while there's still money to hold back
    const nx = C.periodPlan(st, C.periodsAhead(st, at + 2)[at + 1], at + 1, today);
    if (nx.left < 0) h += `<p class="pad small">The paycheck after this one is <b>${m(-nx.left)} short</b>. ${p.left >= -nx.left ? `Keep ${m(-nx.left)} of what’s left to cover it.` : 'Keep what’s left to help cover it.'}</p>`;
  }
  if (p.unknown) h += `<p class="pad small muted">${plural(p.unknown, 'bill')} with no amount yet ${p.unknown === 1 ? 'isn’t' : 'aren’t'} counted above.</p>`;
  if (at === 0) h += steps();
  h += heading('Bills', p.unpaid ? m(p.unpaid) + ' to pay' : '') + (p.bills.length ? `<div class="card">${p.bills.map(billRow).join('')}</div>` : `<div class="card pad muted">No bills from this check.</div>`) + `<div class="links">${btn('billnew', 'Add a bill', 'ghost')}</div>`;
  if (p.envs.length) h += heading('Spending money') + `<div class="card">${p.isCur ? p.envs.map(e => envRow(e.env, e.fill)).join('') : p.envs.map(e => `<div class="row"><b>${esc(e.env.icon)} ${esc(e.env.name)}</b><span class="num">${m(e.fill)}</span></div>`).join('')}${p.loose ? `<div class="row"><span><b>Other spending</b><small>Not from a set-aside amount</small></span><span class="num">${m(p.loose)}</span></div>` : ''}</div>`;
  else if (p.loose) h += heading('Spending money') + `<div class="card"><div class="row"><b>Other spending</b><span class="num">${m(p.loose)}</span></div></div>`;
  const aside = (a, name, sub) => p.isCur ? `<div class="row tick"><button class="box" data-act="aside" data-id="${a.key}" data-amt="${a.amount}" aria-pressed="${a.done}" aria-label="${esc(name)} done">${TICK}</button><button class="open" data-act="${a.key === 'debt' ? 'goalsgo' : 'goal'}" data-id="${a.key}"><span><b>${esc(name)}</b><small>${a.done ? sub[1] : sub[0]}</small></span><span class="num">${m(a.amount)}</span></button></div>` : `<div class="row"><b>${esc(name)}</b><span class="num">${m(a.amount)}</span></div>`;
  if (p.asides.length || p.extra) h += heading('Set aside') + `<div class="card">${p.asides.map(a => aside(a, `${a.icon} ${a.name}`, ['Tick when you’ve moved it to savings', 'Saved'])).join('')}${p.extra ? aside(p.extra, `Extra on ${p.extra.name}`, ['Tick when you’ve paid it', 'Paid']) : ''}</div>`;
  return h;
}
function pastScreen() {
  const r = st.periods.at(at - 1), inside = v => v >= r.start && v < r.end;
  const bills = st.bills.filter(b => b.paid && inside(b.paidOn)), spends = st.spends.filter(s => !s.move && inside(s.date)), got = C.incomeOf(r);
  const b = sum(bills, x => x.amount || 0), s = sum(spends, x => x.amount), g = sum(st.glog.filter(l => inside(l.date)), l => l.amount), d = sum(st.dlog.filter(l => !l.bill && inside(l.date)), l => l.amount || 0);
  const line = (l, v) => `<div class="row"><b>${l}</b><span class="num">${m(v)}</span></div>`, by = {};
  spends.forEach(x => { by[x.env] = (by[x.env] || 0) + x.amount; });
  return periodNav(r, at, false) + `<div class="card">${line('Pay', got)}${line('Bills paid', b)}${line('Spent', s)}${g ? line('Saved', g) : ''}${d ? line('Extra on debt', d) : ''}<div class="row"><b>Not used</b><span class="num ${got - b - s - g - d < 0 ? 'bad' : 'good'}">${m(got - b - s - g - d)}</span></div></div>`
    + (Object.keys(by).length ? heading('Where it went') + `<div class="card">${Object.entries(by).sort((x, y) => y[1] - x[1]).map(([id, v]) => { const e = st.envelopes.find(x => x.id === id); return line(e ? esc(e.icon + ' ' + e.name) : 'Other', v); }).join('')}</div>` : '')
    + (bills.length ? heading('Bills paid') + `<div class="card">${bills.map(billRow).join('')}</div>` : '');
}
function billsScreen() {
  const seg = `<div class="seg">${[['due', 'To pay'], ['ahead', '3 months'], ['paid', 'Paid']].map(([k, l]) => `<button data-act="billview" data-id="${k}" aria-pressed="${billView === k}">${l}</button>`).join('')}</div>`;
  let h = '';
  if (billView === 'due') {
    const list = st.bills.filter(b => !b.paid).sort((a, b) => a.due.localeCompare(b.due));
    const late = list.filter(b => C.billState(b, today) === 'late'), rest = list.filter(b => !late.includes(b));
    if (late.length) h += `<div class="group">Late</div><div class="card">${late.map(billRow).join('')}</div>`;
    if (rest.length) h += `<div class="group">Coming up</div><div class="card">${rest.map(billRow).join('')}</div>`;
    if (!list.length) h = '<div class="card pad"><p>No bills to pay. Add one and it shows up under the paycheck that covers it.</p></div>';
    h += btn('billnew', 'Add a bill');
  } else if (billView === 'ahead') {
    let n = 1; while (n < 30 && C.daysBetween(today, C.periodsAhead(st, n).at(-1).end) < 92) n++;
    h = C.periodsAhead(st, n).map((per, k) => { const p = C.periodPlan(st, per, k, today); return `<button class="row card" style="margin-bottom:.7rem" data-act="period" data-id="${k}"><span><b>${md(per.start)} to ${md(C.addDays(per.end, -1))}</b><small>${m(p.income)} in · ${m(p.totals.bills)} in bills${p.unknown ? ` + ${p.unknown} unknown` : ''}</small><small>${esc(p.bills.map(b => b.name).join(', ')) || 'No bills'}</small></span><span class="num ${p.left < 0 ? 'bad' : ''}">${p.left < 0 ? m(-p.left) + ' short' : m(p.left) + ' left'}</span></button>`; }).join('');
  } else {
    const all = st.bills.filter(b => b.paid).sort((a, b) => b.paidOn.localeCompare(a.paidOn)), groups = {};
    all.slice(0, paidShown).forEach(b => (groups[b.paidOn.slice(0, 7)] ||= []).push(b));
    h = Object.entries(groups).map(([k, l]) => heading(monthOf(k + '-01'), m(sum(all.filter(b => b.paidOn.startsWith(k)), b => b.amount || 0))) + `<div class="card">${l.map(billRow).join('')}</div>`).join('') || '<div class="card pad">Bills you tick off are kept here.</div>';
    if (all.length > paidShown) h += btn('morepaid', 'Show older', 'ghost');
  }
  return seg + h;
}
const STARTERS = [['🛒', 'Groceries'], ['⛽', 'Gas'], ['🙏', 'Giving'], ['🍔', 'Eating out'], ['🧒', 'Kids'], ['🏠', 'Household']];
function spendingScreen() {
  const envs = st.envelopes.filter(e => !e.gone), c = C.current(st), recent = st.spends.filter(s => !s.move).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 25);
  let h = envs.length ? `<div class="card">${envs.map(e => envRow(e, c.fills[e.id] || 0)).join('')}</div><div class="links">${btn('envnew', 'Add an amount', 'ghost')}${envs.length > 1 ? btn('move', 'Move money', 'ghost') : ''}</div>`
    : `<div class="card pad"><p>Set an amount aside from each paycheck for everyday things. When you buy something, tap <b>Spent</b> and you’ll see what’s left.</p><div class="chips">${STARTERS.map(([i, n]) => `<button data-act="envnew" data-name="${n}" data-icon="${i}">${i} ${n}</button>`).join('')}</div></div>${btn('envnew', 'Something else', 'ghost')}`;
  return h + heading('Recent') + (recent.length ? `<div class="card">${recent.map(spendRow).join('')}</div>` : '<div class="card pad muted">Nothing logged yet.</div>');
}
function goalsScreen() {
  let h = heading('Savings') + (st.goals.length ? `<div class="card">${st.goals.map(g => {
    const have = C.saved(st, g), p = C.goalPace(st, g, today);
    const note = p.done ? '<span class="good">Reached!</span>' : p.on ? `${m(g.per)} each paycheck, done around ${monthOf(p.on)}` : p.far ? 'More than 5 years at this pace' : 'No amount set for each paycheck';
    return `<button class="env" data-act="goal" data-id="${g.id}"><span class="l"><b>${esc(g.icon)} ${esc(g.name)}</b><span class="num">${m(have)}</span></span>${meter(have, g.target, 's')}<small class="muted">of ${m(g.target)} · ${note}</small></button>`; }).join('')}</div>` : '<div class="card pad muted">Save toward something: an emergency fund, Christmas, a car.</div>') + btn('goalnew', 'Add a savings goal', 'ghost');
  h += heading('Debts', st.debts.length ? m(sum(st.debts, d => Math.max(0, C.balance(st, d)))) : '');
  if (!st.debts.length) return h + '<div class="card pad muted">Add a loan or card to see when it will be paid off.</div>' + btn('debtnew', 'Add a debt', 'ghost');
  h += `<div class="card">${st.debts.map(d => { const b = C.balance(st, d), bill = C.debtBill(st, d); return `<button class="env" data-act="debt" data-id="${d.id}"><span class="l"><b>${esc(d.name)}</b><span class="num ${b <= 0 ? 'good' : ''}">${b <= 0 ? 'Paid off!' : m(b)}</span></span>${meter(d.start - b, d.start, 'd')}<small class="muted">${d.rate}% interest${bill && b > 0 ? ` · ${bill.amount == null ? 'payment' : m(bill.amount)} due ${md(bill.due)}` : ''}</small></button>`; }).join('')}</div>${btn('debtnew', 'Add a debt', 'ghost')}`;
  const open = C.openDebts(st); if (!open.length) return h;
  const extra = Math.round(st.debtExtra * C.periodsPerYear(st, today) / 12), plan = C.payoff(open, extra, st.method), base = C.payoff(open, 0, st.method, false);
  const when = n => { const [y, mo] = today.split('-').map(Number), t = mo - 1 + n; return `${MON[t % 12]} ${y + Math.floor(t / 12)}`; };
  h += heading('Payoff plan') + `<div class="card pad">${plan.ok ? `<p>Debt-free around <b>${when(plan.months)}</b>, with about ${m(Math.round(plan.interest / 100) * 100)} more in interest.</p>${base.ok ? (base.months > plan.months ? `<p class="good">${plural(base.months - plan.months, 'month')} sooner and ${m(Math.round((base.interest - plan.interest) / 100) * 100)} less interest than paying only the regular payments.</p>` : '') : '<p class="muted">The regular payments alone would never finish it.</p>'}<p class="muted small">Pay first: ${esc(open[0].name)}. When one is paid off, its payment goes to the next.</p>` : '<p class="bad">At these payments the debt never gets paid off. The interest is more than the payments, or a payment is missing.</p>'}<p class="muted small">An estimate, if rates and payments stay the same and nothing new is charged.</p>${btn('debtplan', st.debtExtra ? `Change the extra (${m(st.debtExtra)} each paycheck)` : 'Pay extra each paycheck', 'ghost')}</div>`;
  return h;
}

/* ===== Sheets and form fields ===== */
let sheet = null, guard = !!history.state?.lb, back = null;
function openSheet(o) {
  if (!sheet) { const d = document.activeElement?.dataset || {}; back = d.act ? `[data-act="${d.act}"]${d.id ? `[data-id="${d.id}"]` : ''}` : ''; }
  sheet = o;
  $('#layers').innerHTML = `<div class="layer"><form class="sheet" role="dialog" aria-modal="true" aria-labelledby="sh" novalidate autocomplete="off"><header><h2 id="sh" tabindex="-1">${o.title}</h2><button type="button" data-act="close">${o.save ? 'Cancel' : 'Close'}</button></header><div class="body">${o.body}<p class="err" role="alert"></p>${o.save ? `<button class="btn">${o.save}</button>` : ''}${o.after || ''}</div></form></div>`;
  $('#app').inert = $('#tabs').inert = true; document.body.style.overflow = 'hidden';
  if (!guard) { history.pushState({ lb: 1 }, ''); guard = true; }      // the phone's Back button closes the sheet
  sync(); (o.focus && $(`.sheet [name="${o.focus}"]`) || $('#sh')).focus();
}
function closeSheet() {
  if (!sheet) return; sheet = null; $('#layers').innerHTML = ''; $('#app').inert = $('#tabs').inert = false; document.body.style.overflow = '';
  setTimeout(() => { if (!sheet && back) $(back)?.focus({ preventScroll: true }); });       // after the screen is redrawn
  if (updateReady) location.reload();
}
window.addEventListener('popstate', () => { guard = false; if (sheet) closeSheet(); else if (tab !== 'plan' || at) { tab = 'plan'; at = 0; render(); } else history.back(); });
const hint = h => h ? `<span class="hint">${h}</span>` : '';
const F = {
  amt: (n, l, v, h) => `<label class="f"><span class="lbl">${l}</span><input class="in amt" name="${n}" inputmode="decimal" placeholder="$0" maxlength="12" value="${v == null ? '' : (v / 100).toFixed(v % 100 ? 2 : 0)}">${hint(h)}</label>`,
  txt: (n, l, v, h, ph = '') => `<label class="f"><span class="lbl">${l}</span><input class="in" name="${n}" maxlength="60" value="${esc(v)}" placeholder="${esc(ph)}">${hint(h)}</label>`,
  num: (n, l, v, h) => `<label class="f"><span class="lbl">${l}</span><input class="in" name="${n}" inputmode="decimal" maxlength="6" value="${esc(v)}">${hint(h)}</label>`,
  date: (n, l, v, h, max) => `<label class="f"><span class="lbl">${l}</span><input class="in" type="date" name="${n}" value="${v}" ${max ? `max="${max}"` : ''}>${hint(h)}</label>`,
  pick: (n, l, opts, v, h, cls = '') => `<fieldset class="f"><legend>${l}</legend><div class="chips ${cls}" data-pick="${n}"><input type="hidden" name="${n}" value="${esc(v)}">${opts.map(([k, t]) => `<button type="button" data-v="${esc(k)}" aria-pressed="${String(k) === String(v)}">${t}</button>`).join('')}</div>${hint(h)}</fieldset>`,
  sw: (n, l, sub, on) => `<button type="button" class="sw" role="switch" aria-checked="${!!on}" data-sw="${n}"><span><b>${l}</b>${sub ? `<small>${sub}</small>` : ''}</span><i></i><input type="hidden" name="${n}" value="${on ? 1 : ''}"></button>`,
  when: (c, html) => `<div data-when="${c}">${html}</div>`,
};
const ICONS = ['🛒', '⛽', '🙏', '🍔', '🧒', '🏠', '👕', '💊', '🐾', '🎁', '✂️', '🎒', '🔧', '🎣', '💵', '🛟', '🎄', '🚗', '🏖️', '🎓'];
const icon = v => F.pick('icon', 'Picture', ICONS.map(i => [i, i]), v, '', 'icons');
const vals = () => Object.fromEntries(new FormData($('.sheet')));
/** Shows only the fields that go with what's picked. */
function sync() { const v = vals(); document.querySelectorAll('[data-when]').forEach(e => { const [k, x] = e.dataset.when.split('='); e.hidden = !x.split('|').includes(v[k]); }); sheet?.live?.(v); }
const need = (v, what, zero) => { const c = C.parseMoney(v); if (c === null || Number.isNaN(c) || (!zero && c === 0)) throw new Error(`Enter ${what}, like 45 or 45.50.`); return c; };
const needDate = (v, what) => { if (!C.isDate(v)) throw new Error(`Pick ${what}.`); return v; };
const needName = v => { if (!v.trim()) throw new Error('Give it a name.'); return v.trim(); };
const sureBtn = (act, label, id) => btn(act, label, 'danger', id);
/** First tap asks, second tap does it. */
function sure(el, words) { if (el.dataset.sure) return true; el.dataset.sure = 1; el.textContent = words; return false; }

/* ===== What each button does ===== */
const find = (k, id) => st[k].find(x => x.id === id);
const put = (k, old, val) => { if (old) Object.assign(old, val); else st[k].push({ id: C.newId(), ...val }); };
const acts = {
  close: closeSheet,
  go: (e, d) => { at += +d; render(); }, period: (e, k) => { tab = 'plan'; at = +k; render(); scrollTo(0, 0); },
  billview: (e, k) => { billView = k; render(); $(`[data-act=billview][data-id=${k}]`).focus(); }, morepaid: () => { paidShown += 60; render(); },
  goalsgo: () => { closeSheet(); tab = 'goals'; render(); scrollTo(0, 0); }, hidesteps: () => { store.set(KEY_STEPS, '1'); render(); },
  example: () => { example = true; st = C.sample(today); tab = 'plan'; at = 0; render(); scrollTo(0, 0); },
  endexample: () => { example = false; load(); tab = 'plan'; at = 0; render(); scrollTo(0, 0); },

  tickbill: (e, id) => {
    const b = find('bills', id); if (!b) return;
    if (b.paid) { C.unpayBill(st, id); done(`${b.name} is back to unpaid.`); return; }
    if (b.amount == null) { payAmount(b); return; }
    pay(b);
  },
  bill: (e, id) => billForm(find('bills', id)), billnew: () => billForm(),
  billdel: (e, id) => { const b = find('bills', id); if (!sure(e, b.every && !b.paid ? 'Tap again to delete it and stop repeating' : 'Tap again to delete')) return; st.bills = st.bills.filter(x => x.id !== id); done('Deleted.'); },
  billunpay: (e, id) => { C.unpayBill(st, id); done('Back to unpaid.'); },

  aside: (e, key) => { const on = e.getAttribute('aria-pressed') === 'true'; if (on) C.undoAside(st, key); else C.setAside(st, key, +e.dataset.amt, today); save(); render(); $(`[data-act=aside][data-id="${key}"]`)?.focus(); },
  got: () => {
    const c = C.current(st);
    openSheet({ title: 'Pay this time', body: F.amt('got', 'What did it really come to?', C.incomeOf(c), `Expected ${m(c.exp)}. This changes only this paycheck.`), save: 'Save', focus: 'got',
      after: c.got != null ? btn('gotreset', `Go back to ${m(c.exp)}`, 'ghost') : '', submit: v => { c.got = need(v.got, 'the amount', true); C.replan(st, today); done('Saved for this paycheck.'); } });
  },
  gotreset: () => { C.current(st).got = null; C.replan(st, today); done(); },
  paynew: () => payForm(), pay: (e, id) => payForm(find('paychecks', id)),
  paydel: (e, id) => { if (!sure(e, 'Tap again to delete')) return; st.paychecks = st.paychecks.filter(x => x.id !== id); C.replan(st, today); done('Paycheck deleted.'); },

  spend: () => { if (!started()) return; spendForm(); }, spendedit: (e, id) => spendForm(find('spends', id)),
  spenddel: (e, id) => { st.spends = st.spends.filter(x => x.id !== id); done('Deleted.'); },
  env: (e, id) => envSheet(find('envelopes', id)), envnew: e => envForm(null, e.dataset), envedit: (e, id) => envForm(find('envelopes', id)),
  envdel: (e, id) => { if (!sure(e, 'Tap again to remove. What you spent stays in your history')) return; find('envelopes', id).gone = true; C.replan(st, today); done('Removed.'); },
  move: (e, id) => {
    const o = st.envelopes.filter(x => !x.gone).map(x => [x.id, `${esc(x.icon)} ${esc(x.name)} ${m(C.envelopeLeft(st, x))}`]);
    openSheet({ title: 'Move money', body: F.pick('from', 'From', o, '') + F.pick('to', 'To', o, id || '') + F.amt('amount', 'How much?'), save: 'Move it',
      submit: v => { if (!v.from || !v.to || v.from === v.to) throw new Error('Pick two different ones.'); C.moveMoney(st, v.from, v.to, need(v.amount, 'an amount'), today); done('Moved.'); } });
  },

  goalnew: () => goalForm(), goaledit: (e, id) => goalForm(find('goals', id)), goal: (e, id) => goalSheet(find('goals', id)),
  goaldel: (e, id) => { if (!sure(e, 'Tap again to delete this goal and its history')) return; st.goals = st.goals.filter(x => x.id !== id); st.glog = st.glog.filter(l => l.goal !== id); st.periods.forEach(p => delete p.done[id]); done('Deleted.'); },
  goaladd: (e, id) => goalMoney(find('goals', id), 1), goaltake: (e, id) => goalMoney(find('goals', id), -1),

  debtnew: () => debtForm(), debtedit: (e, id) => debtForm(find('debts', id)), debt: (e, id) => debtSheet(find('debts', id)),
  debtdel: (e, id) => { if (!sure(e, 'Tap again to delete this debt and stop its payments')) return; const gone = new Set(st.dlog.filter(l => l.debt === id).map(l => l.id));
    st.debts = st.debts.filter(x => x.id !== id); st.dlog = st.dlog.filter(l => l.debt !== id); st.periods.forEach(p => { if (gone.has(p.done.debt)) delete p.done.debt; });
    st.bills = st.bills.filter(b => b.debt !== id || b.paid); st.bills.forEach(b => { if (b.debt === id) b.debt = ''; }); done('Deleted.'); },
  debtpay: (e, id) => { const d = find('debts', id), c = C.current(st);
    openSheet({ title: 'Extra payment', body: F.amt('amount', `How much extra on ${esc(d.name)}?`, null, 'For the regular payment, tick its bill instead.'), save: 'Save', focus: 'amount', submit: v => {
      const amount = Math.min(need(v.amount, 'an amount'), C.balance(st, d)), old = c.done.debt && st.dlog.find(l => l.id === c.done.debt);
      if (old && old.debt === id) old.amount += amount;
      else { const l = { id: C.newId(), debt: id, date: today, amount }; st.dlog.push(l); if (!old) c.done.debt = l.id; else st.spends.push({ id: C.newId(), env: '', amount, date: today, note: `Extra on ${d.name}` }); }
      done('Saved.'); } }); },
  debtplan: () => openSheet({ title: 'Pay extra on debt', body: F.amt('extra', 'Extra from each paycheck', st.debtExtra, 'On top of the regular payments. Leave at 0 for none.') + F.pick('method', 'Which one first?', [['small', 'Smallest balance'], ['rate', 'Highest interest']], st.method, 'Smallest balance finishes one sooner. Highest interest usually costs less overall.'), save: 'Save',
    submit: v => { st.debtExtra = C.parseMoney(v.extra) === null ? 0 : need(v.extra, 'an amount', true); st.method = v.method; done('Saved.'); } }),

  settings: () => openSheet({ title: 'Settings', body: settings() }),
  backup, restore,
  unrestore: () => { const raw = store.get(KEY_UNDO); if (!raw) return; try { st = C.clean(JSON.parse(raw), today); } catch { toast('That copy couldn’t be read.'); return; } store.del(KEY_UNDO); example = false; done('Your earlier budget is back.'); },
  erase: e => { if (!sure(e, 'Tap again to erase the whole budget from this phone')) return; [KEY, KEY_UNDO, KEY_BAD, KEY_STEPS].forEach(store.del); example = false; st = C.blank(today); tab = 'plan'; at = 0; closeSheet(); render(); toast('Erased.'); },
};
function pay(b, amount) {
  const debt = b.debt && find('debts', b.debt); C.payBill(st, b.id, today, amount);
  const next = st.bills.find(x => x.from === b.id && !x.paid);
  done(debt && C.balance(st, debt) <= 0 ? `${debt.name} is paid off!` : `${b.name} paid.${next ? ` Next one is due ${md(next.due)}.` : ''}`);
}
const payAmount = b => openSheet({ title: esc(b.name), body: F.amt('amount', 'How much was it?'), save: 'Mark paid', focus: 'amount', submit: v => pay(b, need(v.amount, 'the amount')) });

function payForm(p) {
  const f = p || { name: '', amount: null, freq: 'biweekly', dow: 5, next: '', days: [15, 31], day: 1 };
  openSheet({ title: p ? 'Edit paycheck' : 'Add a paycheck', save: 'Save', focus: p ? '' : 'name', after: p ? sureBtn('paydel', 'Delete this paycheck', p.id) : '',
    body: F.txt('name', 'Whose check, or where from?', f.name, 'If two people get paid, add each one separately.', 'Dad') + F.amt('amount', 'Usual take-home pay', f.amount, 'If it changes, use a low, safe number.')
      + F.pick('freq', 'How often?', [['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['twice', 'Twice a month'], ['monthly', 'Once a month']], f.freq)
      + F.when('freq=weekly', F.pick('dow', 'Which day?', DOW.map((d, i) => [i, d]), f.dow)) + F.when('freq=biweekly', F.date('next', 'Any one payday', f.next, 'The last one or the next one. The rest are counted from it.'))
      + F.when('freq=twice', `<div class="two">${F.num('d1', 'First day', f.days[0])}${F.num('d2', 'Second day', f.days[1])}</div><p class="muted small">Use 31 for the last day of the month.</p>`) + F.when('freq=monthly', F.num('day', 'Day of the month', f.day, 'Use 31 for the last day.')),
    submit: v => {
      const dom = x => { const n = Number(x); if (!Number.isInteger(n) || n < 1 || n > 31) throw new Error('Use a day from 1 to 31.'); return n; };
      const n = { name: needName(v.name), amount: need(v.amount, 'the take-home pay'), freq: v.freq, dow: +v.dow, next: v.freq === 'biweekly' ? needDate(v.next, 'a payday') : f.next, days: v.freq === 'twice' ? [dom(v.d1), dom(v.d2)] : f.days, day: v.freq === 'monthly' ? dom(v.day) : f.day };
      put('paychecks', p, n); C.replan(st, today); navigator.storage?.persist?.().catch(() => {}); done('Paycheck saved.');
    } });
}
function billForm(b) {
  if (b?.paid) return openSheet({ title: esc(b.name), body: `<p>${m(b.amount || 0)}, paid ${day(b.paidOn)}. It was due ${day(b.due)}.</p>${b.note ? `<p class="muted">${esc(b.note)}</p>` : ''}`, after: btn('billunpay', 'It isn’t paid', 'ghost', b.id) + sureBtn('billdel', 'Delete from history', b.id) });
  const f = b || { name: '', amount: null, due: '', payOn: '', grace: 0, every: 'm1', varies: false, autopay: false, note: '' }, odd = !EVERY.some(x => x[0] === f.every);
  const per = C.periodsAhead(st.periods.length ? st : (C.rollForward(st, today), st), 7).map(p => p.start);
  if (f.payOn && !per.includes(f.payOn)) per.unshift(f.payOn);
  openSheet({ title: b ? 'Edit bill' : 'Add a bill', save: 'Save', focus: b ? '' : 'name', after: b ? sureBtn('billdel', 'Delete this bill', b.id) : '',
    body: F.txt('name', 'What’s it for?', f.name, '', 'Electric') + F.amt('amount', 'Amount', f.amount, 'Leave empty if you don’t know yet.') + F.sw('varies', 'Changes each time', 'Asks for the amount every time', f.varies) + F.date('due', 'Due date', f.due)
      + F.pick('every', 'How often?', [...EVERY, ['other', 'Other']], odd ? 'other' : f.every) + F.when('every=other', `<div class="two">${F.num('n', 'Every', odd ? f.every.slice(1) : 2)}${F.pick('unit', 'Of these', [['w', 'Weeks'], ['m', 'Months']], odd ? f.every[0] : 'm')}</div>`)
      + F.pick('payOn', 'Pay it from which check?', [['', 'The one before it’s due'], ...per.map(d => [d, md(d)])], f.payOn, '<span id="paywarn"></span>') + F.num('grace', 'Days late it can be with no fee', f.grace, '0 if there’s no grace period.')
      + F.sw('autopay', 'Paid automatically', 'Still tick it once it comes out', f.autopay) + F.txt('note', 'Note', f.note, '', 'Account number ending, website'),
    live: v => { const g = Math.min(60, parseInt(v.grace, 10) || 0); $('#paywarn').innerHTML = v.payOn && C.isDate(v.due) && v.payOn > C.addDays(v.due, g) ? '<span class="bad">That’s after the bill is late.</span>' : ''; },
    submit: v => {
      const n = Number(v.n), g = v.grace.trim() === '' ? 0 : Number(v.grace);
      if (v.every === 'other' && !(Number.isInteger(n) && n >= 1 && n <= 52)) throw new Error('Use a number from 1 to 52 for how often.');
      if (!Number.isInteger(g) || g < 0 || g > 60) throw new Error('Days late can be 0 to 60.');
      const due = needDate(v.due, 'the due date'), val = { name: needName(v.name), amount: C.parseMoney(v.amount) === null ? null : need(v.amount, 'the amount'), due, day: b && b.due === due ? b.day : +due.slice(8), every: v.every === 'other' ? v.unit + n : v.every, payOn: v.payOn, grace: g, varies: !!v.varies, autopay: !!v.autopay, note: v.note.trim() };
      if (b) put('bills', b, { ...val, edited: true }); else put('bills', null, { ...val, paid: false, paidOn: '', debt: '', from: '', edited: false });
      done('Bill saved.');
    } });
}
function spendForm(s) {
  const envs = st.envelopes.filter(e => !e.gone || e.id === s?.env), f = s || { amount: null, env: envs.length === 1 ? envs[0].id : null, date: today, note: '' };
  openSheet({ title: s ? 'Edit spending' : 'What did you spend?', save: 'Save', focus: 'amount', after: s ? sureBtn('spenddel', 'Delete', s.id) : '',
    body: F.amt('amount', 'Amount', f.amount) + F.pick('env', 'From', [...envs.map(e => [e.id, `${esc(e.icon)} ${esc(e.name)}`]), ['-', 'Other']], f.env === '' ? '-' : f.env ?? '') + F.txt('note', 'What was it? (optional)', f.note) + F.date('date', 'When', f.date, '', today),
    submit: v => {
      const amount = need(v.amount, 'the amount'); if (!v.env) throw new Error('Pick what it came from.');
      if (needDate(v.date, 'the day') > today) throw new Error('That day hasn’t come yet.');
      put('spends', s, { amount, env: v.env === '-' ? '' : v.env, note: v.note.trim(), date: v.date });
      const e = find('envelopes', v.env), left = e && C.envelopeLeft(st, e); done(e ? (left < 0 ? `${e.name} is ${m(-left)} over.` : `${m(left)} left for ${e.name}.`) : 'Saved.');
    } });
}
function envSheet(e) {
  const c = C.current(st), left = C.envelopeLeft(st, e), list = st.spends.filter(s => s.env === e.id && (e.roll || s.date >= c.start)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  openSheet({ title: `${esc(e.icon)} ${esc(e.name)}`, body: `<p>${left < 0 ? `<span class="bad">${m(-left)} over</span>` : `<b>${m(left)}</b> left`}, ${C.daysBetween(today, c.end)} ${C.daysBetween(today, c.end) === 1 ? 'day' : 'days'} until the next paycheck.</p>${list.length ? `<div class="card">${list.map(s => s.move ? `<div class="row"><span><b>${s.amount < 0 ? 'Moved in' : 'Moved out'}</b><small>${near(s.date)}</small></span><span class="num">${m(Math.abs(s.amount))}</span></div>` : spendRow(s)).join('')}</div>` : '<p class="muted">Nothing spent from it yet.</p>'}`,
    after: btn('envedit', 'Change the amount', 'ghost', e.id) + (st.envelopes.filter(x => !x.gone).length > 1 ? btn('move', 'Move money', 'ghost', e.id) : '') });
}
function envForm(e, d = {}) {
  const f = e || { name: d.name || '', icon: d.icon || '💵', amount: null, pct: d.name === 'Giving' ? 10 : null, roll: false };
  openSheet({ title: e ? 'Edit spending money' : 'Set aside spending money', save: 'Save', focus: e ? '' : f.name ? (f.pct == null ? 'amount' : 'pct') : 'name', after: e ? sureBtn('envdel', 'Remove', e.id) : '',
    body: F.txt('name', 'What’s it for?', f.name, '', 'Groceries') + F.pick('kind', 'Each paycheck, set aside', [['amt', 'An amount'], ['pct', 'A percent of the check']], f.pct == null ? 'amt' : 'pct') + F.when('kind=amt', F.amt('amount', 'Amount', f.pct == null ? f.amount : null)) + F.when('kind=pct', F.num('pct', 'Percent', f.pct ?? 10, 'For giving, 10 is a tithe of take-home pay.')) + F.sw('roll', 'Carry leftovers over', 'Off: starts fresh each paycheck', f.roll) + icon(f.icon),
    submit: v => {
      const pct = Number(v.pct); if (v.kind === 'pct' && !(v.pct.trim() && pct > 0 && pct <= 100)) throw new Error('Use a percent from 1 to 100.');
      put('envelopes', e, { name: needName(v.name), icon: v.icon, amount: v.kind === 'amt' ? need(v.amount, 'the amount') : 0, pct: v.kind === 'pct' ? pct : null, roll: !!v.roll, gone: false }); C.replan(st, today); done('Saved.');
    } });
}
function goalSheet(g) {
  const have = C.saved(st, g), p = C.goalPace(st, g, today), log = st.glog.filter(l => l.goal === g.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  openSheet({ title: `${esc(g.icon)} ${esc(g.name)}`, body: `<p><b>${m(have)}</b> of ${m(g.target)}</p>${meter(have, g.target, 's')}<p class="muted">${p.done ? 'You reached it!' : (p.on ? `At ${m(g.per)} each paycheck, done around ${monthOf(p.on)}. ` : '') + (p.suggest ? `To have it by ${md(g.by)}, ${g.by.slice(0, 4)}, set aside ${m(p.suggest)} each paycheck.` : '')}</p>${log.length ? `<div class="card">${log.map(l => `<div class="row"><b>${near(l.date).replace(/^./, c => c.toUpperCase())}</b><span class="num">${C.money(l.amount, true)}</span></div>`).join('')}</div>` : ''}`,
    after: btn('goaladd', 'Put money in', '', g.id) + (have > 0 ? btn('goaltake', 'Take money out', 'ghost', g.id) : '') + btn('goaledit', 'Edit goal', 'ghost', g.id) });
}
function goalMoney(g, way) {
  openSheet({ title: way > 0 ? 'Put money in' : 'Take money out', save: 'Save', focus: 'amount', body: F.amt('amount', 'How much?') + (way > 0 ? F.sw('check', 'It’s from this paycheck', 'Off if it’s a gift or other money', true) : ''),
    submit: v => {
      const amount = need(v.amount, 'an amount'); if (way < 0 && amount > C.saved(st, g)) throw new Error(`There’s only ${m(C.saved(st, g))} in it.`);
      const c = C.current(st), old = c.done[g.id] && st.glog.find(l => l.id === c.done[g.id]);
      if (way > 0 && v.check) { if (old) old.amount += amount; else C.setAside(st, g.id, amount, today); } else st.glog.push({ id: C.newId(), goal: g.id, date: today, amount: amount * way });
      done(C.saved(st, g) >= g.target ? `${g.name}: you reached it!` : 'Saved.');
    } });
}
function goalForm(g) {
  const f = g || { name: '', icon: '🛟', target: null, start: null, per: null, by: '' };
  openSheet({ title: g ? 'Edit goal' : 'Add a savings goal', save: 'Save', focus: g ? '' : 'name', after: g ? sureBtn('goaldel', 'Delete this goal', g.id) : '',
    body: F.txt('name', 'What are you saving for?', f.name, '', 'Emergency fund') + F.amt('target', 'How much do you need?', f.target) + (g ? '' : F.amt('start', 'Already saved', f.start)) + F.amt('per', 'Set aside each paycheck', f.per, '<span id="pace"></span>') + F.date('by', 'Need it by (optional)', f.by) + icon(f.icon),
    live: v => { const t = C.parseMoney(v.target), s = g ? C.saved(st, g) : C.parseMoney(v.start) || 0; let h = ''; if (t > 0 && v.by > today && C.isDate(v.by) && !Number.isNaN(s)) { const x = C.goalPace({ ...st, glog: [] }, { id: g ? g.id : 'new', target: t, start: s, per: 0, by: v.by }, today).suggest; if (x) h = `${m(x)} each paycheck gets you there by ${md(v.by)}.`; } $('#pace').textContent = h; },
    submit: v => { const opt = (x, w) => C.parseMoney(x) === null ? 0 : need(x, w, true); put('goals', g, { name: needName(v.name), icon: v.icon, target: need(v.target, 'how much you need'), start: g ? g.start : opt(v.start, 'what’s saved'), per: opt(v.per, 'an amount'), by: v.by && C.isDate(v.by) ? v.by : '' }); done('Goal saved.'); } });
}
function debtSheet(d) {
  const b = C.balance(st, d), bill = C.debtBill(st, d), log = st.dlog.filter(l => l.debt === d.id).sort((a, c) => c.date.localeCompare(a.date)).slice(0, 40);
  openSheet({ title: esc(d.name), body: `<p>${b <= 0 ? '<span class="good">Paid off!</span>' : `<b>${m(b)}</b> left at ${d.rate}% interest`}</p>${meter(d.start - b, d.start, 'd')}${log.length ? `<div class="card">${log.map(l => `<div class="row"><span><b>${l.adj != null ? 'Balance corrected' : l.bill ? 'Payment' : 'Extra payment'}</b><small>${near(l.date)}${l.interest ? ` · ${m(l.interest)} of it was interest` : ''}</small></span><span class="num">${l.adj != null ? C.money(l.adj, true) : m(l.amount || 0)}</span></div>`).join('')}</div>` : '<p class="muted">Tick its bill when you pay, and the balance goes down here. Interest is estimated, so correct the balance from your statement now and then.</p>'}`,
    after: (b > 0 ? btn('debtpay', 'I paid extra', '', d.id) : '') + (bill && b > 0 ? btn('bill', 'Change the regular payment', 'ghost', bill.id) : '') + btn('debtedit', 'Correct the balance or edit', 'ghost', d.id) });
}
function debtForm(d) {
  const linked = d && C.debtBill(st, d);
  openSheet({ title: d ? 'Edit debt' : 'Add a debt', save: 'Save', focus: d ? '' : 'name', after: d ? sureBtn('debtdel', 'Delete this debt', d.id) : '',
    body: F.txt('name', 'What is it?', d?.name || '', '', 'Car loan') + F.amt('bal', 'What you owe now', d ? Math.max(0, C.balance(st, d)) : null, 'From your latest statement.') + F.num('rate', 'Interest rate, % a year', d ? d.rate : '', '0 if there’s none.') + (linked ? '' : F.amt('min', 'Regular monthly payment', null, 'Added to your bills. If it’s already there, delete the old one.') + F.date('due', 'Next payment due', '')),
    submit: v => {
      const name = needName(v.name), bal = need(v.bal, 'what you owe', !!d), rate = v.rate.trim() === '' ? 0 : Number(v.rate); if (!(rate >= 0 && rate <= 100)) throw new Error('The rate is a number like 6.4.');
      const min = linked || C.parseMoney(v.min) === null ? 0 : need(v.min, 'the payment'); if (min) needDate(v.due, 'when the next payment is due'); else if (!d) throw new Error('Enter the regular payment.');
      let id = d?.id;
      if (d) { const diff = bal - C.balance(st, d); if (diff) st.dlog.push({ id: C.newId(), debt: d.id, date: today, adj: diff }); d.name = name; d.rate = rate; }
      else { id = C.newId(); st.debts.push({ id, name, start: bal, rate }); }
      if (min) put('bills', null, { name, amount: min, due: v.due, payOn: '', grace: 0, every: 'm1', day: +v.due.slice(8), varies: false, autopay: false, note: '', paid: false, paidOn: '', debt: id, from: '', edited: false });
      done('Saved.');
    } });
}
function settings() {
  const how = p => ({ weekly: 'Every ' + DAYS[p.dow], biweekly: 'Every other ' + (p.next ? DAYS[C.dowOf(p.next)] : 'week'), twice: 'Twice a month', monthly: 'Once a month' })[p.freq];
  return `${heading('Paychecks')}${st.paychecks.length ? `<div class="card">${st.paychecks.map(p => `<button class="row" data-act="pay" data-id="${p.id}"><span><b>${esc(p.name)}</b><small>${how(p)}</small></span><span class="num">${m(p.amount)}</span></button>`).join('')}</div>` : ''}${btn('paynew', 'Add a paycheck', 'ghost')}
    ${heading('Backup')}<p class="muted small">Your budget is only on this phone. A backup file lets you get it back if the phone is lost, or move it to a new one. Keep the file private; it has your amounts in it.${st.lastBackup ? ` Last backup: ${md(st.lastBackup)}.` : ''}</p>${example ? '' : btn('backup', 'Save a backup file', 'ghost')}${btn('restore', 'Restore from a backup', 'ghost')}${store.get(KEY_UNDO) ? btn('unrestore', 'Undo the last restore', 'ghost') : ''}
    ${heading('About')}<p class="muted small">Lamplight Budget ${APP_VERSION}. No account, ads or tracking, and nothing you enter leaves this phone unless you share a backup. It doesn’t connect to your bank.</p><p class="muted small">To put it on your home screen: on iPhone, tap Share, then Add to Home Screen. On Android, open the browser menu, then Add to Home screen.</p>${sureBtn('erase', 'Erase everything', '')}`;
}
async function backup() {
  if (example) return;
  const name = `lamplight-budget-${today}.json`, text = JSON.stringify({ ...st, lastBackup: today }, null, 1);
  const file = new File([text], name, { type: 'application/json' }), touch = matchMedia('(pointer:coarse)').matches;
  let shared = false;
  if (touch && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); shared = true; } catch (e) { if (e.name === 'AbortError') return; } }
  if (!shared) { const a = document.createElement('a'), url = URL.createObjectURL(file); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
  st.lastBackup = today; done('Backup saved.');
}
function restore() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.id = 'file'; i.hidden = true; document.body.append(i);
  i.onchange = async () => {
    const f = i.files[0]; i.remove(); if (!f) return; let next;
    try { if (f.size > 2e7) throw new Error('not-ours'); next = C.clean(JSON.parse(await f.text()), today); }
    catch (e) { toast(e.message === 'newer' ? 'That backup is from a newer version. Update this app first.' : 'That isn’t a Lamplight Budget backup file.'); return; }
    const cur = !example && started();
    openSheet({ title: 'Restore this backup?', save: 'Restore', body: `<p>It has ${plural(next.paychecks.length, 'paycheck')}, ${plural(next.bills.filter(b => !b.paid).length, 'bill')} to pay, ${plural(next.spends.filter(s => !s.move).length, 'purchase')}, ${plural(next.goals.length, 'goal')} and ${plural(next.debts.length, 'debt')}.</p>${cur ? '<p><b>It replaces the budget on this phone.</b> You can undo that in Settings.</p>' : ''}`,
      submit: () => { if (cur && !store.set(KEY_UNDO, JSON.stringify(st))) throw new Error('There isn’t room to keep a copy of the current budget, so nothing was changed.'); example = false; st = next; store.del(KEY_BAD); tab = 'plan'; at = 0; done('Restored.'); } });
  };
  i.click();
}

/* ===== Taps ===== */
document.addEventListener('click', e => {
  const el = e.target.closest('button'); if (!el) return;
  if (el.dataset.tab) { tab = el.dataset.tab; at = 0; render(); scrollTo(0, 0); return; }
  if (el.dataset.v !== undefined) { const g = el.closest('[data-pick]'); g.querySelector('input').value = el.dataset.v; g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === el)); sync(); return; }
  if (el.dataset.sw) { const on = el.getAttribute('aria-checked') !== 'true'; el.setAttribute('aria-checked', on); el.querySelector('input').value = on ? 1 : ''; sync(); return; }
  if (el.dataset.act) acts[el.dataset.act](el, el.dataset.id);
});
document.addEventListener('input', () => { if (sheet) sync(); });
document.addEventListener('submit', e => { e.preventDefault(); if (!sheet?.submit) return; try { sheet.submit(vals()); } catch (x) { const p = $('.sheet .err'); if (!p) throw x; p.textContent = x.message; p.scrollIntoView({ block: 'nearest' }); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) closeSheet(); });
document.addEventListener('pointerdown', e => { if (e.target.classList?.contains('layer') && !sheet?.save) { e.preventDefault(); closeSheet(); } });

/* ===== Staying current ===== */
document.addEventListener('visibilitychange', () => { if (document.hidden || sheet) return; const t = C.localToday(); if (t !== today) { today = t; at = 0; render(); save(); } });
window.addEventListener('storage', e => { if (e.key === KEY && !example) { closeSheet(); load(); at = 0; render(); } });     // changed in another tab
let updateReady = false;
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; updateReady = true; if (!sheet && !example) location.reload(); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
load(); render();
