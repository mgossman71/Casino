import * as THREE from 'three';
import { Shell, Ctx, basicTutorial } from '../shell';
import { buildOval, ovalSeat } from '../common/oval';
import { buildHalfRound, hrSeat } from '../common/halfround';
import { Shoe } from '../../cards/deck';
import { playCoup, bacTotal, settleBac } from './rules';
import { toast } from '../../ui/hud';

const RULES = `<h4>Goal</h4><p>Bet on which hand, <b>Player</b> or <b>Banker</b>, will finish closer to 9. You don't make any decisions after betting. The cards are dealt by fixed rules.</p>
<h4>Card values</h4><p>Aces = 1, 2–9 = face value, 10s and picture cards = 0. Only the last digit of a hand's total counts (7 + 8 = 15 → <b>5</b>).</p>
<h4>Drawing rules (automatic)</h4><ul><li>If either hand has 8 or 9 with its first two cards (a "natural"), both stand.</li><li>The Player hand draws a third card on 0–5 and stands on 6–7.</li><li>The Banker hand draws by a fixed table based on its total and the Player's third card. The dealer handles all of this.</li></ul>
<h4>Payouts</h4><table class="pay"><tr><td>Player</td><td>1 to 1 (edge 1.24%)</td></tr><tr><td>Banker</td><td>1 to 1 minus 5% commission (edge 1.06%)</td></tr><tr><td>Tie</td><td>8 to 1 (edge 14.4%)</td></tr><tr><td>Player/Banker Pair</td><td>11 to 1 (edge 10.4%)</td></tr></table>
<p>A Tie pushes Player and Banker bets. <b>Best bet: Banker.</b> Score cards and "streaks" don't predict anything.</p>`;
const TUT = basicTutorial('<b>Baccarat</b> is the elegant game of chance favored by high rollers. You just pick a side!', 'Put a chip on <b>BANKER</b> (the best bet) or <b>PLAYER</b>.', 'Press <b>Deal</b> and watch. The dealer follows the drawing rules for you.', 'That\'s baccarat. Banker wins slightly more often, which is why it pays a 5% commission.');
const EXPL = {
  player: '<b>Player</b>: pays 1:1 if the Player hand wins. House edge 1.24%.',
  banker: '<b>Banker</b>: pays 1:1 minus a 5% commission. It wins slightly more often than Player, so it\'s the best bet on the table (edge 1.06%).',
  tie: '<b>Tie</b>: pays 8:1, but the house edge is 14.4%.',
  ppair: '<b>Player Pair</b>: pays 11:1 if the Player\'s first two cards are a pair. Edge ≈10.4%.',
  bpair: '<b>Banker Pair</b>: pays 11:1 if the Banker\'s first two cards are a pair. Edge ≈10.4%.',
};
const WARN = { tie: 'The Tie pays 8:1, but ties happen only about 9.5% of the time, so the house keeps 14.4% of every Tie bet. Stick to Banker or Player.', ppair: 'Pair side bets have a house edge of about 10%. That\'s much worse than Banker (1.06%).', bpair: 'Pair side bets have a house edge of about 10%. That\'s much worse than Banker (1.06%).' };

