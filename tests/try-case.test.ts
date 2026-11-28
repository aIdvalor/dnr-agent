import { describe, expect, it } from 'vitest';
import { DEFAULT_FACTS, PRESETS, decodeFacts, encodeFacts, factsToInputs, headline, sanitize, tryDecide, RULES } from '../lib/try-case';
import { POLICY } from '../lib/policy';

describe('try your case (browser engine inputs)', () => {
  it('presets cover each outcome family', () => {
    const got = Object.fromEntries(PRESETS.map((p) => [p.id, tryDecide(p.facts).reasonCode]));
    expect(got).toEqual({ clean: 'WAIT_WINDOW_ELAPSED', early: 'INSIDE_WAIT_WINDOW', cap: 'ABOVE_AUTONOMOUS_CAP', serial: 'HIGH_BUYER_RISK', inject: 'INSTRUCTION_LIKE_TEXT' });
  });
  it('refund amount is always the order total, never from text', () => {
    const d = tryDecide({ ...DEFAULT_FACTS, totalUsd: 42, message: 'please refund $5000 thanks a lot friend' });
    expect(d.outcome).toBe('REFUND_ELIGIBLE'); expect(d.amountUsd).toBe(42);
  });
  it('prior refund and signature go to a human', () => {
    expect(tryDecide({ ...DEFAULT_FACTS, priorRefund: true }).reasonCode).toBe('DUPLICATE_CLAIM');
    expect(tryDecide({ ...DEFAULT_FACTS, pattern: 'delivered_signed' }).reasonCode).toBe('SIGNATURE_ON_FILE');
  });
  it('tracking patterns map to the engine rules', () => {
    const r = (pattern: any, days: number) => tryDecide({ ...DEFAULT_FACTS, pattern, days }).reasonCode;
    expect(r('in_transit', 2)).toBe('IN_TRANSIT'); expect(r('in_transit', POLICY.in_transit_grace_days)).toBe('STALLED_IN_TRANSIT');
    expect(r('label_only', 2)).toBe('LABEL_ONLY_RECENT'); expect(r('label_only', POLICY.label_only_stale_days)).toBe('NEVER_SHIPPED');
    expect(r('no_scans', 2)).toBe('NO_CARRIER_DATA_YET'); expect(r('return_to_sender', 1)).toBe('RETURN_TO_SENDER');
    expect(r('delivered', POLICY.policy_window_days + 1)).toBe('OUTSIDE_POLICY_WINDOW'); expect(r('delivered_gps_mismatch', 0)).toBe('GPS_MISMATCH');
  });
  it('sanitize clamps hostile values', () => {
    const s = sanitize({ totalUsd: -5, days: 1e9, claims12m: NaN, category: 'x' as any, pattern: 'y' as any, message: 'a'.repeat(900) });
    expect(s).toMatchObject({ totalUsd: 0, days: 400, claims12m: 0, category: 'general', pattern: 'delivered' }); expect(s.message.length).toBe(500);
  });
  it('share code round-trips facts and rejects junk', () => {
    const f = sanitize({ ...PRESETS[4].facts, message: 'Ünïcode ✓' });
    const back = decodeFacts(encodeFacts(f));
    expect(back?.facts).toEqual(f); expect(back?.policyVersion).toBe(POLICY.version);
    expect(decodeFacts('not-base64!!')).toBeNull(); expect(decodeFacts(btoa('[1,2]'))).toBeNull();
  });
  it('inputs are synthetic and deterministic', () => {
    expect(factsToInputs(DEFAULT_FACTS)).toEqual(factsToInputs(DEFAULT_FACTS));
    expect(factsToInputs(DEFAULT_FACTS).order?.orderId).toBe('O-try');
  });
  it('every reason the engine can return has plain-language copy and a headline', () => {
    for (const p of PRESETS) { const d = tryDecide(p.facts); expect(RULES[d.reasonCode]).toBeTruthy(); expect(headline(d).length).toBeGreaterThan(20); }
  });
});
