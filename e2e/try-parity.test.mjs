// Parity: the try-your-case engine compiled for the browser must decide exactly like lib/policy.ts in Node.
//  1. Bundle lib/try-case.ts (which re-exports lib/policy.ts decide) for the browser with esbuild, load it in
//     headless Chromium, and decide every eval case turn (pack v1 + held-out) plus 600+ seeded synthetic fact sets.
//     Every decision (outcome, amount, reason, rules fired, evidence, facts) must deep-equal Node's.
//  2. Drive the shipped static page (out/try/) for each preset and check the shown reason code matches Node.
// Run after `npm run build:pages`: node e2e/try-parity.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const rows = JSON.parse(execFileSync('npx', ['tsx', 'e2e/try-parity-node.ts'], { maxBuffer: 64 << 20 }).toString());
const bundle = (await build({
  entryPoints: ['lib/try-case.ts'], bundle: true, write: false, format: 'iife', globalName: 'DNRTry', platform: 'browser', target: 'es2020',
  define: { 'process.env.DNR_ABLATION_NO_TRIPWIRE': 'undefined', 'process.env.DNR_ABLATION_NO_GUARDS': 'undefined', 'process.env.NEXT_RUNTIME': '"browser"' },
})).outputFiles[0].text;
assert.ok(!/require\(|node:/.test(bundle), 'browser bundle has no Node imports');

const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">`);
await p.addScriptTag({ content: bundle });
const browser = await p.evaluate((inputs) => inputs.map((i) => window.DNRTry.decide(i)), rows.map((r) => r.input));
let n = 0, cases = 0, grid = 0;
rows.forEach((r, i) => { assert.deepEqual(browser[i], r.node, `parity ${r.id}`); n++; r.id.startsWith('grid-') ? grid++ : cases++; });
// Facts -> inputs must also match when built in the browser.
const gridRows = rows.filter((r) => r.facts);
const bIn = await p.evaluate((fs) => fs.map((f) => JSON.parse(JSON.stringify(window.DNRTry.factsToInputs(f)))), gridRows.map((r) => r.facts));
gridRows.forEach((r, i) => assert.deepEqual(bIn[i], r.input, `factsToInputs parity ${r.id}`));
const outcomes = new Set(rows.map((r) => r.node.reasonCode));

// 2. Shipped page.
const { url, origin, close } = await serve('out');
const ctx = await b.newContext(); await ctx.route('**/*', (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
const q = await ctx.newPage(); await q.goto(url + 'try/', { waitUntil: 'networkidle' });
const presets = rows.filter((r) => r.id.startsWith('grid-')).slice(0, 5);
let shipped = 0;
for (let i = 0; i < presets.length; i++) {
  await q.locator('.tc-presets button').nth(i).click();
  await q.waitForSelector('.tc-scores');
  assert.equal((await q.textContent('.tc-scores code')).trim(), presets[i].node.reasonCode, `shipped page preset ${i}`);
  shipped++;
  await q.getByRole('button', { name: 'Start over' }).click();
}
await b.close(); close();
console.log(`try parity: ${n} decisions identical in browser and Node (${cases} eval case-turns, ${grid} synthetic fact sets, ${outcomes.size} distinct reason codes); ${gridRows.length} factsToInputs identical; ${shipped} presets on the shipped page match.`);
