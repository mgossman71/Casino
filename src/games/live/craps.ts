import * as THREE from 'three';
import { Ctx } from '../shell';
import { Craps } from '../craps/game';
import { LiveLink, LiveBase } from './common';
import type { Result } from '../craps/rules';
import { toast } from '../../ui/hud';
import { esc } from '../../ui/auth';

interface CS extends LiveBase { point: number | null; dice: [number, number] | null; shooter: number; lastRoll: { dice: [number, number]; results: Record<number, Result[]> } | null }
export class LiveCraps extends Craps {
  link: LiveLink<CS>; private animatedRound = -1;
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.name = 'Live Craps';
    this.link = new LiveLink<CS>(this, 'live-craps', (s) => void this.onState(s));
    this.rulesHtml = '<h4>Live table</h4><p>Everyone at this table bets on the same dice. One seated player is the <b>shooter</b>; the dice pass to the next player after a seven-out. Dice are rolled 12 seconds after betting opens, or as soon as everyone presses <b>Ready</b>. The server rolls the dice.</p>' + this.rulesHtml;
  }
  protected onOpen() { this.link.open(); this.link.timer = setInterval(() => this.setStatus(this.link.status(this.shooterText())), 500); this.controls(); }
  protected release() { this.link?.close(); }
  protected leave() { this.link.close(); this.close(); this.onLeave?.(); }
  private shooterText() { const s = this.link.st; const sh = s?.players.find((p) => p.seat === s.shooter); return sh ? `Shooter: <b>${esc(sh.name)}${sh.me ? ' (you)' : ''}</b>` : ''; }
  protected controls() {
    if (!this.link) return super.controls();
    const s = this.link.st; const meShoot = s && this.link.me && s.shooter === this.link.me.seat;
    this.setButtons([
      { id: 'odds', label: 'Max Odds', disabled: !this.t.point || (!this.t.bets.pass && !this.t.bets.dpass), onClick: () => this.link.send('odds') },
      { id: 'take', label: 'Take Down Bets', onClick: () => this.link.send('clear') },
      { id: 'roll', label: meShoot ? 'Roll the dice!' : 'Ready', gold: true, onClick: () => { if (!Object.keys(this.t.bets).length) return toast('Place a bet first. The dice roll when the table is ready.'); this.link.send('ready'); } },
    ]);
  }
  async placeChip(id: string, amount: number) {
    if (!this.link.canBet()) return toast('Dice are out. Wait for the roll.');
    const err = this.t.canBet(id); if (err) return toast(err);
    const s = this.spotById(id);
    if (s?.warn && !this.t.bets[id] && !(await this.coach.warn(`About ${s.name}`, s.warn))) return;
    this.link.send('bet', { spot: id, amount }); this.coach.event('bet');
  }
  removeChip(id: string) { this.link.send('unbet', { spot: id, amount: this.chipValue }); }
  private async onState(s: CS) {
    const myId = this.bank.me.id;
    if (!(s.phase === 'playing' || s.phase === 'results') || this.animatedRound === s.round) {
      const mine = { ...(this.link.me?.bets ?? {}) };
      const prevPoint = this.t.point;
      this.t.bets = mine; this.bets = mine; this.t.point = s.point;
      for (const id of new Set([...Object.keys(this.stacks), ...Object.keys(mine)])) this.renderStack(id);
      this.updateBetLabel();
      if (prevPoint !== s.point) this.movePuck(!s.point);
    }
    this.link.renderOthers((id) => (this.spotById(id) || /^(come|dcome)/.test(id) ? this.stackPos(id) : null), this.top);
    this.bettingOpen = this.link.canBet();
    if (s.phase === 'playing' && s.lastRoll && this.animatedRound !== s.round) {
      this.animatedRound = s.round; this.busy = true; this.setButtons([]);
      const [a, b] = s.lastRoll.dice;
      await this.dice.animateTo([a, b], new THREE.Vector3(1.35, this.top + 0.15, 0.35), new THREE.Vector3(-1, 0, -0.15));
      const sum = a + b;
      toast(`<b style="font-size:24px">${a} + ${b} = ${sum}</b>`, 2000);
      const mine = (s.lastRoll.results[myId] ?? []) as Result[];
      this.t.bets = { ...(this.link.me?.bets ?? {}) };
      await this.resolve(mine, true);
      const prev = this.t.point; this.t.point = s.point; if (prev !== s.point) this.movePuck(!s.point);
      this.busy = false; this.coach.event('rolled'); this.controls(); this.refreshCoach();
    } else if (!this.busy) this.controls();
  }
}
