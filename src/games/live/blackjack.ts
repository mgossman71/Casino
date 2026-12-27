import * as THREE from 'three';
import { Shell, Ctx } from '../shell';
import { buildHalfRound, R } from '../common/halfround';
import { LiveLink, LiveBase } from './common';
import { blackjackLayout } from '../../assets/textures';
import { halfRoundTable, TABLE_H, CARD_T, makeStack } from '../../assets/models';
import { Card } from '../../cards/deck';
import { handTotal, isBlackjack, isPair, Action } from '../blackjack/rules';
import { basicStrategy } from '../blackjack/strategy';
import { RULES_HTML } from '../blackjack/help';
import { toast, fmt } from '../../ui/hud';
import { esc } from '../../ui/auth';

interface Hand { cards: Card[]; bet: number; done: boolean; doubled: boolean; split: boolean; result?: string }
interface BJS extends LiveBase { dealer: (Card | null)[]; hands: Record<string, Hand[]>; turn: { seat: number; hand: number } | null }
const seatAngle = (i: number) => Math.PI * (0.78 - (i / 6) * 0.56); // seat 0 = dealer's left (player's right)

/** Live multi-player blackjack: shared dealer, each seat plays its own hand. */
export class LiveBlackjack extends Shell {
  id = 'blackjack'; name = 'Live Blackjack';
  link!: LiveLink<BJS>;
  meshes = new Map<string, THREE.Mesh>(); lastRound = -1;
  rulesHtml = '<h4>Live table</h4><p>Up to 7 real players share this table and play against the same dealer hand. Betting closes 15 seconds after the first bet, or when everyone presses <b>Ready</b>. Players act in turn from the dealer\'s left, with 25 seconds each.</p>' + RULES_HTML.replace('Late surrender · ', '');
  tutorial = [
    { text: '<b>Live Blackjack</b>: you play the dealer just like at the practice table, but alongside other real players.' },
    { text: 'Choose a chip, click your betting circle, then press <b>Ready</b>.', waitFor: 'bet' },
    { text: 'When it\'s your turn, the action buttons appear. The coach suggests the basic-strategy move.', waitFor: 'roundEnd' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.limits = { min: 1_000, max: 500_000 };
    this.spots = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ id: `seat${i}`, x: Math.cos(seatAngle(i)) * 1.0, z: Math.sin(seatAngle(i)) * 1.0, w: 0.15, h: 0.15, explain: '<b>Betting circle</b>: your main bet. A win pays 1:1, blackjack pays 3:2.' }));
    buildHalfRound(this, { color: '#0d5a34', title: '', sign: 'LIVE BLACKJACK', signSub: '$1,000 – $500,000 · Real players', decoSeats: false });
    // replace the generic felt with the printed blackjack layout
    this.group.children.filter((c) => c.type === 'Group' && c !== this.dealer?.group).slice(0, 1).forEach((g) => this.group.remove(g));
    this.group.add(halfRoundTable(blackjackLayout('#0d5a34'), R));
  }
  seat() { return { pos: new THREE.Vector3(0, TABLE_H + 1.75, 1.75), look: new THREE.Vector3(0, TABLE_H, 0.5) }; }
  private mySeat() { return this.link?.st?.mySeat ?? 3; }
  protected canBet(id: string) { return id !== `seat${this.mySeat()}` ? 'That\'s another player\'s circle. Bet in yours (the one in front of you).' : null; }
  protected hasLiveBets() { return false; }
  protected onOpen() {
    this.link = this.link ?? new LiveLink<BJS>(this, 'live-blackjack', (s) => this.onState(s));
    this.link.open(); this.link.timer = setInterval(() => this.setStatus(this.link.status(this.turnText())), 500);
    this.controls();
  }
  protected release() { this.link?.close(); }
  protected leave() { if (this.link.st && !this.link.canBet() && this.link.st.hands[this.mySeat()]) return toast('Finish this hand first.'); this.link.close(); this.close(); this.onLeave?.(); }
  private turnText() { const s = this.link.st; if (!s?.turn) return ''; const p = s.players.find((x) => x.seat === s.turn!.seat); return p ? (p.me ? '<b>Your turn</b>' : `${esc(p.name)} is playing`) : ''; }
  async placeChip(id: string, amount: number) {
    const err = this.canBet(id); if (err) return toast(err);
    if (!this.link.canBet()) return toast('Bets are closed. Wait for the next hand.');
    this.link.send('bet', { spot: 'main', amount }); this.coach.event('bet');
  }
  removeChip() { this.link.send('unbet', { spot: 'main', amount: this.chipValue }); }
  private controls() {
    const s = this.link?.st;
    if (s?.turn && s.turn.seat === this.mySeat()) {
      const h = s.hands[this.mySeat()][s.turn.hand]; const up = s.dealer[0]!;
      const legal: Action[] = ['hit', 'stand']; if (h.cards.length === 2 && !h.doubled) legal.push('double'); if (isPair(h.cards) && s.hands[this.mySeat()].length < 4) legal.push('split');
      const adv = basicStrategy(h.cards, up, legal);
      const { total, soft } = handTotal(h.cards);
      this.coach.hint(`${soft ? 'Soft' : 'Hard'} ${total} vs dealer ${up.rank.replace('T', '10')}: <span class="rec">${adv.action.toUpperCase()}</span>`, adv.reason);
      const act = async (a: Action) => {
        if (a !== adv.action && !(await this.coach.warn(`Basic strategy says ${adv.action.toUpperCase()}`, adv.reason))) return;
        if ((a === 'double' || a === 'split') && h.bet > this.bank.cash) return toast('Not enough money.');
        this.link.send('act', { act: a }); this.setButtons([]);
      };
      this.setButtons(legal.map((a) => ({ id: a, label: a[0].toUpperCase() + a.slice(1), gold: a === adv.action, onClick: () => act(a) })));
      return;
    }
    this.showChips(!!this.link?.canBet());
    this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.link.send('clear') }, { id: 'deal', label: 'Ready', gold: true, onClick: () => { if (!this.link.me?.bets.main) return toast('Place a bet first.'); this.link.send('ready'); } }]);
    if (this.link?.canBet()) this.coach.hint('Place your bet', 'Click chips onto your betting circle (the one in front of you), then press <b>Ready</b>. The hand starts when everyone is ready, or when the timer runs out.');
  }
  private cardPos(seat: number, hand: number, nHands: number, ci: number) {
    const a = seatAngle(seat), r = 0.8;
    const base = new THREE.Vector3(Math.cos(a) * r, TABLE_H, Math.sin(a) * r);
    const tangent = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    return base.addScaledVector(tangent, (hand - (nHands - 1) / 2) * 0.13).add(new THREE.Vector3(ci * 0.016, CARD_T * ci, -ci * 0.022));
  }
  /** Card panel: dealer row plus one row per seated player, labelled with their name. */
  private updateZones(s: BJS) {
    const seats = s.players.map((p) => ({ seat: p.seat, name: p.me ? 'You' : p.name }));
    this.group.userData.cardZones = [
      { name: 'Dealer', test: (_x: number, z: number) => z < 0.5 },
      ...seats.map((p) => ({ name: p.name, test: (x: number, z: number) => Math.abs(Math.atan2(z, x) - seatAngle(p.seat)) < 0.22 })),
    ];
  }
  private async onState(s: BJS) {
    this.updateZones(s);
    if (s.round !== this.lastRound && (s.phase === 'idle' || s.phase === 'betting')) { if (this.meshes.size) await this.clearCards(); this.meshes.clear(); this.labels.clear(); this.lastRound = s.round; }
    // bets
    for (const p of s.players) { const id = `seat${p.seat}`; const amt = p.bets.main ?? (s.hands[p.seat]?.reduce((a, h) => a + h.bet, 0) ?? 0); this.bets[id] = amt; if (!amt) delete this.bets[id]; this.renderStack(id); }
    for (const id of Object.keys(this.bets)) if (!s.players.some((p) => `seat${p.seat}` === id)) { delete this.bets[id]; this.renderStack(id); }
    (this.ui?.querySelector('.g-bet') as HTMLElement | null)?.replaceChildren(fmt(this.link.me?.bets.main ?? 0));
    // labels for players
    for (const p of s.players) { const a = seatAngle(p.seat); this.setLabel(`n${p.seat}`, new THREE.Vector3(Math.cos(a) * 1.18, TABLE_H, Math.sin(a) * 1.18), `${esc(p.name)}${p.me ? ' (you)' : ''}${p.last ? `<br>${p.last.net > 0 ? '+' : ''}${fmt(p.last.net)}` : ''}`, p.me ? 'active' : ''); }
    // cards
    for (const [seatStr, hands] of Object.entries(s.hands)) {
      const seat = Number(seatStr);
      for (let hi = 0; hi < hands.length; hi++) {
        const h = hands[hi];
        for (let ci = 0; ci < h.cards.length; ci++) {
          const key = `p${seat}-${hi}-${ci}`;
          const pos = this.cardPos(seat, hi, hands.length, ci);
          const m = this.meshes.get(key);
          if (!m) this.meshes.set(key, await this.deal(h.cards[ci], pos, seatAngle(seat) - Math.PI / 2, true));
          else if (m.userData.card && (m.userData.card.rank !== h.cards[ci].rank || m.userData.card.suit !== h.cards[ci].suit)) { this.group.remove(m); this.meshes.set(key, await this.deal(h.cards[ci], pos, seatAngle(seat) - Math.PI / 2, true)); }
          else if (m.position.distanceTo(pos) > 0.01) void this.moveCard(m, pos, 200);
        }
        const t = handTotal(h.cards);
        this.setLabel(`h${seat}-${hi}`, this.cardPos(seat, hi, hands.length, 0).add(new THREE.Vector3(0, 0, -0.09)), h.result ?? (isBlackjack(h.cards) && !h.split ? 'BJ' : t.total > 21 ? `${t.total} BUST` : String(t.total)), s.turn?.seat === seat && s.turn.hand === hi ? 'active' : '');
      }
    }
    for (let ci = 0; ci < s.dealer.length; ci++) {
      const key = `d${ci}`; const c = s.dealer[ci]; const m = this.meshes.get(key);
      const pos = new THREE.Vector3(-0.04 + ci * 0.072, TABLE_H, 0.32);
      if (!m) this.meshes.set(key, await this.deal(c, pos, 0, !!c));
      else if (c && !m.userData.card) await this.flip(m, c);
    }
    const shown = s.dealer.filter(Boolean) as Card[];
    if (shown.length) this.setLabel('dealer', new THREE.Vector3(-0.15, TABLE_H, 0.32), String(handTotal(shown).total), 'dealer');
    if (s.phase === 'results' && this.link.me?.last && this.lastResultRound !== s.round) { this.lastResultRound = s.round; toast(this.link.summary(), 3000); this.coach.event('roundEnd'); }
    if (!this.busy) this.controls();
  }
  private lastResultRound = -1;
}
