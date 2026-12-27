import { Room } from '../rooms';
import type { Client } from '../realtime';
import { Shoe, Card } from '../../src/cards/deck';
import { RV } from '../../src/cards/poker';
import { debit, credit, cashOf } from '../bank';

/** High-card duel between two players: both ante the stake, higher card takes the pot, ties push. No house edge. */
export class DuelRoom extends Room {
  shoe = new Shoe(1, 0.5); ready = new Set<number>(); cards: Record<number, Card> = {}; round = 0; score: Record<number, number> = {}; lastMsg = '';
  disposable = true;
  constructor(id: string, public a: { id: number; name: string }, public b: { id: number; name: string }, public stake: number) {
    super(id, 'duel', `High-Card Duel: ${a.name} vs ${b.name}`);
    this.score[a.id] = 0; this.score[b.id] = 0;
  }
  view(c: Client) {
    const opp = c.user.id === this.a.id ? this.b : this.a;
    return { title: this.title, stake: this.stake, me: c.user.username, opp: opp.name, oppPresent: [...this.members].some((m) => m.user.id === opp.id), ready: this.ready.has(c.user.id), oppReady: this.ready.has(opp.id), myCard: this.cards[c.user.id] ?? null, oppCard: this.cards[opp.id] ?? null, round: this.round, myScore: this.score[c.user.id], oppScore: this.score[opp.id], lastMsg: this.lastMsg };
  }
  handle(c: Client, m: Record<string, unknown>) {
    if (c.user.id !== this.a.id && c.user.id !== this.b.id) return;
    if (m.a === 'deal') {
      this.ready.add(c.user.id); this.sync();
      if (this.ready.size === 2) this.play();
    }
  }
  private play() {
    this.ready.clear();
    for (const p of [this.a, this.b]) if (cashOf(p.id) < this.stake) { this.lastMsg = `${p.name} doesn't have $${this.stake} for the next round.`; this.sync(); return; }
    if (!debit(this.a.id, this.stake, 'duel', this.id)) return;
    if (!debit(this.b.id, this.stake, 'duel', this.id)) { credit(this.a.id, this.stake, 'duel', 'push', 'refund'); return; }
    if (this.shoe.needsShuffle) this.shoe.reshuffle();
    const ca = this.shoe.draw(), cb = this.shoe.draw();
    this.cards = { [this.a.id]: ca, [this.b.id]: cb }; this.round++;
    const d = RV[ca.rank] - RV[cb.rank];
    if (d === 0) { credit(this.a.id, this.stake, 'duel', 'push', 'tie'); credit(this.b.id, this.stake, 'duel', 'push', 'tie'); this.lastMsg = 'Tie: both stakes returned.'; }
    else { const w = d > 0 ? this.a : this.b; credit(w.id, this.stake * 2, 'duel', 'win', this.id); this.score[w.id]++; this.lastMsg = `${w.name} wins $${this.stake * 2}!`; }
    this.sync();
  }
  protected onLeave(c: Client) { this.lastMsg = `${c.user.username} left the duel.`; this.ready.clear(); this.sync(); }
}
