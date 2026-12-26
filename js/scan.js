// Reads a photo or screenshot of a bill, receipt or pay stub. The reading is done on this phone by
// Tesseract (free, Apache 2.0, in /scan); the picture is never sent anywhere or saved.
import { isDate, addDays } from './core.js';

/* ---------- Picture to words ---------- */
let worker;
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
async function start(onProgress) {
  const { default: T } = await import('../scan/tesseract.esm.min.js'), at = f => new URL('../scan/' + f, import.meta.url).href;
  return T.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at(WebAssembly.validate(SIMD) ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none', logger: x => onProgress(x.status === 'recognizing text' ? x.progress : 0) });
}
/** Straight-up size, gray, and dark-on-light, which is what it reads best. */
export async function tidy(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), long = Math.max(img.width, img.height), k = Math.min(3, Math.max(1, 1500 / img.width), 2600 / long);
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close();
  const small = document.createElement('canvas'), z = Math.min(1, 1100 / c.width); small.width = c.width * z; small.height = c.height * z; small.getContext('2d').drawImage(c, 0, 0, small.width, small.height);
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data, hist = new Uint32Array(256), mid = [];
  for (let i = 0; i < a.length; i += 4) hist[a[i] = (a[i] * 77 + a[i + 1] * 150 + a[i + 2] * 29) >> 8]++;
  const n = a.length / 4, at = q => { let s = 0; for (let v = 0; v < 256; v++) if ((s += hist[v]) >= n * q) return v; return 255; }, lo = at(.01), hi = Math.max(lo + 30, at(.9)), row = c.width * 4;
  for (let y = c.height >> 2; y < c.height * .75; y += 9) for (let x = c.width >> 2; x < c.width * .75; x += 9) mid.push(a[y * row + x * 4]);
  const dark = mid.sort((p, q) => p - q)[mid.length >> 1] < 100;      // judged by the middle, so a dark table around the paper doesn't count
  for (let i = 0; i < a.length; i += 4) { let v = Math.max(0, Math.min(255, (a[i] - lo) * 255 / (hi - lo))); if (dark) v = 255 - v; a[i] = a[i + 1] = a[i + 2] = v; }
  g.putImageData(d, 0, 0); return { page: c, picture: small.toDataURL('image/jpeg', .75) };
}
export async function read(file, onProgress = () => {}) {
  const { page, picture } = await tidy(file);
  try { worker ||= await start(onProgress); const { data } = await worker.recognize(page); return { text: data.text, picture }; }
  catch (e) { worker = null; throw e; }
}

