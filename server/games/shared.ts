import { Room } from '../rooms';
import type { Client } from '../realtime';
import { debit, credit } from '../bank';
import { allBets, settle as settleRoulette, Variant, EU_WHEEL, US_WHEEL } from '../../src/games/roulette/rules';
import { playCoup, settleBac } from '../../src/games/baccarat/rules';
import { CrapsTable } from '../../src/games/craps/rules';
import { Shoe, Card } from '../../src/cards/deck';
import { handTotal, isBlackjack, isPair, cardValue } from '../../src/games/blackjack/rules';
import { randInt } from '../../src/rng';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SEATS = 7;
interface Player { userId: number; name: string; seat: number; bets: Record<string, number>; ready: boolean; leaving?: boolean; last?: { net: number; returned: Record<string, number> } }

/**
 * Shared house table: players place bets during a timed betting window; the server resolves one
 * outcome for everyone and pays each player from their own bets.
 */
export abstract class RoundRoom extends Room {
  players = new Map<number, Player>();
  phase: 'idle' | 'betting' | 'playing' | 'results' = 'idle';
  deadline = 0; round = 0; history: unknown[] = [];
  betWindow = 15_000; maxBet = 500_000; minTotal = 1;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(id: string, kind: string, title: string, public game: string) { super(id, kind, title); }

  abstract validBet(id: string, p: Player): string | null;
  abstract resolve(): Promise<void>;
  abstract publicState(): Record<string, unknown>;

