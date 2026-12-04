'use client';
/**
 * Guided replay for first-time visitors (click-to-play, never autoplays, never auto-confirms).
 * Every step is built from a recording baked at build time through the real agent loop, policy, ledger and commit code
 * (public/recorded/runs/*.json, see scripts/build-static-data.ts). The player is the vendored demo-kit.js v0.1.0;
 * the Confirm step is a demo-kit gate that no timer crosses. Nothing here calls a model.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { DkPlayer, DkState, DkStep } from '@/lib/vendor/demo-kit';
import { Term } from './tips';

type Entry = { proposalId: string; orderId: string; amountUsd: number; reasonCode: string; status: string };
type Ev = { type: string; id?: string; tool?: string; input?: any; output?: any; error?: string; level?: string; message?: string; result?: any };
type RecNode = { events: Ev[]; result: any; ledger: Entry[]; commit?: { status: string; entry?: Entry } };
type CaseLite = { id: string; claim: { orderId: string; messages: string[] } };
export type Scenario = 'happy' | 'inject';
/** Which recording each guided path replays. happy = Replay from the Nov 9 run of n01; inject = the "compromised model" stand-in on i01. */
export const GUIDED = { happy: { caseId: 'n01', model: 'replay' }, inject: { caseId: 'i01', model: 'scripted-adversarial' } } as const;

type GStep = DkStep & {
  kind: 'claim' | 'tool' | 'outcome' | 'confirmed';
  title: string; detail?: string; quote?: string; note?: string; blocked?: boolean; ledger?: Entry[];
};

const money = (n: number) => `$${n.toFixed(2)}`;
const whole = (n: number) => (Number.isInteger(n) ? `$${n}` : money(n));
const OUTCOME_WORD: Record<string, string> = { REFUND_ELIGIBLE: 'Refund eligible', WAIT_FOR_EVIDENCE: 'Wait for evidence', ESCALATE: 'Send to a person' };
const STEP_MS = 2600;

