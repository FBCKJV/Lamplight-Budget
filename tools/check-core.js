// The money math, checked against answers worked out by hand, then thousands of random budgets.
//   node tools/check-core.js          a few seconds
//   node tools/check-core.js --deep   3,000 random budgets (about 45 s)
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
let n = 0; const check = (name, f) => { try { f(); n++; console.log('✓ ' + name); } catch (e) { console.log('✗ ' + name + '\n    ' + e.message.split('\n').slice(0, 6).join('\n    ')); process.exitCode = 1; } };
const pc = o => ({ id: C.newId(), name: 'Pay', amount: 100000, freq: 'weekly', dow: 5, next: '', days: [15, 31], day: 1, ...o });
const bill = o => ({ id: C.newId(), name: 'Bill', amount: 5000, due: '2026-01-10', payOn: '', grace: 0, every: 'm1', day: 10, varies: false, autopay: false, note: '', paid: false, paidOn: '', debt: '', from: '', edited: false, ...o });
const make = (today, o) => { const s = Object.assign(C.blank(today), o); C.rollForward(s, today); return s; };
const plan = (s, k, t) => { const a = C.periodsAhead(s, k + 1); return C.periodPlan(s, a[k], k, t); };

check('money: typed and shown', () => {
  assert.deepEqual(['12', '$1,450.5', '.99', '', '0'].map(C.parseMoney), [1200, 145050, 99, null, 0]);
  for (const t of ['abc', '1.234', '-5', '1e5']) assert(Number.isNaN(C.parseMoney(t)), t);
  assert.deepEqual([C.money(145000), C.money(14218), C.money(-500), C.money(0)], ['$1,450', '$142.18', '−$5', '$0']);
});
check('dates: weekdays, leap days, bad dates', () => {
  assert.equal(C.dowOf('2026-12-26'), 6); assert.equal(C.addDays('2028-02-28', 1), '2028-02-29');
  assert(!C.isDate('2026-02-30') && !C.isDate('2026-1-1') && C.isDate('2026-02-28'));
});
check('paydays: twice a month and monthly use the last day of short months', () => {
  assert.deepEqual(C.payDates(pc({ freq: 'twice' }), '2026-02-01', '2026-04-01'), ['2026-02-15', '2026-02-28', '2026-03-15', '2026-03-31']);
  assert.deepEqual(C.payDates(pc({ freq: 'monthly', day: 30 }), '2026-02-01', '2026-04-01'), ['2026-02-28', '2026-03-30']);
});
check('two people paid every 2 weeks on opposite weeks: a plan every week, one check in each', () => {
  const s = make('2026-01-07', { paychecks: [pc({ name: 'Dad', freq: 'biweekly', next: '2026-01-02', amount: 145000 }), pc({ name: 'Mom', freq: 'biweekly', next: '2026-01-09', amount: 98000 })] });
  assert.deepEqual(C.periodsAhead(s, 4).map(p => p.start), ['2026-01-02', '2026-01-09', '2026-01-16', '2026-01-23']);
  assert.deepEqual([0, 1, 2].map(k => plan(s, k, '2026-01-07').income), [145000, 98000, 145000]);
});
check('one check every 2 weeks: a two-week plan', () => {
  const s = make('2026-01-12', { paychecks: [pc({ freq: 'biweekly', next: '2026-01-02' })] });
  assert.deepEqual([C.current(s).start, C.current(s).end], ['2026-01-02', '2026-01-16']);
});
check('Thursday and Friday checks share one plan', () => {
  const s = make('2026-01-07', { paychecks: [pc({ dow: 4 }), pc({ dow: 5, amount: 50000 })] });
  assert.deepEqual([C.current(s).start, C.current(s).end, plan(s, 0, '2026-01-07').income], ['2026-01-01', '2026-01-08', 150000]);
});
check('paydays every other day still give a plan', () => {
  const s = make('2026-01-07', { paychecks: [pc({ dow: 1 }), pc({ dow: 3 }), pc({ dow: 5 }), pc({ dow: 0 })] });
  assert.equal(C.daysBetween(C.current(s).start, C.current(s).end), 7); assert.equal(plan(s, 1, '2026-01-07').income, 400000);
});
check('no paychecks yet: the calendar month', () => { const s = make('2026-02-07', {}); assert.deepEqual([C.current(s).start, C.current(s).end], ['2026-02-01', '2026-03-01']); });
check('a changed payday never fills envelopes twice or leaves a gap', () => {
  const s = make('2026-01-02', { paychecks: [pc({ dow: 5 })], envelopes: [{ id: 'g', name: 'G', amount: 1000, pct: null, roll: true }] });
  C.rollForward(s, '2026-01-13'); s.paychecks[0].dow = 2; C.replan(s, '2026-01-13'); C.rollForward(s, '2026-01-21');
  s.periods.reduce((a, b) => (assert.equal(a.end, b.start), b)); assert.equal(C.envelopeLeft(s, s.envelopes[0]), 1000 * s.periods.length);
});
check('app not opened for weeks: every missed period is filled once, old ones keep their amounts', () => {
  const s = make('2026-01-02', { paychecks: [pc({})], envelopes: [{ id: 'g', name: 'G', amount: 1000, pct: null, roll: true }] });
  C.rollForward(s, '2026-02-01'); assert.equal(s.periods.length, 5);
  s.envelopes[0].amount = 3000; C.replan(s, '2026-02-01'); assert.equal(C.envelopeLeft(s, s.envelopes[0]), 4000 + 3000);
});
check('repeating bills: the 31st comes back after February; yearly on a leap day', () => {
  let d = '2026-01-31'; const got = []; for (let i = 0; i < 3; i++) got.push(d = C.nextDue(d, 'm1', 31));
  assert.deepEqual(got, ['2026-02-28', '2026-03-31', '2026-04-30']);
  assert.equal(C.nextDue('2028-02-29', 'm12', 29), '2029-02-28'); assert.equal(C.nextDue('2026-11-05', 'm3', 5), '2027-02-05'); assert.equal(C.nextDue('2026-12-28', 'w2'), '2027-01-11');
});
check('paying a bill adds the next one once; undoing takes it back', () => {
  const s = make('2026-01-05', { paychecks: [pc({})], bills: [bill({ id: 'a' })] });
  C.payBill(s, 'a', '2026-01-05'); assert.equal(s.bills.length, 2); assert.equal(s.bills[1].due, '2026-02-10');
  C.payBill(s, 'a', '2026-01-05'); assert.equal(s.bills.length, 2);
  C.unpayBill(s, 'a'); assert.equal(s.bills.length, 1); C.payBill(s, 'a', '2026-01-05'); assert.equal(s.bills.length, 2);
  s.bills[1].edited = true; C.unpayBill(s, 'a'); assert.equal(s.bills.length, 2); C.payBill(s, 'a', '2026-01-06'); assert.equal(s.bills.length, 2);
});
check('repeat turned on after it was paid still adds the next one', () => {
  const s = make('2026-01-05', { bills: [bill({ id: 'a', every: '' })] }); C.payBill(s, 'a', '2026-01-10'); assert.equal(s.bills.length, 1);
  C.repeatPaid(s, 'a', 'm1', true, '2026-03-02'); assert.deepEqual(s.bills.map(b => [b.due, b.paid, b.amount]), [['2026-01-10', true, 5000], ['2026-03-10', false, null]]);
  C.repeatPaid(s, 'a', 'm1', true, '2026-03-02'); assert.equal(s.bills.length, 2); C.clean(s, '2026-03-02');
  C.payBill(s, s.bills[1].id, '2026-03-09', 6100); assert.deepEqual([s.bills[2].due, s.bills[2].amount], ['2026-04-10', null]);
});
check('a bill that varies: asks the amount, and next month is blank again', () => {
  const s = make('2026-01-05', { bills: [bill({ id: 'a', amount: null, varies: true })] });
  assert.throws(() => C.payBill(s, 'a', '2026-01-05'), /amount/); assert(!s.bills[0].paid);
  C.payBill(s, 'a', '2026-01-05', 7777); assert.equal(s.bills[0].amount, 7777); assert.equal(s.bills[1].amount, null);
});
check('a weekly bill counts twice in a two-week plan', () => {
  const s = make('2026-01-03', { paychecks: [pc({ freq: 'biweekly', next: '2026-01-02' })], bills: [bill({ every: 'w1', due: '2026-01-05' })] });
  assert.equal(plan(s, 0, '2026-01-03').totals.bills, 10000); C.payBill(s, s.bills[0].id, '2026-01-05'); assert.equal(plan(s, 0, '2026-01-05').totals.bills, 10000);
});
check('late bills stay in this paycheck; moved bills go to the later one', () => {
  const s = make('2026-01-20', { paychecks: [pc({})], bills: [bill({ due: '2026-01-03' }), bill({ due: '2026-01-21', payOn: '2026-01-23', every: '' })] });
  assert.equal(C.billState(s.bills[0], '2026-01-20'), 'late'); assert.equal(plan(s, 0, '2026-01-20').totals.bills, 5000); assert.equal(plan(s, 1, '2026-01-20').totals.bills, 5000);
});
check('what is left: income − bills − spending − savings − debt', () => {
  const s = make('2026-01-02', { paychecks: [pc({})], bills: [bill({ due: '2026-01-05', amount: 30000 })], envelopes: [{ id: 'e', name: 'E', amount: 12000, pct: null }, { id: 'g', name: 'Giving', amount: 0, pct: 10 }],
    goals: [{ id: 'v', name: 'V', target: 50000, start: 0, per: 5000, by: '' }], debts: [{ id: 'd', name: 'D', start: 9000, rate: 0 }], debtExtra: 4000 });
  C.replan(s, '2026-01-02'); assert.equal(plan(s, 0, '2026-01-02').left, 100000 - 30000 - 12000 - 10000 - 5000 - 4000);
  C.putIncome(s, '2026-01-02', { pay: s.paychecks[0].id, on: '2026-01-02', name: 'Pay', amount: 80000, date: '2026-01-02' }); assert.equal(plan(s, 0, '2026-01-02').left, 80000 - 30000 - 12000 - 8000 - 5000 - 4000);
  const before = plan(s, 0, '2026-01-02').left; C.setAside(s, 'v', 5000, '2026-01-02'); C.setAside(s, 'debt', 4000, '2026-01-02'); C.payBill(s, s.bills[0].id, '2026-01-02');
  assert.equal(plan(s, 0, '2026-01-02').left, before, 'ticking things off must not change what is left');
  assert.equal(C.saved(s, s.goals[0]), 5000); assert.equal(C.balance(s, s.debts[0]), 5000); C.undoAside(s, 'v'); assert.equal(C.saved(s, s.goals[0]), 0);
  s.spends.push({ id: 'x', env: 'e', amount: 3000, date: '2026-01-02' }); assert.equal(plan(s, 0, '2026-01-02').left, before, 'envelope spending is already set aside');
  s.spends.push({ id: 'y', env: '', amount: 700, date: '2026-01-02' }); assert.equal(plan(s, 0, '2026-01-02').left, before - 700);
});
check('envelopes: carry over or start fresh, and moving money', () => {
  const s = make('2026-01-02', { paychecks: [pc({})], envelopes: [{ id: 'a', amount: 1000, pct: null, roll: true }, { id: 'b', amount: 1000, pct: null, roll: false }] });
  for (const e of ['a', 'b']) s.spends.push({ id: e, env: e, amount: 300, date: '2026-01-03' });
  C.moveMoney(s, 'a', 'b', 200, '2026-01-03'); assert.deepEqual(s.envelopes.map(e => C.envelopeLeft(s, e)), [500, 900]); assert.equal(C.spentIn(s, 'a', '2026-01-01', '2026-02-01'), 300);
  C.rollForward(s, '2026-01-09'); assert.deepEqual(s.envelopes.map(e => C.envelopeLeft(s, e)), [1500, 1000]);
});
check('goals: finish date, last bit only, amount needed by a date', () => {
  const s = make('2026-01-02', { paychecks: [pc({})], goals: [{ id: 'v', target: 10000, start: 0, per: 4000, by: '2026-01-23' }] });
  assert.deepEqual([0, 1, 2, 3].map(k => plan(s, k, '2026-01-02').totals.savings), [4000, 4000, 2000, 0]);
  let p = C.goalPace(s, s.goals[0], '2026-01-02'); assert.equal(p.on, '2026-01-16'); assert.equal(p.suggest, 3400);
  C.setAside(s, 'v', 4000, '2026-01-02'); assert.deepEqual([0, 1, 2, 3].map(k => plan(s, k, '2026-01-02').totals.savings), [4000, 4000, 2000, 0]); assert.equal(C.goalPace(s, s.goals[0], '2026-01-02').on, '2026-01-16');
});
check('debts: a payment lowers the balance after a month of interest; undo restores it', () => {
  const s = make('2026-01-02', { debts: [{ id: 'd', name: 'Card', start: 120000, rate: 12 }], bills: [bill({ id: 'a', debt: 'd', amount: 10000 })] });
  C.payBill(s, 'a', '2026-01-02'); assert.equal(C.balance(s, s.debts[0]), 120000 + 1200 - 10000); C.unpayBill(s, 'a'); assert.equal(C.balance(s, s.debts[0]), 120000);
});
check('debts: a paid-off debt stops adding bills', () => {
  const s = make('2026-01-02', { debts: [{ id: 'd', name: 'Card', start: 9000, rate: 0 }], bills: [bill({ id: 'a', debt: 'd', amount: 5000 })] });
  assert.equal(C.estimates(s, '2026-12-01').length, 1); C.payBill(s, 'a', '2026-01-02'); C.payBill(s, s.bills[1].id, '2026-02-02'); assert.equal(s.bills.length, 2);
});
check('payoff: known loan, no interest, never-ending, and smallest-first against highest-rate', () => {
  assert.deepEqual(C.payoff([{ id: 'a', bal: 100000, rate: 0, min: 10000 }], 0, 'small').months, 10);
  const l = C.payoff([{ id: 'a', bal: 1000000, rate: 6, min: 19333 }], 0, 'small'); assert(Math.abs(l.months - 60) <= 1); assert(Math.abs(l.interest - 159968) < 200, 'interest ' + l.interest);
  assert.equal(C.payoff([{ id: 'a', bal: 100000, rate: 24, min: 2000 }], 0, 'small').ok, false);
  const ds = [{ id: 's', bal: 50000, rate: 5, min: 2500 }, { id: 'h', bal: 300000, rate: 25, min: 9000 }];
  const small = C.payoff(ds, 10000, 'small'), rate = C.payoff(ds, 10000, 'rate'), slow = C.payoff(ds, 0, 'small', false);
  assert.equal(small.order[0].id, 's'); assert(rate.interest <= small.interest && small.interest < slow.interest && small.months < slow.months);
});
check('backup: comes back the same; damage and tampering are cleaned; newer files are refused', () => {
  const s = C.sample('2026-12-26'), t = JSON.parse(JSON.stringify(s)); assert.deepEqual(C.clean(t, '2026-12-26'), s);
  const bad = C.clean({ ...t, bills: [{ id: '"><img onerror=1>', due: '2026-01-01' }, { id: 'ok', due: '2026-13-45' }, null, 5, { id: 'k', due: '2026-01-01', amount: 'x', grace: 1e9 }], spends: 'no', periods: [{ start: '2026-02-01', end: '2026-01-01' }] }, '2026-12-26');
  assert.equal(bad.bills.length, 1); assert.equal(bad.bills[0].grace, 60); assert.equal(bad.spends.length, 0); assert.equal(bad.periods.length, 0);
  assert.throws(() => C.clean({ app: 'other', v: 1 }), /not-ours/); assert.throws(() => C.clean({ ...t, v: 99 }), /newer/);
});
check('a check that changes: safe guess until the real one is entered, then giving follows it', () => {
  const s = make('2026-01-02', { paychecks: [pc({ varies: true, amount: 60000 })], envelopes: [{ id: 'g', name: 'Giving', amount: 0, pct: 10 }] }), id = s.paychecks[0].id;
  assert.equal(plan(s, 0, '2026-01-02').left, 54000); const e = { pay: id, on: '2026-01-02', name: 'Pay', amount: 90000, date: '2026-01-02' }; C.putIncome(s, '2026-01-02', e); assert.equal(plan(s, 0, '2026-01-02').left, 81000);
  C.putIncome(s, '2026-01-02', { ...e, amount: 70000 }); assert.equal(s.income.length, 1); assert.equal(plan(s, 0, '2026-01-02').income, 70000); assert.equal(plan(s, 1, '2026-01-02').income, 60000);
  C.rollForward(s, '2026-01-10'); C.putIncome(s, '2026-01-10', { ...e, amount: 80000 }); assert.equal(s.periods[0].fills.g, 8000, 'entered late'); assert.equal(C.recIncome(s, s.periods[0]).total, 80000);
  C.dropIncome(s, '2026-01-10', s.income[0].id); assert.equal(C.recIncome(s, s.periods[0]).total, 60000);
});
check('gig pay: slow-week guess, real money as it comes, past weeks count only what came', () => {
  const s = make('2026-01-07', { paychecks: [pc({ freq: 'gig', dow: 1, amount: 40000 })] }), id = s.paychecks[0].id, add = (amount, date, today) => C.putIncome(s, today, { pay: id, name: 'Rides', amount, date });
  assert.deepEqual([C.current(s).start, plan(s, 0, '2026-01-07').income], ['2026-01-05', 40000]); add(15000, '2026-01-07', '2026-01-07'); assert.equal(plan(s, 0, '2026-01-07').income, 40000);
  add(33000, '2026-01-08', '2026-01-08'); assert.equal(plan(s, 0, '2026-01-08').income, 48000); assert.equal(plan(s, 1, '2026-01-08').income, 40000);
  C.rollForward(s, '2026-01-20'); assert.deepEqual(s.periods.slice(0, 2).map(r => C.recIncome(s, r).total), [48000, 0]);
});
check('gig pay beside a regular check goes by the regular payday', () => {
  const s = make('2026-01-07', { paychecks: [pc({ freq: 'gig', dow: 1, amount: 10000 }), pc({ freq: 'biweekly', next: '2026-01-02' })] });
  assert.deepEqual([C.current(s).start, C.current(s).end, plan(s, 0, '2026-01-07').income], ['2026-01-02', '2026-01-16', 120000]);
});
check('one-time money lands in the paycheck for its date, now or later', () => {
  const s = make('2026-01-02', { paychecks: [pc({})] }); C.putIncome(s, '2026-01-02', { name: 'Refund', amount: 25000, date: '2026-01-12' });
  assert.deepEqual([0, 1, 2].map(k => plan(s, k, '2026-01-02').income), [100000, 125000, 100000]);
});
check('leftovers: offered once, added to the next check, never tithed or reported twice', () => {
  const s = make('2026-01-02', { paychecks: [pc({})], envelopes: [{ id: 'g', name: 'Giving', amount: 0, pct: 10, roll: false }, { id: 'r', name: 'R', amount: 5000, pct: null, roll: true }] });
  s.spends.push({ id: 'a', env: 'g', amount: 10000, date: '2026-01-03', note: '' }); C.rollForward(s, '2026-01-09'); assert.equal(C.leftover(s), 85000);
  C.settleLeftover(s, '2026-01-09', true); assert.equal(C.leftover(s), 0); const p = plan(s, 0, '2026-01-09'); assert.equal(p.income, 185000); assert.equal(C.current(s).fills.g, 10000);
  assert.equal(C.report(s, '2026-01-01', '2026-02-01', '2026-01-10').ins.length, 2);
});
check('categories that are only tracked: spending comes out of what is left', () => {
  const s = make('2026-01-02', { paychecks: [pc({})], envelopes: [{ id: 't', name: 'Fun', amount: 0, pct: null, track: true }] }); assert.equal(plan(s, 0, '2026-01-02').left, 100000);
  s.spends.push({ id: 'a', env: 't', amount: 2500, date: '2026-01-03', note: '' }); assert.equal(plan(s, 0, '2026-01-03').left, 97500);
});
check('month report adds up, and the spreadsheet file is safe to open', () => {
  const s = make('2026-01-02', { paychecks: [pc({})], envelopes: [{ id: 'g', name: 'Groceries', icon: '', amount: 9000, pct: null }], bills: [bill({ id: 'b', due: '2026-01-05', every: '' })] }); C.payBill(s, 'b', '2026-01-02');
  s.spends.push({ id: 'a', env: 'g', amount: 1234, date: '2026-01-03', note: '=HYPERLINK("x")' }, { id: 'c', env: '', amount: 100, date: '2026-02-01', note: '' });
  const rep = C.report(s, '2026-01-01', '2026-02-01', '2026-01-03'); assert.deepEqual([rep.ins.length, rep.bills.length, rep.spent, rep.net], [1, 1, 1234, 100000 - 5000 - 1234]);
  assert.match(C.csv(rep), /"'=HYPERLINK\(""x""\)"/); assert.match(C.csv(rep), /,-12\.34\r\n/); assert.equal(C.monthStart('2026-01-20', -1), '2025-12-01');
});
check('two phones: changes on each are both kept, the same bill paid on both counts once', () => {
  const t = '2026-01-07', copy = x => JSON.parse(JSON.stringify(x)), base = C.sample(t), a = copy(base), b = copy(base), id = a.bills[0].id;
  a.spends.push({ id: 'pa', env: '', amount: 100, date: t, note: '' }); b.spends.push({ id: 'pb', env: '', amount: 200, date: t, note: '' });
  C.payBill(a, id, t); C.payBill(b, id, t); a.goals[0].target = 5; b.goals[0].name = 'New name'; b.goals.splice(1, 1); a.debts[0].rate = 1; b.debts.splice(0, 1); C.setAside(a, a.goals[0].id, 100, t); C.setAside(b, b.goals[0].id, 100, t);
  const m = C.merge(base, a, b, t); assert.equal(m.spends.length, base.spends.length + 2); assert.equal(m.bills.length, base.bills.length + 1); assert.equal(m.glog.length, base.glog.length + 1);
  assert.deepEqual([m.goals.length, m.goals[0].target, m.goals[0].name, m.debts.length], [1, 5, 'New name', 2]); assert.deepEqual(C.merge(b, m, b, t), m); assert.deepEqual(C.merge(base, base, m, t), m);
});
check('bringing in from Lamplight: dollars to cents, the 31st, changing amounts, one special week, twice adds nothing', () => {
  const t = '2026-12-26', d = { bills: [{ id: 'a-1', name: 'Rent’s', amount: 900.1, due: '2027-02-28', every: 'm1', grace: '15', payOn: '2027-02-28' }, { id: 'a0', name: 'Rent’s', amount: 900.1, due: '2026-12-31', paid: true, paidOn: '2026-12-24', every: 'm1' }, { id: 'b', name: 'Water', amount: null, due: '2027-01-04', repeats: true, payOn: '2027-01-08' }, { id: 'c', name: '', due: '2027-01-01' }, { id: 'd', name: 'x', due: 'nope' }],
    pay: { paydays: [{ name: 'Dad', freq: 'biweekly', next: '2027-01-01', amount: 1450 }, { name: 'Mom', freq: 'biweekly', next: '2027-01-08', amount: 980.55 }], overrides: { '2027-01-01': 1500 } } };
  const code = 'copied: LAMPLIGHT1.' + Buffer.from(JSON.stringify(d)).toString('base64'), { st, count } = C.fromLamplight(C.blank(t), C.readLamplight(code), t); assert.deepEqual(count, { pay: 2, due: 2, paid: 1, weeks: 0 });
  const [r, , w] = st.bills; assert.deepEqual([r.amount, r.day, r.grace, r.payOn, r.varies, w.amount, w.varies, w.every, w.payOn], [90010, 31, 15, '', false, null, true, 'm1', '2027-01-08']);
  assert.deepEqual([plan(st, 0, t).income, plan(st, 1, t).income, plan(st, 2, t).income], [98055, 150000, 98055]); const again = C.fromLamplight(st, d, t); assert.deepEqual(again.count, { pay: 0, due: 0, paid: 0, weeks: 0 }); assert.deepEqual(again.st, st);
  assert.throws(() => C.readLamplight('hello'), /not-ours/); assert.throws(() => C.readLamplight(code.slice(0, 80)), /damaged/);
});
check('example budget makes sense on any day of the year', () => {
  for (let i = 0; i < 366; i++) { const d = C.addDays('2028-01-01', i), s = C.sample(d); assert.deepEqual(C.clean(JSON.parse(JSON.stringify(s)), d), s); for (let k = 0; k < 7; k++) assert(Number.isInteger(plan(s, k, d).left)); assert(C.payoff(C.openDebts(s), 6000, 'small').ok); }
});
const MANY = process.argv.includes('--deep') ? 3000 : 300;
check(MANY + ' random budgets: periods never gap or overlap, no payday is lost, totals always add up', () => {
  let seed = 7; const r = m => (seed = (seed * 48271) % 2147483647) % m;
  for (let i = 0; i < MANY; i++) {
    let day = C.addDays('2026-01-01', r(700)); const f = () => ['weekly', 'biweekly', 'twice', 'monthly', 'gig'][r(5)];
    const pay = () => pc({ freq: f(), dow: r(7), next: C.addDays('2026-01-01', r(300)), day: 1 + r(31), days: [1 + r(31), 1 + r(31)], amount: r(300000), varies: !r(2) });
    const s = make(day, { paychecks: Array.from({ length: r(4) }, pay), envelopes: [{ id: 'e', amount: r(9000), pct: null, roll: true }, { id: 'p', amount: 0, pct: r(20), roll: false }], bills: Array.from({ length: r(5) }, () => bill({ due: C.addDays(day, r(60) - 10), every: ['', 'w1', 'm1', 'm3'][r(4)], amount: r(9) ? r(90000) : null })) });
    for (let j = 0; j < 6; j++) {
      const roll = r(4); if (roll === 0) { s.paychecks.push(pay()); C.replan(s, day); } else if (roll === 1) { const b = s.bills.find(x => !x.paid && x.amount != null); if (b) C.payBill(s, b.id, day); } else { day = C.addDays(day, r(40)); C.rollForward(s, day); }
      if (!r(3)) C.putIncome(s, day, { name: 'Extra', amount: r(50000), date: day }); if (!r(3)) C.settleLeftover(s, day, true);
      const c = C.current(s); assert(c.start <= day && day < c.end, `today ${day} outside ${c.start}–${c.end}`);
      s.periods.reduce((a, b) => (assert.equal(a.end, b.start), b));
      const ahead = C.periodsAhead(s, 5); ahead.reduce((a, b) => (assert.equal(a.end, b.start), assert(b.end > b.start), b));
      if (!s.paychecks.some(p => p.freq === 'gig')) assert.equal(ahead.reduce((t, p) => t + C.incomeIn(s, p.start, p.end).total, 0), C.incomeIn(s, ahead[0].start, ahead[4].end).total);
      ahead.forEach((p, k) => { const v = C.periodPlan(s, p, k, day), t = v.totals; assert.equal(v.left, v.income - t.bills - t.spending - t.savings - t.debt); });
    }
  }
});
console.log(process.exitCode ? '\nSome checks failed' : `\nAll ${n} checks passed`);
