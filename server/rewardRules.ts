/** Pure reward rules (no database), so they can be unit-tested. */
export const DAILY_LADDER = [100_000, 150_000, 200_000, 300_000, 400_000, 600_000, 1_000_000];
export const REFILL_BELOW = 10_000;
export const REFILL_TO = 250_000;
export const REFILL_COOLDOWN_MS = 4 * 3600e3;
/** Daily spin wheel: [amount, weight]. Order = segment order on the wheel. */
export const WHEEL: [number, number][] = [
  [50_000, 30], [100_000, 25], [75_000, 28], [250_000, 10], [150_000, 18], [500_000, 5], [100_000, 25], [2_000_000, 1], [75_000, 28], [1_000_000, 2],
];

/** Daily bonus and spin reset at midnight US Central time (follows daylight saving). */
export const REWARD_TZ = 'America/Chicago';
const tzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: REWARD_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
/** Calendar day in Central time as YYYY-MM-DD. */
export function dayKey(t: number) { return tzFmt.format(new Date(t)); }
function prevDay(t: number) {
  const [y, m, d] = dayKey(t).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

export interface RewardState { last_claim_day: string | null; streak: number; last_spin_day: string | null; last_refill_at: number | null }
export const fresh = (): RewardState => ({ last_claim_day: null, streak: 0, last_spin_day: null, last_refill_at: null });

/** Streak the player would have after claiming today. */
export function nextStreak(s: RewardState, now: number) {
  return s.last_claim_day === prevDay(now) ? s.streak + 1 : 1;
}
export const bonusFor = (streak: number) => DAILY_LADDER[(streak - 1) % DAILY_LADDER.length];

export function status(s: RewardState, cash: number, now: number) {
  const today = dayKey(now);
  const claimed = s.last_claim_day === today;
  const alive = claimed || s.last_claim_day === prevDay(now);
  const streak = alive ? s.streak : 0;
  const upcoming = claimed ? s.streak : nextStreak(s, now);
  const refillIn = s.last_refill_at ? Math.max(0, s.last_refill_at + REFILL_COOLDOWN_MS - now) : 0;
  return {
    claimed, streak, nextDay: upcoming, nextBonus: bonusFor(upcoming), ladder: DAILY_LADDER,
    spinAvailable: s.last_spin_day !== today, wheel: WHEEL.map((w) => w[0]),
    refillEligible: cash < REFILL_BELOW && refillIn === 0, refillIn, refillBelow: REFILL_BELOW, refillTo: REFILL_TO,
  };
}

export function claim(s: RewardState, now: number): { state: RewardState; amount: number; streak: number } | null {
  if (s.last_claim_day === dayKey(now)) return null;
  const streak = nextStreak(s, now);
  return { state: { ...s, last_claim_day: dayKey(now), streak }, amount: bonusFor(streak), streak };
}

export function spin(s: RewardState, now: number, rand: () => number): { state: RewardState; amount: number; segment: number } | null {
  if (s.last_spin_day === dayKey(now)) return null;
  const total = WHEEL.reduce((a, w) => a + w[1], 0);
  let r = rand() * total, segment = 0;
  while (segment < WHEEL.length - 1 && r >= WHEEL[segment][1]) { r -= WHEEL[segment][1]; segment++; }
  return { state: { ...s, last_spin_day: dayKey(now) }, amount: WHEEL[segment][0], segment };
}

export function refill(s: RewardState, cash: number, now: number): { state: RewardState; amount: number } | null {
  if (cash >= REFILL_BELOW) return null;
  if (s.last_refill_at && now - s.last_refill_at < REFILL_COOLDOWN_MS) return null;
  return { state: { ...s, last_refill_at: now }, amount: Math.round((REFILL_TO - cash) * 100) / 100 };
}
