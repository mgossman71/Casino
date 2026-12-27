import * as THREE from 'three';
import { GameView, GuideStep } from './gameview';
import { Stage } from './stage';
import { Page } from './ui';
import { Bankroll } from '../bank/bankroll';
import { blackjackTable, cardShoe, discardHolder, seatPoint, seatAngle, BJ_R } from './tables';
import { CardMesh, CT } from './cards';
import { Shoe } from '../cards/deck';
import { BlackjackRound, Action, handTotal, isBlackjack, RULES } from '../games/blackjack/rules';
import { basicStrategy } from '../games/blackjack/strategy';
import { RULES_HTML, SPANISH_RULES_HTML } from '../games/blackjack/help';
import { spanishStrategy } from '../games/spanish21/strategy';
import { wait } from '../core/tween';
import { audio } from '../core/audio';
import { fmt, modal } from '../ui/hud';

const SEAT = 3;
const SHOE = new THREE.Vector3(0.8, 0, 0.22), DISCARD = new THREE.Vector3(-0.8, 0, 0.22), TRAY = new THREE.Vector3(0, 0, 0.11);
const BET = seatPoint(SEAT, 1.0);

export class BlackjackView extends GameView {
  id: string;
  shoe: Shoe; round: BlackjackRound; strategy: typeof basicStrategy;
  bet = 0; lastBet = 0; busy = false;
  handMeshes: CardMesh[][] = []; dealerMeshes: CardMesh[] = [];
  circle!: THREE.Mesh; insuranceBand!: THREE.Mesh;
  constructor(stage: Stage, page: Page, bank: Bankroll, private spanish = false) {
    super(stage, page, bank);
    this.id = spanish ? 'spanish21' : 'blackjack';
    this.shoe = new Shoe(RULES.decks, 0.75, spanish ? (c) => c.rank !== 'T' : undefined);
    this.round = new BlackjackRound(this.shoe, spanish);
    this.strategy = spanish ? spanishStrategy : basicStrategy;
    const t = blackjackTable(spanish); stage.root.add(t);
    stage.root.add(cardShoe(SHOE), discardHolder(DISCARD));
    // hover/click targets on the felt
    this.circle = new THREE.Mesh(new THREE.CircleGeometry(0.11, 32), new THREE.MeshBasicMaterial({ visible: false })); this.circle.rotation.x = -Math.PI / 2; this.circle.position.copy(BET).setY(0.002); stage.root.add(this.circle);
    this.insuranceBand = new THREE.Mesh(new THREE.RingGeometry(0.565, 0.655, 64, 1, Math.PI * 1.17, Math.PI * 0.66), new THREE.MeshBasicMaterial({ visible: false })); this.insuranceBand.rotation.x = -Math.PI / 2; this.insuranceBand.position.y = 0.002; stage.root.add(this.insuranceBand);
    stage.frame(new THREE.Vector3(0, 0, 0.74), 1.0, 1.45);
    page.sub.textContent = spanish ? `Spanish decks (no 10s) · Player 21 always wins · 5-card 21 pays 3:2 · $${RULES.minBet}–$${RULES.maxBet}` : `6 decks · Dealer stands on all 17s · Blackjack pays 3:2 · $${RULES.minBet}–$${RULES.maxBet}`;
    page.top.querySelector('.name')!.textContent = 'Dealer';
    page.bottom.querySelector('.name')!.textContent = bank.me.username;
    const upd = () => (page.bottom.querySelector('.right')!.textContent = fmt(bank.cash)); bank.onChange(upd); upd();
    page.game.querySelector('h3')!.insertAdjacentHTML('beforeend', ' <button class="btn2" style="float:right;font-size:13px;padding:4px 10px" data-rules>Rules</button>');
    page.game.querySelector('[data-rules]')!.addEventListener('click', () => modal(spanish ? 'Spanish 21: Rules & Payouts' : 'Blackjack: Rules & Payouts', spanish ? SPANISH_RULES_HTML : RULES_HTML));
    this.init();
    this.betting();
  }
  guideSteps(): GuideStep[] {
    return [
      { text: '<b>Welcome to Blackjack.</b> Get closer to 21 than the dealer without going over. Number cards count their value, J/Q/K count 10, and an Ace counts 1 or 11.' },
      { text: 'Choose a chip on the right, then <b>click your betting circle</b> on the felt (the bright one in front of you). Right-click (or long-press on a phone) removes a chip.', waitFor: 'bet' },
      { text: 'Press <b>Deal</b>.', waitFor: 'deal' },
      { text: 'The dealer shows one card. That <b>upcard</b> drives every decision. The best move is highlighted in green, and the coach explains why. Finish the hand.', waitFor: 'roundEnd' },
      { text: 'That\'s a full round! Hover over the felt to learn what each area means. Switch the coach to <b>Hints</b> whenever you\'re ready to play on your own.' },
    ];
  }
  protected explainAt(e: PointerEvent) {
    if (this.stage.pick(e, [this.circle])) return '<b>Your betting circle</b><br>A win pays 1:1, and blackjack pays 3:2.<br>House edge with perfect basic strategy: ≈0.5%.';
    if (this.stage.pick(e, [this.insuranceBand])) return '<b>Insurance</b><br>Offered when the dealer shows an Ace. It costs half your bet and pays 2:1 if the dealer has blackjack.<br>House edge ≈7.4%: basic strategy says never take it.';
    return null;
  }
  protected onClick(e: PointerEvent, right: boolean) {
    if (!this.stage.pick(e, [this.circle])) return;
    if (!this.canBet()) return;
    this.setBet(Math.max(0, this.bet + (right ? -this.chip : this.chip)));
    audio.chip(1); if (!right) this.event('bet');
  }
  private canBet() { return !this.busy && (this.round.phase === 'betting' || this.round.phase === 'settled'); }
  private setBet(v: number) {
    v = Math.min(v, RULES.maxBet, this.bank.cash); this.bet = v;
    this.page.betAmt.textContent = fmt(v);
    this.showStack('bet', v, BET);
    this.betting();
  }
  private betting() {
    this.betButtons([
      { id: 'clear', label: 'Clear', disabled: !this.canBet(), onClick: () => this.setBet(0) },
      { id: 'rebet', label: `Rebet ${this.lastBet ? fmt(this.lastBet) : ''}`, disabled: !this.canBet() || !this.lastBet, onClick: () => this.setBet(this.lastBet) },
    ]);
    if (this.canBet()) {
      this.actions([{ id: 'deal', label: 'Deal', gold: true, disabled: this.bet < RULES.minBet, onClick: () => void this.deal() }]);
      this.hint('Place your bet', `Choose a chip, then click your betting circle. Minimum ${fmt(RULES.minBet)}.`);
    }
  }
  private cardPos(hand: number, n: number, ci: number) {
    const a = seatAngle(SEAT), base = new THREE.Vector3(Math.cos(a) * 0.76, 0, Math.sin(a) * 0.76);
    return base.add(new THREE.Vector3((hand - (n - 1) / 2) * 0.22 + ci * 0.034, CT * (ci + 1) * 1.5, -ci * 0.045));
  }
  private dealerPos(ci: number) { return new THREE.Vector3(-0.06 + ci * 0.105, CT * (ci + 1) * 1.5, 0.32); }

