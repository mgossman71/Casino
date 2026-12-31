import * as THREE from 'three';
import { Shell, Ctx, basicTutorial } from '../shell';
import { buildHalfRound, hrSeat, card } from '../common/halfround';
import { pgDeck, PGCard, houseWay, validSplit, settlePG, describe5, eval2, fortune, FORTUNE_PAYS } from './rules';
import { toast, fmt } from '../../ui/hud';
import { audio } from '../../core/audio';

export class PaiGow extends Shell {
  id = 'paigow'; name = 'Pai Gow Poker';
  hand: PGCard[] = []; dealerHand: PGCard[] = []; pm: THREE.Mesh[] = []; dm: THREE.Mesh[] = [];
  low = new Set<number>(); setting = false;
  rulesHtml = `<h4>Goal</h4><p>Split your 7 cards into a <b>5-card high hand</b> and a <b>2-card low hand</b>. Beat both of the dealer's hands to win.</p>
  <h4>Rules</h4><ul><li>The 5-card hand must rank <b>higher</b> than the 2-card hand. Otherwise your hand is "fouled".</li><li>In the 2-card hand, only pairs and high cards count (a pair beats any non-pair).</li><li>One <b>Joker</b> is in the deck: it counts as an Ace, or completes a straight or flush.</li><li>Win both hands: paid 1:1 minus a 5% commission. Win one: push. Lose both: lose. Exact ties ("copies") go to the dealer.</li></ul>
  <h4>Strategy</h4><p>Pai Gow has lots of pushes (about 41% of hands). It's slow and low-risk. The dealer sets hands by the "house way", and the coach shows you that same arrangement. House edge ≈2.7%.</p>`;
  tutorial = basicTutorial('<b>Pai Gow Poker</b>: you split 7 cards into a 5-card hand and a 2-card hand.', 'Put a chip on the <b>BET</b> circle.', 'Press <b>Deal</b>. Then click two of your cards to move them into your 2-card low hand, or press <b>House Way</b> to let the dealer arrange them. Then press <b>Set Hands</b>.', 'Well done! Most hands push, which makes Pai Gow a relaxing game.');
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0, public fortuneMode = false) {
    super(ctx, at, rotY);
    if (fortuneMode) {
      this.id = 'fortunepaigow'; this.name = 'Fortune Pai Gow Poker';
      this.rulesHtml += `<h4>Fortune side bet</h4><p>Optional, and needs a main bet. Pays on the best hand in all 7 cards, whatever the dealer has:</p><ul>${FORTUNE_PAYS.map((p) => `<li>${p.name}: <b>${p.pays.toLocaleString()}:1</b></li>`).join('')}</ul><p>The joker may complete straights and flushes. House edge ≈7.8%: fun, but much costlier than the main bet.</p>`;
    }
    this.spots = [{ id: 'bet', x: 0, z: 0.92, w: 0.14, h: 0.14, shape: 'circle', label: 'BET', explain: '<b>Bet</b>: pays 1:1 (minus a 5% commission) if both of your hands beat the dealer\'s.' }];
    if (fortuneMode) this.spots.push({ id: 'fortune', x: 0.22, z: 0.92, w: 0.11, h: 0.11, shape: 'circle', label: 'FORTUNE', explain: '<b>Fortune</b>: a side bet on the best hand in your 7 cards: Straight 2:1 up to 8,000:1 for a natural 7-card straight flush. House edge ≈7.8%.' });
    const title = fortuneMode ? 'FORTUNE PAI GOW' : 'PAI GOW POKER';
    buildHalfRound(this, { color: fortuneMode ? '#4a1a5e' : '#5e1020', title, sub: fortuneMode ? 'Fortune side bet pays up to 8,000:1' : 'Winning hands pay 1:1 less 5% commission', sign: title, signSub: '$10 – $200,000', shoe: false,
      extra: [{ x: -0.14, z: 0.75, w: 0.15, h: 0.07, label: 'LOW', noOutline: false }, { x: 0.12, z: 0.75, w: 0.24, h: 0.07, label: 'HIGH' }] });
    this.limits = { min: 10, max: 200_000 };
  }
  seat() { return hrSeat(); }
  protected onOpen() { this.betting(); }
  private betting() { this.bettingOpen = true; this.showChips(true); this.setting = false; this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'deal', label: 'Deal', gold: true, onClick: () => this.round() }]); }
  protected refreshCoach() {
    if (this.setting) {
      const hw = houseWay(this.hand);
      const show = (cs: PGCard[]) => cs.map((c) => (c.joker ? 'Joker' : c.rank.replace('T', '10') + { S: '♠', H: '♥', D: '♦', C: '♣' }[c.suit])).join(' ');
      this.coach.hint('House way', `Low (2 cards): <b>${show(hw.low)}</b><br>High (5 cards): <b>${show(hw.high)}</b> (${describe5(hw.high)})<br><i>Keep your 5-card hand strong without leaving your 2-card hand too weak. When in doubt, press House Way.</i>`);
    } else if (this.bettingOpen) this.coach.hint('Place your bet', 'Put chips on BET and press Deal.');
  }
  async click(ray: THREE.Raycaster, right = false) {
    if (this.setting && !this.busy) {
      const hit = ray.intersectObjects(this.pm)[0];
      if (hit) { const i = this.pm.indexOf(hit.object as THREE.Mesh); this.toggle(i); return; }
    }
    return super.click(ray, right);
  }
  private toggle(i: number) {
    if (this.low.has(i)) this.low.delete(i);
    else { if (this.low.size >= 2) return toast('The low hand holds only 2 cards. Click a low card to send it back.'); this.low.add(i); }
    audio.card(); this.layout();
  }
  private layout() {
    let hi = 0, lo = 0;
    this.pm.forEach((m, i) => { const to = this.low.has(i) ? card(-0.18 + lo++ * 0.07, 0.62) : card(-0.02 + hi++ * 0.065, 0.58); this.moveCard(m, to, 200); });
    const s = this.split();
    this.setLabel('hi', card(0.12, 0.66), s ? describe5(s.high) : 'High hand');
    this.setLabel('lo', card(-0.15, 0.7), s ? (eval2(s.low) >= 1000 ? 'Pair' : 'High') : 'Low hand');
  }
  private split() { if (this.low.size !== 2) return null; return { low: [...this.low].map((i) => this.hand[i]), high: this.hand.filter((_, i) => !this.low.has(i)) }; }
  private async round() {
    if (!this.bets.bet || this.bets.bet < this.limits.min) return toast(`Minimum bet is ${fmt(this.limits.min)}.`);
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint();
    await this.clearCards();
    const deck = pgDeck(); audio.shuffle();
    this.hand = deck.slice(0, 7); this.dealerHand = deck.slice(7, 14); this.low.clear();
    this.pm = []; this.dm = [];
    for (let i = 0; i < 7; i++) { this.pm.push(await this.deal(this.hand[i], card(-0.2 + i * 0.065, 0.58), 0, true, this.trayPos)); }
    for (let i = 0; i < 7; i++) this.dm.push(await this.deal(this.dealerHand[i], card(-0.2 + i * 0.065, 0.28), 0, false, this.trayPos));
    this.busy = false; this.setting = true; this.layout();
    this.setButtons([{ id: 'hw', label: 'House Way', onClick: () => { const hw = houseWay(this.hand); this.low = new Set(hw.low.map((c) => this.hand.indexOf(c))); this.layout(); this.coach.event('hw'); } }, { id: 'set', label: 'Set Hands', gold: true, onClick: () => this.setHands() }]);
    this.setStatus('Click two cards to make your 2-card <b>low hand</b>.');
    this.refreshCoach();
  }
  private async setHands() {
    const s = this.split();
    if (!s) return toast('Choose exactly 2 cards for your low hand.');
    if (!validSplit(s)) return toast('Fouled hand: your 5-card hand must rank higher than your 2-card hand.');
    const hw = houseWay(this.hand);
    const same = hw.low.every((c) => s.low.includes(c));
    if (!same && !(await this.coach.warn('This differs from the house way', 'The house way is a proven way to set hands. Choose <b>Let me reconsider</b> and the coach will arrange your cards the house way, or keep your own arrangement.'))) { this.low = new Set(hw.low.map((c) => this.hand.indexOf(c))); this.layout(); return; }
    this.setting = false; this.busy = true; this.setButtons([]); this.setStatus(''); this.coach.clearHint();
    const d = houseWay(this.dealerHand);
    for (const m of this.dm) await this.flip(m);
    let hi = 0, lo = 0;
    for (let i = 0; i < 7; i++) { const isLow = d.low.includes(this.dealerHand[i]); await this.moveCard(this.dm[i], isLow ? card(-0.18 + lo++ * 0.07, 0.3) : card(-0.02 + hi++ * 0.065, 0.26), 120); }
    this.setLabel('dhi', card(0.12, 0.2), describe5(d.high), 'dealer');
    const r = settlePG(s, d, this.bets.bet);
    const f = fortune(this.hand, this.bets.fortune ?? 0);
    const net = await this.settle({ bet: r.returned, fortune: f.returned }); this.netToast(net, r.note + (this.bets.fortune ? (f.name ? ` · Fortune: ${f.name} pays ${f.pays}:1` : ' · Fortune loses') : ''));
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
}
