import Fastify, { FastifyReply, FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import staticPlugin from '@fastify/static';
import websocket from '@fastify/websocket';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { db, tx, UserRow, getSignup, setSignup, signupsToday } from './db';
import { hashPassword, verifyPassword, createSession, userForToken, destroySession, destroyUserSessions, newInviteCode, validUsername, validPassword, SESSION_DAYS } from './auth';
import { registerRealtime } from './realtime';
import { addRoom } from './rooms';
import { refundStrandedChips, pushBalance } from './bank';
import { rewardStatus, claimDaily, dailySpin, refill } from './rewards';
import { PokerRoom } from './games/poker';
import { LiveRouletteRoom, LiveBaccaratRoom, LiveCrapsRoom, LiveBlackjackRoom, RoundRoom } from './games/shared';

const PORT = Number(process.env.PORT ?? 8080);
const STARTING = 2_000_000;
const INVITE_DAYS = Number(process.env.INVITE_DAYS ?? 7);
const DEFAULT_INVITES = Number(process.env.DEFAULT_INVITES ?? 3);
const COOKIE = 'gf_session';

// Only believe X-Forwarded-For / -Proto from proxies on this machine or a private network (e.g. nginx, Docker),
// so a client on the internet can't fake its IP. Override with TRUST_PROXY (comma-separated addresses/CIDRs, or "true").
const TRUST_PROXY = process.env.TRUST_PROXY?.trim();
const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? 'info' },
  trustProxy: TRUST_PROXY === 'true' ? true : TRUST_PROXY === 'false' ? false : (TRUST_PROXY || 'loopback,linklocal,uniquelocal'),
  bodyLimit: 64 * 1024,
});
app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
  const code = err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
  if (code === 500) req.log.error(err);
  reply.code(code).send({ error: code === 500 ? 'Something went wrong on the server.' : err.message });
});
app.addHook('onSend', async (req, reply, payload) => {
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('Referrer-Policy', 'same-origin');
  reply.header('X-Frame-Options', 'SAMEORIGIN');
  const url = req.url.split('?')[0];
  if (url.startsWith('/assets/')) reply.header('Cache-Control', 'public, max-age=31536000, immutable');
  // textures, lighting (HDR), fonts, images: keep on the player's computer for a week, refresh quietly in the background after that
  else if (/^\/(textures|fonts|images|img|models|sounds|backdrops?)\//.test(url) || /\.(jpe?g|png|webp|hdr|ktx2|woff2?|svg|mp3|ogg)$/i.test(url)) reply.header('Cache-Control', 'public, max-age=604800, stale-while-revalidate=2592000');
  else if (!url.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(url) || url.endsWith('.html')) reply.header('Cache-Control', 'no-cache');
  return payload;
});
RoundRoom.log = (e) => app.log.error(e);
await app.register(cookie);
await app.register(websocket);

// ---------- first-run setup ----------
// Accounts live only in the database. When it has no users, the site shows a setup screen
// that creates the first admin (nothing about accounts is read from the environment).
const needsSetup = () => (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n === 0;

// Break-glass admin: if ADMIN_USERNAME/ADMIN_PASSWORD are set in .env, that account is (re)created on every
// start as an active admin with exactly that password, so you can always get back in if other admin passwords are lost.
{
  const u = process.env.ADMIN_USERNAME?.trim(), p = process.env.ADMIN_PASSWORD;
  if (u && p) {
    if (!validUsername(u) || !validPassword(p)) { app.log.error('ADMIN_USERNAME/ADMIN_PASSWORD in .env are invalid (username 3-20 chars, password 8+). Backup admin not applied.'); }
    else {
      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(u) as { id: number } | undefined;
      if (existing) db.prepare("UPDATE users SET pass_hash = ?, role = 'admin', disabled = 0 WHERE id = ?").run(hashPassword(p), existing.id);
      else db.prepare("INSERT INTO users (username, pass_hash, role, cash, invites_left, created_at) VALUES (?, ?, 'admin', ?, 0, ?)").run(u, hashPassword(p), STARTING, Date.now());
      app.log.info(`Backup admin "${u}" is active (password from .env).`);
    }
  }
}
if (needsSetup()) app.log.warn('No accounts yet: open the site to create the first admin account.');

// ---------- helpers ----------
function parsePrefs(raw: string | null) {
  try { const p = JSON.parse(raw || '{}'); if (p && typeof p === 'object' && !Array.isArray(p)) return p; } catch { /* fall through */ }
  return {};
}
const publicUser = (u: UserRow) => ({ id: u.id, username: u.username, role: u.role, cash: Number(u.cash) || 0, markers: Number(u.markers) || 0, invitesLeft: u.role === 'admin' ? null : u.invites_left, prefs: parsePrefs(u.prefs) });
function setSession(req: FastifyRequest, reply: FastifyReply, token: string) {
  reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: req.protocol === 'https' || process.env.COOKIE_SECURE === '1', maxAge: SESSION_DAYS * 86400 });
}
export function currentUser(req: FastifyRequest): UserRow | null { return userForToken(req.cookies[COOKIE]); }
function requireUser(req: FastifyRequest, reply: FastifyReply): UserRow | null {
  const u = currentUser(req);
  if (!u) { reply.code(401).send({ error: 'Please log in.' }); return null; }
  db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(Date.now(), u.id);
  return u;
}
function requireAdmin(req: FastifyRequest, reply: FastifyReply): UserRow | null {
  const u = requireUser(req, reply); if (!u) return null;
  if (u.role !== 'admin') { reply.code(403).send({ error: 'Admins only.' }); return null; }
  return u;
}
// per-IP throttle for auth endpoints: only failed attempts count (20 per 15 minutes)
const attempts = new Map<string, { n: number; t: number }>();
const WINDOW = 15 * 60_000;
function throttled(ip: string): boolean { const a = attempts.get(ip); return !!a && Date.now() - a.t < WINDOW && a.n >= 20; }
function failed(ip: string) {
  const now = Date.now(), a = attempts.get(ip);
  if (!a || now - a.t > WINDOW) attempts.set(ip, { n: 1, t: now }); else a.n++;
}
// simple per-user request limiter for busy endpoints
const hits = new Map<string, { n: number; t: number }>();
function tooFast(key: string, perSecond: number): boolean {
  const now = Date.now(), h = hits.get(key);
  if (!h || now - h.t > 1000) { hits.set(key, { n: 1, t: now }); return false; }
  return ++h.n > perSecond;
}
// housekeeping: forget old throttle entries and expired sessions
setInterval(() => {
  const now = Date.now();
  for (const [k, a] of attempts) if (now - a.t > WINDOW) attempts.delete(k);
  for (const [k, h] of hits) if (now - h.t > 5000) hits.delete(k);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
}, 10 * 60_000).unref();
const DUMMY_HASH = hashPassword('not-a-real-password-' + Math.random());
const body = <T>(req: FastifyRequest) => (req.body ?? {}) as T;

