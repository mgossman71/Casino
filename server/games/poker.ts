import { Room } from '../rooms';
import type { Client } from '../realtime';
import { Shoe, Card } from '../../src/cards/deck';
import { best5, catName } from '../../src/cards/poker';
import { holdemEquity, preflopStrength, aiDecide, Act } from '../../src/games/holdem/rules';
import { debit, credit, setTableChips } from '../bank';

interface Seat {
  userId?: number; name: string; bot: boolean; ai: number; stack: number;
  hole: Card[]; folded: boolean; allIn: boolean; bet: number; contributed: number; acted: boolean;
  inHand: boolean; missed: number; leaving: boolean; lastAct?: string;
}
const BOT_NAMES = ['Lucky Lou', 'Sal "The Shark"', 'Vera', 'Doc', 'Mei', 'Big Tony', 'Rosa', 'Ivan', 'Priya', 'Gus', 'Jade', 'Hank'];
const SEATS = 6;
const ACTION_MS = 30_000;

/** Fixed-limit Texas Hold'em with real players; bots fill empty seats (optional). */
export class PokerRoom extends Room {
  seats: (Seat | null)[] = new Array(SEATS).fill(null);
  board: Card[] = []; pot = 0; button = -1; toAct = -1; street = 0; betLevel = 0; raises = 0;
  handOn = false; deadline = 0; handNo = 0;
  showdown: { seat: number; hole: Card[]; hand: string }[] | null = null;
  lastResult = '';
  private shoe = new Shoe(1, 0);
  private resolveAction?: (a: Act) => void;
  private loopRunning = false;
  waitlist: { userId: number; name: string }[] = [];
  constructor(id: string, title: string, public sb: number, public bb: number, public bots = true, public seatsUsed = SEATS) {
    super(id, 'poker', title);
  }
  get buyIn() { return this.bb * 40; }
  get game() { return 'holdem'; }

  protected onJoin() { this.kick(); }
  /** Persist each human's chips on the table (stack + money in the pot this hand). */
  sync(c?: Client) {
    if (!c) this.persistChips();
    super.sync(c);
  }
  private lastPersist = 0; private persistTimer?: ReturnType<typeof setTimeout>;
  /** Checkpoint humans' table chips for crash recovery, at most twice a second. */
  private persistChips(force = false) {
    const write = () => { this.lastPersist = Date.now(); this.persistTimer = undefined; for (const st of this.seats) if (st && !st.bot) setTableChips(st.userId!, this.id, st.stack + (this.handOn ? st.contributed : 0)); };
    if (force) { clearTimeout(this.persistTimer); write(); return; }
    if (this.persistTimer) return;
    const wait = 500 - (Date.now() - this.lastPersist);
    if (wait <= 0) write(); else this.persistTimer = setTimeout(write, wait);
  }
  private online(userId: number) { return [...this.members].some((m) => m.user.id === userId); }
  /** Disconnected players leave the waiting list at once; a seated player is stood up if not back within 30 s. */
  protected onLeave(c: Client) {
    const uid = c.user.id;
    if (this.online(uid)) return;
    this.waitlist = this.waitlist.filter((w) => w.userId !== uid);
    setTimeout(() => {
      if (this.online(uid)) return;
      const i = this.seats.findIndex((s) => s?.userId === uid);
      if (i >= 0) this.standUp(i);
    }, 30_000);
    this.sync();
  }
  view(c: Client) {
    const me = this.seats.findIndex((s) => s?.userId === c.user.id);
    const toCall = me >= 0 && this.seats[me] ? Math.max(0, this.betLevel - this.seats[me]!.bet) : 0;
    return {
      title: this.title, sb: this.sb, bb: this.bb, buyIn: this.buyIn, handOn: this.handOn, handNo: this.handNo,
      seats: this.seats.slice(0, this.seatsUsed).map((s, i) => s && {
        name: s.name, bot: s.bot, stack: s.stack, bet: s.bet, folded: s.folded, allIn: s.allIn, inHand: s.inHand, lastAct: s.lastAct, leaving: s.leaving,
        cards: s.inHand ? (i === me ? s.hole : this.showdown?.find((x) => x.seat === i)?.hole ?? (s.folded ? [] : [null, null])) : [],
        me: i === me,
      }),
      me, button: this.button, toAct: this.toAct, deadline: this.deadline, board: this.board, pot: this.pot,
      toCall, betSize: this.street >= 2 ? this.bb * 2 : this.bb, canRaise: this.raises < 4,
      showdown: this.showdown, lastResult: this.lastResult, now: Date.now(), waiting: this.waitlist.some((w) => w.userId === c.user.id),
    };
  }

