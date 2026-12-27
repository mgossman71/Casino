import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { db, UserRow } from './db';

export const SESSION_DAYS = 30;
export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, s, h] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const hash = scryptSync(pw, Buffer.from(s, 'base64'), 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(h, 'base64');
  return want.length === hash.length && timingSafeEqual(want, hash);
}
const sha = (t: string) => createHash('sha256').update(t).digest('hex');

export function createSession(userId: number): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha(token), userId, Date.now() + SESSION_DAYS * 864e5);
  return token;
}
export function userForToken(token: string | undefined): UserRow | null {
  if (!token) return null;
  const row = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0').get(sha(token), Date.now()) as UserRow | undefined;
  return row ?? null;
}
export function destroySession(token: string | undefined) { if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token)); }
export function destroyUserSessions(userId: number) { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId); }

/** Invite codes: 12 chars, unambiguous alphabet, grouped for readability. */
export function newInviteCode(): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = randomBytes(12);
  let s = ''; for (let i = 0; i < 12; i++) s += A[b[i] % A.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

export function validUsername(u: unknown): u is string { return typeof u === 'string' && /^[A-Za-z0-9_.-]{3,20}$/.test(u); }
export function validPassword(p: unknown): p is string { return typeof p === 'string' && p.length >= 8 && p.length <= 200; }
