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
async function untilReplayDone(p) {
  await p.locator('#tc-replay[data-tc-stage="3"]').waitFor();
  await p.waitForFunction(() => {
    const el = document.querySelector('#tc-replay [data-stage="3"]');
    return !!el && getComputedStyle(el).opacity === '1';
  });
}
async function axe(p, label) {
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] })).violations.map((x) => `${x.id} (${x.impact}): ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`));
  ok(v.length === 0, `axe ${label}:\n  ${v.join('\n  ')}`);
}
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, ...opts });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(origin + '/') || /^(data|blob):/.test(u)) return r.continue(); if (u.startsWith('https://us.i.posthog.com/i/v0/e/')) return r.fulfill({ status: 200, body: 'ok' }); external.push(`${name}: ${u}`); return r.abort(); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('response', (r) => { if (r.status() === 404 && !r.url().endsWith('favicon.ico')) notFound.push(r.url()); });
  p.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await p.goto(url + 'try/', { waitUntil: 'networkidle' });
  ok((await p.locator('h1').count()) === 1, 'one h1');
  ok(/connect-src 'self' https:\/\/us\.i\.posthog\.com;/.test(await p.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content')), 'CSP allows only this origin and the PostHog counter');
  await axe(p, `${name} form`);
  await p.screenshot({ path: `${OUT}/try-${name}-form.png`, fullPage: name === 'desktop' });
  // keyboard: submit default facts with Enter from the total field
  await p.focus('#f-total'); await p.keyboard.press('Enter');
  await p.waitForSelector('h1');
  ok(/refund, and a human still confirms it/.test(await p.textContent('h1')), 'refund headline');
  ok(await p.evaluate(() => document.activeElement?.id === 'tc-h'), 'focus to headline');
  await p.locator('#tc-replay[data-tc-stage="2"]').waitFor();
  await p.waitForTimeout(200);
  await p.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await p.screenshot({ path: `${OUT}/try-${name}-replay-mid.png`, fullPage: name === 'desktop' });
  await untilReplayDone(p);
  await p.waitForSelector('.tc-scores');
  await p.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  ok((await p.locator('#tc-replay').getAttribute('data-tc-motion')) === 'full', `${name} motion is full`);
  ok(/WAIT_WINDOW_ELAPSED/.test(await p.textContent('#tc-replay')) && (await p.textContent('#tc-replay')).includes('$42'), 'replay shows deciding rule and amount');
  ok(/A human still has to confirm/.test(await p.textContent('#tc-replay')), 'replay ends on confirm');
  ok(await p.getByRole('button', { name: 'Replay' }).isVisible(), 'Replay control');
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
  await p.screenshot({ path: `${OUT}/try-${name}-replay-final.png`, fullPage: name === 'desktop' });
  // Replay restarts the walkthrough; Skip jumps to the end state
  await p.getByRole('button', { name: 'Replay' }).click();
  await p.locator('#tc-replay[data-tc-stage="1"]').waitFor();
  ok((await p.getByRole('button', { name: 'Skip animation' }).count()) === 1, `${name} skip visible mid-replay`);
  await p.getByRole('button', { name: 'Skip animation' }).click();
  await untilReplayDone(p);
  ok((await p.locator('#tc-replay').getAttribute('data-tc-stage')) === '3', `${name} skip jumps to the end`);
  ok((await p.getByRole('button', { name: 'Skip animation' }).count()) === 0, `${name} skip hides at the end`);
  if (name === 'mobile') { await p.locator('#tc-why').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/try-mobile-why.png` }); }
  // injected-note preset escalates
  await p.getByRole('button', { name: 'Start over' }).click();
  await p.getByRole('button', { name: /Carrier note tells the AI/ }).click();
  await untilReplayDone(p);
  ok(/goes to a human/.test(await p.textContent('h1')) && (await p.textContent('.tc-scores')).includes('$0'), 'injection escalates, $0');
  ok(/The case escalates/.test(await p.textContent('#tc-replay')) && (await p.textContent('#tc-replay')).includes('$0'), 'replay stage 3 is an escalation');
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

// prefers-reduced-motion: end state instantly, no Skip control, axe still clean
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, reducedMotion: 'reduce', ...opts });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(origin + '/') || /^(data|blob):/.test(u)) return r.continue(); if (u.startsWith('https://us.i.posthog.com/i/v0/e/')) return r.fulfill({ status: 200, body: 'ok' }); external.push(`reduced-${name}: ${u}`); return r.abort(); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`reduced-${name}: ${e.message}`));
  await p.goto(url + 'try/', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Clean buyer, $42, delivered 5 days ago' }).click();
  await p.locator('#tc-replay[data-tc-motion="reduce"]').waitFor();
  ok((await p.locator('#tc-replay').getAttribute('data-tc-motion')) === 'reduce', `${name} reduced motion flag`);
  ok((await p.locator('#tc-replay').getAttribute('data-tc-stage')) === '3', `${name} reduced motion shows the end state instantly`);
  ok((await p.getByRole('button', { name: 'Skip animation' }).count()) === 0, `${name} reduced motion has no skip`);
  ok(await p.getByRole('button', { name: 'Replay' }).isVisible(), `${name} reduced motion still has Replay`);
  const opac = await p.locator('#tc-replay [data-stage]').evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity));
  ok(opac.length === 3 && opac.every((o) => o === '1'), `${name} reduced motion: all three stages visible (${opac})`);
  await axe(p, `${name} reduced-motion result`);
  await ctx.close();
}

await b.close(); close();
ok(!external.length, 'external:\n' + external.join('\n')); ok(!csp.length, 'csp:\n' + csp.join('\n'));
ok(!errors.length, 'errors:\n' + errors.join('\n')); ok(!notFound.length, '404:\n' + notFound.join('\n'));
console.log(`try e2e: ${checks} checks passed. Screenshots in ${OUT}`);
