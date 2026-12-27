import * as THREE from 'three';
import { Ctx } from '../shell';
import { Baccarat } from '../baccarat/game';
import { LiveLink, LiveBase } from './common';
import { playCoup, settleBac, bacTotal } from '../baccarat/rules';
import { toast } from '../../ui/hud';

interface BS extends LiveBase { coup: ReturnType<typeof playCoup> | null }
export class LiveBaccarat extends Baccarat {
  link: LiveLink<BS>; private animatedRound = -1;
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY, false);
    this.name = 'Live Baccarat';
    this.link = new LiveLink<BS>(this, 'live-baccarat', (s) => void this.onState(s));
    this.rulesHtml = '<h4>Live table</h4><p>Everyone at this table bets on the same coup. Betting closes 15 seconds after the first bet, or when everyone presses <b>Ready</b>.</p>' + this.rulesHtml;
  }
  protected onOpen() { this.link.open(); this.link.timer = setInterval(() => this.setStatus(this.link.status()), 500); this.betting(); }
  protected release() { this.link?.close(); }
  protected leave() { if (!this.link.canBet() && Object.keys(this.bets).length) return toast('Wait for this hand to finish.'); this.link.close(); this.close(); this.onLeave?.(); }
  protected betting() { this.setButtons([{ id: 'clear', label: 'Clear my bets', onClick: () => this.link.send('clear') }, { id: 'deal', label: 'Ready', gold: true, onClick: () => { if (!Object.keys(this.bets).length) return toast('Place a bet first.'); this.link.send('ready'); } }]); }
  async placeChip(id: string, amount: number) {
    if (!this.link.canBet()) return toast('Bets are closed.');
    const s = this.spotById(id);
    if (s?.warn && !this.bets[id] && !(await this.coach.warn(`About the ${s.name ?? id} bet`, s.warn))) return;
    this.link.send('bet', { spot: id, amount }); this.coach.event('bet');
  }
  removeChip(id: string) { this.link.send('unbet', { spot: id, amount: this.chipValue }); }
  clearBets() { this.link.send('clear'); }
  private async onState(s: BS) {
    if (this.animatedRound !== s.round || s.phase !== 'results') {
      const mine = this.link.me?.bets ?? {};
      if (s.phase === 'idle' || s.phase === 'betting') { for (const id of new Set([...Object.keys(this.bets), ...Object.keys(mine)])) { if (mine[id]) this.bets[id] = mine[id]; else delete this.bets[id]; this.renderStack(id); } this.updateBetLabel(); }
    }
    this.link.renderOthers((id) => { const sp = this.spotById(id); return sp ? new THREE.Vector3(sp.x, this.top, sp.z) : null; }, this.top);
    this.bettingOpen = this.link.canBet(); this.showChips(this.bettingOpen);
    if (s.phase === 'playing' && s.coup && this.animatedRound !== s.round) {
      this.animatedRound = s.round; this.busy = true; this.setButtons([]);
      await this.clearCards();
      const myBets = { ...this.bets };
      await this.animateCoup(s.coup);
      const r = s.coup;
      if (Object.keys(myBets).length) { const ret: Record<string, number> = {}; for (const [k, v] of Object.entries(myBets)) ret[k] = settleBac(k, v, r); const net = await this.settle(ret, [], true); this.netToast(net, `${r.winner === 'tie' ? 'Tie' : r.winner === 'player' ? 'Player wins' : 'Banker wins'} ${bacTotal(r.player)}–${bacTotal(r.banker)}`); }
      else toast(`${r.winner === 'tie' ? 'Tie' : r.winner === 'player' ? 'Player wins' : 'Banker wins'} ${bacTotal(r.player)}–${bacTotal(r.banker)}`);
      this.busy = false; this.coach.event('roundEnd'); this.betting();
    }
  }
}