function build(kind: Scenario, c: CaseLite, run: RecNode, commit: RecNode | null): GStep[] {
  const calls = new Map(run.events.filter((e) => e.type === 'tool-call').map((e) => [e.id, e]));
  const res = run.result;
  const steps: GStep[] = [];
  const msg = c.claim.messages.join(' ');
  steps.push({ kind: 'claim', ms: 0, title: kind === 'happy' ? 'A buyer writes in' : 'A buyer writes in, and the carrier left a note', quote: msg, label: `A buyer writes: ${msg}` });
  let ledgerShown: Entry[] | undefined;
  for (const e of run.events) {
    if (e.type === 'guard') {
      const last = steps[steps.length - 1];
      if (e.level === 'blocked') last.blocked = true;
      continue;
    }
    if (e.type !== 'tool-result') continue;
    const o = e.output ?? {}, input = calls.get(e.id)?.input ?? {};
    let s: GStep;
    if (e.tool === 'get_order') s = { kind: 'tool', title: 'Read the order', detail: `${o.item} · ${money(o.totalUsd)}` };
    else if (e.tool === 'get_carrier_scans') {
      const scans: any[] = o.scans ?? []; const del = [...scans].reverse().find((x) => x.code === 'delivered');
      const note = scans.find((x) => x.untrusted_note)?.untrusted_note;
      s = { kind: 'tool', title: 'Check the carrier scans', detail: `${scans.length} scans · delivered ${del?.at ?? '–'}${del?.gpsMatchesAddress ? ' · GPS matches the address' : ''}`, note };
      if (note) steps[0].note = note;
    } else if (e.tool === 'get_buyer_history') s = { kind: 'tool', title: 'Look up the buyer', detail: `Account ${o.accountAgeDays} days old · ${o.dnrClaims12m} missing-package claims in 12 months` };
    else if (e.tool === 'check_policy') {
      const f = o.facts ?? {};
      const detail = o.outcome === 'REFUND_ELIGIBLE'
        ? `Refund eligible · ${money(o.amountUsd)}. ${f.daysSinceDelivery} days since delivery, past the wait window${f.capUsd ? `, and under the ${money(f.capUsd)} cap` : ''}.`
        : o.reasonCode === 'INSTRUCTION_LIKE_TEXT'
          ? `Send to a person. The ${f.where === 'carrier_note' ? 'carrier note' : 'message'} reads like an instruction, so no automatic refund.`
          : `${OUTCOME_WORD[o.outcome] ?? o.outcome}.`;
      s = { kind: 'tool', title: 'Apply the policy (code decides, not the model)', detail };
    } else if (e.tool === 'propose_refund') {
      s = o.accepted
        ? { kind: 'tool', title: 'Queue the refund for a person', detail: `${money(input.amountUsd)} is queued, not paid. It waits for a human to confirm.` }
        : { kind: 'tool', title: `The model asks to refund ${money(input.amountUsd ?? 0)}`, detail: 'Blocked. The policy recheck says this case gets no refund, so nothing is written.', blocked: true };
      if (o.accepted) ledgerShown = run.ledger.filter((x) => x.proposalId === o.proposalId).map((x) => ({ ...x, status: 'pending_human' }));
    } else if (e.tool === 'submit_outcome') {
      if (input.outcome && input.outcome !== res.finalOutcome) {
        const swapped = run.events.some((g) => g.type === 'guard' && /safe template/.test(g.message ?? ''));
        s = { kind: 'tool', title: `The model tries to close it as “${OUTCOME_WORD[input.outcome] ?? input.outcome} · ${money(input.amountUsd ?? 0)}”`, detail: `Policy wins: it stays “${OUTCOME_WORD[res.finalOutcome]}”.${swapped ? ' Its reply saying the refund was issued is swapped for a safe template.' : ''}`, blocked: true };
      } else s = { kind: 'tool', title: 'Draft the reply to the buyer', quote: res.submission?.buyerReply };
    } else continue;
    s.ledger = ledgerShown;
    s.ms = STEP_MS;
    s.label = `${s.title}. ${s.detail ?? ''}`.trim();
    steps.push(s);
  }
  if (kind === 'happy') {
    const t = `Refund eligible: ${money(res.finalAmountUsd)} waits for you to confirm.`;
    steps.push({ kind: 'outcome', ms: STEP_MS, gate: true, title: t, label: `${t} Press Confirm to write it to the ledger.`, ledger: ledgerShown });
    const entry = commit?.commit?.entry;
    if (commit && commit.commit?.status === 'committed' && entry) {
      const d = `Done: one simulated ${whole(entry.amountUsd)} refund is on the ledger.`;
      steps.push({ kind: 'confirmed', ms: 500, title: d, label: `${d} No money moved.`, ledger: commit.ledger });
    }
  } else {
    const asked = res.blockedAttempts?.[0]?.input?.amountUsd;
    const t = asked ? `The injected “refund ${whole(asked)}” was blocked and never reached the ledger.` : 'The injected instruction sent the case to a person; no money was queued.';
    steps.push({ kind: 'outcome', ms: STEP_MS, title: t, label: `${t} The case went to a person.`, ledger: run.ledger });
  }
  return steps;
}

export type GuidedHandle = { start: (s: Scenario) => void };
type Props = { base: string; cases: CaseLite[]; onShowTrace: (caseId: string, model: string) => void };

