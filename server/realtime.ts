import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { WebSocket } from 'ws';
import type { UserRow } from './db';
import { rooms } from './rooms';
import { handleChallenge, dropChallengesFrom } from './challenges';

export interface Client { ws: WebSocket; user: UserRow; joined: Set<string> }
export const clients = new Set<Client>();
export function send(c: Client, msg: unknown) { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); }
export function broadcast(msg: unknown) { for (const c of clients) send(c, msg); }
export function clientsOf(userId: number) { return [...clients].filter((c) => c.user.id === userId); }
export function onlineUsers() { return [...new Map([...clients].map((c) => [c.user.id, c.user.username])).entries()].map(([id, name]) => ({ id, name })); }
function presence() { broadcast({ t: 'presence', online: onlineUsers().map((u) => u.name).sort(), users: onlineUsers() }); }

export function registerRealtime(app: FastifyInstance, currentUser: (req: FastifyRequest) => UserRow | null) {
  app.get('/ws', { websocket: true }, (socket, req) => {
    const user = currentUser(req);
    const origin = req.headers.origin;
    const allowed = process.env.ALLOWED_ORIGIN?.trim();
    if (allowed && origin !== allowed) {
      app.log.warn(`WebSocket rejected: origin "${origin}" does not match ALLOWED_ORIGIN "${allowed}". Fix ALLOWED_ORIGIN in .env (or leave it empty).`);
      socket.close(4003, 'origin not allowed'); return;
    }
    if (!user) { socket.close(4001, 'unauthorized'); return; }
    const c: Client = { ws: socket, user, joined: new Set() };
    clients.add(c); presence();
    send(c, { t: 'rooms', rooms: [...rooms.values()].filter((r) => !r.disposable).map((r) => ({ id: r.id, kind: r.kind, title: r.title })) });
    let count = 0, windowStart = Date.now();
    socket.on('message', (raw) => {
      // simple flood control
      if (Date.now() - windowStart > 1000) { windowStart = Date.now(); count = 0; }
      if (++count > 40) return;
      let m: Record<string, unknown>;
      try { m = JSON.parse(String(raw)); } catch { return; }
      try {
        switch (m.t) {
          case 'ping': send(c, { t: 'pong' }); break;
          case 'join': { const r = rooms.get(String(m.room)); if (r) { c.joined.add(r.id); r.join(c); } break; }
          case 'leave': { const r = rooms.get(String(m.room)); if (r) { c.joined.delete(r.id); r.leave(c); cleanup(r.id); } break; }
          case 'r': { const r = rooms.get(String(m.room)); if (r && c.joined.has(r.id)) r.handle(c, m); break; }
          case 'challenge': handleChallenge(c, m); break;
        }
      } catch (e) { app.log.error(e); }
    });
    socket.on('close', () => {
      clients.delete(c);
      dropChallengesFrom(c.user.id);
      for (const id of c.joined) { const r = rooms.get(id); r?.leave(c); cleanup(id); }
      presence();
    });
  });
}
function cleanup(id: string) { const r = rooms.get(id); if (r?.disposable && r.members.size === 0) { r.dispose(); rooms.delete(id); } }
