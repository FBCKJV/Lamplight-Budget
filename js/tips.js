// Tips: one short answer per question. To add one, copy a line.
// q: the question. a: the steps. go: 'act:x' opens that form, 'tab:x' that screen. out: true hides it inside Lamplight.
export const TIPS = [
  ['Pay', [
    { q: 'Put in two paychecks', a: ['Tap Add pay and name the first one, like Dad. Pick how often it comes and one payday.', 'Tap Add pay again for the second one.', 'They can be on different paydays. Each bill goes under the check that comes before it’s due.'], go: 'act:paynew' },
    { q: 'My check came in different this time', a: ['On Plan, find Money in and tap the paycheck.', 'Type what it really came to. That changes only this one check.'], go: 'tab:plan' },
    { q: 'My pay changes every time', a: ['In Add pay, turn on The amount changes. You’ll be asked what it came to each payday.', 'No set payday at all? Pick No set payday under How often.'], go: 'act:paynew' },
    { q: 'Add a side job, gift or refund', a: ['On Plan, tap Add money and type in what came in.'], go: 'act:moneynew' }
  ]],
  ['Bills', [
    { q: 'Add a bill', a: ['Tap Add a bill. Put in the name, amount and due date.', 'Pick how often it comes. The next one shows up by itself when you tick this one off.', 'Don’t know the amount yet? Leave it empty.', 'Already paid one that should repeat? Tap it, pick how often, and tap Save.'], go: 'act:billnew' },
    { q: 'Mark a bill paid', a: ['Tap the circle beside it on Plan or Bills.', 'Ticked it by mistake? Tap the circle again. It’s under Bills, then Paid.'], go: 'tab:bills' },
    { q: 'Pay a bill from a different check', a: ['Tap the bill. Under Pay it from which check?, pick another one.', 'It warns you if that’s after the bill is late.'], go: 'tab:bills' },
    { q: 'Split a big bill between two checks', a: ['Add it as two bills, like Rent 1 and Rent 2, with half the amount on each.', 'On each one, pick the check it comes from.'], go: 'act:billnew' },
    { q: 'See if we’ll be short later', a: ['Open Bills, then 3 months. A check that doesn’t cover its bills says short.', 'Tap it to see what’s in it.'], go: 'tab:bills' }
  ]],
  ['Spending', [
    { q: 'Set aside money for groceries, gas and fun', a: ['Open Spending. Give each category an amount for every paycheck.', 'Giving can be a percent of the check instead.', 'Want extra to build up? Tap the category, then Change it, and turn on Carry leftovers over.'], go: 'tab:spending' },
    { q: 'Put in something we bought', a: ['Tap Spent at the bottom. Type the amount and pick the category.', 'It tells you how much is left.'], go: 'act:spend' },
    { q: 'Scan a receipt, bill or pay stub', a: ['Tap Scan a receipt at the top of Spent. Adding a bill or money has a scan button too.', 'Lay it flat in good light. A screenshot reads best.', 'Always check the amount before you save.'], go: 'act:spend' },
    { q: 'We went over in one category', a: ['Open Spending and tap Move money.', 'Take it from a category that has some left.'], go: 'tab:spending' },
    { q: 'Fix or delete something I put in', a: ['Open Spending and look under Recent.', 'Tap it to change it or delete it.'], go: 'tab:spending' },
    { q: 'See where the money went', a: ['Open Spending, then Month report.', 'At the bottom you can print it or save it as a spreadsheet.'], go: 'act:spendview:report' }
  ]],
  ['Savings and debt', [
    { q: 'Save for something', a: ['Open Goals and tap Add a savings goal.', 'Put in how much you need and what to set aside each paycheck.', 'On payday, tick it on Plan once you’ve moved the money.'], go: 'act:goalnew' },
    { q: 'Pay off a debt sooner', a: ['Open Goals and tap Add a debt. Its monthly payment is added to your bills.', 'Under Payoff plan, tap Pay extra each paycheck. It shows about when you’ll be done.'], go: 'tab:goals' }
  ]],
  ['Keeping it safe', [
    { q: 'Keep my budget if I lose my phone', out: true, a: ['Open Settings and sign in with Google. It saves to your own Google Drive.', 'On a new phone, sign in with the same account and it’s all there.'], go: 'act:settings' },
    { q: 'Use it on two phones', out: true, a: ['Sign in with the same Google account on both.', 'Anyone who can sign in to that account can see the budget.'], go: 'act:settings' },
    { q: 'Put it on my home screen', out: true, a: ['Android: open it in Chrome, tap the three dots, then Add to Home screen.', 'iPhone: open it in Safari, tap Share, then Add to Home Screen.'] },
    { q: 'I messed something up', a: ['Open Settings and tap Go back to an earlier day. It keeps the last few days you used it.'], go: 'act:settings' },
    { q: 'It looks out of date', out: true, a: ['Close the app and open it twice.'] }
  ]]
];