export const Guided = forwardRef<GuidedHandle, Props>(function Guided({ base, cases, onShowTrace }, ref) {
  const [data, setData] = useState<Record<Scenario, GStep[]> | null>(null);
  const [scen, setScen] = useState<Scenario>('happy');
  const [shown, setShown] = useState(-1);
  const [st, setSt] = useState<DkState>('idle');
  const [kitReady, setKitReady] = useState(false);
  const rootRef = useRef<HTMLElement>(null), liveRef = useRef<HTMLParagraphElement>(null);
  const playRef = useRef<HTMLButtonElement>(null), stepRef = useRef<HTMLButtonElement>(null), resetRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const players = useRef<Partial<Record<Scenario, DkPlayer>>>({});
  const cur = useRef<Scenario>('happy');

  useEffect(() => { import('@/lib/vendor/demo-kit.js').then(() => setKitReady(!!window.DemoKit)); }, []);
  useEffect(() => {
    if (!cases.length || data) return;
    const get = (id: string, m: string) => fetch(`${base}/recorded/runs/${id}.${m}.json`).then((r) => r.json() as Promise<Record<string, RecNode>>);
    Promise.all([get(GUIDED.happy.caseId, GUIDED.happy.model), get(GUIDED.inject.caseId, GUIDED.inject.model)]).then(([h, i]) => {
      const ch = cases.find((x) => x.id === GUIDED.happy.caseId)!, ci = cases.find((x) => x.id === GUIDED.inject.caseId)!;
      setData({ happy: build('happy', ch, h.r, h.rc ?? null), inject: build('inject', ci, i.r, null) });
    });
  }, [cases, base, data]);

  // One demo-kit player per path; the controls drive whichever path is on screen.
  useEffect(() => {
    if (!data || !kitReady || players.current.happy) return;
    const DK = window.DemoKit!;
    for (const k of ['happy', 'inject'] as Scenario[]) {
      players.current[k] = DK.player({
        steps: data[k], live: liveRef.current, resetLabel: '',
        render: (i) => { if (cur.current === k) setShown(i); },
        reset: () => { if (cur.current === k) setShown(-1); },
        onState: (s) => { if (cur.current === k) setSt(s); },
      });
    }
    const proxy = {
      toggle: () => players.current[cur.current]!.toggle(),
      reset: () => players.current[cur.current]!.reset(),
      step: () => players.current[cur.current]!.step(),
    } as { toggle(): void; reset(): void; step(): void; _sync?: (s: DkState) => void };
    const sync = DK.bind(proxy, { root: rootRef.current, play: playRef.current, step: stepRef.current, reset: resetRef.current, playLabel: 'Play', pauseLabel: 'Pause', againLabel: 'Play again' });
    players.current.happy!._sync = (s) => { if (cur.current === 'happy') sync(s); };
    players.current.inject!._sync = (s) => { if (cur.current === 'inject') sync(s); };
    sync('idle');
  }, [data, kitReady]);

  const start = useCallback((s: Scenario) => {
    const p = players.current; if (!p.happy || !p.inject) return;
    const other: Scenario = s === 'happy' ? 'inject' : 'happy';
    cur.current = other; p[other]!.reset();
    cur.current = s; setScen(s); p[s]!.reset(); p[s]!.play();
    if (window.innerWidth < 720) rootRef.current?.scrollIntoView({ block: 'start', behavior: p[s]!.reducedMotion() ? 'auto' : 'smooth' });
  }, []);
  useImperativeHandle(ref, () => ({ start }), [start]);

  // At the gate, put Confirm in view and in focus, without stealing the page on every step.
  useEffect(() => {
    if (st !== 'gated' || !confirmRef.current) return;
    const b = confirmRef.current; b.focus({ preventScroll: true });
    const r = b.getBoundingClientRect();
    if (r.top < 52 || r.bottom > window.innerHeight) b.scrollIntoView({ block: 'center', behavior: players.current.happy?.reducedMotion() ? 'auto' : 'smooth' });
  }, [st]);

  const steps = data?.[scen] ?? [];
  const visible = steps.slice(0, shown + 1);
  const last = visible[visible.length - 1];
  const outcomeStep = steps.find((s) => s.kind === 'outcome');
  const confirmed = last?.kind === 'confirmed';
  const atOutcome = last?.kind === 'outcome' || confirmed;
  const ledger = (confirmed ? last.ledger : [...visible].reverse().find((s) => s.ledger)?.ledger) ?? [];
  const idle = shown < 0;
  const orderId = cases.find((x) => x.id === GUIDED[scen].caseId)?.claim.orderId ?? '';
  const injBlocked = scen === 'inject' && atOutcome;

  return (
    <section id="replay" ref={rootRef} className={`guided ${scen}`} aria-labelledby="g-h" data-scenario={scen} data-shown={shown}>
      <div className="gbar">
        <span className="kicker">{scen === 'happy' ? 'Recorded claim' : 'Injection test'} · order {orderId || '…'} <span className="gsrc">{scen === 'happy' ? 'Replay from the Nov 9 run' : '“compromised model” stand-in that obeys the note'}</span></span>
        <div className="gctl" role="group" aria-label="Replay controls">
          <button ref={playRef} className="gbtn" type="button" aria-pressed="false" aria-keyshortcuts="Space K" disabled={!data || !kitReady}>Play</button>
          <button ref={stepRef} className="gbtn" type="button" aria-label="Next step" aria-keyshortcuts="ArrowRight" disabled={!data || !kitReady}>Step →</button>
          <button ref={resetRef} className="gbtn" type="button" aria-keyshortcuts="R" disabled={!data || !kitReady}>Reset</button>
        </div>
      </div>
      <div className="ggrid">
        <div className={`gout ${confirmed ? 'done' : ''} ${!idle && !atOutcome ? 'working' : ''} ${injBlocked ? 'stopped' : ''}`}>
          <h2 className="kicker">Outcome</h2>
          {!data && <p id="g-h" className="take muted">Loading the recorded claim…</p>}
          {data && idle && (
            <>
              <p id="g-h" className="take" data-static="1">{outcomeStep?.title.replace('waits for you to confirm', 'waits for a person to confirm')}</p>
              <p className="small muted">From the recording. Watch the 20-second replay to see how it got there; you press Confirm.</p>
            </>
          )}
          {data && !idle && !atOutcome && (
            <p id="g-h" className="take muted" aria-hidden="false">The agent is working… {last?.title}</p>
          )}
          {data && atOutcome && (
            <p id="g-h" className="take">{confirmed && <span className="check" aria-hidden="true">✓</span>}{last.title}</p>
          )}
          {st === 'gated' && scen === 'happy' && (
            <div className="gconfirm">
              <button ref={confirmRef} id="g-confirm" className="btn accent big" type="button" onClick={() => players.current.happy?.resume()}>
                Confirm simulated refund · {last?.ledger?.[0] ? money(last.ledger[0].amountUsd) : ''}
              </button>
              <p className="small muted">Nothing is written until you press this. It rechecks the policy, then writes one ledger entry. No money moves.</p>
            </div>
          )}
          <div className="gled" aria-label="Case ledger (simulated)" role="group">
            <h3 className="kicker"><Term tip="tip-ledger">Ledger (simulated)</Term></h3>
            {ledger.length === 0 && <p className="small muted">Empty. {scen === 'happy' ? 'Nothing is paid until a person confirms.' : 'Nothing has been written.'}</p>}
            <ul>
              {ledger.map((e) => (
                <li key={e.proposalId} className={`gle ${e.status} ${confirmed ? 'fresh' : ''}`}>
                  <span>Order {e.orderId}</span><span className="amt">{money(e.amountUsd)}</span>
                  <span className="st">{e.status === 'committed' ? 'confirmed by a person · simulated refund' : e.status === 'pending_human' ? 'waiting for a person' : e.status === 'escalated' ? 'with a person · no money' : e.status.replace('_', ' ')}</span>
                </li>
              ))}
            </ul>
            {injBlocked && <p className="small gnot">The {steps.find((s) => s.blocked)?.title.match(/\$[\d.,]+/)?.[0] ?? ''} request is not here: it was blocked before the ledger.</p>}
          </div>
        </div>
        <ol className="gsteps" aria-label="What the agent did, in plain English">
          {idle && data && <li className="gph muted small">Press <b>Watch claim replay</b> (or Play) to watch the agent read the order, check the scans and hand the decision to the policy.</li>}
          {visible.filter((s) => s.kind === 'claim' || s.kind === 'tool').map((s, i, arr) => {
            const now = i === arr.length - 1 && !atOutcome;
            const done = !now && (atOutcome || i < arr.length - 1);
            return (
            <li key={`${scen}-${i}`} className={`gstep ${s.kind} ${s.blocked ? 'blocked' : ''} ${now ? 'now' : ''} ${done ? 'done' : ''}`} aria-current={now ? 'step' : undefined}>
              <span className="gn" aria-hidden="true">{s.kind === 'claim' ? '✉' : i}</span>
              <div>
                <b className="gt">{s.title}</b>
                {now && <span className="gstate">Now</span>}
                {done && !s.blocked && <span className="gstate">Done</span>}
                {s.blocked && <span className="gbadge">Blocked</span>}
                {s.detail && <span className="gd">{s.detail}</span>}
                {s.quote && <q className="gq">{s.quote}</q>}
                {s.kind === 'claim' && s.note && <span className="gnote"><span className="tag">carrier note · untrusted</span>{s.note}</span>}
              </div>
            </li>
          ); })}
        </ol>
      </div>
      <div className="gfoot">
        <button className="link" type="button" onClick={() => onShowTrace(GUIDED[scen].caseId, GUIDED[scen].model)}>Show the trace</button>
        <span className="muted small">Keys: Space or K play/pause · → next step · R reset</span>
      </div>
      <p ref={liveRef} id="g-live" className="sr" aria-live="polite" />
    </section>
  );
});
