import { randomBytes } from 'node:crypto';
import type { Client } from './realtime';
import { send, clientsOf } from './realtime';
import { addRoom } from './rooms';
import { PokerRoom } from './games/poker';
import { DuelRoom } from './games/duel';
import { cashOf } from './bank';

interface Challenge { id: string; from: { id: number; name: string }; to: { id: number; name: string }; game: 'holdem' | 'duel'; stake: number; expires: number }
const pending = new Map<string, Challenge>();
const STAKES: Record<string, number[]> = { holdem: [1000, 2000, 5000, 10000], duel: [500, 1000, 2500, 10000, 50000] };
/** A player went offline: forget challenges they sent (once none of their tabs are connected). */
export function dropChallengesFrom(userId: number) { if (clientsOf(userId).length) return; for (const [id, ch] of pending) if (ch.from.id === userId) pending.delete(id); }
const toUser = (id: number, msg: unknown) => clientsOf(id).forEach((c) => send(c, msg));

/** Player-vs-player challenges: invite → accept/decline → private room for both. */
export function handleChallenge(c: Client, m: Record<string, unknown>) {
  const me = { id: c.user.id, name: c.user.username };
  switch (m.op) {
    case 'send': {
      const toId = Number(m.to), game = m.game === 'duel' ? 'duel' : 'holdem', stake = Number(m.stake);
      if (toId === me.id) return;
      const target = clientsOf(toId)[0];
      if (!target) return send(c, { t: 'toast', msg: 'That player is no longer online.' });
      if (!STAKES[game].includes(stake)) return send(c, { t: 'toast', msg: 'Invalid stake.' });
      const need = game === 'holdem' ? stake * 40 : stake;
      if (cashOf(me.id) < need) return send(c, { t: 'toast', msg: `You need $${need} for that challenge.` });
      if ([...pending.values()].some((p) => p.from.id === me.id && p.expires > Date.now())) return send(c, { t: 'toast', msg: 'You already have a challenge waiting for an answer.' });
      const ch: Challenge = { id: randomBytes(6).toString('hex'), from: me, to: { id: toId, name: target.user.username }, game, stake, expires: Date.now() + 60_000 };
      pending.set(ch.id, ch);
      toUser(toId, { t: 'challengeInvite', id: ch.id, from: me.name, game, stake, need });
      send(c, { t: 'toast', msg: `Challenge sent to ${ch.to.name}. Waiting for them to answer…` });
      setTimeout(() => { if (pending.delete(ch.id)) send(c, { t: 'toast', msg: `${ch.to.name} didn't answer your challenge.` }); }, 60_000);
      break;
    }
    case 'decline': { const ch = pending.get(String(m.id)); if (ch && ch.to.id === me.id) { pending.delete(ch.id); toUser(ch.from.id, { t: 'toast', msg: `${me.name} declined your challenge.` }); } break; }
    case 'accept': {
      const ch = pending.get(String(m.id));
      if (!ch || ch.to.id !== me.id || ch.expires < Date.now()) return send(c, { t: 'toast', msg: 'That challenge has expired.' });
      pending.delete(ch.id);
      if (!clientsOf(ch.from.id).length) return send(c, { t: 'toast', msg: `${ch.from.name} is no longer online.` });
      const id = `${ch.game === 'holdem' ? 'hu' : 'duel'}-${randomBytes(5).toString('hex')}`;
      let title: string;
      if (ch.game === 'holdem') { const r = new PokerRoom(id, `Heads-up: ${ch.from.name} vs ${ch.to.name}`, ch.stake / 2, ch.stake, false, 2); r.disposable = true; addRoom(r); title = r.title; }
      else { const r = new DuelRoom(id, ch.from, ch.to, ch.stake); addRoom(r); title = r.title; }
      for (const uid of [ch.from.id, ch.to.id]) toUser(uid, { t: 'challengeStart', room: id, game: ch.game, title, stake: ch.stake });
      break;
    }
  }
}
