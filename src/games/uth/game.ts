import * as THREE from 'three';
import { Shell, Ctx, basicTutorial } from '../shell';
import { buildHalfRound, hrSeat, card } from '../common/halfround';
import { Shoe, Card } from '../../cards/deck';
import { best5, catName } from '../../cards/poker';
import { settleUTH, preflopRaise, equity, riverAdvice, BLIND_PAY, TRIPS_PAY } from './rules';
import { toast, fmt } from '../../ui/hud';

const CN = ['High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush', 'Royal Flush'];
export class UltimateTexas extends Shell {
  id = 'uth'; name = "Ultimate Texas Hold'em";
  shoe = new Shoe(1, 0);
  hole: Card[] = []; dc: Card[] = []; board: Card[] = []; bm: THREE.Mesh[] = []; dm: THREE.Mesh[] = [];
  stage: 'bet' | 'pre' | 'flop' | 'river' | 'done' = 'bet';
  advice = '';
  rulesHtml = `<h4>Goal</h4><p>Make the best five-card poker hand from your 2 cards plus 5 shared community cards, and beat the dealer.</p>
  <h4>Play</h4><ol><li>Bet equal <b>Ante</b> and <b>Blind</b> bets (the Blind matches automatically). <b>Trips</b> is an optional side bet.</li><li>You and the dealer get 2 cards each. Before the flop you may <b>Check</b> or <b>Bet 3× or 4×</b> your Ante on Play.</li><li>After the flop (3 cards), if you haven't bet yet: Check or <b>Bet 2×</b>.</li><li>After the turn and river: <b>Bet 1×</b> or <b>Fold</b>.</li><li>You can bet only once per hand. Bet early when your hand is strong!</li></ol>
  <h4>Payouts</h4><p><b>Play</b> 1:1 if you win. <b>Ante</b> 1:1 if you win, but pushes if the dealer doesn't have at least a pair. <b>Blind</b> pays when you win with a straight or better (see table), and pushes on other winning hands.</p>
  <table class="pay"><tr><th>Blind</th><th></th></tr>${Object.entries(BLIND_PAY).reverse().map(([c, p]) => `<tr><td>${CN[+c]}</td><td>${p === 1.5 ? '3 to 2' : p + ' to 1'}</td></tr>`).join('')}</table>
  <table class="pay"><tr><th>Trips</th><th></th></tr>${Object.entries(TRIPS_PAY).reverse().map(([c, p]) => `<tr><td>${CN[+c]}</td><td>${p} to 1</td></tr>`).join('')}</table>
  <p>House edge ≈2.2% of the Ante with optimal strategy.</p>`;
  tutorial = basicTutorial("<b>Ultimate Texas Hold'em</b> is Hold'em poker against the dealer. You get one chance to bet per hand, and betting early pays more.", 'Put a chip on <b>ANTE</b>. The <b>BLIND</b> automatically matches it.', 'Press <b>Deal</b>. At each stage the coach will tell you whether to bet or check, and why.', 'Great! The big idea: bet 4× before the flop with strong hands like any Ace or a pair of 3s or better.');
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.limits = { min: 500, max: 100_000 };
    this.spots = [
      { id: 'trips', x: 0, z: 0.66, w: 0.12, h: 0.12, shape: 'circle', label: 'TRIPS', explain: '<b>Trips</b>: a side bet on your final hand, paid for three of a kind or better even if the dealer wins. House edge ≈3.5%.' },
      { id: 'ante', x: -0.08, z: 0.83, w: 0.12, h: 0.12, shape: 'circle', label: 'ANTE', explain: '<b>Ante</b>: pays 1:1 if you win. Pushes if the dealer has less than a pair.' },
      { id: 'blind', x: 0.08, z: 0.83, w: 0.12, h: 0.12, shape: 'circle', label: 'BLIND', explain: '<b>Blind</b>: always equal to the Ante. Pays a bonus when you win with a straight or better.' },
      { id: 'play', x: 0, z: 1.0, w: 0.16, h: 0.1, label: 'PLAY', explain: '<b>Play</b>: your one bet this hand: 4× or 3× before the flop, 2× after the flop, or 1× on the river. Pays 1:1.' },
    ];
    this.group.userData.cardZones = [{ name: 'Dealer', test: (_x: number, z: number) => z < 0.35 }, { name: 'Board', test: (_x: number, z: number) => z < 0.53 }, { name: 'You', test: () => true }];
    buildHalfRound(this, { color: '#0d5a34', title: "ULTIMATE TEXAS HOLD'EM", sub: 'Dealer must have pair or better to open', sign: "ULTIMATE HOLD'EM", signSub: '$500 – $100,000' });
  }
  seat() { return hrSeat(); }
  protected canBet(id: string) { return id === 'play' ? 'The Play bet is made during the hand.' : id === 'blind' ? 'The Blind automatically matches your Ante.' : null; }
  protected onBetChanged() { if (this.bettingOpen) { if (this.bets.ante) this.bets.blind = this.bets.ante; else delete this.bets.blind; this.renderStack('blind'); this.updateBetLabel(); } }
  protected onOpen() { this.betting(); }
  private betting() { this.stage = 'bet'; this.bettingOpen = true; this.showChips(true); this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'deal', label: 'Deal', gold: true, onClick: () => this.round() }]); }
  protected refreshCoach() {
    if (this.stage === 'bet') return this.coach.hint('Place your bets', 'Put chips on ANTE (the Blind matches it). You will need up to 4× the Ante more for the Play bet.');
    if (this.advice) this.coach.hint(this.advice.split('|')[0], this.advice.split('|')[1]);
  }
  private async round() {
    if (!this.bets.ante) return toast('Place an Ante.');
    if (this.bets.ante * 6 + (this.bets.trips ?? 0) > this.bank.cash) return toast(`You need ${fmt(this.bets.ante * 6 + (this.bets.trips ?? 0))} to cover a possible 4× Play bet.`);
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint();
    await this.clearCards(); this.shoe.reshuffle();
    this.hole = [this.shoe.draw(), this.shoe.draw()]; this.dc = [this.shoe.draw(), this.shoe.draw()];
    this.board = Array.from({ length: 5 }, () => this.shoe.draw());
    this.dm = [];
    for (let i = 0; i < 2; i++) { await this.deal(this.hole[i], card(-0.045 + i * 0.09, 0.62)); this.dm.push(await this.deal(this.dc[i], card(-0.045 + i * 0.09, 0.26), 0, false)); }
    this.bm = []; for (let i = 0; i < 5; i++) this.bm.push(await this.deal(this.board[i], card(-0.2 + i * 0.1, 0.44), 0, false));
    this.busy = false; this.stage = 'pre';
    const a = preflopRaise(this.hole);
    this.advice = `Before the flop: <span class="rec">${a.raise ? 'BET 4×' : 'CHECK'}</span>|${a.reason}`;
    this.setButtons([{ id: 'check', label: 'Check', onClick: () => this.act(0) }, { id: 'b3', label: 'Bet 3×', onClick: () => this.act(3) }, { id: 'b4', label: 'Bet 4×', gold: true, onClick: () => this.act(4) }]);
    this.refreshCoach();
  }
  private async act(mult: number) {
    const ante = this.bets.ante;
    if (this.stage === 'pre') {
      const a = preflopRaise(this.hole);
      if ((mult === 4) !== a.raise && !(await this.coach.warn(`The coach suggests ${a.raise ? 'BET 4×' : 'CHECK'}`, a.reason + (mult === 3 ? ' (3× is never better than 4×: if the hand is worth betting, bet the maximum.)' : '')))) return;
    } else if (this.stage === 'flop') {
      const e = equity(this.hole, this.board.slice(0, 3)); const bet = e.win + e.tie / 2 > 0.5;
      if ((mult > 0) !== bet && !(await this.coach.warn(`The coach suggests ${bet ? 'BET 2×' : 'CHECK'}`, `You are about ${Math.round((e.win + e.tie / 2) * 100)}% to win against the dealer's possible hands.`))) return;
    } else if (this.stage === 'river') {
      const a = riverAdvice(this.hole, this.board);
      if ((mult > 0) !== a.bet && !(await this.coach.warn(`The coach suggests ${a.bet ? 'BET 1×' : 'FOLD'}`, a.reason))) return;
    }
    if (mult > 0) { if (!this.addBet('play', ante * mult)) return; return this.showdown(); }
    if (this.stage === 'river') return this.showdown(true);
    this.busy = true; this.setButtons([]); this.coach.clearHint();
    if (this.stage === 'pre') {
      for (let i = 0; i < 3; i++) await this.flip(this.bm[i]);
      this.stage = 'flop';
      const e = equity(this.hole, this.board.slice(0, 3)); const w = e.win + e.tie / 2;
      this.setLabel('p', card(0.15, 0.6), catName(best5([...this.hole, ...this.board.slice(0, 3)]).score));
      this.advice = `After the flop: <span class="rec">${w > 0.5 ? 'BET 2×' : 'CHECK'}</span>|You are about <b>${Math.round(w * 100)}%</b> to beat the dealer from here. Bet 2× when you are a favorite (two pair or better, a hidden pair, or a strong flush draw).`;
      this.busy = false;
      this.setButtons([{ id: 'check', label: 'Check', onClick: () => this.act(0) }, { id: 'b2', label: 'Bet 2×', gold: true, onClick: () => this.act(2) }]);
    } else {
      for (let i = 3; i < 5; i++) await this.flip(this.bm[i]);
      this.stage = 'river';
      this.setLabel('p', card(0.15, 0.6), catName(best5([...this.hole, ...this.board]).score));
      const a = riverAdvice(this.hole, this.board);
      this.advice = `On the river: <span class="rec">${a.bet ? 'BET 1×' : 'FOLD'}</span>|${a.reason}`;
      this.busy = false;
      this.setButtons([{ id: 'fold', label: 'Fold', onClick: () => this.act(0) }, { id: 'b1', label: 'Bet 1×', gold: true, onClick: () => this.act(1) }]);
    }
    this.refreshCoach();
  }
  private async showdown(folded = false) {
    this.busy = true; this.setButtons([]); this.coach.clearHint(); this.stage = 'done'; this.advice = '';
    for (const m of this.bm) if (m.userData.hidden) await this.flip(m);
    for (const m of this.dm) await this.flip(m);
    const r = settleUTH(this.hole, this.dc, this.board, this.bets.ante, folded ? 0 : this.bets.play ?? 0, this.bets.trips ?? 0);
    this.setLabel('p', card(0.15, 0.6), CN[Math.floor(r.p.score / 15 ** 5)]);
    this.setLabel('d', card(0.15, 0.26), CN[Math.floor(r.d.score / 15 ** 5)], 'dealer');
    const net = await this.settle(r.by); this.netToast(net, r.note);
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
}
