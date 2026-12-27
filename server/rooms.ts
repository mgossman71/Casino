import type { Client } from './realtime';
import { send } from './realtime';

/** A multiplayer room (table). Subclasses implement game logic; state is sent per-viewer so hidden info stays hidden. */
export abstract class Room {
  members = new Set<Client>();
  constructor(public id: string, public kind: string, public title: string) {}
  join(c: Client) { this.members.add(c); this.onJoin(c); this.sync(c); }
  leave(c: Client) { if (this.members.delete(c)) this.onLeave(c); }
  protected onJoin(_c: Client) {}
  protected onLeave(_c: Client) {}
  abstract handle(c: Client, msg: Record<string, unknown>): void;
  /** State as seen by a given viewer. */
  abstract view(c: Client): unknown;
  sync(c?: Client) { for (const m of c ? [c] : this.members) send(m, { t: 'room', id: this.id, kind: this.kind, state: this.view(m) }); }
  event(ev: Record<string, unknown>) { for (const m of this.members) send(m, { t: 'roomEvent', id: this.id, ...ev }); }
  toUser(userId: number, msg: Record<string, unknown>) { for (const m of this.members) if (m.user.id === userId) send(m, msg); }
  get humans() { return [...new Set([...this.members].map((m) => m.user.id))].length; }
  /** Rooms with no members may be destroyed (private rooms). */
  disposable = false;
  dispose() {}
}

export const rooms = new Map<string, Room>();
export function addRoom(r: Room) { rooms.set(r.id, r); return r; }