  private async deal() {
    if (this.bet < RULES.minBet) return this.toast(`Minimum bet is ${fmt(RULES.minBet)}.`);
    if (!this.bank.bet(this.id, this.bet, 'main')) return this.toast('Not enough money. Visit the Cashier.');
    this.busy = true; this.lastBet = this.bet; this.actions([]); this.betting();
    await this.clearTable(false);
    if (this.shoe.needsShuffle) { this.toast('The cut card is out. Shuffling a fresh shoe.'); audio.shuffle(); this.shoe.reshuffle(); await wait(1200); }
    this.round = new BlackjackRound(this.shoe, this.spanish); this.round.deal(this.bet); this.event('deal');
    const h = this.round.hands[0].cards, d = this.round.dealer;
    this.handMeshes = [[]]; this.dealerMeshes = [];
    this.handMeshes[0].push(await this.dealCard(h[0], this.cardPos(0, 1, 0), SHOE));
    this.dealerMeshes.push(await this.dealCard(d[0], this.dealerPos(0), SHOE));
    this.handMeshes[0].push(await this.dealCard(h[1], this.cardPos(0, 1, 1), SHOE));
    this.dealerMeshes.push(await this.dealCard(d[1], this.dealerPos(1), SHOE, 0, false));
    this.busy = false; this.refreshLabels();
    await this.afterChange();
  }
  private refreshLabels() {
    const r = this.round;
    r.hands.forEach((h, i) => {
      const t = handTotal(h.cards);
      const txt = isBlackjack(h.cards) && !h.fromSplit ? 'Blackjack' : t.total > 21 ? `${t.total} · Bust` : t.soft && t.total < 21 ? `${t.total - 10} / ${t.total}` : String(t.total);
      this.setLabel(`hand${i}`, this.cardPos(i, r.hands.length, 0).add(new THREE.Vector3(0, 0, 0.11)), txt, i === r.active && r.phase === 'player' ? 'active' : '');
    });
    for (let i = r.hands.length; i < 4; i++) this.setLabel(`hand${i}`, null);
    const shown = this.dealerMeshes.filter((m) => m.card).map((m) => m.card!);
    this.setLabel('dealer', shown.length ? this.dealerPos(0).add(new THREE.Vector3(-0.14, 0, 0)) : null, shown.length ? `Dealer ${handTotal(shown).total}` : '', 'dealer');
  }
  private async afterChange() {
    const r = this.round;
    if (r.phase === 'insurance') {
      this.hint('Decline insurance', 'The dealer shows an Ace. Insurance is a side bet with a 7.4% house edge, so basic strategy says never take it.');
      this.actions([{ id: 'insno', label: 'No insurance', gold: true, rec: true, onClick: () => void this.insurance(false) }, { id: 'insyes', label: 'Take insurance', onClick: () => void this.insurance(true) }]);
      return;
    }
    if (r.phase === 'player') return this.playerTurn();
    this.busy = true; this.actions([]);
    await this.reveal(this.dealerMeshes[1]); this.refreshLabels();
    for (let i = 2; i < r.dealer.length; i++) { this.dealerMeshes.push(await this.dealCard(r.dealer[i], this.dealerPos(i), SHOE)); this.refreshLabels(); await wait(250); }
    await wait(350);
    await this.settle();
    this.busy = false; this.event('roundEnd'); this.betting();
  }
  private playerTurn() {
    const r = this.round, legal = r.legal();
    const adv = this.strategy(r.hand.cards, r.upcard, legal);
    const t = handTotal(r.hand.cards);
    this.hint(`${t.soft ? 'Soft' : 'Hard'} ${t.total} vs dealer ${r.upcard.rank.replace('T', '10')}: <span class="rec">${adv.action.toUpperCase()}</span>`, adv.reason);
    const all: Action[] = ['hit', 'stand', 'double', 'split', 'surrender'];
    this.actions(all.filter((a) => legal.includes(a)).map((a) => ({ id: a, label: a[0].toUpperCase() + a.slice(1), gold: false, rec: this.coachOn && a === adv.action, disabled: r.cost(a) > this.bank.cash, onClick: () => void this.act(a) })));
    this.refreshLabels();
  }
  private async insurance(take: boolean) {
    if (take) {
      if (!(await this.warn('Insurance is a bad bet', 'The dealer has blackjack only about 31% of the time, but insurance pays 2:1. The house keeps about 7.4% of every insurance bet.'))) return;
      const amt = Math.floor(this.round.hands[0].bet / 2);
      if (!this.bank.bet(this.id, amt, 'insurance')) return this.toast('Not enough money for insurance.');
      this.showStack('ins', amt, new THREE.Vector3(0.12, 0, 0.74)); this.round.takeInsurance(amt);
    } else this.round.declineInsurance();
    if (this.round.phase === 'settled') this.toast(isBlackjack(this.round.dealer) ? 'The dealer has blackjack.' : 'Blackjack!');
    await this.afterChange();
  }
  private async act(a: Action) {
    if (this.busy) return;
    const r = this.round;
    const adv = this.strategy(r.hand.cards, r.upcard, r.legal());
    if (a !== adv.action && !(await this.warn(`Basic strategy says ${adv.action.toUpperCase()}`, `You chose <b>${a}</b>. ${adv.reason}`))) return;
    const cost = r.cost(a); if (cost && !this.bank.bet(this.id, cost, a)) return this.toast('Not enough money.');
    this.busy = true; this.actions([]);
    const idx = r.active, before = r.hands[idx].cards.length;
    r.act(a);
    if (a === 'split') {
      const moved = this.handMeshes[idx].pop()!; this.handMeshes.splice(idx + 1, 0, [moved]);
      await this.layoutHands();
      for (const hi of [idx, idx + 1]) this.handMeshes[hi].push(await this.dealCard(r.hands[hi].cards[1], this.cardPos(hi, r.hands.length, 1), SHOE));
    } else if (a === 'double') {
      this.showStack('bet', r.hands[idx].bet, BET);
      this.handMeshes[idx].push(await this.dealCard(r.hands[idx].cards[2], this.cardPos(idx, r.hands.length, 2), SHOE, Math.PI / 2));
    } else if (a === 'hit') this.handMeshes[idx].push(await this.dealCard(r.hands[idx].cards[before], this.cardPos(idx, r.hands.length, before), SHOE));
    else if (a === 'surrender') this.toast('Surrendered: half your bet is returned.');
    this.showStack('bet', r.hands.reduce((s, h) => s + h.bet, 0), BET);
    this.busy = false; this.refreshLabels();
    await this.afterChange();
  }
  private async layoutHands() {
    const n = this.round.hands.length;
    await Promise.all(this.handMeshes.flatMap((ms, hi) => ms.map(async (m, ci) => { const to = this.cardPos(hi, n, ci), from = m.position.clone(); const { tween } = await import('../core/tween'); await tween(260, (k) => m.position.lerpVectors(from, to, k)); })));
  }
  private async settle() {
    const r = this.round;
    let paid = 0; const msgs: string[] = [];
    if (r.insuranceBet) { paid += r.insurancePayout; msgs.push(r.insurancePayout ? 'Insurance pays' : 'Insurance loses'); if (r.insurancePayout) await this.payStack('ins', r.insurancePayout - r.insuranceBet, new THREE.Vector3(0.12, 0, 0.74), TRAY); else await this.sweepStack('ins', TRAY); }
    const staked = r.hands.reduce((s, h) => s + h.bet, 0);
    const handPaid = r.outcomes.reduce((s, o) => s + o.payout, 0); paid += handPaid;
    r.outcomes.forEach((o, i) => {
      const lab = { blackjack: 'Blackjack! 3:2', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust', surrender: 'Surrender' }[o.result];
      this.setLabel(`hand${i}`, this.cardPos(i, r.hands.length, 0).add(new THREE.Vector3(0, 0, 0.11)), lab, o.payout > r.hands[i].bet ? 'win' : o.payout < r.hands[i].bet ? 'lose' : '');
      msgs.push(lab);
    });
    if (handPaid > staked) await this.payStack('bet', handPaid - staked, BET, TRAY);
    else if (handPaid === 0) await this.sweepStack('bet', TRAY);
    if (paid > 0) this.bank.pay(this.id, paid, paid >= staked ? 'win' : 'push');
    const net = paid - staked - r.insuranceBet;
    if (net > 0) audio.win();
    this.pushHistory(`<span style="background:${net > 0 ? '#1f6b43' : net < 0 ? '#6b1f25' : '#4a4030'}">${net > 0 ? '+' : ''}${Math.round(net)}</span>`);
    this.toast(`${msgs.join(' · ')} — ${net > 0 ? `<span style="color:#8ef0c0">you win ${fmt(net)}</span>` : net < 0 ? `<span style="color:#ffb3b3">you lose ${fmt(-net)}</span>` : 'push'}`, 3200);
    this.hint('Next hand', 'Press <b>Rebet</b> and <b>Deal</b>, or click the circle to build a new bet.');
  }
  private async clearTable(keepBet: boolean) {
    await this.clearCards(DISCARD);
    this.handMeshes = []; this.dealerMeshes = [];
    for (const k of ['dealer', 'hand0', 'hand1', 'hand2', 'hand3']) this.setLabel(k, null);
    for (const k of [...this.stacks.keys()]) if (k !== 'bet' || !keepBet) if (k.endsWith(':win') || k === 'ins') { this.stage.root.remove(this.stacks.get(k)!); this.stacks.delete(k); this.setLabel(`chip:${k}`, null); }
    this.showStack('bet', this.bet, BET);
  }
}
