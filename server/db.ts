import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const file = process.env.DB_FILE ?? './data/casino.db';
mkdirSync(dirname(file), { recursive: true });
export const db = new DatabaseSync(file);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player',
  cash REAL NOT NULL DEFAULT 2000000,
  markers REAL NOT NULL DEFAULT 0,
  invites_left INTEGER NOT NULL DEFAULT 3,
  prefs TEXT NOT NULL DEFAULT '{}',
  disabled INTEGER NOT NULL DEFAULT 0,
  invited_by INTEGER,
  created_at INTEGER NOT NULL,
  last_seen INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  note TEXT,
  used_by INTEGER REFERENCES users(id),
  used_at INTEGER,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  t INTEGER NOT NULL,
  game TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount REAL NOT NULL,
  note TEXT
);
CREATE INDEX IF NOT EXISTS ledger_user ON ledger(user_id, t);
CREATE TABLE IF NOT EXISTS table_chips (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room TEXT NOT NULL,
  amount REAL NOT NULL,
  PRIMARY KEY (user_id, room)
);
`);

export interface UserRow { id: number; username: string; pass_hash: string; role: 'admin' | 'player'; cash: number; markers: number; invites_left: number; prefs: string; disabled: number; invited_by: number | null; created_at: number; last_seen: number | null }

/** Run fn inside a transaction. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// One-time migration: the economy moved from a $10,000 to a $1,000,000 starting bankroll.
// Existing players get the difference, which leaves their leaderboard result (cash − start − markers) unchanged.
db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)');
if (!db.prepare("SELECT 1 FROM meta WHERE key = 'economy_v2'").get()) {
  tx(() => {
    const users = db.prepare('SELECT id FROM users').all() as { id: number }[];
    const log = db.prepare("INSERT INTO ledger (user_id, t, game, kind, amount, note) VALUES (?, ?, 'cage', 'grant', 990000, 'economy x100')");
    for (const u of users) log.run(u.id, Date.now());
    db.prepare('UPDATE users SET cash = ROUND(cash + 990000, 2)').run();
    db.prepare("INSERT INTO meta (key, value) VALUES ('economy_v2', ?)").run(String(Date.now()));
  });
}

// One-time migration: starting bankroll raised from $1,000,000 to $2,000,000.
// Existing players get the difference so their leaderboard result (cash − start − markers) is unchanged.
if (!db.prepare("SELECT 1 FROM meta WHERE key = 'economy_v3'").get()) {
  tx(() => {
    const users = db.prepare('SELECT id FROM users').all() as { id: number }[];
    const log = db.prepare("INSERT INTO ledger (user_id, t, game, kind, amount, note) VALUES (?, ?, 'cage', 'grant', 1000000, 'start raised to 2M')");
    for (const u of users) log.run(u.id, Date.now());
    db.prepare('UPDATE users SET cash = ROUND(cash + 1000000, 2)').run();
    db.prepare("INSERT INTO meta (key, value) VALUES ('economy_v3', ?)").run(String(Date.now()));
  });
}

// ---------- open sign-up settings ----------
export interface SignupSettings { open: boolean; dailyCap: number }
export function getSignup(): SignupSettings {
  const r = db.prepare("SELECT value FROM meta WHERE key = 'signup'").get() as { value: string } | undefined;
  const v = r ? (JSON.parse(r.value) as Partial<SignupSettings>) : {};
  return { open: v.open ?? true, dailyCap: Number.isFinite(v.dailyCap) ? Number(v.dailyCap) : 25 };
}
export function setSignup(s: SignupSettings) {
  db.prepare("INSERT INTO meta (key, value) VALUES ('signup', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(s));
}
/** Self-registered accounts (no inviter) created since local midnight. */
export function signupsToday() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  return (db.prepare("SELECT COUNT(*) AS n FROM users WHERE invited_by IS NULL AND role = 'player' AND created_at >= ?").get(d.getTime()) as { n: number }).n;
}
