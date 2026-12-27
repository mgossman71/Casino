import { db, tx } from './db';
import { clients, send } from './realtime';

/** Server-authoritative bankroll operations for multiplayer tables. */
export function debit(userId: number, amount: number, game: string, note?: string): boolean {
  amount = Math.round(amount * 100) / 100;
  if (!(amount > 0)) return false;
  const ok = tx(() => {
    const r = db.prepare('UPDATE users SET cash = ROUND(cash - ?, 2) WHERE id = ? AND cash >= ?').run(amount, userId, amount);
    if (!r.changes) return false;
    db.prepare('INSERT INTO ledger (user_id, t, game, kind, amount, note) VALUES (?, ?, ?, ?, ?, ?)').run(userId, Date.now(), game, 'bet', amount, note ?? null);
    return true;
  });
  if (ok) pushBalance(userId);
  return ok;
}
export function credit(userId: number, amount: number, game: string, kind: 'win' | 'push' = 'win', note?: string) {
  amount = Math.round(amount * 100) / 100;
  if (!(amount > 0)) return;
  tx(() => {
    db.prepare('UPDATE users SET cash = ROUND(cash + ?, 2) WHERE id = ?').run(amount, userId);
    db.prepare('INSERT INTO ledger (user_id, t, game, kind, amount, note) VALUES (?, ?, ?, ?, ?, ?)').run(userId, Date.now(), game, kind, amount, note ?? null);
  });
  pushBalance(userId);
}
export const cashOf = (userId: number) => (db.prepare('SELECT cash FROM users WHERE id = ?').get(userId) as { cash: number } | undefined)?.cash ?? 0;
export function pushBalance(userId: number) { const cash = cashOf(userId); for (const c of clients) if (c.user.id === userId) send(c, { t: 'balance', cash }); }

/** Chips a player has on a table (outside their bankroll). Persisted so a crash never loses them. */
export function setTableChips(userId: number, room: string, amount: number) {
  if (amount > 0) db.prepare('INSERT INTO table_chips (user_id, room, amount) VALUES (?, ?, ?) ON CONFLICT(user_id, room) DO UPDATE SET amount = excluded.amount').run(userId, room, amount);
  else db.prepare('DELETE FROM table_chips WHERE user_id = ? AND room = ?').run(userId, room);
}
/** On startup: return any chips left on tables (from a crash) to bankrolls. */
export function refundStrandedChips(log: (m: string) => void) {
  const rows = db.prepare('SELECT * FROM table_chips').all() as { user_id: number; room: string; amount: number }[];
  for (const r of rows) { credit(r.user_id, r.amount, 'holdem', 'push', `refund ${r.room}`); log(`Refunded $${r.amount} to user ${r.user_id} from ${r.room}`); }
  db.prepare('DELETE FROM table_chips').run();
}