// ---------- auth ----------
app.get('/api/setup', async () => ({ needed: needsSetup() }));
app.post('/api/setup', async (req, reply) => {
  if (throttled(req.ip)) return reply.code(429).send({ error: 'Too many attempts. Try again later.' });
  const { username, password } = body<{ username?: string; password?: string }>(req);
  if (!validUsername(username)) return reply.code(400).send({ error: 'Username must be 3–20 letters, numbers, dots, dashes or underscores.' });
  if (!validPassword(password)) return reply.code(400).send({ error: 'Password must be at least 8 characters.' });
  try {
    const user = tx(() => {
      if (!needsSetup()) throw new Error('Setup is already complete. Please log in.');
      const r = db.prepare('INSERT INTO users (username, pass_hash, role, cash, invites_left, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(username, hashPassword(password), 'admin', STARTING, 0, Date.now());
      return db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid) as unknown as UserRow;
    });
    setSession(req, reply, createSession(user.id));
    return { user: publicUser(user) };
  } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
});
app.get('/api/invite/:code', async (req) => {
  const { code } = req.params as { code: string };
  const inv = db.prepare('SELECT i.*, u.username AS by FROM invites i JOIN users u ON u.id = i.created_by WHERE code = ?').get(code.toUpperCase()) as { used_by: number | null; revoked: number; expires_at: number; by: string } | undefined;
  if (!inv || inv.used_by || inv.revoked || inv.expires_at < Date.now()) return { valid: false };
  return { valid: true, invitedBy: inv.by };
});