/* ---------- Words to a bill, purchase or paycheck ---------- */
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const digits = t => t.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
const AMT = /(?:[$§]\s?|\bUSD\s?)?(?<![\d/.-])(\d{1,3}(?:[, ]\d{3})+|\d{1,6})\s?[.,]\s?(\d{2}|\d[Oo]|[Oo]\d|[Oo]{2})(?![\d%/])/g;
function amountsIn(line) {
  const out = []; for (const x of line.matchAll(AMT)) out.push(Number(x[1].replace(/[, ]/g, '')) * 100 + Number(digits(x[2])));
  if (!out.length) for (const x of line.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d{1,6})(?![\d.,]*\d)/g)) out.push(Number(x[1].replace(/,/g, '')) * 100);
  return out.filter(c => c > 0 && c < 1e8);
}
function datesIn(line, today) {
  const out = [], y0 = Number(today.slice(0, 4)), add = (y, m, d) => { const p = n => String(n).padStart(2, '0'); y = Number(y); if (y < 100) y += 2000; const v = `${y}-${p(m)}-${p(d)}`; if (isDate(v) && Math.abs(y - y0) <= 2) out.push(v); };
  for (const x of line.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) add(x[1], x[2], x[3]);
  for (const x of line.matchAll(/\b(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(20\d\d|\d\d)\b/g)) add(x[3], x[1], x[2]);
  for (const x of line.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?!\d)(?:,?\s*(20\d\d))?/gi)) {
    const m = MONTHS.indexOf(x[1].toLowerCase()) + 1;
    if (x[3]) add(x[3], m, x[2]);
    else { const near = [y0 - 1, y0, y0 + 1].map(y => `${y}-${String(m).padStart(2, '0')}-${x[2].padStart(2, '0')}`).filter(isDate).sort((a, b) => Math.abs(new Date(a) - new Date(today)) - Math.abs(new Date(b) - new Date(today)))[0]; if (near) out.push(near); }
  }
  return out;
}
const WANT = {
  bill: [[/(total|amount|balance|payment)\s*(now\s*)?due|pay this amount|please pay|amount (to pay|owed)|total owed/i, 10], [/new (statement )?balance|statement balance|current (balance|charges)/i, 7], [/minimum (payment|due)/i, 5], [/\btotal\b/i, 5]],
  spend: [[/grand total|total (paid|sale|purchase)|order total/i, 10], [/(^|[^b-])\btotal\b/i, 9], [/amount( paid)?|\b(visa|mastercard|debit|credit)\b/i, 5], [/balance/i, 5]],
  income: [[/net pay|take.?home|net (amount|check)|direct deposit|you (received|got)|deposited/i, 10], [/check amount|amount/i, 5]],
};
const AVOID = /sub\s?-?total|\btax\b|\bchange\b|cash back|savings|you saved|discount|previous|last (payment|bill)|payment(s)? received|late (fee|charge|after)|if paid after|after due|gross|deduct|credit limit|available|ytd|year.to.date|points|\btip\b/i;
/** Best guesses from the words, for a person to check. Other amounts and dates it saw are offered too. */
export function parse(text, today, known = []) {
  const lines = text.split(/\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean), all = lines.join('\n'), low = all.toLowerCase(), hits = (...r) => r.reduce((n, x) => n + (x.test(low) ? 1 : 0), 0);
  const paid = /payment (was |has been )?(received|confirmed|successful|complete|submitted|sent|scheduled)|thank you for your payment|you paid|payment confirmation/.test(low) && !/amount due|pay this amount/.test(low);
  const score = { income: 3 * hits(/net pay/, /pay period|pay date/, /earnings/, /direct deposit|you received/), bill: 2 * hits(/due date|due by|payment due|amount due|total due|pay by/, /statement|billing|invoice/, /account (number|no|#)|acct/, /service (address|period)|usage|meter/) + (paid ? 4 : 0), spend: 2 * hits(/sub\s?-?total/, /\bchange\b|tend(er)?|cash/, /visa|mastercard|debit|approved|auth/, /receipt|cashier|register|store #|order total|qty/) + 1 };
  const kind = Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
  const cands = [];
  lines.forEach((l, i) => {
    const here = amountsIn(l); let pts = 0; for (const [re, n] of WANT[kind]) if (re.test(l)) { pts = n; break; }
    const bad = AVOID.test(l), next = pts && !here.length && lines[i + 1] && !AVOID.test(lines[i + 1]) ? amountsIn(lines[i + 1]).slice(0, 1) : [];
    for (const c of here) cands.push({ c, s: bad ? -5 : pts + (kind === 'income' && c === here.at(0) ? .5 : 0), i }); for (const c of next) cands.push({ c, s: pts - 1, i });
  });
  if (paid) lines.forEach((l, i) => { if (/you paid|payment amount|amount paid|payment of/i.test(l)) for (const c of [...amountsIn(l), ...(amountsIn(l).length ? [] : amountsIn(lines[i + 1] || ''))]) cands.push({ c, s: 12, i }); });
  cands.sort((a, b) => b.s - a.s || b.c - a.c);
  const amounts = [...new Set(cands.map(x => x.c))].slice(0, 6);
  const ds = []; lines.forEach((l, i) => { const key = kind === 'bill' && !paid ? /due|pay by/i : kind === 'income' ? /pay date|check date|deposit/i : /date|paid/i, k = key.test(l) && !/after|late/i.test(l), d = datesIn(l, today); d.forEach(v => ds.push({ v, s: (k ? 5 : 0) + (kind !== 'bill' && v > today ? -9 : 0) })); if (k && !d.length && lines[i + 1]) datesIn(lines[i + 1], today).slice(0, 1).forEach(v => ds.push({ v, s: 4 })); });
  ds.sort((a, b) => b.s - a.s); const dates = [...new Set(ds.map(x => x.v))].slice(0, 5);
  const words = n => n.toLowerCase().match(/[a-z]{4,}/g) || [], match = known.find(b => { const w = words(b.name); return w.length && w.every(x => low.includes(x)); });
  const junk = /statement|invoice|receipt|^bill|account|page \d|www|\.com|@|due|date|total|amount|thank|welcome|customer|phone|tel|^\W*\d|street|\bst\b|\bave\b|\broad\b|p\.?o\.? box|confirm|payment|earnings|\d{5}|^\d+ /i;
  const name = (lines.slice(0, 12).find(l => (l.match(/[A-Za-z]/g) || []).length >= 4 && (l.match(/[A-Za-z&' .-]/g) || []).length / l.length > .75 && !junk.test(l)) || '').replace(/[^\w&'. -]/g, '').trim().slice(0, 40);
  const certain = cands[0]?.s >= 5;
  return { kind, paid, amount: amounts[0] ?? null, amounts, certain, date: (ds[0]?.s > 0 || kind !== 'bill') && ds[0]?.s > -5 ? dates[0] : '', dates, name: tidyCase(name), match: match ? match.id : '', words: lines.length };
}
const tidyCase = n => n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s&-])[a-z]/g, c => c.toUpperCase()) : n;
const SHOPS = [[/walmart|wal-mart|kroger|aldi|publix|food lion|safeway|costco|sam'?s club|save.?a.?lot|grocer|market|foods|meijer|h-?e-?b|winco|lidl|piggly/i, /grocer|food/i], [/shell|exxon|mobil|chevron|marathon|speedway|sheetz|wawa|circle k|texaco|valero|sunoco|\bbp\b|gallons|unleaded|pilot|love'?s/i, /gas|fuel/i],
  [/mcdonald|wendy|burger|taco|pizza|chick-?fil|subway|starbucks|coffee|cafe|grill|restaurant|diner|kfc|arby|sonic|waffle|server|dine/i, /eat|dining|restaurant|fast food/i], [/cinema|theat|amc|regal|bowl|zoo|museum|ticket|steam|playstation|xbox|netflix|bass pro|cabela|hobby/i, /fun|recreat|entertain|play|hobb/i], [/pharmacy|walgreens|cvs|clinic|dental|doctor/i, /medic|health|doctor/i], [/home depot|lowe'?s|ace hardware|dollar|target/i, /house|home/i]];
/** Which spending category a receipt likely belongs to: the one used last time for that store, or one that fits. */
export function category(text, name, st) {
  const live = st.envelopes.filter(e => !e.gone), before = name && [...st.spends].reverse().find(s => s.note.toLowerCase() === name.toLowerCase() && live.some(e => e.id === s.env)); if (before) return before.env;
  for (const [shop, cat] of SHOPS) if (shop.test(text)) { const e = live.find(x => cat.test(x.name)); if (e) return e.id; }
  return '';
}
