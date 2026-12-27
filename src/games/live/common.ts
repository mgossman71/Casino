import * as THREE from 'three';
import type { Shell } from '../shell';
import { makeStack } from '../../assets/models';
import { toast, fmt } from '../../ui/hud';
import { esc } from '../../ui/auth';

export interface LivePlayer { name: string; seat: number; bets: Record<string, number>; ready: boolean; last?: { net: number; returned: Record<string, number> }; me: boolean }
export interface LiveBase { title: string; phase: 'idle' | 'betting' | 'playing' | 'results'; deadline: number; now: number; round: number; history: unknown[]; players: LivePlayer[]; mySeat: number }

/** Wires a Shell to a server room: join/leave, bet messages, countdown, other players' chips. */
export class LiveLink<S extends LiveBase> {
  st?: S; skew = 0; unsub: (() => void)[] = []; timer?: ReturnType<typeof setInterval>;
  otherStacks: THREE.Object3D[] = [];
  constructor(public sh: Shell, public room: string, private onState: (s: S, prev?: S) => void) {}
  get rt() { return (this.sh as unknown as { ctx: { rt: import('../../net/realtime').Realtime } }).ctx.rt; }
  open() {
    this.unsub.push(this.rt.on('room', (m) => { if (m.id !== this.room) return; const prev = this.st; this.st = m.state as S; this.skew = Date.now() - this.st.now; this.onState(this.st, prev); }));
    this.unsub.push(this.rt.on('roomEvent', (m) => { if (m.id !== this.room) return; if (m.e === 'sit') toast(`${esc(String(m.name))} joined the table.`, 1800); if (m.e === 'stand') toast(`${esc(String(m.name))} left the table.`, 1800); if (m.e === 'shuffle') toast('New shoe: the dealer is shuffling.'); if (m.e === 'shooter') toast('Seven out! The dice pass to the next shooter.'); }));
    this.unsub.push(this.rt.on('toast', (m) => toast(esc(String(m.msg)))));
    this.rt.send({ t: 'join', room: this.room });
    this.send('sit');
  }
  private closed = false;
  close() { if (this.closed) return; this.closed = true; this.send('stand'); this.rt.send({ t: 'leave', room: this.room }); this.unsub.forEach((u) => u()); this.unsub = []; clearInterval(this.timer); this.clearOthers(); }
  send(a: string, extra: Record<string, unknown> = {}) { this.rt.send({ t: 'r', room: this.room, a, ...extra }); }
  get me() { return this.st?.players.find((p) => p.me); }
  secondsLeft() { if (!this.st) return 0; return Math.max(0, Math.ceil((this.st.deadline - (Date.now() - this.skew)) / 1000)); }
  canBet() { return this.st?.phase === 'idle' || this.st?.phase === 'betting'; }
  status(extra = '') {
    const s = this.st; if (!s) return '';
    const n = s.players.length;
    const who = `${n} player${n === 1 ? '' : 's'} at the table: ${s.players.map((p) => `${esc(p.name)}${p.me ? ' (you)' : ''}${p.ready ? ' ✓' : ''}`).join(', ')}`;
    const ph = s.phase === 'idle' ? 'Place your bets' : s.phase === 'betting' ? `Bets close in <b>${this.secondsLeft()}s</b>` : s.phase === 'playing' ? 'No more bets!' : 'Results';
    return `${ph}${extra ? ' · ' + extra : ''}<br><span class="muted">${who}</span>`;
  }
  /** Draw other players' chips near their spots, with an offset per seat. */
  renderOthers(pos: (spot: string) => THREE.Vector3 | null, top: number) {
    this.clearOthers();
    for (const p of this.st?.players ?? []) {
      if (p.me) continue;
      for (const [id, v] of Object.entries(p.bets)) {
        const base = pos(id); if (!base) continue;
        const st = makeStack(Math.max(1, Math.round(v)));
        const a = (p.seat / 7) * Math.PI * 2;
        st.position.copy(base).add(new THREE.Vector3(Math.cos(a) * 0.035, 0, Math.sin(a) * 0.035)); st.position.y = top;
        st.scale.setScalar(0.85); this.sh.group.add(st); this.otherStacks.push(st);
      }
    }
  }
  clearOthers() { this.otherStacks.forEach((o) => this.sh.group.remove(o)); this.otherStacks = []; }
  summary(): string { const p = this.me?.last; return p ? (p.net > 0 ? `<span class="pos">You win ${fmt(p.net)}</span>` : p.net < 0 ? `<span class="neg">You lose ${fmt(-p.net)}</span>` : 'Push') : ''; }
}