export class Baccarat extends Shell {
  id: string; name: string;
  shoe = new Shoe(8);
  history: string[] = [];
  rulesHtml = RULES; tutorial = TUT;
  protected W = 1.6;
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0, protected mini = false) {
    super(ctx, at, rotY);
    this.id = mini ? 'minibac' : 'baccarat'; this.name = mini ? 'Mini Baccarat' : 'Baccarat';
    this.limits = mini ? { min: 1_000, max: 500_000 } : { min: 2_500, max: 1_000_000 };
    this.group.userData.cardZones = [{ name: 'Player', test: (x: number) => x < 0 }, { name: 'Banker', test: () => true }];
    if (mini) {
      this.spots = [
        { id: 'tie', x: 0, z: 0.64, w: 0.2, h: 0.08, label: 'TIE 8:1', explain: EXPL.tie, warn: WARN.tie, name: 'Tie' },
        { id: 'banker', x: 0, z: 0.76, w: 0.26, h: 0.09, label: 'BANKER', fill: '#7a1220', explain: EXPL.banker },
        { id: 'player', x: 0, z: 0.89, w: 0.26, h: 0.09, label: 'PLAYER', fill: '#123d72', explain: EXPL.player },
        { id: 'bpair', x: -0.2, z: 0.77, w: 0.09, h: 0.09, shape: 'circle', label: 'B PAIR', explain: EXPL.bpair, warn: WARN.bpair, name: 'Banker Pair' },
        { id: 'ppair', x: 0.2, z: 0.77, w: 0.09, h: 0.09, shape: 'circle', label: 'P PAIR', explain: EXPL.ppair, warn: WARN.ppair, name: 'Player Pair' },
      ];
      buildHalfRound(this, { color: '#0d5a34', title: 'MINI BACCARAT', sub: 'Banker pays 1:1 less 5% commission', sign: 'MINI BACCARAT', signSub: '$1,000 – $500,000', extra: [{ x: -0.25, z: 0.38, w: 0.3, h: 0.12, label: 'PLAYER', ink: '#9fc2ff' }, { x: 0.25, z: 0.38, w: 0.3, h: 0.12, label: 'BANKER', ink: '#ff9fa8' }] });
    } else {
      this.spots = [
        { id: 'tie', x: 0, z: 0.22, w: 0.4, h: 0.1, label: 'TIE PAYS 8 TO 1', explain: EXPL.tie, warn: WARN.tie, name: 'Tie' },
        { id: 'banker', x: 0, z: 0.36, w: 0.6, h: 0.12, label: 'BANKER', fill: '#7a1220', explain: EXPL.banker },
        { id: 'player', x: 0, z: 0.52, w: 0.6, h: 0.12, label: 'PLAYER', fill: '#123d72', explain: EXPL.player },
        { id: 'bpair', x: -0.45, z: 0.42, w: 0.14, h: 0.14, shape: 'circle', label: 'B PAIR', explain: EXPL.bpair, warn: WARN.bpair, name: 'Banker Pair' },
        { id: 'ppair', x: 0.45, z: 0.42, w: 0.14, h: 0.14, shape: 'circle', label: 'P PAIR', explain: EXPL.ppair, warn: WARN.ppair, name: 'Player Pair' },
      ];
      buildOval(this, { L: 3.2, W: this.W, color: '#5e1020', sign: 'BACCARAT', signSub: '$2,500 – $1,000,000', stools: [-1.1, -0.55, 0, 0.55, 1.1],
        extra: [{ x: -0.4, z: -0.15, w: 0.5, h: 0.18, label: 'PLAYER', ink: '#9fc2ff' }, { x: 0.4, z: -0.15, w: 0.5, h: 0.18, label: 'BANKER', ink: '#ff9fa8' }],
        draw: (c, px) => { const [x, y] = px(0, -0.45); c.fillStyle = '#f1e4b8'; c.font = 'bold 70px Georgia'; c.textAlign = 'center'; c.fillText('BACCARAT', x, y); } });
      this.addShoe();
    }
  }
  seat() { return this.mini ? hrSeat() : ovalSeat(this.W, this.top, 0.72, 1.32); }
  private handPos(side: 'P' | 'B', i: number) {
    const base = this.mini ? (side === 'P' ? -0.25 : 0.25) : side === 'P' ? -0.4 : 0.4;
    const z = this.mini ? 0.38 : -0.15;
    return i < 2 ? new THREE.Vector3(base - 0.04 + i * 0.075, this.top, z) : new THREE.Vector3(base + (side === 'P' ? -0.12 : 0.12), this.top, z);
  }
  protected onOpen() { this.betting(); }
  protected betting() { this.bettingOpen = true; this.showChips(true); this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'deal', label: 'Deal', gold: true, onClick: () => this.round() }]); this.setStatus(this.road()); }
  private road() { return this.history.length ? `Last hands: ${this.history.slice(-20).map((h) => `<b style="color:${h === 'P' ? '#7fb0ff' : h === 'B' ? '#ff8080' : '#8ef0a0'}">${h}</b>`).join(' ')}` : ''; }
  protected refreshCoach() { if (this.bettingOpen) this.coach.hint('Bet on <span class="rec">BANKER</span>', 'Banker has the lowest house edge (1.06%), even after the 5% commission. Player is a close second (1.24%). Avoid Tie and Pair bets. And remember: past results (the "road") have no effect on the next hand.'); }
  private async round() {
    if (this.totalBet() < this.limits.min) return toast(`Minimum bet is $${this.limits.min}.`);
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint(); this.setStatus('');
    await this.clearCards();
    if (this.shoe.needsShuffle) { this.shoe.reshuffle(); toast('New shoe.'); }
    const r = playCoup(this.shoe);
    await this.animateCoup(r);
    const ret: Record<string, number> = {}; for (const k of Object.keys(this.bets)) ret[k] = settleBac(k, this.bets[k], r);
    const net = await this.settle(ret);
    this.netToast(net, `${r.winner === 'tie' ? 'Tie' : r.winner === 'player' ? 'Player wins' : 'Banker wins'} ${bacTotal(r.player)}–${bacTotal(r.banker)}`);
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
  /** Deal a coup onto the table (cards, flips, totals). */
  protected async animateCoup(r: ReturnType<typeof playCoup>) {
    const idx = { P: 0, B: 0 };
    const meshes: { P: THREE.Mesh[]; B: THREE.Mesh[] } = { P: [], B: [] };
    for (const side of r.order) {
      const c = (side === 'P' ? r.player : r.banker)[idx[side]];
      const i = idx[side]++;
      const m = await this.deal(c, this.handPos(side, i), i >= 2 ? Math.PI / 2 : 0, i >= 2);
      meshes[side].push(m);
      if (i === 1 && side === 'B') {
        for (const s of ['P', 'B'] as const) for (const mm of meshes[s]) if (mm.userData.hidden) await this.flip(mm);
      }
      const shown = (side === 'P' ? r.player : r.banker).slice(0, idx[side]);
      if (i >= 1) this.setLabel(side, this.handPos(side, 0).add(new THREE.Vector3(0.04, 0, 0.1)), `${side === 'P' ? 'Player' : 'Banker'} ${bacTotal(shown)}`, side === 'B' ? 'dealer' : '');
    }
    this.history.push(r.winner === 'player' ? 'P' : r.winner === 'banker' ? 'B' : 'T');
  }
}
