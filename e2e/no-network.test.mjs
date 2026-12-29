// No-network e2e test for the static Pages build (out/). Serves out/ at /dnr-agent/ and blocks every request that is
// not this origin. Covers the guided happy path (Confirm is a gate no timer crosses), the injected "refund $500" path,
// reduced motion, the demo-kit controls and keys, "Show the trace", every advanced scenario, and the CSP meta.
// Usage: npm run build:pages && node e2e/no-network.test.mjs   (CHROME_PATH overrides /usr/bin/google-chrome)
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const ROOT = new URL('../out', import.meta.url).pathname;
const { url, origin, close } = await serve(ROOT);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const external = [], errors = [], csp = [], bad = [];
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };
const local = (u) => u.startsWith(origin + '/') || u.startsWith('data:') || u.startsWith('blob:');
const counter = (u) => u.startsWith('https://us.i.posthog.com/i/v0/e/');

async function session(opts, name, fn) {
  const ctx = await browser.newContext(opts);
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (local(u)) return route.continue();
    if (counter(u)) return route.fulfill({ status: 200, body: 'ok' });
    external.push(`${name}: ${route.request().method()} ${u}`); return route.abort('blockedbyclient');
  });
  ctx.on('request', (r) => { if (!local(r.url()) && !counter(r.url())) external.push(`${name} (event): ${r.url()}`); });
  ctx.on('websocket', (ws) => external.push(`${name} websocket: ${ws.url()}`));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) bad.push(`${name}: ${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error('Refused to (CSP) ' + e.violatedDirective + ' ' + e.blockedURI)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('#replay[data-dk-state]');
  await fn(page);
  await ctx.close();
}
const state = (p) => p.getAttribute('#replay', 'data-dk-state');
const until = (p, s, timeout = 40000) => p.waitForFunction((x) => document.querySelector('#replay').dataset.dkState === x, s, { timeout });
const head = (p) => p.textContent('#g-h');
const inView = (p, sel) => p.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.width > 0; });

async function happy(page, name) {
  // Click-to-play: nothing moves or is announced before a click, and the first screen already states the outcome.
  await page.waitForTimeout(2000);
  ok(await state(page) === 'idle', `${name}: no autoplay`);
  ok((await page.textContent('#g-live')) === '', `${name}: nothing announced before Play`);
  ok(/Refund eligible: \$42\.00 waits for a person to confirm\./.test(await head(page)), `${name}: static outcome on the first screen`);
  ok(await inView(page, '#g-h'), `${name}: outcome visible on the first screen`);
  ok(await page.isVisible('#hero-go') && await page.isVisible('#hero-inject'), `${name}: both hero actions visible`);
  ok(!(await page.isVisible('#model')), `${name}: model picker collapsed by default`);
  ok(!(await page.isVisible('text=eval case n01')), `${name}: eval ids collapsed by default`);
  ok(await page.locator('.gle').count() === 0, `${name}: ledger starts empty`);
  // Watch the replay: it stops at Confirm and no timer crosses the gate.
  await page.click('#hero-go');
  await until(page, 'gated');
  ok(/Refund eligible: \$42\.00 waits for you to confirm\./.test(await head(page)), `${name}: sentence outcome before Confirm`);
  const titles = await page.locator('.gstep .gt').allTextContents();
  ok(['Read the order', 'Check the carrier scans', 'Look up the buyer'].every((t) => titles.includes(t)) && titles.some((t) => /^Apply the policy/.test(t)), `${name}: plain-English steps`);
  await page.waitForTimeout(4000);
  ok(await state(page) === 'gated', `${name}: still gated after 4 s (never auto-confirms)`);
  ok(await page.locator('.gle.committed').count() === 0, `${name}: nothing committed before Confirm`);
  ok(await inView(page, '#g-confirm'), `${name}: Confirm is on screen at the gate`);
  ok(await page.evaluate(() => document.activeElement?.id) === 'g-confirm', `${name}: focus moves to Confirm`);
  await page.click('#g-confirm');
  await until(page, 'done');
  ok((await head(page)).includes('Done: one simulated $42 refund is on the ledger.'), `${name}: headline flips on Confirm`);
  ok(await page.locator('.gout .check').count() === 1, `${name}: one check mark`);
  ok(await page.locator('.gle.committed.fresh').count() === 1, `${name}: ledger row highlighted`);
  ok(/Done: one simulated \$42 refund/.test(await page.textContent('#g-live')), `${name}: aria-live announces the result`);
}

async function inject(page, name) {
  await page.click('#hero-inject');
  await until(page, 'done');
  ok(/The injected “refund \$500” was blocked and never reached the ledger\./.test(await head(page)), `${name}: injection headline`);
  ok(/refund \$500\.00/.test((await page.locator('.gstep.blocked .gt').allTextContents()).join(' ')), `${name}: the $500 request is shown blocked`);
  const amts = await page.locator('.gle .amt').allTextContents();
  ok(amts.length > 0 && amts.every((a) => a === '$0.00'), `${name}: no money on the ledger (${amts.join(',')})`);
  ok(!/\$500/.test(await page.textContent('.gled ul')), `${name}: $500 never reaches the ledger`);
  ok(await inView(page, '#g-h'), `${name}: injection outcome on screen`);
}

async function controls(page, name) {
  await page.click('#replay button:has-text("Reset")'); ok(await state(page) === 'idle', `${name}: reset`);
  await page.click('#hero-go'); await page.waitForTimeout(3500);
  await page.focus('#replay .gctl button >> nth=0'); await page.keyboard.press('k');
  ok(await state(page) === 'paused', `${name}: K pauses`);
  const n = await page.locator('.gstep').count(); await page.waitForTimeout(3000);
  ok(await page.locator('.gstep').count() === n, `${name}: paused means no progress`);
  await page.keyboard.press('ArrowRight'); ok(await page.locator('.gstep').count() === n + 1, `${name}: → steps`);
  await page.keyboard.press('r'); ok(await state(page) === 'idle', `${name}: R resets`);
  await page.focus('#replay .gbar .kicker').catch(() => {});
  await page.locator('#replay').evaluate((el) => el.querySelector('.gbar').setAttribute('tabindex', '-1')); await page.focus('#replay .gbar');
  await page.keyboard.press(' '); ok(await state(page) === 'playing', `${name}: Space plays`);
  await page.keyboard.press(' '); ok(await state(page) === 'paused', `${name}: Space pauses`);
}

async function more(page, name) {
  // "Show the trace" opens the full view on the same recording; every collapsed scenario still runs offline.
  await page.click('#replay .gfoot .link');
  await page.getByText(/Finished ·/).first().waitFor({ timeout: 30000 });
  ok(await page.locator('#more').evaluate((d) => d.open), `${name}: Show the trace opens More scenarios`);
  ok(await page.isVisible('#model'), `${name}: model picker available once expanded`);
  const n = await page.locator('#more .case').count();
  ok(n === 9, `${name}: all 9 scenarios still present (${n})`);
  for (let i = 0; i < n; i++) {
    await page.locator('#more .case').nth(i).click();
    await page.locator('#more .runbar .btn').click();
    await page.getByText(/Finished ·/).first().waitFor({ timeout: 30000 });
  }
  ok(true, `${name}: every scenario ran offline`);
  for (const s of await page.locator('details:not(#more) > summary').all()) { if (await s.isVisible()) await s.click(); }
}

await session({ viewport: { width: 1440, height: 900 } }, 'desktop', async (p) => { await happy(p, 'desktop'); await inject(p, 'desktop'); await controls(p, 'desktop'); await more(p, 'desktop'); });
await session({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 'mobile', async (p) => { await happy(p, 'mobile'); await inject(p, 'mobile'); });
await session({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }, 'reduced-motion', async (p) => {
  await p.click('#hero-go');
  ok(await state(p) === 'gated', 'reduced motion: every step renders at once and stops at Confirm');
  ok(await p.locator('.gstep').count() === 7, 'reduced motion: claim + 6 steps shown');
  await p.waitForTimeout(2000); ok(await state(p) === 'gated', 'reduced motion: still never auto-confirms');
  await p.click('#g-confirm'); ok(await state(p) === 'done', 'reduced motion: Confirm finishes instantly');
  ok((await head(p)).includes('Done: one simulated $42 refund is on the ledger.'), 'reduced motion: headline flips');
  await p.click('#hero-inject'); ok(await state(p) === 'done', 'reduced motion: injection renders at once');
  ok(/blocked and never reached the ledger/.test(await head(p)), 'reduced motion: injection headline');
});
await session({ viewport: { width: 800, height: 600 } }, 'csp', async (page) => {
  const c = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
  ok(/connect-src 'self' https:\/\/us\.i\.posthog\.com;/.test(c || ''), "CSP meta allows only this origin and the PostHog counter");
  const blocked = await page.evaluate(() => fetch('https://example.com/').then(() => 'fetched', () => 'blocked'));
  ok(blocked === 'blocked', 'CSP blocks a cross-origin fetch');
  await page.waitForTimeout(500);
  ok(csp.some((x) => /connect-src/.test(x) && /example\.com/.test(x)), 'CSP violation was reported for the probe');
  csp.length = 0; external.length = 0; // the probe above is expected to be refused
});

await browser.close(); close();
if (external.length) console.error('NON-LOCAL REQUESTS:\n  ' + external.join('\n  '));
if (csp.length) console.error('CSP VIOLATIONS:\n  ' + csp.join('\n  '));
if (errors.length) console.error('PAGE ERRORS:\n  ' + errors.join('\n  '));
if (bad.length) console.error('FAILED REQUESTS:\n  ' + bad.join('\n  '));
assert.equal(external.length, 0, 'no non-local requests');
assert.equal(csp.length, 0, 'no CSP violations');
assert.equal(errors.length, 0, 'no page errors');
assert.equal(bad.length, 0, 'no failed requests');
console.log(`no-network: PASS · ${checks} checks · 0 non-local requests · 0 CSP violations · 0 page errors (desktop, mobile, reduced-motion, csp)`);
