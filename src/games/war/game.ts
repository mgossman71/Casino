import * as THREE from 'three';
import { Shell, Ctx, basicTutorial } from '../shell';
import { buildHalfRound, hrSeat, card } from '../common/halfround';
import { Shoe, Card, cardName } from '../../cards/deck';
import { settleWar, settleWarRound } from './rules';
import { toast, fmt } from '../../ui/hud';

export class CasinoWar extends Shell {
  id = 'war'; name = 'Casino War';
  shoe = new Shoe(6);
  rulesHtml = `<h4>Goal</h4><p>Get a higher card than the dealer. Aces are high. Suits don't matter.</p>
  <h4>Play</h4><ol><li>Bet the <b>Ante</b>. The optional <b>Tie</b> bet pays 10:1 if your card ties the dealer's.</li><li>You and the dealer each get one card. Higher card wins 1:1.</li><li>On a tie you can <b>Surrender</b> (get half your Ante back) or <b>Go to War</b>: add a bet equal to your Ante, the dealer burns 3 cards, and you each get another card.</li><li>After going to war: if you win, the War bet pays 1:1 and the Ante pushes. If you tie again, you also get a bonus equal to your Ante. If you lose, you lose both.</li></ol>
  <h4>Strategy</h4><p>Always <b>go to war</b>; surrendering costs more in the long run. Avoid the Tie bet (house edge ≈18.7%). Main game house edge ≈2.9%.</p>`;
  tutorial = basicTutorial('<b>Casino War</b> is the simplest game in the casino: high card wins!', 'Put a chip on <b>ANTE</b>.', 'Press <b>Deal</b>. If you tie with the dealer, the coach will explain your options.', 'You\'ve got it. On ties, always go to war!');
  p?: Card; d?: Card;
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.spots = [
      { id: 'tie', x: 0, z: 0.66, w: 0.13, h: 0.13, shape: 'circle', label: 'TIE', sub: '10 to 1', warn: 'The Tie bet pays 10:1, but a tie happens only about 7.4% of the time, so the house keeps ≈18.7% of every Tie bet. It\'s one of the worst bets in the casino.', name: 'Tie', explain: '<b>Tie</b>: pays 10:1 if your card ties the dealer\'s. House edge ≈18.7%.' },
      { id: 'ante', x: 0, z: 0.84, w: 0.13, h: 0.13, shape: 'circle', label: 'ANTE', explain: '<b>Ante</b>: your main bet. A higher card pays 1:1.' },
      { id: 'war', x: 0, z: 1.01, w: 0.15, h: 0.1, label: 'WAR', explain: '<b>War</b>: on a tie, going to war puts a bet equal to your Ante here.' },
    ];
    buildHalfRound(this, { color: '#123d72', title: 'CASINO WAR', sub: 'Tie pays 10 to 1', sign: 'CASINO WAR', signSub: '$500 – $500,000' });
  }
  seat() { return hrSeat(); }
  protected canBet(id: string) { return id === 'war' ? 'The War bet is only made after a tie.' : null; }
  protected onOpen() { this.betting(); }
  private betting() {
    this.bettingOpen = true; this.showChips(true);
    this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'deal', label: 'Deal', gold: true, onClick: () => this.round() }]);
  }
  protected refreshCoach() {
    if (this.bettingOpen) this.coach.hint('Place your bet', 'Bet the <b>Ante</b>. Skip the Tie bet: it has a huge house edge.');
  }
  private async round() {
    if (!this.bets.ante || this.bets.ante < this.limits.min) return toast(`Place an Ante of at least ${fmt(this.limits.min)}.`);
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint();
    await this.clearCards();
    if (this.shoe.needsShuffle) this.shoe.reshuffle();
    this.p = this.shoe.draw(); this.d = this.shoe.draw();
    await this.deal(this.p, card(0, 0.55)); await this.deal(this.d, card(0, 0.3));
    const r = settleWar(this.p, this.d, this.bets.ante, this.bets.tie ?? 0);
    this.busy = false;
    if (r.result !== 'tie') return this.end({ ante: r.ante, tie: r.tie }, r.result === 'win' ? `Your ${cardName(this.p)} beats the dealer` : `The dealer's ${cardName(this.d)} wins`);
    toast('It\'s a tie! Go to war, or surrender?');
    this.setButtons([{ id: 'surr', label: 'Surrender (½ Ante back)', onClick: () => this.surrender(r.tie) }, { id: 'war', label: 'Go to War', gold: true, onClick: () => this.war(r.tie) }]);
    this.coach.hint('Tie: <span class="rec">GO TO WAR</span>', 'Going to war has a smaller house edge than surrendering. Surrendering gives up half your Ante for sure. In a war you win your War bet 1:1 most of the time and push your Ante.');
  }
  private async surrender(tieRet: number) {
    if (!(await this.coach.warn('Surrendering costs more', 'Going to war loses less on average than surrendering.'))) return;
    await this.end({ ante: this.bets.ante / 2, tie: tieRet }, 'Surrendered');
  }
  private async war(tieRet: number) {
    if (!this.addBet('war', this.bets.ante)) return;
    this.busy = true; this.setButtons([]); this.coach.clearHint();
    for (let i = 0; i < 3; i++) await this.deal(this.shoe.draw(), card(-0.2 + i * 0.03, 0.42), 0.2, false);
    this.p = this.shoe.draw(); this.d = this.shoe.draw();
    await this.deal(this.p, card(0.1, 0.55)); await this.deal(this.d, card(0.1, 0.3));
    const r = settleWarRound(this.p, this.d, this.bets.ante);
    const ret = r.result === 'win' ? { ante: this.bets.ante, war: this.bets.war * 2 } : r.result === 'tie' ? { ante: this.bets.ante * 2, war: this.bets.war * 2 } : { ante: 0, war: 0 };
    await this.end({ ...ret, tie: tieRet }, r.result === 'win' ? 'You win the war!' : r.result === 'tie' ? 'Tie again: bonus paid!' : 'The dealer wins the war');
  }
  private async end(ret: Record<string, number>, note: string) {
    this.busy = true; this.setButtons([]);
    const net = await this.settle(ret); this.netToast(net, note);
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
}