app.get('/api/signup', async () => { const s = getSignup(); return { open: s.open, remainingToday: Math.max(0, s.dailyCap - signupsToday()) }; });

app.post('/api/register', async (req, reply) => {
  if (throttled(req.ip)) return reply.code(429).send({ error: 'Too many attempts. Try again later.' });
  const { code, username, password } = body<{ code?: string; username?: string; password?: string }>(req);
  if (!validUsername(username)) return reply.code(400).send({ error: 'Username must be 3–20 letters, numbers, dots, dashes or underscores.' });
  if (!validPassword(password)) return reply.code(400).send({ error: 'Password must be at least 8 characters.' });
  const invite = String(code ?? '').trim().toUpperCase();
  try {
    const user = tx(() => {
      let inviter: number | null = null;
      if (invite) {
        const inv = db.prepare('SELECT * FROM invites WHERE code = ?').get(invite) as { code: string; created_by: number; used_by: number | null; revoked: number; expires_at: number } | undefined;
        if (!inv || inv.used_by || inv.revoked || inv.expires_at < Date.now()) throw new Error('That invite code is invalid, used or expired.');
        inviter = inv.created_by;
      } else {
        // open sign-up: limited per day so a rush of new players can't overrun the server
        const s = getSignup();
        if (!s.open) throw new Error('Sign-ups are closed right now. Ask a member for an invite.');
        if (signupsToday() >= s.dailyCap) throw new Error('Sign-ups are full for today. Come back tomorrow, or ask a member for an invite.');
      }
      if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw new Error('That username is taken.');
      const r = db.prepare('INSERT INTO users (username, pass_hash, role, cash, invites_left, invited_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(username, hashPassword(password), 'player', STARTING, DEFAULT_INVITES, inviter, Date.now());
      if (invite) db.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ?').run(r.lastInsertRowid, Date.now(), invite);
      return db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid) as unknown as UserRow;
    });
    setSession(req, reply, createSession(user.id));
    return { user: publicUser(user) };
  } catch (e) { failed(req.ip); return reply.code(400).send({ error: (e as Error).message }); }
});

app.post('/api/login', async (req, reply) => {
  if (throttled(req.ip)) return reply.code(429).send({ error: 'Too many attempts. Try again later.' });
  const { username, password } = body<{ username?: string; password?: string }>(req);
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username ?? '')) as UserRow | undefined;
  // always run the (slow) password check so response time doesn't reveal whether a username exists
  const ok = verifyPassword(String(password ?? ''), u?.pass_hash ?? DUMMY_HASH);
  if (!u || !ok) { failed(req.ip); return reply.code(401).send({ error: 'Wrong username or password.' }); }
  if (u.disabled) return reply.code(403).send({ error: 'This account is disabled. Contact an admin.' });
  setSession(req, reply, createSession(u.id));
  return { user: publicUser(u) };
});
app.post('/api/logout', async (req, reply) => { destroySession(req.cookies[COOKIE]); reply.clearCookie(COOKIE, { path: '/' }); return { ok: true }; });
app.get('/api/me', async (req, reply) => { const u = requireUser(req, reply); if (!u) return; return { user: publicUser(u) }; });
app.post('/api/password', async (req, reply) => {
  const u = requireUser(req, reply); if (!u) return;
  const { current, next } = body<{ current?: string; next?: string }>(req);
  if (throttled(req.ip)) return reply.code(429).send({ error: 'Too many attempts. Try again later.' });
  if (!verifyPassword(String(current ?? ''), u.pass_hash)) { failed(req.ip); return reply.code(400).send({ error: 'Current password is wrong.' }); }
  if (!validPassword(next)) return reply.code(400).send({ error: 'New password must be at least 8 characters.' });
  db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(next), u.id);
  destroyUserSessions(u.id); setSession(req, reply, createSession(u.id));
  return { ok: true };
});
app.put('/api/prefs', async (req, reply) => {
  const u = requireUser(req, reply); if (!u) return;
  const b = req.body as Record<string, unknown> | null;
  if (!b || typeof b !== 'object' || Array.isArray(b)) return reply.code(400).send({ error: 'Prefs must be an object.' });
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const p = JSON.stringify({ ...b, coach: obj(b.coach), tutorialsDone: obj(b.tutorialsDone) }); if (p.length > 8000) return reply.code(400).send({ error: 'Too large.' });
  db.prepare('UPDATE users SET prefs = ? WHERE id = ?').run(p, u.id); return { ok: true };
});

