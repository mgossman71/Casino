import { randomInt } from 'node:crypto';
import { db, tx } from './db';
import { credit, cashOf } from './bank';
import * as R from './rewardRules';

db.exec(`CREATE TABLE IF NOT EXISTS daily_rewards (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_claim_day TEXT, streak INTEGER NOT NULL DEFAULT 0, last_spin_day TEXT, last_refill_at INTEGER
)`);

function load(userId: number): R.RewardState {
  const r = db.prepare('SELECT last_claim_day, streak, last_spin_day, last_refill_at FROM daily_rewards WHERE user_id = ?').get(userId) as R.RewardState | undefined;
  return r ? { ...r, streak: Number(r.streak) || 0 } : R.fresh();
}
function save(userId: number, s: R.RewardState) {
  db.prepare(`INSERT INTO daily_rewards (user_id, last_claim_day, streak, last_spin_day, last_refill_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET last_claim_day = excluded.last_claim_day, streak = excluded.streak, last_spin_day = excluded.last_spin_day, last_refill_at = excluded.last_refill_at`)
    .run(userId, s.last_claim_day, s.streak, s.last_spin_day, s.last_refill_at);
}
/** Bankroll plus chips sitting on multiplayer tables. */
function holdings(userId: number) {
  const t = db.prepare('SELECT SUM(amount) AS s FROM table_chips WHERE user_id = ?').get(userId) as { s: number | null };
  return cashOf(userId) + (Number(t.s) || 0);
}

export const rewardStatus = (userId: number, now = Date.now()) => R.status(load(userId), holdings(userId), now);

export function claimDaily(userId: number, now = Date.now()) {
  const r = tx(() => { const c = R.claim(load(userId), now); if (c) save(userId, c.state); return c; });
  if (!r) return null;
  credit(userId, r.amount, 'rewards', 'win', `daily day ${r.streak}`);
  return { amount: r.amount, streak: r.streak, cash: cashOf(userId) };
}
export function dailySpin(userId: number, now = Date.now()) {
  const r = tx(() => { const c = R.spin(load(userId), now, () => randomInt(1_000_000) / 1_000_000); if (c) save(userId, c.state); return c; });
  if (!r) return null;
  credit(userId, r.amount, 'rewards', 'win', 'daily spin');
  return { amount: r.amount, segment: r.segment, cash: cashOf(userId) };
}
export function refill(userId: number, now = Date.now()) {
  const r = tx(() => { const c = R.refill(load(userId), holdings(userId), now); if (c) save(userId, c.state); return c; });
  if (!r) return null;
  credit(userId, r.amount, 'rewards', 'win', 'refill');
  return { amount: r.amount, cash: cashOf(userId) };
}
