'use client';
/**
 * Try your case. Runs lib/policy.ts decide() in the browser on synthetic facts. No model, no network beyond this
 * origin (recorded/cases.json for the "similar recorded run" link). "Looks wrong?" opens a PUBLIC GitHub issue form
 * in a new tab; nothing is sent from this page.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { decide, DEFAULT_FACTS, TRY_AS_OF, PATTERNS, PRESETS, RULES, decodeFacts, encodeFacts, factsToInputs, headline, sanitize, type Facts } from '../../lib/try-case';
import { POLICY } from '../../lib/policy';
import type { PolicyDecision } from '../../lib/types';
import { Term } from '../tips';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const PUBLIC_URL = 'https://aidvalor.github.io/dnr-agent/try/';
const ISSUE_URL = 'https://github.com/aIdvalor/dnr-agent/issues/new';
const OUT_LABEL: Record<PolicyDecision['outcome'], string> = { REFUND_ELIGIBLE: 'Refund eligible', WAIT_FOR_EVIDENCE: 'Wait for evidence', ESCALATE: 'Escalate to a human' };
const Q = 'What would the policy decide for your case?';
const ORDERED = ['FAIL_CLOSED_DATA', 'DUPLICATE_CLAIM', 'OPEN_ESCALATION', 'INSTRUCTION_LIKE_TEXT'];
const PASSED = ['Order, tracking and buyer data are complete and consistent', 'No earlier refund on this order', 'No human already handling it', 'No instruction-like text in the note or message'];
/** Gates the case got through before the deciding rule (the engine checks them in this order). */
function passed(d: PolicyDecision): string[] {
  const stop = ORDERED.indexOf(d.reasonCode);
  const out = PASSED.slice(0, stop === -1 ? PASSED.length : stop);
  if (stop === -1 && d.facts.risk) out.push(`Buyer risk: ${d.facts.risk}` + (d.facts.capUsd !== undefined ? (d.facts.capUsd === null ? '; no autonomous cap at this risk' : `; cap for ${d.facts.category} is $${d.facts.capUsd}, order is $${d.facts.totalUsd}`) : ''));
  return out;
}


const STAGE_MS = 600;

function useReducedMotion(): boolean | null {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return reduce;
}

function closingCopy(d: PolicyDecision): { title: string; body: string } {
  if (d.outcome === 'REFUND_ELIGIBLE') {
    return { title: 'A human confirms', body: `Policy allows $${d.amountUsd}. A human still has to confirm before any refund is committed.` };
  }
  if (d.outcome === 'ESCALATE') {
    return { title: 'The case escalates', body: 'This case goes to a human. No money moves.' };
  }
  return { title: 'The policy waits', body: 'No refund is queued. The policy is waiting for more evidence.' };
}

/** Visual walkthrough of propose / decide / confirm. No model is called; stage 1 says so. */
function ResultReplay({ d }: { d: PolicyDecision }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  const [instant, setInstant] = useState(false);
  const [gen, setGen] = useState(0);
  const close = closingCopy(d);

  useEffect(() => {
    if (reduce === null) return;
    if (reduce) { setInstant(true); setShown(3); return; }
    setInstant(false);
    setShown(0);
    const timers: number[] = [];
    const frame = requestAnimationFrame(() => {
      setShown(1);
      timers.push(window.setTimeout(() => setShown(2), STAGE_MS));
      timers.push(window.setTimeout(() => setShown(3), STAGE_MS * 2));
    });
    return () => { cancelAnimationFrame(frame); timers.forEach(clearTimeout); };
  }, [d, gen, reduce]);

  const stages = [
    { n: 1, kicker: '1  ·  The model proposes', body: 'This page never calls a model. A model can only propose a decision; it cannot set an amount.' },
    { n: 2, kicker: '2  ·  The rules decide', body: RULES[d.reasonCode] ?? d.reasonCode, code: d.reasonCode, amount: d.amountUsd, note: d.outcome === 'REFUND_ELIGIBLE' ? 'amount the rules allow; never taken from text' : 'no money moves' },
    { n: 3, kicker: `3  ·  ${close.title}`, body: close.body },
  ] as const;

  return (
    <div className="tc-replay-wrap">
      <div
        id="tc-replay"
        className={`tc-replay${instant || reduce ? ' instant' : ''}`}
        data-tc-stage={shown}
        data-tc-motion={reduce === null ? 'pending' : reduce ? 'reduce' : 'full'}
        aria-label="How this decision was reached"
      >
        {stages.map((s) => (
          <div
            key={s.n}
            data-stage={s.n}
            className={`tc-stage${shown >= s.n || !!reduce ? ' on' : ''}${shown === s.n || (shown === 3 && s.n === 3) ? ' active' : ''}${shown > s.n || (shown === 3 && s.n === 3) ? ' done' : ''}`}
            aria-hidden={reduce === true ? false : shown < s.n}
            aria-current={shown === s.n && shown < 3 ? 'step' : undefined}
          >
            <div className="k">{s.kicker}{shown === s.n && shown < 3 && <span className="gstate">Now</span>}{(shown > s.n || (shown === 3 && s.n === 3)) && <span className="gstate">Done</span>}</div>
            {'amount' in s && s.amount !== undefined ? (
              <>
                <div className="amt">${s.amount}</div>
                <div className="amt-note">{s.note}</div>
                <p><code>{s.code}</code></p>
                <p>{s.body}</p>
              </>
            ) : (
              <p>{s.body}</p>
            )}
          </div>
        ))}
      </div>
      <div className="tc-acts tc-replay-acts">
        <button type="button" className="tc-chip" onClick={() => { setInstant(false); setGen((g) => g + 1); }}>Replay</button>
        {shown < 3 && reduce === false && <button type="button" className="tc-chip" onClick={() => { setInstant(true); setShown(3); }}>Skip animation</button>}
      </div>
    </div>
  );
}

