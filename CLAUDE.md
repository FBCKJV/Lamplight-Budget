# Lamplight Budget

A standalone phone budget, spun off from Lamplight's Bills page. For family and friends first, maybe public later.
Plain HTML, CSS and JavaScript modules on GitHub Pages: no framework, no build step, no dependencies.

| File | What it does |
|---|---|
| `js/core.js` | All the money math. No screen code. Everything here is tested |
| `js/app.js` | The screens, forms, saving, backup and restore |
| `index.html`, `style.css` | The page and Lamplight's look (light and dark) |
| `sw.js` | Keeps the app on the phone for no-signal use |
| `tools/` | `check-core.js`, `check-app.js`, `make-icons.js` |

## Rules
- **Free only.** No subscriptions, paid APIs, ads or tracking.
- **Nothing leaves the phone.** The page's security policy blocks every outside address. Don't loosen it without asking.
- **Never commit real amounts, names or a backup file.** The example family is Dad, Mom and Sam.
- **Every deploy: raise the number in `CACHE` in `sw.js`**, or phones keep the old copy. New files go in `SHELL` too.
- `sw.js` may only delete caches starting `lamplight-budget-v`: the Bible and Hymns keep offline files on the same address.
- **People's budgets are in `localStorage` under `lb_budget_v1`.** Never change that format so an older copy can't read it. New fields go through `clean()` in core.js with a safe default. If the shape must change, raise `VERSION` and convert old data.
- Don't move or rename the repo: the address changes and everyone's saved budget stays behind at the old one.
- Money is whole cents. Dates are `yyyy-mm-dd` text.
- **Don't simplify the pay logic to one schedule.** Two people paid every two weeks on opposite weeks must keep working.
- Past paychecks are never recalculated. Changing a paycheck or an amount affects the current one and later.
- Bill fields match Lamplight's (`name, amount, due, payOn, grace, every, autopay, paid, paidOn`), except that amounts here are in cents, so the two can be linked later. Linking is the planned next step and isn't built.
- Smallest change that fully solves it. Run both check scripts before every push.
