# Lamplight Budget

A standalone phone budget, spun off from Lamplight's Bills page. For family and friends first, maybe public later.
Plain HTML, CSS and JavaScript modules on GitHub Pages: no framework, no build step, no dependencies.

| File | What it does |
|---|---|
| `js/core.js` | All the money math. No screen code. Everything here is tested |
| `js/app.js` | The screens, forms, saving, backup and restore |
| `js/scan.js`, `scan/` | Reads bills and receipts on the phone (Tesseract.js 7). `parse()` turns the words into an amount, date and name |
| `js/sync.js`, `js/config.js` | The budget file in the person's own Google Drive. `config.js` holds the Google client ID; while it's empty, all of it is hidden |
| `privacy.html` | Google requires this page. Keep it true |
| `index.html`, `style.css` | The page and Lamplight's look (light and dark) |
| `sw.js` | Keeps the app on the phone for no-signal use |
| `tools/` | `check-core.js`, `check-scan.js`, `check-app.js`, `make-icons.js` |

## Rules
- **Free only.** No subscriptions, paid APIs, ads or tracking.
- **Nothing leaves the phone except to the person's own Google Drive.** The page's security policy blocks every other address. Don't loosen it, or ask Google for more than `drive.file`, without asking.
- **Sharing means one family Google account** that everyone signs in with. It's the same account Lamplight runs in, so Lamplight can read the same file.
- **An empty phone or an empty file never means "everything was deleted".** `sync()` takes the full side. After a restore the base is forgotten, so the person is asked instead of merged. Any change to `sync.js` needs the Google checks.
- Records two phones could both make (next bill, a payday's pay, a set-aside) get their id from `tie()`, so merging keeps one.
- **Never commit real amounts, names or a backup file.** The example family is Dad, Mom and Sam.
- **Every deploy: raise the number in `CACHE` in `sw.js`**, or phones keep the old copy. New files go in `SHELL` too.
- `sw.js` may only delete caches starting `lamplight-budget-v`: the Bible and Hymns keep offline files on the same address.
- **People's budgets are in `localStorage` under `lb_budget_v1`.** Never change that format so an older copy can't read it. New fields go through `clean()` in core.js with a safe default. If the shape must change, raise `VERSION` and convert old data.
- Don't move or rename the repo: the address changes and everyone's saved budget stays behind at the old one.
- Money is whole cents. Dates are `yyyy-mm-dd` text.
- **Don't simplify the pay logic to one schedule.** Two people paid every two weeks on opposite weeks must keep working.
- Past paychecks are never recalculated. Changing a paycheck or an amount affects the current one and later.
- Bill fields match Lamplight's (`name, amount, due, payOn, grace, every, autopay, paid, paidOn`), except that amounts here are in cents, so Lamplight can use the same data. Planned next: this whole budget takes the place of Lamplight's Bills tab, reading the same Drive file, with due dates still on the calendar. Not built yet.
- Smallest change that fully solves it. Run all three check scripts before every push.
- **Lamplight runs this app in its Bills tab and pays bills in the same file** (`budgetPay_` in its `Code.gs`). After changing `payBill`, `unpayBill`, `tie`, the shape of a bill, `sync.js` or `home.js`, run `node tools/check-lamplight.js <path to Lamplight>`. Raising `VERSION` in `core.js` makes Lamplight refuse the file until families update their script.
