// What the scanner makes of the words it reads, mistakes included:  node tools/check-scan.js
import assert from 'node:assert/strict'; import { parse, category } from '../js/scan.js';
const T = '2026-12-26'; let n = 0; const check = (name, text, want, known) => { const g = parse(text, T, known); try { for (const k in want) assert.deepEqual(g[k], want[k], k); n++; console.log('✓ ' + name); } catch (e) { process.exitCode = 1; console.log('✗ ' + name, JSON.stringify(g), e.message.split('\n')[0]); } };
check('power bill', 'VALLEY ELECTRIC CO-OP\nPO Box 99\nAccount Number 4471-22\nPrevious balance $131.02\nPayment received -$131.02\nCurrent charges $142.18\nTotal amount due $142.18\nDue date 01/08/2027\nIf paid after 01/08/2027 $149.29', { kind: 'bill', amount: 14218, date: '2027-01-08', name: 'Valley Electric Co-Op', paid: false });
check('amount on the line below, month in words', 'City Water Department\nService period Nov 20 to Dec 19\nAMOUNT DUE\n$51.07\nDUE DATE\nJanuary 15, 2027', { kind: 'bill', amount: 5107, date: '2027-01-15' });
check('credit card: balance offered along with the minimum', 'First Bank Card\nStatement\nNew balance $1,204.55\nMinimum payment due $35.00\nPayment due date Jan 12\nCredit limit $5,000.00', { kind: 'bill', date: '2027-01-12' });
check('misread letters in the cents', 'Internet Plus\nInvoice\nTotal due: $65.O0\nDue by 1/3/27', { amount: 6500, date: '2027-01-03' });
check('grocery receipt', 'ALDI\nStore #44\n12/24/2026 14:02\nMILK 3.12\nBREAD 1.89\nSUBTOTAL 84.10\nTAX 3.32\nTOTAL 87.42\nVISA 87.42\nCHANGE 0.00', { kind: 'spend', amount: 8742, date: '2026-12-24', name: 'Aldi' });
check('cash receipt: not the cash or the change', "JOE'S DINER\nServer: Ann\nSub-total 18.00\nTax 1.26\nTotal 19.26\nCash 20.00\nChange 0.74\n12/20/26", { kind: 'spend', amount: 1926, date: '2026-12-20' });
check('pay stub: take-home, not gross or the year so far', 'Acme Mfg\nPay period 12/06/2026 to 12/19/2026\nPay date 12/24/2026\nGross earnings 1,900.00 45,600.00\nDeductions 450.00\nNet pay $1,450.00 $34,800.00', { kind: 'income', amount: 145000, date: '2026-12-24' });
check('payment confirmation finds the bill it paid', 'Payment confirmation\nThank you for your payment\nValley Electric\nPayment amount: $142.18\nDate: Dec 26, 2026\nConfirmation 88231177', { kind: 'bill', paid: true, amount: 14218, date: '2026-12-26', match: 'e1' }, [{ id: 'w', name: 'Water' }, { id: 'e1', name: 'Electric' }]);
check('nothing useful', 'zzz\n~~\n', { amount: null, date: '' });
const st = { envelopes: [{ id: 'g', name: 'Groceries' }, { id: 'f', name: 'Fun' }], spends: [{ env: 'f', note: 'Aldi' }] };
assert.equal(category('KROGER total', 'Kroger', st), 'g'); assert.equal(category('ALDI', 'Aldi', st), 'f'); assert.equal(category('???', '', st), '');
console.log(process.exitCode ? 'Some failed' : `All ${n} checks passed`);
