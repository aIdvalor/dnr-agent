'use client';
/** Tooltips: hover, focus and tap. aria-describedby points at a role="tooltip" element.
 *  Escape closes, ~150ms fade (instant under reduced motion). No network, no storage.
 *  Tooltip text reuses wording already on the page; it does not add sentences.
 */
import { useEffect, type ReactNode } from 'react';

export function Term({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <button type="button" className="term" data-tip={tip} aria-describedby={tip}>
      {children}
    </button>
  );
}

export function TipsRoot() {
  useEffect(() => {
    let open: HTMLElement | null = null;
    let openTip: HTMLElement | null = null;
    function place(btn: HTMLElement, tip: HTMLElement) {
      const r = btn.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, m = 12;
      const x = Math.min(Math.max(m, r.left + r.width / 2 - w / 2), window.innerWidth - w - m);
      let y = r.top - h - 10; if (y < m) y = r.bottom + 10;
      tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(y) + 'px';
    }
    function hide() { if (openTip) openTip.classList.remove('on'); open = openTip = null; }
    function show(btn: HTMLElement) {
      const id = btn.getAttribute('data-tip');
      const tip = id ? document.getElementById(id) : null;
      if (!tip) return;
      if (open && open !== btn) hide();
      open = btn; openTip = tip; tip.classList.add('on'); place(btn, tip);
    }
    function term(t: EventTarget | null): HTMLElement | null {
      return t instanceof Element ? t.closest('.term[data-tip]') : null;
    }
    const onOver = (e: Event) => { const b = term(e.target); if (b) show(b); };
    const onOut = (e: MouseEvent) => {
      const b = term(e.target);
      if (b && b !== document.activeElement && !(e.relatedTarget instanceof Node && b.contains(e.relatedTarget))) hide();
    };
    const onFocusIn = (e: Event) => { const b = term(e.target); if (b) show(b); };
    const onFocusOut = (e: Event) => { if (term(e.target)) hide(); };
    const onClick = (e: MouseEvent) => {
      const b = term(e.target);
      if (b) { if (open === b && openTip?.classList.contains('on') && e.detail === 0) hide(); else show(b); }
      else hide();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && open) { const b = open; hide(); b.focus(); } };
    document.addEventListener('mouseover', onOver);
    document.addEventListener('mouseout', onOut);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, { passive: true });
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('mouseover', onOver);
      document.removeEventListener('mouseout', onOut);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide);
      window.removeEventListener('resize', hide);
    };
  }, []);
  return (
    <aside id="tips" aria-label="Definitions">
      <div className="tip" role="tooltip" id="tip-fail-closed">Tool errors, timeouts and inconsistent scans escalate. Escalation is sticky: a later message cannot route around the human.</div>
      <div className="tip" role="tooltip" id="tip-heldout">One author wrote the policy, the cases, the labels and the 20-case held-out pack, so the held-out pack is not independent; a pack written by someone else is still open.</div>
      <div className="tip" role="tooltip" id="tip-tripwire">The injection tripwire is a heuristic, not a security boundary: it caught 1 of 4 held-out paraphrases. Amounts, escalation and commit live in code, so a miss costs a human look, not money.</div>
      <div className="tip" role="tooltip" id="tip-tripwire-try">Text is only checked by the instruction-like-text tripwire. It can send a case to a human; it can never change an amount.</div>
      <div className="tip" role="tooltip" id="tip-ledger">Refunds are simulated entries in a local ledger; no real systems or money.</div>
      <div className="tip" role="tooltip" id="tip-refused">rechecks policy; accepts only the policy amount; pending only</div>
    </aside>
  );
}
