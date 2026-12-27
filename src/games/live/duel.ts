import * as THREE from 'three';
import { Shell, Ctx } from '../shell';
import { buildOval } from '../common/oval';
import { Card } from '../../cards/deck';
import { Dealer, TABLE_H } from '../../assets/models';
import { toast, fmt } from '../../ui/hud';
import { esc } from '../../ui/auth';

interface DS { title: string; stake: number; me: string; opp: string; oppPresent: boolean; ready: boolean; oppReady: boolean; myCard: Card | null; oppCard: Card | null; round: number; myScore: number; oppScore: number; lastMsg: string }

/** Private high-card duel table (player vs player, no house edge). Bound to a room when a challenge starts. */
export class DuelTable extends Shell {
  id = 'duel'; name = 'High-Card Duel'; roomId = '';
  st?: DS; unsub: (() => void)[] = []; shownRound = -1; opp: Dealer;
  rulesHtml = '<h4>High-Card Duel</h4><p>A head-to-head game against another player. Each round, both players put in the agreed stake and get one card. The higher card (Ace high) takes both stakes; a tie returns them. The casino takes nothing: it\'s a pure 50/50 between the two of you.</p><p>A round is dealt when both players press <b>Deal</b>. Leave whenever you like.</p>';
  tutorial = [{ text: '<b>High-Card Duel</b>: press Deal. When your opponent does too, you each get one card, and the higher card wins the pot.' }];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.spots = [];
    this.group.userData.cardZones = [{ name: 'Opponent', test: (_x: number, z: number) => z < 0 }, { name: 'You', test: () => true }];
    buildOval(this, { L: 1.8, W: 1.0, color: '#3a1060', sign: 'PRIVATE DUEL TABLE', signSub: 'Challenge a player to play here', stools: [0], dealer: false });
    this.opp = new Dealer('#c08860', '#222'); this.opp.group.visible = false; // not added: no people models
    this.updaters.push((_d, t) => this.opp.idle(t));
    this.trayPos.set(0.6, this.top, 0); this.shoePos.set(0.6, this.top, 0); this.addShoe(this.shoePos);
  }
  seat() { return { pos: new THREE.Vector3(0, this.top + 0.95, 0.85), look: new THREE.Vector3(0, this.top, 0) }; }
  bind(roomId: string) { this.roomId = roomId; this.shownRound = -1; }
  hover() { this.coach.explain(null); }
  async click() {}
  protected hasLiveBets() { return false; }
  private get rt() { return this.ctx.rt!; }
  protected onOpen() {
    (this.ui.querySelector('.chip-rack') as HTMLElement).classList.add('hidden'); (this.ui.querySelector('.bet-amt') as HTMLElement).classList.add('hidden');
    this.unsub.push(this.rt.on('room', (m) => { if (m.id === this.roomId) void this.onState(m.state as DS); }));
    this.unsub.push(this.rt.on('toast', (m) => toast(esc(String(m.msg)))));
    this.rt.send({ t: 'join', room: this.roomId });
  }
  protected release() { if (!this.unsub.length) return; this.rt.send({ t: 'leave', room: this.roomId }); this.unsub.forEach((u) => u()); this.unsub = []; }
  protected leave() { this.close(); this.onLeave?.(); }
  private async onState(s: DS) {
    this.st = s;
    this.setLabel('opp', new THREE.Vector3(0, this.top, -0.42), `${esc(s.opp)}${s.oppReady ? ' ✓ ready' : ''}<br>Score ${s.oppScore}`, '');
    this.setLabel('me', new THREE.Vector3(0, this.top, 0.42), `You${s.ready ? ' ✓ ready' : ''}<br>Score ${s.myScore}`, 'active');
    if (s.round !== this.shownRound && s.myCard && s.oppCard) {
      this.shownRound = s.round; this.busy = true;
      await this.clearCards();
      await this.deal(s.oppCard, new THREE.Vector3(0, this.top, -0.18));
      await this.deal(s.myCard, new THREE.Vector3(0, this.top, 0.18));
      toast(esc(s.lastMsg), 2500); this.busy = false;
    } else if (s.lastMsg && !s.myCard) this.setStatus(esc(s.lastMsg));
    this.setStatus(`${esc(s.title)} · Stake ${fmt(s.stake)} per round${s.oppPresent ? '' : ' · <i>Waiting for your opponent to arrive…</i>'}${s.lastMsg ? '<br>' + esc(s.lastMsg) : ''}`);
    this.setButtons([{ id: 'deal', label: s.ready ? 'Waiting for opponent…' : `Deal (${fmt(s.stake)})`, gold: true, disabled: s.ready, onClick: () => this.rt.send({ t: 'r', room: this.roomId, a: 'deal' }) }]);
    this.coach.hint('Pure 50/50', 'High-card duel has no house edge and no strategy: each round is a coin flip between you and your opponent. Play for fun and keep the stakes comfortable.');
  }
}
