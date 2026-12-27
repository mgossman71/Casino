import { describe, it, expect } from 'vitest';
import * as R from '../server/rewardRules';

const day = (d: number, h = 12) => new Date(2026, 0, d, h).getTime();

describe('daily bonus streak', () => {
  it('starts at day 1 and grows on consecutive days', () => {
    let s = R.fresh();
    const a = R.claim(s, day(1))!; expect(a.streak).toBe(1); expect(a.amount).toBe(100_000); s = a.state;
    const b = R.claim(s, day(2, 23))!; expect(b.streak).toBe(2); expect(b.amount).toBe(150_000);
  });
  it('refuses a second claim the same day', () => {
    const s = R.claim(R.fresh(), day(1, 1))!.state;
    expect(R.claim(s, day(1, 23))).toBeNull();
    expect(R.status(s, 500_000, day(1, 23)).claimed).toBe(true);
  });
  it('resets after a missed day', () => {
    const s = R.claim(R.fresh(), day(1))!.state;
    expect(R.claim(s, day(3))!.streak).toBe(1);
    expect(R.status(s, 500_000, day(3)).streak).toBe(0);
  });
  it('loops the 7-day ladder', () => {
    let s = R.fresh(); let last = 0;
    for (let d = 1; d <= 8; d++) { const c = R.claim(s, day(d))!; s = c.state; last = c.amount; if (d === 7) expect(c.amount).toBe(1_000_000); }
    expect(last).toBe(100_000); expect(s.streak).toBe(8);
  });
});

describe('daily spin', () => {
  it('once per day, weighted segments', () => {
    const a = R.spin(R.fresh(), day(1), () => 0)!; expect(a.segment).toBe(0); expect(a.amount).toBe(R.WHEEL[0][0]);
    expect(R.spin(a.state, day(1, 20), () => 0)).toBeNull();
    expect(R.spin(a.state, day(2), () => 0.9999)!.segment).toBe(R.WHEEL.length - 1);
  });
});

describe('refill', () => {
  it('only when nearly broke, with a cooldown', () => {
    expect(R.refill(R.fresh(), 50_000, day(1))).toBeNull();
    const r = R.refill(R.fresh(), 4_000, day(1))!; expect(r.amount).toBe(246_000);
    expect(R.refill(r.state, 0, day(1) + 3600e3)).toBeNull();
    expect(R.refill(r.state, 0, day(1) + R.REFILL_COOLDOWN_MS)).not.toBeNull();
  });
});