// ---------- invites ----------
app.get('/api/invites', async (req, reply) => {
  const u = requireUser(req, reply); if (!u) return;
  const rows = db.prepare('SELECT i.code, i.created_at, i.expires_at, i.note, i.used_at, i.revoked, u.username AS used_by FROM invites i LEFT JOIN users u ON u.id = i.used_by WHERE i.created_by = ? ORDER BY i.created_at DESC LIMIT 100').all(u.id);
  return { invites: rows, invitesLeft: u.role === 'admin' ? null : u.invites_left };
});
app.post('/api/invites', async (req, reply) => {
  const u = requireUser(req, reply); if (!u) return;
  const { note } = body<{ note?: string }>(req);
  try {
    const code = tx(() => {
      if (u.role !== 'admin') {
        const left = (db.prepare('SELECT invites_left FROM users WHERE id = ?').get(u.id) as { invites_left: number }).invites_left;
        if (left <= 0) throw new Error('You have no invites left. Ask an admin for more.');
        db.prepare('UPDATE users SET invites_left = invites_left - 1 WHERE id = ?').run(u.id);
      }
      const c = newInviteCode();
      db.prepare('INSERT INTO invites (code, created_by, created_at, expires_at, note) VALUES (?, ?, ?, ?, ?)').run(c, u.id, Date.now(), Date.now() + INVITE_DAYS * 864e5, String(note ?? '').slice(0, 80) || null);
      return c;
    });
    return { code, expiresInDays: INVITE_DAYS };
  } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
});
app.delete('/api/invites/:code', async (req, reply) => {
  const u = requireUser(req, reply); if (!u) return;
  const { code } = req.params as { code: string };
  const r = tx(() => {
    const inv = db.prepare('SELECT * FROM invites WHERE code = ? AND (created_by = ? OR ? = 1)').get(code, u.id, u.role === 'admin' ? 1 : 0) as { used_by: number | null; revoked: number; created_by: number } | undefined;
    if (!inv || inv.used_by || inv.revoked) return false;
    db.prepare('UPDATE invites SET revoked = 1 WHERE code = ?').run(code);
    db.prepare("UPDATE users SET invites_left = invites_left + 1 WHERE id = ? AND role != 'admin'").run(inv.created_by); // refund
    return true;
  });
  return r ? { ok: true } : reply.code(400).send({ error: 'That invite can\'t be revoked.' });
});

