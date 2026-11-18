// Screenshots + replay loop of the guided replay, from the static build (out/), no network beyond this origin.
// Writes dnr-v1i-*.png and dnr-v1i-replay-loop.mp4 to OUT (default /workspace/portfolio/ux-interactive-shots). Needs ffmpeg.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { serve } from './serve.mjs';
const OUT = process.env.OUT || '/workspace/portfolio/ux-interactive-shots';
mkdirSync(OUT, { recursive: true });
const { url, origin, close } = await serve(new URL('../out', import.meta.url).pathname);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--hide-scrollbars'] });
const block = (ctx) => ctx.route('**/*', (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
const until = (p, s) => p.waitForFunction((x) => document.querySelector('#replay').dataset.dkState === x, s, { timeout: 40000 });
async function open(opts) { const c = await b.newContext(opts); await block(c); const p = await c.newPage(); await p.goto(url, { waitUntil: 'networkidle' }); await p.waitForSelector('#replay[data-dk-state]'); await p.waitForTimeout(300); return [c, p]; }

for (const [tag, opts] of [['desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }], ['mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const [c, p] = await open(opts);
  await p.screenshot({ path: `${OUT}/dnr-v1i-${tag}-first.png` });
  await p.click('#hero-go'); await until(p, 'gated'); await p.waitForTimeout(900); await p.mouse.move(0, 0);
  await p.screenshot({ path: `${OUT}/dnr-v1i-${tag}-gate.png` });
  await p.click('#g-confirm'); await until(p, 'done'); await p.waitForTimeout(1800); await p.mouse.move(0, 0);
  await p.screenshot({ path: `${OUT}/dnr-v1i-${tag}-confirmed.png` });
  await p.evaluate(() => scrollTo(0, 0)); await p.click('#hero-inject'); await until(p, 'done'); await p.waitForTimeout(600); await p.mouse.move(0, 0);
  if (tag === 'desktop') await p.evaluate(() => scrollTo(0, 0));
  await p.screenshot({ path: `${OUT}/dnr-v1i-${tag}-injection.png` });
  await c.close();
}

// Loop: one frame per replay step (deterministic via Step), held for a readable time, then ffmpeg -> MP4.
const fdir = '/tmp/dnr-v1i-frames'; rmSync(fdir, { recursive: true, force: true }); mkdirSync(fdir, { recursive: true });
const [vc, vp] = await open({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1 });
const list = []; let n = 0;
const frame = async (hold) => { await vp.mouse.move(0, 0); await vp.waitForTimeout(350); const f = `${fdir}/f${String(n++).padStart(3, '0')}.png`; await vp.screenshot({ path: f }); list.push(`file '${f}'`, `duration ${hold}`); };
const stepAll = async (holds) => { for (const h of holds) { await vp.click('#replay .gctl button:has-text("Step")'); await frame(h); } };
await frame(2.2);                                  // first screen: static outcome, two actions
await stepAll([1.4, 1.3, 1.3, 1.3, 1.5, 1.4, 1.4]); // claim + 6 plain-English steps
await vp.click('#replay .gctl button:has-text("Step")'); await frame(2.4); // outcome + Confirm (gate)
await vp.click('#g-confirm'); await until(vp, 'done'); await vp.waitForTimeout(400); await frame(2.6);
await vp.click('#hero-inject'); await vp.waitForTimeout(60); await vp.click('#replay .gctl button >> nth=0'); // pause after the first step
await vp.evaluate(() => scrollTo(0, 0)); await frame(1.6);
await stepAll([1.2, 1.2, 1.2, 1.4, 1.9, 1.9, 3.0]);
list.push(list[list.length - 2]);
writeFileSync(`${fdir}/list.txt`, list.join('\n') + '\n');
await vc.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${fdir}/list.txt`, '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2:color=white,fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', '-an', `${OUT}/dnr-v1i-replay-loop.mp4`]);
await b.close(); close();
console.log('shots written to', OUT, '· frames', n);
