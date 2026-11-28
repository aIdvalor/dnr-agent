# Community cases: from "Looks wrong?" to the eval gate

The public **Try your case** page (`/try/`) runs the same `lib/policy.ts` + `policy.json` the agent and the CI gate use, compiled into the page. No model runs and nothing is sent. Its **Looks wrong?** button opens a public GitHub issue form (`.github/ISSUE_TEMPLATE/looks-wrong.yml`) prefilled with a case link (synthetic facts in the URL hash) and the engine's decision.

Nothing in this loop is automatic. A human (Vlad) triages every report.

## Triage
1. Open the case link from the issue. It re-runs the facts on the current policy.
2. Decide one of:
   - **Engine matches the written policy, copy was unclear** → fix the explanation in `lib/try-case.ts` (`RULES` / `headline`), reply, close.
   - **Engine disagrees with the written policy** (`docs/eval-spec.md`) → a bug. Go to *Add the case*.
   - **The policy itself should change** → business decision for Vlad. If yes: change `policy.json`, bump its `version`, update `docs/eval-spec.md`, then *Add the case*.
   - **Not accepted** → reply with the reason, label `wontfix`, close.

## Add the case (accepted reports)
The gate path does not change: `npm run gate` (run by `.github/workflows/eval-gate.yml` on every PR and push to main) already runs pack v1 and the frozen held-out pack.

1. Add the case to `evals/build-cases.ts` with id `c<NN>` (community), an existing case category that fits, title from the issue, and a **hand-labeled** expected outcome / amount / reason / evidence from the written policy, never copied from the engine's output. Put the issue number in the title, e.g. `Community #12: GPS mismatch on a signed delivery`.
2. `npm run cases`: regenerates `evals/cases/v1.jsonl`.
3. `npm run gate` locally. A bug report should fail here first, then pass after the fix.
4. If metrics move, regenerate `evals/baseline.json` only with an explanation in the commit message. The held-out pack is frozen (`evals/heldout/SHA256SUMS`) and is never edited for a community case.
5. `npm run build:pages && node e2e/try-parity.test.mjs`: the new case is picked up automatically by the browser/Node parity test.
6. Open a PR that links the issue. Vlad approves the push. Reply on the issue with the PR and case id.

## What the parity test guarantees
`e2e/try-parity.test.mjs` bundles `lib/try-case.ts` for the browser, runs it in headless Chromium, and checks every decision deep-equals Node's `lib/policy.ts` on every eval case-turn (v1 + held-out, via `lib/data.ts`) plus 600+ seeded synthetic fact sets. It also drives the shipped `out/try/` page for each preset.
