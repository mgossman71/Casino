import * as THREE from 'three';
import { Ctx } from '../shell';
import { Roulette } from '../roulette/game';
import { LiveLink, LiveBase } from './common';
import { settle, numName, colorOf } from '../roulette/rules';
import { toast } from '../../ui/hud';

interface RS extends LiveBase { result: number | null; variant: 'eu' | 'us' }
export class LiveRoulette extends Roulette {
  link: LiveLink<RS>; private animatedRound = -1;
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY, 'eu');
    this.id = 'roulette-eu'; this.name = 'Live European Roulette';
    this.link = new LiveLink<RS>(this, 'live-roulette', (s) => this.onState(s));
    this.rulesHtml = '<h4>Live table</h4><p>This is a <b>shared table</b>: everyone seated bets on the same spin. Betting stays open for 20 seconds after the first bet, or until everyone presses <b>Ready</b>. The server spins the wheel and pays every player.</p>' + this.rulesHtml;
  }
  protected onOpen() { this.link.open(); this.link.timer = setInterval(() => this.setStatus(this.link.status()), 500); this.controls(); }
  protected release() { this.link?.close(); }
  protected leave() { if (!this.link.canBet() && Object.keys(this.bets).length) return toast('Wait for this spin to finish.'); this.link.close(); this.close(); this.onLeave?.(); }
  protected betting() { this.controls(); }
  private controls() {
    this.setButtons([{ id: 'clear', label: 'Clear my bets', onClick: () => this.link.send('clear') }, { id: 'spin', label: 'Ready', gold: true, onClick: () => { if (!Object.keys(this.bets).length) return toast('Place a bet first.'); this.link.send('ready'); this.coach.event('bet'); } }]);
  }
  async placeChip(id: string, amount: number) {
    if (!this.link.canBet()) return toast('Bets are closed for this spin.');
    const s = this.spotById(id);
    if (amount > this.bank.cash) return toast('Not enough money in your bankroll.');
    if (s?.warn && !this.bets[id] && !(await this.coach.warn(`About the ${s.name ?? id} bet`, s.warn))) return;
    this.link.send('bet', { spot: id, amount }); this.coach.event('bet');
  }
  removeChip(id: string) { this.link.send('unbet', { spot: id, amount: this.chipValue }); }
  clearBets() { this.link.send('clear'); }
  private async onState(s: RS) {
    const me = this.link.me;
    if (s.phase !== 'results' || this.animatedRound === s.round) {
      const mine = me?.bets ?? {};
      for (const id of new Set([...Object.keys(this.bets), ...Object.keys(mine)])) { if (mine[id]) this.bets[id] = mine[id]; else delete this.bets[id]; this.renderStack(id); }
      this.updateBetLabel();
    }
    this.link.renderOthers((id) => { const sp = this.spotById(id); return sp ? new THREE.Vector3(sp.x, this.top, sp.z) : null; }, this.top);
    this.bettingOpen = this.link.canBet(); this.showChips(this.bettingOpen);
    if (s.phase === 'playing' && s.result !== null && this.animatedRound !== s.round) {
      this.animatedRound = s.round; this.busy = true; this.setButtons([]);
      if (this.dolly) { this.group.remove(this.dolly); this.dolly = undefined; }
      const myBets = { ...this.bets };
      await this.animateSpin(s.result);
      toast(`<b style="font-size:26px">${numName(s.result)} ${colorOf(s.result).toUpperCase()}</b>`, 2000);
      const sp = this.spotById(`s${s.result}`)!;
      this.dolly = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.06, 16), new THREE.MeshPhysicalMaterial({ color: '#eee', transmission: 0.6, roughness: 0.1, thickness: 0.02 }));
      this.dolly.position.set(sp.x, this.top + 0.03, sp.z); this.group.add(this.dolly);
      this.bets = myBets;
      const ret: Record<string, number> = {}; for (const [id, v] of Object.entries(myBets)) ret[id] = settle(this.defs.find((d) => d.id === id)!, v, s.result);
      if (Object.keys(myBets).length) { const net = await this.settle(ret, [], true); this.netToast(net, `${numName(s.result)} ${colorOf(s.result)}`); }
      this.history.push(s.result);
      this.busy = false; this.coach.event('roundEnd'); this.controls();
    }
  }
}