  view(c: Client) {
    const me = this.players.get(c.user.id);
    return {
      title: this.title, phase: this.phase, deadline: this.deadline, now: Date.now(), round: this.round, history: this.history.slice(-20),
      players: [...this.players.values()].map((p) => ({ name: p.name, seat: p.seat, bets: p.bets, ready: p.ready, last: p.last, me: p.userId === c.user.id })),
      mySeat: me?.seat ?? -1, ...this.publicState(),
    };
  }
  handle(c: Client, m: Record<string, unknown>) {
    let p = this.players.get(c.user.id);
    switch (m.a) {
      case 'sit': {
        if (p) return;
        const taken = new Set([...this.players.values()].map((x) => x.seat));
        let seat = Number(m.seat); if (!(seat >= 0 && seat < SEATS) || taken.has(seat)) seat = [3, 2, 4, 1, 5, 0, 6].find((s) => !taken.has(s)) ?? -1;
        if (seat < 0) return this.toUser(c.user.id, { t: 'toast', msg: 'This table is full.' });
        this.players.set(c.user.id, { userId: c.user.id, name: c.user.username, seat, bets: {}, ready: false });
        this.event({ e: 'sit', name: c.user.username }); this.sync(); break;
      }
      case 'bet': {
        if (!p) return;
        if (this.phase !== 'idle' && this.phase !== 'betting') return this.toUser(c.user.id, { t: 'toast', msg: 'Bets are closed. Wait for the next round.' });
        const id = String(m.spot), amt = Math.floor(Number(m.amount) * 100) / 100;
        if (!(amt > 0)) return;
        const err = this.validBet(id, p); if (err) return this.toUser(c.user.id, { t: 'toast', msg: err });
        if ((p.bets[id] ?? 0) + amt > this.maxBet) return this.toUser(c.user.id, { t: 'toast', msg: `Table maximum is $${this.maxBet.toLocaleString()} per spot.` });
        if (!debit(c.user.id, amt, this.game, `${this.id} ${id}`)) return this.toUser(c.user.id, { t: 'toast', msg: 'Not enough money in your bankroll.' });
        p.bets[id] = (p.bets[id] ?? 0) + amt;
        this.onBetPlaced(); this.sync(); break;
      }
      case 'unbet': {
        if (!p || (this.phase !== 'idle' && this.phase !== 'betting')) return;
        const id = String(m.spot); const amt = Math.min(Number(m.amount) || 0, p.bets[id] ?? 0);
        if (!(amt > 0) || !this.canRemove(id, p)) return;
        p.bets[id] -= amt; if (!p.bets[id]) delete p.bets[id];
        credit(c.user.id, amt, this.game, 'push', 'bet removed'); this.sync(); break;
      }
      case 'clear': {
        if (!p || (this.phase !== 'idle' && this.phase !== 'betting')) return;
        let t = 0; for (const [id, v] of Object.entries(p.bets)) if (this.canRemove(id, p)) { t += v; delete p.bets[id]; }
        if (t) credit(c.user.id, t, this.game, 'push', 'bets cleared'); this.sync(); break;
      }
      case 'ready': if (p && this.phase === 'betting') { p.ready = true; this.checkAllReady(); this.sync(); } break;
      case 'stand': if (p) { this.removePlayer(p); } break;
      default: this.handleExtra(c, p, m);
    }
  }
  protected handleExtra(_c: Client, _p: Player | undefined, _m: Record<string, unknown>) {}
  protected canRemove(_id: string, _p: Player) { return true; }
  protected onLeave(c: Client) { const p = this.players.get(c.user.id); if (p && ![...this.members].some((m) => m.user.id === c.user.id)) this.removePlayer(p); }
  protected removePlayer(p: Player) {
    // bets already placed stay in action this round if it has started; otherwise refund
    if (this.phase === 'idle' || this.phase === 'betting') { const t = Object.entries(p.bets).filter(([id]) => this.canRemove(id, p)).reduce((a, [, v]) => a + v, 0); if (t) credit(p.userId, t, this.game, 'push', 'left table'); for (const id of Object.keys(p.bets)) if (this.canRemove(id, p)) delete p.bets[id]; }
    if (Object.keys(p.bets).length) p.leaving = true;
    else this.players.delete(p.userId);
    this.event({ e: 'stand', name: p.name }); this.sync();
  }
  protected onBetPlaced() { if (this.phase === 'idle') this.openBetting(); }
  protected openBetting() {
    this.phase = 'betting'; this.deadline = Date.now() + this.betWindow;
    for (const p of this.players.values()) p.ready = false;
    clearTimeout(this.timer); this.timer = setTimeout(() => void this.run(), this.betWindow);
  }
  private checkAllReady() {
    const seated = this.active();
    if (seated.length && seated.every((p) => p.ready) && seated.some((p) => Object.keys(p.bets).length)) { clearTimeout(this.timer); void this.run(); }
  }
  /** Players still at the table (not waiting for leftover bets to settle after leaving). */
  protected active() { return [...this.players.values()].filter((p) => !p.leaving); }
  private async run() {
    if (this.phase !== 'betting') return;
    // table minimum: refund anyone whose total bet this round is below it
    if (this.minTotal > 1) for (const p of this.players.values()) {
      const t = Object.values(p.bets).reduce((a, b) => a + b, 0);
      if (t > 0 && t < this.minTotal) { credit(p.userId, t, this.game, 'push', 'below table minimum'); p.bets = {}; this.toUser(p.userId, { t: 'toast', msg: `Table minimum is $${this.minTotal}. Your bet was returned.` }); }
    }
    if (![...this.players.values()].some((p) => Object.keys(p.bets).length)) { this.phase = 'idle'; this.sync(); return; }
    this.phase = 'playing'; this.round++; this.sync();
    try { await this.resolve(); } catch (e) { this.onError(e); }
    this.phase = 'results'; this.sync();
    await sleep(6000);
    for (const p of [...this.players.values()]) {
      if (p.leaving) {
        // a player who left gets back every bet that may be taken down; only contract bets stay until they resolve
        let t = 0; for (const [id, v] of Object.entries(p.bets)) if (this.canRemove(id, p)) { t += v; delete p.bets[id]; }
        if (t) credit(p.userId, t, this.game, 'push', 'left table');
        if (!Object.keys(p.bets).length) this.players.delete(p.userId);
      }
      p.last = undefined;
    }
    this.afterRound();
    this.phase = 'idle'; this.sync();
    if ([...this.players.values()].some((p) => Object.keys(p.bets).length)) { this.openBetting(); this.sync(); }
  }
  protected afterRound() {}
  /** Set by the server so room errors go to its logger. */
  static log: (e: unknown) => void = () => {};
  protected onError(e: unknown) { RoundRoom.log(e); }
  /** Pay a player: returned = total returned per bet id (stake+win). Clears paid/lost bets except `keep`. */
  protected payout(p: Player, returned: Record<string, number>, keep: (id: string) => boolean = () => false) {
    let stake = 0, paid = 0;
    for (const [id, v] of Object.entries(p.bets)) { const r = returned[id] ?? 0; stake += v; paid += r; if (!keep(id) || r === 0) delete p.bets[id]; }
    if (paid > 0) credit(p.userId, paid, this.game, paid >= stake ? 'win' : 'push', this.id);
    p.last = { net: Math.round((paid - stake) * 100) / 100, returned };
  }
  dispose() { for (const p of this.players.values()) { const t = Object.values(p.bets).reduce((a, b) => a + b, 0); if (t) credit(p.userId, t, this.game, 'push', 'refund (server shutdown)'); p.bets = {}; } }
}