  handle(c: Client, m: Record<string, unknown>) {
    const me = this.seats.findIndex((s) => s?.userId === c.user.id);
    switch (m.a) {
      case 'sit': {
        if (me >= 0 || this.waitlist.some((w) => w.userId === c.user.id)) return;
        let idx = Number(m.seat);
        if (!(idx >= 0 && idx < this.seatsUsed) || (this.seats[idx] && (!this.seats[idx]!.bot || this.seats[idx]!.inHand))) idx = this.seats.findIndex((x, i) => i < this.seatsUsed && (!x || (x.bot && !x.inHand)));
        if (idx < 0) {
          if (!this.seats.some((x) => !x || x.bot)) return this.toUser(c.user.id, { t: 'toast', msg: 'The table is full of real players. Try another table.' });
          if (this.waitlist.length >= this.seatsUsed) return this.toUser(c.user.id, { t: 'toast', msg: 'The waiting list is full.' });
          this.waitlist.push({ userId: c.user.id, name: c.user.username });
          this.toUser(c.user.id, { t: 'toast', msg: 'A hand is in progress. You\'ll take a seat when the next hand starts.' });
          this.sync(); this.kick(); return;
        }
        if (!debit(c.user.id, this.buyIn, this.game, `buy-in ${this.id}`)) return this.toUser(c.user.id, { t: 'toast', msg: `You need $${this.buyIn} to buy in.` });
        this.seats[idx] = this.newSeat(c.user.id, c.user.username, this.buyIn);
        this.event({ e: 'sit', seat: idx, name: c.user.username });
        this.sync(); this.kick(); break;
      }
      case 'stand': if (me >= 0) this.standUp(me); this.waitlist = this.waitlist.filter((w) => w.userId !== c.user.id); this.sync(); break;
      case 'act': {
        if (me < 0 || me !== this.toAct || !this.resolveAction) return;
        const a = String(m.act) as Act;
        if (!['fold', 'check', 'call', 'bet', 'raise'].includes(a)) return;
        const r = this.resolveAction; this.resolveAction = undefined; r(a); break;
      }
      case 'rebuy': {
        const s = this.seats[me]; if (!s || s.inHand) return;
        const need = this.buyIn - s.stack; if (need <= 0) return;
        if (!debit(c.user.id, need, this.game, 'rebuy')) return this.toUser(c.user.id, { t: 'toast', msg: 'Not enough money to top up.' });
        s.stack += need; this.sync(); break;
      }
    }
  }
  private newSeat(userId: number | undefined, name: string, stack: number): Seat {
    return { userId, name, bot: userId === undefined, ai: 0.2 + Math.random() * 0.7, stack, hole: [], folded: false, allIn: false, bet: 0, contributed: 0, acted: false, inHand: false, missed: 0, leaving: false };
  }
  /** Return a player's chips to their bankroll and free the seat (deferred while in a hand). */
  standUp(i: number) {
    const s = this.seats[i]; if (!s || s.bot) return;
    if (this.handOn && s.inHand && !s.folded) { s.leaving = true; if (this.toAct === i && this.resolveAction) { const r = this.resolveAction; this.resolveAction = undefined; r('fold'); } this.sync(); return; }
    this.seats[i] = null;
    if (s.stack > 0) credit(s.userId!, s.stack, this.game, 'push', `cash-out ${this.id}`);
    this.persistChips(true); setTableChips(s.userId!, this.id, 0); this.event({ e: 'stand', seat: i, name: s.name }); this.sync();
  }
  private humansSeated() { return this.seats.filter((s) => s && !s.bot).length + this.waitlist.length; }
  private kick() { if (!this.loopRunning && this.humansSeated() > 0) void this.loop(); }

