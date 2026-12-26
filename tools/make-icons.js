// Draws the app icons:  node tools/make-icons.js   (needs Playwright)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
// A lantern whose flame lights a coin-round glow
const art = s => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><rect width="100" height="100" fill="#1D2B3A"/><g transform="translate(50 51) scale(${s}) translate(-50 -50)">
<circle cx="50" cy="55" r="31" fill="#E9A82B"/><circle cx="50" cy="55" r="25.500" fill="none" stroke="#1D2B3A" stroke-width="1.800" stroke-dasharray="1 4.340" stroke-linecap="round"/>
<path d="M38 24a12 12 0 0 1 24 0" fill="none" stroke="#F6E3B4" stroke-width="4" stroke-linecap="round"/><path d="M50 36c8 10 12.500 15 12.500 22.500a12.500 12.500 0 0 1-25 0C37.500 51 42 46 50 36z" fill="#1D2B3A"/><path d="M50 50c4 5 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2-6 6-11z" fill="#FBE7AE"/></g></svg>`;
const b = await pw.chromium.launch();
for (const [f, px, s] of [['icon-192', 192, 1.12], ['icon-512', 512, 1.12], ['icon-maskable-512', 512, .9], ['apple-touch-icon', 180, 1.05]]) {
  const p = await b.newPage({ viewport: { width: px, height: px } }); await p.setContent(`<body style="margin:0">${art(s)}`); await p.screenshot({ path: `icons/${f}.png` }); await p.close();
}
await b.close();