// ---------------- Roulette ----------------
export class LiveRouletteRoom extends RoundRoom {
  defs; result: number | null = null;
  constructor(id: string, public variant: Variant) {
    super(id, 'roulette', variant === 'eu' ? 'Live European Roulette' : 'Live American Roulette', variant === 'eu' ? 'roulette-eu' : 'roulette-us');
    this.defs = new Map(allBets(variant).map((d) => [d.id, d])); this.maxBet = 100_000; this.betWindow = 20_000;
  }
  validBet(id: string) { return this.defs.has(id) ? null : 'Unknown bet.'; }
  publicState() { return { result: this.phase === 'playing' || this.phase === 'results' ? this.result : null, variant: this.variant }; }
  async resolve() {
    const wheel = this.variant === 'eu' ? EU_WHEEL : US_WHEEL;
    this.result = wheel[randInt(wheel.length)];
    this.sync(); await sleep(8000); // clients animate the spin
    for (const p of this.players.values()) { const ret: Record<string, number> = {}; for (const [id, v] of Object.entries(p.bets)) ret[id] = settleRoulette(this.defs.get(id)!, v, this.result); this.payout(p, ret); }
    this.history.push(this.result);
  }
}

// ---------------- Baccarat ----------------
export class LiveBaccaratRoom extends RoundRoom {
  shoe = new Shoe(8); coup: ReturnType<typeof playCoup> | null = null;
  constructor(id: string) { super(id, 'baccarat', 'Live Baccarat', 'baccarat'); this.maxBet = 1_000_000; }
  validBet(id: string) { return ['player', 'banker', 'tie', 'ppair', 'bpair'].includes(id) ? null : 'Unknown bet.'; }
  publicState() { return { coup: this.phase === 'playing' || this.phase === 'results' ? this.coup : null }; }
  async resolve() {
    if (this.shoe.needsShuffle) this.shoe.reshuffle();
    this.coup = playCoup(this.shoe);
    this.sync(); await sleep(2500 + this.coup.order.length * 700);
    for (const p of this.players.values()) { const ret: Record<string, number> = {}; for (const [id, v] of Object.entries(p.bets)) ret[id] = settleBac(id, v, this.coup); this.payout(p, ret); }
    this.history.push(this.coup.winner === 'player' ? 'P' : this.coup.winner === 'banker' ? 'B' : 'T');
  }
}