  private async loop() {
    this.loopRunning = true;
    try {
      while (this.humansSeated() > 0) {
        this.prepareSeats();
        if (this.seats.filter((s) => s && s.stack >= this.bb).length < 2) { await sleep(2000); continue; }
        await this.playHand();
        await sleep(4500);
        this.showdown = null; this.board = []; this.sync();
      }
    } finally { this.loopRunning = false; }
    // nobody left: clear bots
    if (this.humansSeated() === 0) { this.seats = this.seats.map(() => null); this.handOn = false; this.sync(); }
  }
  private prepareSeats() {
    // seat waiting players, replacing bots if needed
    for (const w of this.waitlist.splice(0)) {
      if (this.seats.some((x) => x?.userId === w.userId)) continue;
      const idx = this.seats.findIndex((x, i) => i < this.seatsUsed && (!x || x.bot));
      if (idx < 0) { this.waitlist.push(w); continue; }
      if (!debit(w.userId, this.buyIn, this.game, `buy-in ${this.id}`)) { this.toUser(w.userId, { t: 'toast', msg: `You need $${this.buyIn} to buy in.` }); continue; }
      this.seats[idx] = this.newSeat(w.userId, w.name, this.buyIn);
      this.event({ e: 'sit', seat: idx, name: w.name });
    }
    this.seats.forEach((s, i) => {
      if (!s) return;
      if (s.leaving) { s.leaving = false; this.standUp(i); return; }
      if (!s.bot && s.missed >= 3) { this.toUser(s.userId!, { t: 'toast', msg: 'You were stood up for missing turns. Your chips are back in your bankroll.' }); this.standUp(i); return; }
      if (!s.bot && s.stack < this.bb) this.toUser(s.userId!, { t: 'toast', msg: 'You are out of chips at this table. Top up or stand up.' });
      if (s.bot && s.stack < this.bb * 2) this.seats[i] = null;
    });
    if (this.bots) for (let i = 0; i < this.seatsUsed; i++) if (!this.seats[i]) {
      const used = new Set(this.seats.map((s) => s?.name));
      const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${i}`;
      this.seats[i] = this.newSeat(undefined, name, this.buyIn);
    }
  }
  private live() { return this.seats.map((s, i) => ({ s, i })).filter((x) => x.s && x.s.inHand && !x.s.folded) as { s: Seat; i: number }[]; }
  private next(i: number, pred: (s: Seat) => boolean) { for (let k = 1; k <= this.seatsUsed; k++) { const j = (i + k) % this.seatsUsed; const s = this.seats[j]; if (s && pred(s)) return j; } return -1; }

  private async playHand() {
    this.handOn = true; this.handNo++; this.board = []; this.pot = 0; this.showdown = null; this.lastResult = '';
    this.shoe.reshuffle();
    for (const s of this.seats) if (s) Object.assign(s, { hole: [], folded: false, allIn: false, bet: 0, contributed: 0, acted: false, lastAct: undefined, inHand: s.stack >= this.bb });
    const playing = (s: Seat) => s.inHand;
    this.button = this.next(this.button, playing);
    const headsUp = this.seats.filter((s) => s?.inHand).length === 2;
    const sbI = headsUp ? this.button : this.next(this.button, playing), bbI = this.next(sbI, playing);
    this.post(sbI, this.sb); this.post(bbI, this.bb);
    for (let r = 0; r < 2; r++) for (let k = 1; k <= this.seatsUsed; k++) { const s = this.seats[(this.button + k) % this.seatsUsed]; if (s?.inHand) s.hole.push(this.shoe.draw()); }
    this.event({ e: 'deal' }); this.sync();
    await sleep(1200);
    for (this.street = 0; this.street < 4; this.street++) {
      if (this.street > 0) {
        this.collect();
        this.shoe.draw();
        for (let i = 0; i < (this.street === 1 ? 3 : 1); i++) this.board.push(this.shoe.draw());
        this.event({ e: 'board' }); this.sync(); await sleep(900);
      }
      if (this.live().filter((x) => !x.s.allIn).length > 1) await this.bettingRound(this.street === 0 ? this.next(bbI, playing) : this.next(this.button, playing));
      if (this.live().length === 1) break;
    }
    this.collect();
    this.settle();
    this.handOn = false; this.toAct = -1; this.sync();
  }
  private post(i: number, amt: number) { const s = this.seats[i]!; const a = Math.min(amt, s.stack); s.stack -= a; s.bet += a; s.contributed += a; if (!s.stack) s.allIn = true; }
  private collect() { for (const s of this.seats) if (s) { this.pot += s.bet; s.bet = 0; } }

  private async bettingRound(start: number) {
    const size = this.street >= 2 ? this.bb * 2 : this.bb;
    this.betLevel = Math.max(...this.seats.map((s) => s?.bet ?? 0)); this.raises = this.street === 0 ? 1 : 0;
    for (const s of this.seats) if (s) s.acted = false;
    let i = start;
    for (let guard = 0; guard < 80; guard++) {
      const s = this.seats[i];
      if (s && s.inHand && !s.folded && !s.allIn && (!s.acted || s.bet < this.betLevel)) {
        const contenders = this.live().filter((x) => !x.s.allIn);
        if (contenders.length <= 1 && s.bet >= this.betLevel) break;
        const toCall = this.betLevel - s.bet;
        this.toAct = i; this.deadline = Date.now() + (s.bot ? 0 : ACTION_MS); this.sync();
        let a: Act;
        if (s.bot) { await sleep(600 + Math.random() * 900); a = this.botAct(s, toCall); }
        else if (s.leaving) a = 'fold';
        else { a = await this.waitHuman(toCall); if (a === ('timeout' as Act)) { s.missed++; a = toCall ? 'fold' : 'check'; } else s.missed = 0; }
        this.apply(i, a, toCall, size);
        if (this.live().length === 1) break;
      }
      if (this.seats.every((q) => !q || !q.inHand || q.folded || q.allIn || (q.acted && q.bet === this.betLevel))) break;
      i = (i + 1) % this.seatsUsed;
    }
    this.toAct = -1;
  }
  private waitHuman(_toCall: number): Promise<Act> {
    return new Promise((res) => {
      const timer = setTimeout(() => { this.resolveAction = undefined; res('timeout' as Act); }, ACTION_MS);
      this.resolveAction = (a) => { clearTimeout(timer); res(a); };
    });
  }
  private botAct(s: Seat, toCall: number): Act {
    const opp = this.live().length - 1;
    const eq = this.board.length ? holdemEquity(s.hole, this.board, opp, 200) : Math.min(0.95, preflopStrength(s.hole) * (2.2 / (opp + 1)) + 0.05);
    return aiDecide(eq, toCall, this.pot + this.seats.reduce((a, q) => a + (q?.bet ?? 0), 0), this.raises < 4, s.ai);
  }
  private apply(i: number, a: Act, toCall: number, size: number) {
    const s = this.seats[i]!;
    s.acted = true;
    if (a === 'fold' && toCall === 0) a = 'check';
    if ((a === 'bet' || a === 'raise') && this.raises >= 4) a = toCall ? 'call' : 'check';
    if (a === 'bet' && toCall > 0) a = 'raise';
    if (a === 'raise' && toCall === 0) a = 'bet';
    if (a === 'call' && toCall === 0) a = 'check';
    let put = 0;
    if (a === 'fold') s.folded = true;
    else if (a === 'call') put = toCall;
    else if (a === 'bet' || a === 'raise') { put = toCall + size; this.raises++; }
    put = Math.min(put, s.stack);
    s.stack -= put; s.bet += put; s.contributed += put; if (!s.stack && !s.folded) s.allIn = true;
    if (s.bet > this.betLevel) this.betLevel = s.bet;
    s.lastAct = { fold: 'Fold', check: 'Check', call: `Call $${put}`, bet: `Bet $${put}`, raise: `Raise to $${s.bet}` }[a] + (s.allIn ? ' (all-in)' : '');
    this.event({ e: 'act', seat: i, act: a, amount: put });
    this.sync();
  }
  private settle() {
    const live = this.live();
    if (live.length > 1 && this.board.length === 5) this.showdown = live.map(({ s, i }) => ({ seat: i, hole: s.hole, hand: catName(best5([...s.hole, ...this.board]).score) }));
    const levels = [...new Set(this.seats.map((s) => s?.contributed ?? 0).filter((c) => c > 0))].sort((a, b) => a - b);
    let prev = 0; const msgs: string[] = [];
    for (const lv of levels) {
      const part = this.seats.reduce((a, s) => a + Math.max(0, Math.min(s?.contributed ?? 0, lv) - prev), 0);
      const elig = live.filter((x) => x.s.contributed >= lv); const lo = prev; prev = lv;
      if (!part) continue;
      if (!elig.length) {
        // nobody still in the hand matched this level (an uncalled bet): return it to whoever put it in
        this.seats.forEach((s) => { if (s) s.stack += Math.max(0, Math.min(s.contributed, lv) - lo); });
        continue;
      }
      let winners = elig;
      if (elig.length > 1) { const sc = elig.map((x) => best5([...x.s.hole, ...this.board]).score); const mx = Math.max(...sc); winners = elig.filter((_, k) => sc[k] === mx); }
      const share = Math.floor(part / winners.length);
      winners.forEach((w) => (w.s.stack += share)); winners[0].s.stack += part - share * winners.length;
      msgs.push(`${winners.map((w) => w.s.name).join(' & ')} win${winners.length > 1 ? '' : 's'} $${part}${this.showdown ? ` with ${catName(best5([...winners[0].s.hole, ...this.board]).score)}` : ''}`);
    }
    this.pot = 0; this.lastResult = msgs.join(' · ');
    this.event({ e: 'result', msg: this.lastResult });
  }
  /** Server shutdown: refund every human's stack plus whatever they put in the current pot. */
  dispose() {
    clearTimeout(this.persistTimer);
    this.seats.forEach((s) => {
      if (!s || s.bot) return;
      const amt = s.stack + (this.handOn ? s.contributed : 0);
      if (amt > 0) credit(s.userId!, amt, this.game, 'push', `cash-out ${this.id} (server shutdown)`);
      setTableChips(s.userId!, this.id, 0);
    });
    this.seats = this.seats.map(() => null);
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
