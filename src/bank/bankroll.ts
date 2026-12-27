import { api, Me } from '../net/api';

export const STARTING_BANKROLL = 2_000_000;
export const MARKER_BELOW = 50_000;
type Listener = (b: Bankroll) => void;
interface Op { op: 'bet' | 'pay' | 'marker'; game?: string; amount?: number; kind?: string; note?: string }

/**
 * Server-backed play-money bankroll. Bets are checked locally (so game code stays synchronous)
 * and sent to the server in order; the server is the source of truth for the balance.
 */
export class Bankroll {
  private _cash: number;
  private _markers: number;
  private queue: Op[] = [];
  private flushing = false;
  private listeners: Listener[] = [];
  prefs: { coach: Record<string, boolean>; tutorialsDone: Record<string, boolean> };
  private prefTimer?: ReturnType<typeof setTimeout>;
  onError?: (msg: string) => void;

  constructor(public me: Me) {
    this._cash = me.cash; this._markers = me.markers;
    const p = (me.prefs && typeof me.prefs === 'object' ? me.prefs : {}) as Partial<Bankroll['prefs']>;
    this.prefs = { coach: p.coach && typeof p.coach === 'object' ? p.coach : {}, tutorialsDone: p.tutorialsDone && typeof p.tutorialsDone === 'object' ? p.tutorialsDone : {} };
  }
  get cash() { return this._cash; }
  get markers() { return this._markers; }
  onChange(fn: Listener) { this.listeners.push(fn); }
  private emit() { this.listeners.forEach((l) => l(this)); }

  bet(game: string, amount: number, note?: string): boolean {
    amount = Math.round(amount * 100) / 100;
    if (!(amount > 0) || amount > this._cash + 1e-9) return false;
    this._cash = Math.round((this._cash - amount) * 100) / 100;
    this.push({ op: 'bet', game, amount, note }); return true;
  }
  pay(game: string, amount: number, kind: 'win' | 'push' = 'win', note?: string) {
    amount = Math.round(amount * 100) / 100;
    if (!(amount > 0)) return;
    this._cash = Math.round((this._cash + amount) * 100) / 100;
    this.push({ op: 'pay', game, amount, kind, note });
  }
  /** Markers are only issued when the bankroll is nearly empty (the server enforces this too). */
  canTakeMarker() { return this._cash < MARKER_BELOW; }
  takeMarker(amount = STARTING_BANKROLL) { if (!this.canTakeMarker()) return; this._cash += amount; this._markers += amount; this.push({ op: 'marker' }); }
  /** Apply a balance pushed by the server (e.g. from a multiplayer table). */
  setFromServer(cash: number) { if (!this.queue.length && !this.flushing) { this._cash = cash; this.emit(); } }

  private push(op: Op) { this.queue.push(op); this.emit(); void this.flush(); }
  private async flush() {
    if (this.flushing || !this.queue.length) return;
    this.flushing = true;
    const ops = this.queue.splice(0, 200);
    try {
      const r = await api<{ cash: number; results: boolean[] }>('/api/bank/ops', { body: { ops } });
      if (r.results.some((x) => !x)) this.onError?.('The server rejected a bet; your balance was resynced.');
      if (!this.queue.length) this._cash = r.cash;
    } catch (e) {
      this.queue.unshift(...ops);
      this.onError?.(`Connection problem saving your bankroll: ${(e as Error).message}. Retrying…`);
      await new Promise((res) => setTimeout(res, 3000));
    } finally { this.flushing = false; this.emit(); }
    if (this.queue.length) void this.flush();
  }
  get pending() { return this.queue.length > 0 || this.flushing; }

  coachOn(game: string) { return this.prefs.coach[game] ?? true; }
  setCoach(game: string, on: boolean) { this.prefs.coach[game] = on; this.savePrefs(); }
  tutorialDone(game: string) { return !!this.prefs.tutorialsDone[game]; }
  setTutorialDone(game: string) { this.prefs.tutorialsDone[game] = true; this.savePrefs(); }
  private savePrefs() { clearTimeout(this.prefTimer); this.prefTimer = setTimeout(() => void api('/api/prefs', { method: 'PUT', body: this.prefs }).catch(() => {}), 800); }
}
