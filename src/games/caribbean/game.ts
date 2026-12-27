import * as THREE from 'three';
import { Shell, Ctx, basicTutorial } from '../shell';
import { buildHalfRound, hrSeat, card } from '../common/halfround';
import { Shoe, Card } from '../../cards/deck';
import { eval5, catName, category } from '../../cards/poker';
import { cspAdvice, qualifies, CSP_PAY } from './rules';
import { toast } from '../../ui/hud';

export class CaribbeanStud extends Shell {
  id = 'caribbean'; name = 'Caribbean Stud Poker';
  shoe = new Shoe(1, 0);
  player: Card[] = []; dealerCards: Card[] = []; dm: THREE.Mesh[] = [];
  rulesHtml = `<h4>Goal</h4><p>Beat the dealer's five-card poker hand.</p><h4>Play</h4><ol><li>Bet the <b>Ante</b>.</li><li>You get 5 cards. The dealer gets 5, with one turned face up.</li><li><b>Fold</b> (lose the Ante) or <b>Raise</b>: bet 2× your Ante.</li><li>The dealer needs <b>Ace-King or better</b> to qualify. If the dealer doesn't qualify, the Ante pays 1:1 and the Raise pushes.</li><li>If the dealer qualifies and you win, the Ante pays 1:1 and the Raise pays according to the table below.</li></ol>
  <h4>Raise payouts</h4><table class="pay">${Object.entries(CSP_PAY).slice(1).reverse().map(([c, p]) => `<tr><td>${['High','Pair','Two Pair','Three of a Kind','Straight','Flush','Full House','Four of a Kind','Straight Flush','Royal Flush'][+c]}</td><td>${p} to 1</td></tr>`).join('')}</table>
  <h4>Strategy</h4><p>Raise with any pair or better. Fold anything below Ace-King. Ace-King is a close decision: the coach will walk you through it. House edge ≈5.2%.</p>`;
  tutorial = basicTutorial('<b>Caribbean Stud</b> is five-card poker against the dealer.', 'Put a chip on <b>ANTE</b>.', 'Press <b>Deal</b>, look at your hand and the dealer\'s upcard, then Raise or Fold.', 'Well played. Remember: raise with any pair or better!');
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.spots = [
      { id: 'ante', x: 0, z: 0.82, w: 0.13, h: 0.13, shape: 'circle', label: 'ANTE', explain: '<b>Ante</b>: pays 1:1 if you win, or if the dealer doesn\'t qualify.' },
      { id: 'raise', x: 0, z: 1.0, w: 0.16, h: 0.1, label: 'BET', explain: '<b>Bet (Raise)</b>: 2× the Ante. Pays according to your hand, up to 100:1 for a Royal Flush.' },
    ];
    buildHalfRound(this, { color: '#0d5a34', title: 'CARIBBEAN STUD POKER', sub: 'Dealer qualifies with Ace King or better', sign: 'CARIBBEAN STUD', signSub: '$500 – $100,000' });
  }
  seat() { return hrSeat(); }
  protected canBet(id: string) { return id === 'raise' ? 'You raise after seeing your cards.' : null; }
  protected onOpen() { this.betting(); }
  private betting() { this.bettingOpen = true; this.showChips(true); this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'deal', label: 'Deal', gold: true, onClick: () => this.round() }]); }
  protected refreshCoach() {
    if (!this.bettingOpen && this.player.length && !this.busy) { const a = cspAdvice(this.player, this.dealerCards[4]); this.coach.hint(`${catName(eval5(this.player))}: <span class="rec">${a.raise ? 'RAISE' : 'FOLD'}</span>`, a.reason); }
    else if (this.bettingOpen) this.coach.hint('Place your Ante', 'Place a chip on ANTE, then press Deal.');
  }
  private async round() {
    if (!this.bets.ante) return toast('Place an Ante.');
    if (this.bets.ante * 3 > this.bank.cash) return toast('You need 3× the Ante in your bankroll (the Raise is 2× the Ante).');
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint();
    await this.clearCards(); this.shoe.reshuffle();
    this.player = Array.from({ length: 5 }, () => this.shoe.draw()); this.dealerCards = Array.from({ length: 5 }, () => this.shoe.draw());
    this.dm = [];
    for (let i = 0; i < 5; i++) { await this.deal(this.player[i], card(-0.18 + i * 0.09, 0.56)); this.dm.push(await this.deal(this.dealerCards[i], card(-0.18 + i * 0.09, 0.3), 0, i === 4)); }
    this.setLabel('p', card(0.3, 0.56), catName(eval5(this.player)));
    this.busy = false;
    this.setButtons([{ id: 'fold', label: 'Fold', onClick: () => this.decide(false) }, { id: 'raise', label: 'Raise (2× Ante)', gold: true, onClick: () => this.decide(true) }]);
    this.refreshCoach();
  }
  private async decide(raise: boolean) {
    const a = cspAdvice(this.player, this.dealerCards[4]);
    if (a.raise !== raise && !(await this.coach.warn(`The coach suggests ${a.raise ? 'RAISE' : 'FOLD'}`, a.reason))) return;
    if (raise && !this.addBet('raise', this.bets.ante * 2)) return;
    this.busy = true; this.setButtons([]); this.coach.clearHint();
    for (let i = 0; i < 4; i++) await this.flip(this.dm[i]);
    this.setLabel('d', card(0.3, 0.3), catName(eval5(this.dealerCards)), 'dealer');
    const ante = this.bets.ante, rz = this.bets.raise ?? 0;
    let ret: Record<string, number>, note: string;
    if (!raise) { ret = {}; note = 'Folded'; }
    else if (!qualifies(this.dealerCards)) { ret = { ante: ante * 2, raise: rz }; note = 'Dealer does not qualify'; }
    else {
      const ps = eval5(this.player), ds = eval5(this.dealerCards);
      ret = ps > ds ? { ante: ante * 2, raise: rz * (1 + (CSP_PAY[category(ps)] ?? 1)) } : ps === ds ? { ante, raise: rz } : {};
      note = ps > ds ? `You win with ${catName(ps)}` : ps === ds ? 'Tie' : 'Dealer wins';
    }
    const net = await this.settle(ret); this.netToast(net, note);
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
}