// ---------- bankroll ----------
const MAX_OP = 100_000_000;
/** Largest total return a single bet can earn in each single-player game (stake included), with a little headroom. */
function payCap(game: string) {
  if (game.startsWith('keno')) return 25_001;
  if (game.startsWith('slot')) return 2_000;
  if (game.startsWith('videopoker') || game.startsWith('vp')) return 801;
  return 1_001; // table games: largest bonus pays are 1000:1
}
/** Markers (free credit) only when nearly broke. */
const MARKER_BELOW = 50_000;
interface Op { op: 'bet' | 'pay' | 'marker'; game?: string; amount?: number; kind?: string; note?: string }
app.post('/api/bank/ops', async (req, reply) => {
  const u = requireUser(req, reply); if (!u) return;
  if (tooFast(`ops:${u.id}`, 15)) return reply.code(429).send({ error: 'Slow down a little.' });
  const { ops } = body<{ ops?: Op[] }>(req);
  if (!Array.isArray(ops) || ops.length > 200) return reply.code(400).send({ error: 'Bad request.' });
  const results: boolean[] = [];
  const cash = tx(() => {
    let c = Number((db.prepare('SELECT cash FROM users WHERE id = ?').get(u.id) as { cash: number }).cash) || 0;
    const log = db.prepare('INSERT INTO ledger (user_id, t, game, kind, amount, note) VALUES (?, ?, ?, ?, ?, ?)');
    // Wins must be backed by bets: over the last 24 h, what a game paid out can't exceed its bets × the game's top payout.
    const since = Date.now() - 864e5;
    const sums = db.prepare(`SELECT SUM(CASE WHEN kind='bet' THEN amount ELSE 0 END) AS bets, SUM(CASE WHEN kind IN ('win','push') THEN amount ELSE 0 END) AS paid
      FROM ledger WHERE user_id = ? AND game = ? AND t > ?`);
    const window = new Map<string, { bets: number; paid: number }>();
    const win = (game: string) => { let w = window.get(game); if (!w) { const r = sums.get(u.id, game, since) as { bets: number | null; paid: number | null }; w = { bets: Number(r.bets) || 0, paid: Number(r.paid) || 0 }; window.set(game, w); } return w; };
    for (const o of ops) {
      const amt = Math.round(Number(o.amount) * 100) / 100;
      const game = String(o.game ?? '').slice(0, 32);
      if (o.op === 'marker') {
        if (c >= MARKER_BELOW) { results.push(false); continue; }
        const m = STARTING; c += m; db.prepare('UPDATE users SET markers = markers + ? WHERE id = ?').run(m, u.id); log.run(u.id, Date.now(), 'cage', 'marker', m, null); results.push(true); continue;
      }
      if (!(amt > 0 && amt <= MAX_OP) || !game || game === 'cage') { results.push(false); continue; }
      const w = win(game);
      if (o.op === 'bet') { if (amt > c + 1e-9) { results.push(false); continue; } c -= amt; w.bets += amt; log.run(u.id, Date.now(), game, 'bet', amt, o.note?.slice(0, 40) ?? null); results.push(true); }
      else if (o.op === 'pay') {
        if (w.paid + amt > w.bets * payCap(game) + 1e-6) { app.log.warn(`Rejected unbacked payout of $${amt} on ${game} for user ${u.username}`); results.push(false); continue; }
        c += amt; w.paid += amt; log.run(u.id, Date.now(), game, o.kind === 'push' ? 'push' : 'win', amt, o.note?.slice(0, 40) ?? null); results.push(true);
      }
      else results.push(false);
    }
    c = Math.round(c * 100) / 100;
    db.prepare('UPDATE users SET cash = ? WHERE id = ?').run(c, u.id);
    return c;
  });
  return { cash, results };
});
app.get('/api/bank/stats', async (req, reply) => {
  const u = requireUser(req, reply); if (!u) return;
  const rows = db.prepare(`SELECT game, SUM(CASE WHEN kind='bet' THEN amount ELSE 0 END) AS wagered,
    SUM(CASE WHEN kind IN ('win','push') THEN amount WHEN kind='bet' THEN -amount ELSE 0 END) AS net,
    SUM(CASE WHEN kind='bet' THEN 1 ELSE 0 END) AS rounds FROM ledger WHERE user_id = ? AND game != 'cage' GROUP BY game`).all(u.id);
  return { stats: rows, cash: Number(u.cash) || 0, markers: Number(u.markers) || 0 };
});
app.get('/api/leaderboard', async (req, reply) => {
  if (!requireUser(req, reply)) return;
  const rows = db.prepare(`SELECT username, cash, markers, (cash - ${STARTING} - markers) AS net FROM users WHERE disabled = 0 ORDER BY net DESC LIMIT 25`).all();
  return { leaders: rows };
});