// ---------------- Craps ----------------
/** Shared point & dice; each player has their own bets (a CrapsTable per player, point kept in sync). */
export class LiveCrapsRoom extends RoundRoom {
  tables = new Map<number, CrapsTable>(); point: number | null = null; dice: [number, number] | null = null; shooter = -1; lastRoll: { dice: [number, number]; results: Record<number, unknown> } | null = null;
  constructor(id: string) { super(id, 'craps', 'Live Craps', 'craps'); this.betWindow = 12_000; }
  private tableFor(p: Player) { let t = this.tables.get(p.userId); if (!t) { t = new CrapsTable(); t.point = this.point; this.tables.set(p.userId, t); } t.bets = p.bets; t.point = this.point; return t; }
  validBet(id: string, p: Player) {
    const t = this.tableFor(p);
    const err = t.canBet(id); if (err) return err;
    const known = ['pass', 'dpass', 'come', 'dcome', 'field', 'big6', 'big8', 'any7', 'anycraps', 'two', 'three', 'yo', 'twelve', 'odds_pass', 'odds_dpass', 'place4', 'place5', 'place6', 'place8', 'place9', 'place10', 'hard4', 'hard6', 'hard8', 'hard10'];
    if (!known.includes(id)) return 'Unknown bet.';
    return null;
  }
  protected handleExtra(c: Client, p: Player | undefined, m: Record<string, unknown>) {
    if (m.a === 'odds' && p && this.point && (this.phase === 'idle' || this.phase === 'betting')) {
      const t = this.tableFor(p);
      for (const id of ['odds_pass', 'odds_dpass'] as const) {
        const need = t.maxOdds(id) - (p.bets[id] ?? 0);
        if (need > 0 && debit(c.user.id, need, this.game, 'odds')) p.bets[id] = (p.bets[id] ?? 0) + need;
      }
      this.onBetPlaced(); this.sync();
    }
  }
  protected canRemove(id: string) { return !((id === 'pass' && this.point) || /^(come|dcome)\d+$/.test(id)); }
  publicState() { return { point: this.point, dice: this.dice, shooter: this.shooter, lastRoll: this.phase === 'results' || this.phase === 'playing' ? this.lastRoll : null }; }
  async resolve() {
    const seats = this.active().map((p) => p.seat).sort((a, b) => a - b);
    if (!seats.includes(this.shooter)) this.shooter = seats[0] ?? -1;
    const d: [number, number] = [1 + randInt(6), 1 + randInt(6)];
    this.dice = d;
    const results: Record<number, unknown> = {};
    let newPoint = this.point;
    for (const p of this.players.values()) {
      const t = this.tableFor(p);
      const res = t.roll(d[0], d[1]); newPoint = t.point;
      let paid = 0, net = 0;
      for (const r of res) {
        if (r.kind === 'win') { paid += r.winnings + (r.remove ? r.stake : 0); net += r.winnings; }
        else if (r.kind === 'lose') net -= r.stake;
        else if (r.kind === 'push' && r.remove && !r.note?.startsWith('moved')) paid += r.stake;
      }
      if (paid > 0) credit(p.userId, paid, this.game, 'win', 'craps roll');
      p.bets = t.bets; p.last = { net, returned: {} };
      results[p.userId] = res;
    }
    if (!this.players.size) { const t = new CrapsTable(); t.point = this.point; t.roll(d[0], d[1]); newPoint = t.point; }
    const sevenOut = this.point !== null && d[0] + d[1] === 7;
    this.point = newPoint;
    this.lastRoll = { dice: d, results };
    this.sync(); await sleep(3500);
    this.history.push(d[0] + d[1]);
    if (sevenOut) { const i = seats.indexOf(this.shooter); this.shooter = seats[(i + 1) % seats.length] ?? -1; this.event({ e: 'shooter' }); }
  }
}

