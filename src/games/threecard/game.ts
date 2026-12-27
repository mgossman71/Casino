import * as THREE from 'three';
import { Shell, Ctx, basicTutorial } from '../shell';
import { buildHalfRound, hrSeat, card } from '../common/halfround';
import { Shoe, Card } from '../../cards/deck';
import { eval3, cat3, CAT3 } from '../../cards/poker';
import { settle3, shouldPlay, PAIR_PLUS, ANTE_BONUS } from './rules';
import { toast, fmt } from '../../ui/hud';

export class ThreeCardPoker extends Shell {
  id = 'threecard'; name = 'Three Card Poker';
  shoe = new Shoe(1, 0.0);
  player: Card[] = []; dealerCards: Card[] = []; dealerMeshes: THREE.Mesh[] = [];
  rulesHtml = `<h4>Goal</h4><p>Make a better three-card poker hand than the dealer. You can also bet on your own hand with <b>Pair Plus</b>.</p>
  <h4>Hand ranks (high to low)</h4><p>Straight Flush · Three of a Kind · Straight · Flush · Pair · High Card. In three-card poker a straight beats a flush, because straights are rarer.</p>
  <h4>Play</h4><ol><li>Bet the <b>Ante</b> (and/or <b>Pair Plus</b>).</li><li>You and the dealer each get 3 cards.</li><li>Fold (lose the Ante) or <b>Play</b> by betting an amount equal to the Ante.</li><li>The dealer needs <b>Queen-high or better</b> to qualify. If the dealer doesn't qualify, the Ante pays 1:1 and the Play pushes. Otherwise the higher hand wins both bets 1:1.</li></ol>
  <h4>Ante Bonus (paid even if you lose)</h4><table class="pay">${Object.entries(ANTE_BONUS).map(([c, p]) => `<tr><td>${CAT3[+c]}</td><td>${p} to 1</td></tr>`).join('')}</table>
  <h4>Pair Plus</h4><table class="pay">${Object.entries(PAIR_PLUS).reverse().map(([c, p]) => `<tr><td>${CAT3[+c]}</td><td>${p} to 1</td></tr>`).join('')}</table>
  <h4>Strategy</h4><p>Play with <b>Queen-6-4 or better</b>; fold anything worse. House edge: Ante/Play 3.4%, Pair Plus 7.3%.</p>`;
  tutorial = basicTutorial('<b>Three Card Poker</b> is fast and simple: you get 3 cards and decide to Play or Fold.', 'Place a chip on the <b>ANTE</b> circle. Pair Plus is an optional side bet on your own hand.', 'Press <b>Deal</b>. Then decide whether to Play or Fold. The coach will tell you which, using the "Queen-6-4" rule.', 'That\'s it! Remember: play with Q-6-4 or better.');

  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.limits = { min: 500, max: 100_000 };
    this.spots = [
      { id: 'pairplus', x: 0, z: 0.66, w: 0.13, h: 0.13, shape: 'circle', label: 'PAIR PLUS', explain: '<b>Pair Plus</b>: a side bet that your hand is a pair or better, no matter what the dealer has. Pays up to 40:1. House edge ≈7.3%.' },
      { id: 'ante', x: 0, z: 0.84, w: 0.13, h: 0.13, shape: 'circle', label: 'ANTE', explain: '<b>Ante</b>: your main bet. Pays 1:1 if you beat a qualifying dealer, plus an Ante Bonus for a straight or better.' },
      { id: 'play', x: 0, z: 1.01, w: 0.15, h: 0.1, label: 'PLAY', explain: '<b>Play</b>: if you choose to play, you put a bet equal to your Ante here. It pays 1:1.' },
    ];
    buildHalfRound(this, { color: '#5e1020', title: 'THREE CARD POKER', sub: 'Dealer plays with Queen high or better', sign: 'THREE CARD POKER', signSub: '$500 – $100,000' });
  }
  seat() { return hrSeat(); }
  protected canBet(id: string) { return id === 'play' ? 'The Play bet is made after you see your cards.' : null; }
  protected onOpen() { this.betting(); }
  private betting() {
    this.bettingOpen = true; this.showChips(true); this.setStatus('');
    this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'deal', label: 'Deal', gold: true, onClick: () => this.dealRound() }]);
  }
  protected refreshCoach() {
    if (this.player.length && this.bettingOpen === false && !this.busy && this.bets.ante && !this.bets.play) {
      const a = shouldPlay(this.player);
      this.coach.hint(`${CAT3[cat3(eval3(this.player))]}: <span class="rec">${a.play ? 'PLAY' : 'FOLD'}</span>`, a.reason);
    } else if (this.bettingOpen) this.coach.hint('Place your bets', 'Put chips on <b>ANTE</b> (required) and optionally <b>PAIR PLUS</b>, then press Deal.');
  }
  private async dealRound() {
    if (!this.bets.ante && !this.bets.pairplus) return toast('Place an Ante or Pair Plus bet.');
    if (this.bets.ante && this.bets.ante < this.limits.min) return toast(`Minimum Ante is ${fmt(this.limits.min)}.`);
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint();
    await this.clearCards();
    this.shoe.reshuffle();
    this.player = [this.shoe.draw(), this.shoe.draw(), this.shoe.draw()];
    this.dealerCards = [this.shoe.draw(), this.shoe.draw(), this.shoe.draw()];
    this.dealerMeshes = [];
    for (let i = 0; i < 3; i++) { await this.deal(this.player[i], card(-0.09 + i * 0.09, 0.53)); this.dealerMeshes.push(await this.deal(this.dealerCards[i], card(-0.09 + i * 0.09, 0.3), 0, false)); }
    this.setLabel('p', card(0.2, 0.53), CAT3[cat3(eval3(this.player))]);
    this.busy = false;
    if (!this.bets.ante) return this.finish(false);
    this.setButtons([{ id: 'fold', label: 'Fold', onClick: () => this.decide(false) }, { id: 'play', label: 'Play', gold: true, onClick: () => this.decide(true) }]);
    this.refreshCoach();
  }
  private async decide(play: boolean) {
    const a = shouldPlay(this.player);
    if (a.play !== play && !(await this.coach.warn(`The coach suggests ${a.play ? 'PLAY' : 'FOLD'}`, a.reason))) return;
    if (play && !this.addBet('play', this.bets.ante)) return;
    this.coach.event(play ? 'play' : 'fold');
    await this.finish(play);
  }
  private async finish(played: boolean) {
    this.busy = true; this.setButtons([]); this.coach.clearHint();
    for (const m of this.dealerMeshes) await this.flip(m);
    this.setLabel('d', card(0.2, 0.3), CAT3[cat3(eval3(this.dealerCards))], 'dealer');
    const r = settle3(this.player, this.dealerCards, this.bets.ante ?? 0, this.bets.pairplus ?? 0, played);
    const net = await this.settle({ ante: r.ante, play: r.play, pairplus: r.pairPlus });
    this.netToast(net, r.note + (r.bonus ? ` · Ante Bonus ${r.bonus / (this.lastBets.ante || 1)}:1` : ''));
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
}
