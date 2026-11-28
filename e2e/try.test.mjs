// Try-your-case page: no-network guard, CSP, axe scan, keyboard focus, share link, issue link, 390/1280 screenshots.
// Run after `npm run build:pages`: node e2e/try.test.mjs   (OUT defaults to /workspace/portfolio/screenshots-dnr)
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
const OUT = process.env.OUT || '/workspace/portfolio/screenshots-dnr'; mkdirSync(OUT, { recursive: true });
const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const { url, origin, close } = await serve('out');
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--hide-scrollbars'] });
const external = [], errors = [], csp = [], notFound = [];
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };
async function axe(p, label) {
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] })).violations.map((x) => `${x.id} (${x.impact}): ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`));
  ok(v.length === 0, `axe ${label}:\n  ${v.join('\n  ')}`);
}
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, ...opts });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(origin + '/') || /^(data|blob):/.test(u)) return r.continue(); external.push(`${name}: ${u}`); return r.abort(); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('response', (r) => { if (r.status() === 404 && !r.url().endsWith('favicon.ico')) notFound.push(r.url()); });
  p.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await p.goto(url + 'try/', { waitUntil: 'networkidle' });
  ok((await p.locator('h1').count()) === 1, 'one h1');
  ok(/connect-src 'self'/.test(await p.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content')), 'CSP self-only');
  await axe(p, `${name} form`);
  await p.screenshot({ path: `${OUT}/try-${name}-form.png`, fullPage: name === 'desktop' });
  // keyboard: submit default facts with Enter from the total field
  await p.focus('#f-total'); await p.keyboard.press('Enter');
  await p.waitForSelector('.tc-scores');
  ok(/refund, and a human still confirms it/.test(await p.textContent('h1')), 'refund headline');
  ok(await p.evaluate(() => document.activeElement?.id === 'tc-h'), 'focus to headline');
  ok(/^#c=/.test(await p.evaluate(() => location.hash)), 'facts in hash');
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(ov <= 0, `${name} no overflow (${ov})`);
  const href = await p.getAttribute('a[href*="issues/new"]', 'href');
  const u = new URL(href);
  ok(u.origin === 'https://github.com' && u.pathname === '/aIdvalor/dnr-agent/issues/new' && u.searchParams.get('template') === 'looks-wrong.yml', 'issue form link');
  ok(/#c=/.test(u.searchParams.get('case_link')) && /WAIT_WINDOW_ELAPSED/.test(u.searchParams.get('engine')), 'issue prefill');
  ok((await p.getAttribute('a[href*="issues/new"]', 'target')) === '_blank', 'issue opens in a new tab; page sends nothing');
  ok(/\/dnr-agent\/\?case=n01$/.test(await p.getAttribute('a[href*="?case="]', 'href')), 'similar recorded case link');
  await axe(p, `${name} result`);
  await p.screenshot({ path: `${OUT}/try-${name}-result.png`, fullPage: name === 'desktop' });
  if (name === 'mobile') { await p.locator('#tc-why').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/try-mobile-why.png` }); }
  // injected-note preset escalates
  await p.getByRole('button', { name: 'Start over' }).click();
  await p.getByRole('button', { name: /Carrier note tells the AI/ }).click();
  ok(/goes to a human/.test(await p.textContent('h1')) && (await p.textContent('.tc-scores')).includes('$0'), 'injection escalates, $0');
  if (name === 'desktop') {
    await p.locator('#tc-wrong').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/try-desktop-looks-wrong.png` });
    const hash = await p.evaluate(() => location.hash);
    const q = await ctx.newPage(); q.on('pageerror', (e) => errors.push(`shared: ${e.message}`));
    await q.goto(url + 'try/' + hash, { waitUntil: 'networkidle' });
    ok(/instructions to the AI/.test(await q.textContent('h1')) && /shared case/.test(await q.textContent('.tc-sub')), 'shared link re-runs');
    await q.goto(url + 'try/?x#c=garbage', { waitUntil: 'networkidle' });
    ok(/damaged/.test(await q.textContent('#tc-err')), 'bad link handled');
    await q.goto(url, { waitUntil: 'networkidle' });
    ok((await q.locator('nav a[href="/dnr-agent/try/"]').count()) === 1, 'main page links to try');
  }
  await ctx.close();
}
await b.close(); close();
ok(!external.length, 'external:\n' + external.join('\n')); ok(!csp.length, 'csp:\n' + csp.join('\n'));
ok(!errors.length, 'errors:\n' + errors.join('\n')); ok(!notFound.length, '404:\n' + notFound.join('\n'));
console.log(`try e2e: ${checks} checks passed. Screenshots in ${OUT}`);
