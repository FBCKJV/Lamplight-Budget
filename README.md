# Lamplight Budget

A paycheck-to-paycheck budget for phones. Each paycheck shows what it has to cover (bills, spending money,
savings, extra on debt) and what's left. No ads, no bank connection. **Private:** the budget is on the phone, and in the
person's own Google Drive if they sign in. A family shares one budget by signing in to the same Google account.

- **Plan**: one paycheck at a time. Two people paid on opposite weeks get a plan each week. The arrows go ahead three months, or back through past paychecks.
- **Money in**: regular checks, checks that change, gig pay with no set payday, one-time money. Leftovers can be added to the next check.
- **Bills**: tick one when it's paid and the next is added. Move a bill to a later check; it warns if that makes it late.
- **Spending**: set aside an amount (or a percent, for giving) from each check, tap **Spent** when you buy something, see what's left. Or just track a category. The month report shows where it went and prints as an expense sheet (or a blank one to fill in by hand).
- **Scan**: a photo or screenshot of a bill, receipt, pay stub or payment confirmation. It's read on the phone and checked by the person before saving.
- **Goals**: savings goals with a finish date, and debts with a payoff plan.
- **Bring in from Lamplight**: in Lamplight's Bills tab tap **Copy to Budget**, then paste it here. Doing it again adds only what's new.
- **Settings**: tips and how-tos (`js/tips.js`, one line per tip), paychecks, backup file, restore, erase.

It works with no signal once it has been opened one time.

## Checks
```
node tools/check-core.js          # the money math (add --deep for 3,000 random budgets)
node tools/check-scan.js          # what the scanner makes of the words it reads
node tools/check-app.js           # the real app in a phone-size browser (needs Playwright)
```
Fonts: Literata and Atkinson Hyperlegible, SIL Open Font License (see `fonts/`).
Scanner: Tesseract.js 7 and its English data, Apache 2.0 and MIT (see `scan/`).
Scanner: Tesseract, Apache 2.0 (see `scan/`).

## Inside Lamplight
A family that uses [Lamplight](https://github.com/coonfamilycalander-gif/Lamplight) can put this app in its Bills tab. `js/home.js` handles that: the page runs in a frame with `?lamplight`, never signs in to Google, and gets and saves the shared file through Lamplight. Check the link with `node tools/check-lamplight.js <path to Lamplight>`.
