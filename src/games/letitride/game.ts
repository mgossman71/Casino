import * as THREE from 'three';
import { Shell, Ctx, basicTutorial } from '../shell';
import { buildHalfRound, hrSeat, card } from '../common/halfround';
import { Shoe, Card } from '../../cards/deck';
import { eval5, catName } from '../../cards/poker';
import { lirPay, ride3, ride4, LIR_PAY } from './rules';
import { toast, fmt } from '../../ui/hud';

export class LetItRide extends Shell {
  id = 'letitride'; name = 'Let It Ride';
  shoe = new Shoe(1, 0);
  hand: Card[] = []; comm: Card[] = []; cm: THREE.Mesh[] = []; stage = 0;
  rulesHtml = `<h4>Goal</h4><p>Make a poker hand of a pair of 10s or better using your 3 cards plus 2 community cards. There is no dealer hand to beat.</p>
  <h4>Play</h4><ol><li>Place a bet on the <b>$</b> spot. Two more equal bets go on spots <b>1</b> and <b>2</b> automatically.</li><li>You see your 3 cards. Pull back bet 1, or <b>let it ride</b>.</li><li>The first community card is revealed. Pull back bet 2, or let it ride.</li><li>The last card is revealed. Every bet still on the table is paid according to the table below.</li></ol>
  <h4>Payouts</h4><table class="pay">${Object.entries(LIR_PAY).reverse().map(([c, p]) => `<tr><td>${['High','Pair of 10s or better','Two Pair','Three of a Kind','Straight','Flush','Full House','Four of a Kind','Straight Flush','Royal Flush'][+c]}</td><td>${p} to 1</td></tr>`).join('')}</table>
  <h4>Strategy</h4><p>Let it ride only with a paying hand or a strong draw; the coach shows you which. House edge ≈3.5%.</p>`;
  tutorial = basicTutorial('<b>Let It Ride</b>: you never play against the dealer. You just need a pair of 10s or better.', 'Put a chip on the <b>$</b> spot (bets 1 and 2 are added automatically).', 'Press <b>Deal</b>, then decide twice whether to pull back a bet or let it ride.', 'Nice! Pull back your bets unless the coach says your hand is strong enough.');
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    const ex = (n: string) => `<b>Bet ${n}</b>: equal to your $ bet. You may pull it back at the ${n === '1' ? 'first' : 'second'} decision.`;
    this.spots = [
      { id: 'b1', x: -0.14, z: 0.9, w: 0.12, h: 0.12, shape: 'circle', label: '1', explain: ex('1') },
      { id: 'b2', x: 0, z: 0.9, w: 0.12, h: 0.12, shape: 'circle', label: '2', explain: ex('2') },
      { id: 'b3', x: 0.14, z: 0.9, w: 0.12, h: 0.12, shape: 'circle', label: '$', explain: '<b>$ bet</b>: this bet always stays in action. Place your chips here.' },
    ];
    this.group.userData.cardZones = [{ name: 'Community', test: (_x: number, z: number) => z < 0.48 }, { name: 'You', test: () => true }];
    buildHalfRound(this, { color: '#123d72', title: 'LET IT RIDE', sub: 'Pair of tens or better pays', sign: 'LET IT RIDE', signSub: '$500 – $100,000' });
  }
  seat() { return hrSeat(); }
  protected canBet(id: string) { return id !== 'b3' ? 'Place your bet on the $ spot; bets 1 and 2 match it automatically.' : null; }
  protected onOpen() { this.betting(); }
  private betting() { this.bettingOpen = true; this.showChips(true); this.stage = 0; this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'deal', label: 'Deal', gold: true, onClick: () => this.round() }]); }
  protected refreshCoach() {
    if (this.stage === 1) { const a = ride3(this.hand); this.coach.hint(`Bet 1: <span class="rec">${a.ride ? 'LET IT RIDE' : 'PULL BACK'}</span>`, a.reason); }
    else if (this.stage === 2) { const a = ride4([...this.hand, this.comm[0]]); this.coach.hint(`Bet 2: <span class="rec">${a.ride ? 'LET IT RIDE' : 'PULL BACK'}</span>`, a.reason); }
    else if (this.bettingOpen) this.coach.hint('Place your bet', 'Put chips on the <b>$</b> spot. You will need 3× that amount (three equal bets).');
  }
  rebet() { super.rebet(); }
  private async round() {
    const b = this.bets.b3; if (!b) return toast('Put a bet on the $ spot.');
    if (b * 3 > this.bank.cash) return toast(`You need ${fmt(b * 3)} for three equal bets.`);
    this.bets.b1 = b; this.bets.b2 = b; this.renderStack('b1'); this.renderStack('b2'); this.updateBetLabel();
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint();
    await this.clearCards(); this.shoe.reshuffle();
    this.hand = [this.shoe.draw(), this.shoe.draw(), this.shoe.draw()]; this.comm = [this.shoe.draw(), this.shoe.draw()];
    for (let i = 0; i < 3; i++) await this.deal(this.hand[i], card(-0.09 + i * 0.09, 0.6));
    this.cm = [await this.deal(this.comm[0], card(-0.05, 0.36), 0, false), await this.deal(this.comm[1], card(0.05, 0.36), 0, false)];
    this.busy = false; this.stage = 1; this.decision();
  }
  private decision() {
    const id = this.stage === 1 ? 'b1' : 'b2';
    this.setButtons([{ id: 'pull', label: `Pull back bet ${this.stage}`, onClick: () => this.decide(id, false) }, { id: 'ride', label: 'Let it ride', gold: true, onClick: () => this.decide(id, true) }]);
    this.refreshCoach();
  }
  private async decide(id: string, ride: boolean) {
    const a = this.stage === 1 ? ride3(this.hand) : ride4([...this.hand, this.comm[0]]);
    if (a.ride !== ride && !(await this.coach.warn(`The coach suggests ${a.ride ? 'LET IT RIDE' : 'PULL BACK'}`, a.reason))) return;
    if (!ride) { this.bank.pay(this.id, this.bets[id], 'push', 'pulled'); delete this.bets[id]; this.renderStack(id); this.updateBetLabel(); }
    this.busy = true; this.setButtons([]); this.coach.clearHint();
    await this.flip(this.cm[this.stage - 1]);
    this.busy = false;
    if (this.stage === 1) { this.stage = 2; this.decision(); return; }
    this.stage = 0; this.busy = true;
    const hand = [...this.hand, ...this.comm], pay = lirPay(hand);
    this.setLabel('p', card(0.2, 0.5), `${catName(eval5(hand))}${pay ? ` pays ${pay}:1` : ''}`);
    const ret: Record<string, number> = {}; for (const k of Object.keys(this.bets)) ret[k] = pay ? this.bets[k] * (pay + 1) : 0;
    const net = await this.settle(ret); this.netToast(net, pay ? `${catName(eval5(hand))}!` : 'No paying hand');
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
}