// ---------------- Blackjack ----------------
interface BJHand { cards: Card[]; bet: number; done: boolean; doubled: boolean; split: boolean; result?: string }
/** Multi-player blackjack: shared dealer, each seat plays its own hand(s) in turn. 6 decks, S17, 3:2. */
export class LiveBlackjackRoom extends RoundRoom {
  shoe = new Shoe(6); dealer: Card[] = []; hands = new Map<number, BJHand[]>(); turn: { userId: number; hand: number } | null = null; holeShown = false;
  private resolveAct?: (a: string) => void;
  constructor(id: string) { super(id, 'blackjack', 'Live Blackjack', 'blackjack'); this.minTotal = 1000; }
  validBet(id: string) { return id === 'main' ? null : 'Place your bet in the betting circle.'; }
  publicState() {
    return {
      dealer: this.holeShown ? this.dealer : this.dealer.length ? [this.dealer[0], null] : [],
      hands: Object.fromEntries([...this.hands.entries()].map(([uid, h]) => [this.players.get(uid)?.seat ?? -1, h])),
      turn: this.turn ? { seat: this.players.get(this.turn.userId)?.seat ?? -1, hand: this.turn.hand } : null,
    };
  }
  protected handleExtra(c: Client, _p: Player | undefined, m: Record<string, unknown>) {
    if (m.a === 'act' && this.turn?.userId === c.user.id && this.resolveAct) { const r = this.resolveAct; this.resolveAct = undefined; r(String(m.act)); }
  }
  private legal(h: BJHand, count: number) {
    const a = ['hit', 'stand'];
    if (h.cards.length === 2 && !h.doubled) a.push('double');
    if (isPair(h.cards) && count < 4) a.push('split');
    return a;
  }
  async resolve() {
    if (this.shoe.needsShuffle) { this.shoe.reshuffle(); this.event({ e: 'shuffle' }); }
    this.dealer = []; this.hands.clear(); this.holeShown = false;
    const order = [...this.players.values()].filter((p) => p.bets.main).sort((a, b) => b.seat - a.seat); // dealer's left first
    for (const p of order) this.hands.set(p.userId, [{ cards: [], bet: p.bets.main, done: false, doubled: false, split: false }]);
    for (let r = 0; r < 2; r++) { for (const p of order) { this.hands.get(p.userId)![0].cards.push(this.shoe.draw()); this.sync(); await sleep(350); } this.dealer.push(this.shoe.draw()); this.sync(); await sleep(350); }
    const dealerBJ = isBlackjack(this.dealer);
    if (!(dealerBJ && (this.dealer[0].rank === 'A' || cardValue(this.dealer[0]) === 10))) {
      for (const p of order) {
        const hs = this.hands.get(p.userId)!;
        for (let hi = 0; hi < hs.length; hi++) {
          const h = hs[hi];
          if (isBlackjack(h.cards) && !h.split) { h.done = true; continue; }
          while (!h.done) {
            if (handTotal(h.cards).total >= 21) { h.done = true; break; }
            this.turn = { userId: p.userId, hand: hi }; this.deadline = Date.now() + 25_000; this.sync();
            const a = await new Promise<string>((res) => { const t = setTimeout(() => { this.resolveAct = undefined; res('stand'); }, 25_000); this.resolveAct = (x) => { clearTimeout(t); res(x); }; });
            const legal = this.legal(h, hs.length);
            if (!legal.includes(a)) continue;
            if (a === 'hit') h.cards.push(this.shoe.draw());
            else if (a === 'stand') h.done = true;
            else if (a === 'double') { if (!debit(p.userId, h.bet, this.game, 'double')) { this.toUser(p.userId, { t: 'toast', msg: 'Not enough money to double.' }); continue; } h.bet *= 2; h.doubled = true; h.cards.push(this.shoe.draw()); h.done = true; }
            else if (a === 'split') {
              if (!debit(p.userId, h.bet, this.game, 'split')) { this.toUser(p.userId, { t: 'toast', msg: 'Not enough money to split.' }); continue; }
              const aces = h.cards[0].rank === 'A';
              const nh: BJHand = { cards: [h.cards.pop()!, this.shoe.draw()], bet: h.bet, done: aces, doubled: false, split: true };
              h.cards.push(this.shoe.draw()); h.split = true; if (aces) h.done = true;
              hs.splice(hi + 1, 0, nh);
            }
            this.sync(); await sleep(300);
          }
        }
      }
    }
    this.turn = null; this.holeShown = true; this.sync(); await sleep(700);
    const anyLive = [...this.hands.values()].flat().some((h) => handTotal(h.cards).total <= 21 && !(isBlackjack(h.cards) && !h.split));
    if (anyLive && !dealerBJ) while (handTotal(this.dealer).total < 17) { this.dealer.push(this.shoe.draw()); this.sync(); await sleep(650); }
    const d = handTotal(this.dealer).total;
    for (const p of order) {
      let paid = 0, staked = 0;
      for (const h of this.hands.get(p.userId)!) {
        const t = handTotal(h.cards).total, bj = isBlackjack(h.cards) && !h.split;
        staked += h.bet;
        let r = 0;
        if (bj && !dealerBJ) { r = h.bet * 2.5; h.result = 'Blackjack!'; }
        else if (dealerBJ) { r = bj ? h.bet : 0; h.result = bj ? 'Push' : 'Dealer blackjack'; }
        else if (t > 21) { h.result = 'Bust'; }
        else if (d > 21 || t > d) { r = h.bet * 2; h.result = 'Win'; }
        else if (t === d) { r = h.bet; h.result = 'Push'; }
        else h.result = 'Lose';
        paid += r;
      }
      if (paid > 0) credit(p.userId, paid, this.game, paid >= staked ? 'win' : 'push', this.id);
      p.last = { net: paid - staked, returned: {} }; p.bets = {};
    }
    this.sync(); await sleep(1500);
  }
  protected afterRound() { this.dealer = []; this.hands.clear(); this.holeShown = false; }
}
