# Lamplight Budget

A paycheck-to-paycheck budget for phones. Each paycheck shows what it has to cover (bills, spending money,
savings, extra on debt) and what's left. No account, no ads, no bank connection. **Everything stays on the phone**
unless you share a backup file.

- **Plan**: one paycheck at a time. Two people paid on opposite weeks get a plan each week. The arrows go ahead three months, or back through past paychecks.
- **Bills**: tick one when it's paid and the next is added. Move a bill to a later check; it warns if that makes it late.
- **Spending**: set aside an amount (or a percent, for giving) from each check, tap **Spent** when you buy something, see what's left.
- **Goals**: savings goals with a finish date, and debts with a payoff plan.
- **Settings**: paychecks, backup file, restore, erase.

It works with no signal once it has been opened one time.

## Checks
```
node tools/check-core.js          # the money math (add --deep for 3,000 random budgets)
node tools/check-app.js           # the real app in a phone-size browser (needs Playwright)
```
Fonts: Literata and Atkinson Hyperlegible, SIL Open Font License (see `fonts/`).