// ---------- daily rewards ----------
app.get('/api/rewards', async (req, reply) => { const u = requireUser(req, reply); if (!u) return; return rewardStatus(u.id); });
app.post('/api/rewards/daily', async (req, reply) => { const u = requireUser(req, reply); if (!u) return; return claimDaily(u.id) ?? reply.code(409).send({ error: 'You already collected today\'s bonus.' }); });
app.post('/api/rewards/spin', async (req, reply) => { const u = requireUser(req, reply); if (!u) return; return dailySpin(u.id) ?? reply.code(409).send({ error: 'You already spun today. Come back tomorrow!' }); });
app.post('/api/rewards/refill', async (req, reply) => { const u = requireUser(req, reply); if (!u) return; return refill(u.id) ?? reply.code(409).send({ error: 'A free refill isn\'t available right now.' }); });

// ---------- admin ----------
app.get('/api/admin/users', async (req, reply) => {
  if (!requireAdmin(req, reply)) return;
  const rows = db.prepare('SELECT u.id, u.username, u.role, u.cash, u.markers, u.invites_left, u.disabled, u.created_at, u.last_seen, i.username AS invited_by FROM users u LEFT JOIN users i ON i.id = u.invited_by ORDER BY u.created_at DESC').all();
  return { users: rows };
});
app.post('/api/admin/users', async (req, reply) => {
  const admin = requireAdmin(req, reply); if (!admin) return;
  const { username, password, role } = body<{ username?: string; password?: string; role?: string }>(req);
  if (!validUsername(username)) return reply.code(400).send({ error: 'Username must be 3–20 letters, numbers, dots, dashes or underscores.' });
  if (!validPassword(password)) return reply.code(400).send({ error: 'Password must be at least 8 characters.' });
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return reply.code(400).send({ error: 'That username is taken.' });
  db.prepare('INSERT INTO users (username, pass_hash, role, cash, invites_left, invited_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(username, hashPassword(password), role === 'admin' ? 'admin' : 'player', STARTING, DEFAULT_INVITES, admin.id, Date.now());
  return { ok: true };
});
app.post('/api/admin/users/:id', async (req, reply) => {
  const admin = requireAdmin(req, reply); if (!admin) return;
  const id = Number((req.params as { id: string }).id);
  const b = body<{ invitesLeft?: number; disabled?: boolean; role?: 'admin' | 'player'; newPassword?: string; addChips?: number; setCash?: number }>(req);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  if (!target) return reply.code(404).send({ error: 'No such user.' });
  if (id === admin.id && (b.disabled || b.role === 'player')) return reply.code(400).send({ error: 'You can\'t disable or demote yourself.' });
  const activeAdmins = (db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled = 0").get() as { n: number }).n;
  if (target.role === 'admin' && !target.disabled && (b.disabled || b.role === 'player') && activeAdmins <= 1) return reply.code(400).send({ error: 'There must always be at least one active admin.' });
  if (b.addChips !== undefined && b.addChips !== null && !Number.isFinite(Number(b.addChips))) return reply.code(400).send({ error: 'Chips must be a number.' });
  if (b.setCash !== undefined && b.setCash !== null && !(Number.isFinite(Number(b.setCash)) && Number(b.setCash) >= 0 && Number(b.setCash) <= 1e12)) return reply.code(400).send({ error: 'Bankroll must be a number from 0 to 1,000,000,000,000.' });
  if (b.invitesLeft !== undefined && !Number.isFinite(Number(b.invitesLeft))) return reply.code(400).send({ error: 'Invites must be a number.' });
  if (b.invitesLeft !== undefined) db.prepare('UPDATE users SET invites_left = ? WHERE id = ?').run(Math.max(0, Math.min(1000, Math.floor(b.invitesLeft))), id);
  if (b.disabled !== undefined) { db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(b.disabled ? 1 : 0, id); if (b.disabled) destroyUserSessions(id); }
  if (b.role === 'admin' || b.role === 'player') db.prepare('UPDATE users SET role = ? WHERE id = ?').run(b.role, id);
  if (b.newPassword !== undefined) { if (!validPassword(b.newPassword)) return reply.code(400).send({ error: 'Password must be at least 8 characters.' }); db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(b.newPassword), id); destroyUserSessions(id); }
  if (Number(b.addChips) || (b.setCash !== undefined && b.setCash !== null)) {
    tx(() => {
      const before = Number((db.prepare('SELECT cash FROM users WHERE id = ?').get(id) as { cash: number }).cash) || 0;
      const after = b.setCash !== undefined && b.setCash !== null ? Math.round(Number(b.setCash) * 100) / 100 : Math.max(0, Math.round((before + Math.max(-1e12, Math.min(1e12, Number(b.addChips)))) * 100) / 100);
      const delta = Math.round((after - before) * 100) / 100;
      if (!delta) return;
      db.prepare('UPDATE users SET cash = ? WHERE id = ?').run(after, id);
      db.prepare('INSERT INTO ledger (user_id, t, game, kind, amount, note) VALUES (?, ?, ?, ?, ?, ?)').run(id, Date.now(), 'cage', 'adjust', delta, `by ${admin.username}`);
    });
    pushBalance(id);
  }
  return { ok: true };
});
app.get('/api/admin/signup', async (req, reply) => { if (!requireAdmin(req, reply)) return; return { ...getSignup(), today: signupsToday() }; });
app.post('/api/admin/signup', async (req, reply) => {
  if (!requireAdmin(req, reply)) return;
  const b = body<{ open?: boolean; dailyCap?: number }>(req), cur = getSignup();
  const cap = b.dailyCap === undefined ? cur.dailyCap : Math.floor(Number(b.dailyCap));
  if (!(cap >= 0 && cap <= 10_000)) return reply.code(400).send({ error: 'Daily cap must be between 0 and 10,000.' });
  setSignup({ open: b.open === undefined ? cur.open : !!b.open, dailyCap: cap });
  return { ...getSignup(), today: signupsToday() };
});
app.get('/api/admin/invites', async (req, reply) => {
  if (!requireAdmin(req, reply)) return;
  return { invites: db.prepare('SELECT i.code, i.created_at, i.expires_at, i.note, i.used_at, i.revoked, c.username AS created_by, u.username AS used_by FROM invites i JOIN users c ON c.id = i.created_by LEFT JOIN users u ON u.id = i.used_by ORDER BY i.created_at DESC LIMIT 300').all() };
});

app.get('/healthz', async () => ({ ok: true }));

refundStrandedChips((m) => app.log.warn(m));
registerRealtime(app, currentUser);
for (const [i, st] of [500, 1000, 2500].entries()) addRoom(new PokerRoom(`poker-${st}`, `Hold'em $${(st / 2).toLocaleString()}/$${st.toLocaleString()}${i ? ` (Table ${i + 1})` : ''}`, st / 2, st));
addRoom(new LiveRouletteRoom('live-roulette', 'eu'));
addRoom(new LiveBaccaratRoom('live-baccarat'));
addRoom(new LiveCrapsRoom('live-craps'));
addRoom(new LiveBlackjackRoom('live-blackjack'));
// cash out seated players on shutdown
const shutdown = async () => { const { rooms } = await import('./rooms'); for (const r of rooms.values()) r.dispose(); await app.close(); process.exit(0); };
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);

// ---------- static client ----------
const dist = resolve(process.env.STATIC_DIR ?? './dist');
if (existsSync(dist)) {
  await app.register(staticPlugin, { root: dist, wildcard: false });
  app.setNotFoundHandler((req, reply) => (req.url.startsWith('/api/') ? reply.code(404).send({ error: 'Not found' }) : reply.sendFile('index.html')));
}

await app.listen({ port: PORT, host: '0.0.0.0' });