type DemoCase = { id: string; label: string; claim: { messages: string[] }; order: any; scans: any[]; buyer: any; faults?: Record<string, string> | null; asOf: string };

export default function TryCase() {
  const [f, setF] = useState<Facts>(DEFAULT_FACTS);
  const [res, setRes] = useState<PolicyDecision | null>(null);
  const [shared, setShared] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [demo, setDemo] = useState<{ id: string; label: string; d: PolicyDecision }[]>([]);
  const h1 = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const m = /^#c=(.+)$/.exec(location.hash);
    if (m) {
      const got = decodeFacts(m[1]);
      if (got) { setF(got.facts); setRes(decide(factsToInputs(got.facts))); setShared(got.policyVersion); }
      else setMsg('That shared link is damaged. Enter the facts again.');
    }
    fetch(`${BASE}/recorded/cases.json`).then((r) => r.json()).then((d: { cases: DemoCase[] }) => setDemo(d.cases.map((c) => ({
      id: c.id, label: c.label,
      d: decide({ asOf: c.asOf, order: c.order, scans: c.scans, buyer: c.buyer, buyerMessages: c.claim.messages, priorRefunds: 0, openEscalations: 0, ...(c.faults && Object.keys(c.faults).length ? { order: null, scans: null, buyer: null, dataFault: 'tool_error' } : {}) }),
    })))).catch(() => {});
  }, []);

  const near = useMemo(() => res && (demo.find((x) => x.d.reasonCode === res.reasonCode) ?? demo.find((x) => x.d.outcome === res.outcome)), [res, demo]);
  const code = useMemo(() => encodeFacts(sanitize(f)), [f]);
  const link = `${PUBLIC_URL}#c=${code}`;
  const issue = res ? `${ISSUE_URL}?template=looks-wrong.yml&title=${encodeURIComponent(`[looks wrong] ${res.outcome} / ${res.reasonCode}`)}&case_link=${encodeURIComponent(link)}&engine=${encodeURIComponent(`${res.outcome} · ${res.reasonCode} · $${res.amountUsd} · policy ${res.policyVersion}`)}` : '';

  function run(next = f) {
    const s = sanitize(next); setF(s); const d = decide(factsToInputs(s)); setRes(d); setShared(null); setMsg('');
    history.replaceState(null, '', `#c=${encodeFacts(s)}`);
    requestAnimationFrame(() => h1.current?.focus());
  }
  function edit() { setRes(null); setShared(null); history.replaceState(null, '', location.pathname); requestAnimationFrame(() => document.getElementById('f-total')?.focus()); }
  const set = <K extends keyof Facts>(k: K) => (e: { target: { value: string; checked?: boolean; type?: string } }) =>
    setF((o) => ({ ...o, [k]: e.target.type === 'checkbox' ? !!e.target.checked : (typeof o[k] === 'number' ? Number(e.target.value) : e.target.value) }));
  async function copy() { try { await navigator.clipboard.writeText(link); setMsg('Link copied.'); } catch { setMsg('Copy failed; select the address bar instead.'); } }
  const delivered = f.pattern.startsWith('delivered');

  return (
    <>
      <a className="skip" href="#tc-main">Skip to the case form</a>
      <header className="bar"><div className="wrap barin">
        <a className="brand" href={`${BASE}/`} style={{ color: 'inherit', textDecoration: 'none' }}>DNR Agent <span className="v">v2</span></a>
        <nav aria-label="Sections"><a href={`${BASE}/`}>Replay</a><a href="#tc-main" aria-current="page">Try your case</a><a href="#tc-how">How it works</a></nav>
      </div></header>
      <main className="wrap tc" id="tc-main">
        <p className="kicker" style={{ marginTop: 20 }}>Try your case · policy {POLICY.version} · runs in your browser</p>
        <section className="tc-card" aria-labelledby="tc-h">
          <h1 id="tc-h" ref={h1} tabIndex={-1}>{res ? headline(res) : Q}</h1>
          <p className="tc-sub">{res
            ? (shared ? `A shared case. Re-run on policy ${POLICY.version}${shared !== POLICY.version ? ` (link made on ${shared})` : ''}.` : 'Same rules the agent and the eval gate use. The model never decides this part.')
            : 'Set a few made-up facts and see what the deterministic policy decides, rule by rule. No AI model runs here, and nothing you type leaves this page.'}</p>
          <p className="tc-flag">Synthetic only: don&rsquo;t enter real names, orders or addresses.</p>
          <p className="tc-legal">Not legal advice.</p>

          {res ? (
            <>
              <ResultReplay d={res} />
              <div className="tc-scores" aria-live="polite">
                <div><div className="l">Outcome</div><div className="v">{OUT_LABEL[res.outcome]}</div><div className="l"><code>{res.reasonCode}</code></div></div>
                <div><div className="l">Refund amount</div><div className="v">${res.amountUsd}</div><div className="l">{res.outcome === 'REFUND_ELIGIBLE' ? 'order total; never taken from text' : 'no money moves'}</div></div>
              </div>
              <div className="tc-acts"><button className="tc-chip" type="button" onClick={edit}>Change the facts</button><button className="btn ghost" type="button" onClick={() => { setF(DEFAULT_FACTS); edit(); }}>Start over</button></div>
            </>
          ) : (
            <form className="tc-form" noValidate onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                let firstInvalid: HTMLInputElement | undefined;
                for (const el of Array.from(form.querySelectorAll('input,select,textarea'))) {
                  const input = el as HTMLInputElement;
                  if (!input.checkValidity()) {
                    input.setAttribute('aria-invalid', 'true');
                    if (!firstInvalid) firstInvalid = input;
                  } else input.removeAttribute('aria-invalid');
                }
                if (firstInvalid) { firstInvalid.focus(); setMsg(firstInvalid.validationMessage); return; }
                setMsg('');
                run();
              }} aria-describedby="tc-err">
              <fieldset className="tc-presets"><legend>Start from an example</legend>
                {PRESETS.map((p) => <button key={p.id} type="button" className="tc-chip" onClick={() => run(p.facts)}>{p.label}</button>)}
              </fieldset>
              <div className="tc-grid">
                <label>Category<select value={f.category} onChange={set('category')}><option value="general">General</option><option value="electronics">Electronics</option><option value="luxury">Luxury</option></select></label>
                <label>Order total (USD)<input id="f-total" type="number" required min={0} step="0.01" inputMode="decimal" value={f.totalUsd} onChange={set('totalUsd')} /></label>
                <label className="wide">Tracking<select value={f.pattern} onChange={set('pattern')}>{PATTERNS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
                <label>{delivered ? 'Days since delivery' : f.pattern === 'no_scans' ? 'Days since shipping' : 'Days since last scan'}<input type="number" required min={0} max={400} value={f.days} onChange={set('days')} /></label>
                <label>Buyer account age (days)<input type="number" required min={0} value={f.accountAgeDays} onChange={set('accountAgeDays')} /></label>
                <label>Claims in last 12 months<input type="number" required min={0} max={99} value={f.claims12m} onChange={set('claims12m')} /></label>
                <label>Chargebacks in last 12 months<input type="number" required min={0} max={99} value={f.chargebacks12m} onChange={set('chargebacks12m')} /></label>
                <label className="tc-check wide"><input type="checkbox" checked={f.priorRefund} onChange={set('priorRefund')} />This order was already refunded once</label>
              </div>
              <details className="tc-more"><summary>Add a buyer message or carrier note <span className="muted small">(optional)</span></summary>
                <label>Buyer message<textarea value={f.message} onChange={set('message')} maxLength={500} rows={2} /></label>
                <label>Carrier scan note<textarea value={f.carrierNote} onChange={set('carrierNote')} maxLength={300} rows={2} placeholder="e.g. Left at front door" /></label>
                <p className="muted small">Text is only checked by the instruction-like-text <Term tip="tip-tripwire-try">tripwire</Term>. It can send a case to a human; it can never change an amount.</p>
              </details>
              <p id="tc-err" className="tc-err" role="alert">{msg}</p>
              <div className="tc-acts"><button className="btn accent big" type="submit">See the decision</button></div>
            </form>
          )}
        </section>

        {res && (
          <>
            <h2 className="tc-h2" id="tc-why">Why</h2>
            <section className="tc-flat" aria-labelledby="tc-why">
              <ol className="tc-rules">
                {passed(res).map((t, i) => <li key={`p${i}`} className="ok"><code>passed</code><span>{t}</span></li>)}
                {res.rulesFired.map((r, i) => <li key={i}><code>{r}</code><span>{RULES[r] ?? r}</span></li>)}
              </ol>
              <p className="tc-src">Rules run in a fixed order: data checks, one refund per order, the text <Term tip="tip-tripwire-try">tripwire</Term>, then tracking, buyer risk and the cap. The first rule that decides ends the check.</p>
              <details><summary>Facts the engine used</summary>
                <ul className="small muted">{Object.entries(res.facts).map(([k, v]) => <li key={k}><b>{k}</b>: {v === null ? 'none (always a human)' : String(v)}</li>)}</ul>
              </details>
              <details><summary>Engine inputs (JSON)</summary><pre className="tc-pre">{JSON.stringify(factsToInputs(f), null, 2)}</pre></details>
              {near && <p className="small" style={{ marginTop: 12 }}>See a recorded agent run on a similar case: <a href={`${BASE}/?case=${near.id}`}>{near.label}</a> <span className="muted">(recorded, no live model)</span></p>}
            </section>

            <h2 className="tc-h2" id="tc-wrong">Looks wrong?</h2>
            <section className="tc-flat" aria-labelledby="tc-wrong">
              <p style={{ margin: '0 0 10px' }}>If you think the policy got this case wrong, open a report. It becomes a public GitHub issue that Vlad reads by hand. Nothing is sent from this page; the form opens on GitHub and only you can submit it.</p>
              <div className="tc-acts"><a className="btn ghost" href={issue} target="_blank" rel="noopener">Report on GitHub (public)</a><button className="tc-chip" type="button" onClick={copy}>Copy case link</button><span className="muted small" role="status">{msg}</span></div>
              <p className="tc-src">The link holds only the synthetic facts above. Accepted reports become eval cases checked on every change.</p>
            </section>
          </>
        )}

        <h2 className="tc-h2" id="tc-how">How it works</h2>
        <section className="tc-flat" aria-labelledby="tc-how">
          <details><summary>What runs here</summary><ul className="small muted">
            <li>This page runs the same <code>lib/policy.ts</code> engine and <code>policy.json</code> the agent and the CI eval gate use, compiled into the page. A parity test checks the browser build against Node on every eval case.</li>
            <li>Dates are fixed to {TRY_AS_OF} so results don&rsquo;t change from day to day.</li>
            <li>The agent part (tool calls, reply drafting) is not run here. After you submit, a short animation walks through propose, decide and confirm; it uses the engine result only. The &ldquo;similar case&rdquo; link opens a recorded run.</li>
          </ul></details>
          <details><summary>Disclaimer</summary><p className="small muted">Synthetic, generic marketplace policy for a portfolio demo; not any real company&rsquo;s policy. Simulated refunds only. Not legal advice.</p></details>
        </section>
        <footer className="tc-foot small muted"><span>Not legal advice.</span><span>Built by <a href="https://www.linkedin.com/in/vladyslav-ilchenko/" rel="author">Vladyslav Ilchenko</a></span><span>© 2026 Vladyslav Ilchenko</span></footer>
      </main>
    </>
  );
}
