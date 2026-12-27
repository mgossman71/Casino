import * as THREE from 'three';
import { Bankroll } from '../bank/bankroll';
import { Coach, TutorialStep, el } from '../coach/coach';
import { Card } from '../cards/deck';
import { makeCard, revealCard, makeStack, Dealer, TABLE_H, CARD_T, chipTray, cardShoe, stool, sign, mats } from '../assets/models';
import { tween, wait } from '../core/tween';
import { audio } from '../core/audio';
import { modal, toast, fmt } from '../ui/hud';

export interface Ctx { scene: THREE.Scene | THREE.Object3D; bank: Bankroll; coach: Coach; camera: THREE.Camera; rt?: import('../net/realtime').Realtime; labelHost?: HTMLElement }
export interface Spot { id: string; x: number; z: number; w: number; h: number; explain: string; warn?: string; name?: string; label?: string; sub?: string; fill?: string; shape?: 'rect' | 'circle'; font?: number; ink?: string }
export interface Btn { id: string; label: string; gold?: boolean; disabled?: boolean; onClick: () => void }

/** Common base for every table/machine: seating, UI chrome, coach, chips, bets, cards. */
export abstract class Shell {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly rulesHtml: string;
  abstract readonly tutorial: TutorialStep[];
  limits = { min: 5, max: 5000 };
  chips = [1, 5, 25, 100, 500, 1000];
  protected useChips = true;
  group = new THREE.Group();
  top = TABLE_H; // felt height
  dealer?: Dealer;
  shoePos = new THREE.Vector3(0.7, TABLE_H, 0.15);
  trayPos = new THREE.Vector3(0, TABLE_H, 0.12);
  discardPos = new THREE.Vector3(-0.7, TABLE_H, 0.15);
  spots: Spot[] = [];
  bets: Record<string, number> = {};
  stacks: Record<string, THREE.Group> = {};
  lastBets: Record<string, number> = {};
  chipValue = 25;
  bettingOpen = true;
  busy = false;
  active = false;
  protected spotMeshes: THREE.Mesh[] = [];
  protected cards: THREE.Mesh[] = [];
  protected ui!: HTMLDivElement;
  protected labelsEl!: HTMLDivElement;
  protected labels = new Map<string, { pos: THREE.Vector3; text: string; cls: string }>();
  protected onLeave?: () => void;
  updaters: ((dt: number, t: number) => void)[] = [];

  constructor(protected ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    this.group.position.copy(at); this.group.rotation.y = rotY;
    ctx.scene.add(this.group);
  }
  get bank() { return this.ctx.bank; }
  get coach() { return this.ctx.coach; }
  /** Local seat camera position & look target. */
  abstract seat(): { pos: THREE.Vector3; look: THREE.Vector3 };
  seatWorld() { const s = this.seat(); return { pos: this.group.localToWorld(s.pos.clone()), look: this.group.localToWorld(s.look.clone()) }; }
  /** Extra controls HTML in the bottom bar (besides chips & buttons). */
  protected abstract onOpen(): void;
  /** Validation hook for placing a chip on a spot: return an error string to refuse. */
  protected canBet(_id: string): string | null { return null; }
  protected onBetChanged() {}

  // ---------- construction helpers ----------
  addDealer(_pos = new THREE.Vector3(0, 0, -0.42), _rotY = 0) {
    return; // no people models: the dealer's work is shown by cards and chips moving
  }
  private _unusedDealer(pos = new THREE.Vector3(0, 0, -0.42), rotY = 0) {
    const tones = ['#d4a07a', '#8d5a3b', '#e2b896', '#5a3a28', '#c08860'];
    this.dealer = new Dealer(tones[Math.floor(Math.random() * tones.length)], Math.random() < 0.5 ? '#1a0e08' : '#3a2a1a');
    this.dealer.group.position.copy(pos); this.dealer.group.rotation.y = rotY; this.group.add(this.dealer.group);
  }
  addTray(pos = this.trayPos, rotY = 0) { const t = chipTray(); t.position.copy(pos); t.rotation.y = rotY; this.group.add(t); }
  addShoe(pos = this.shoePos) { const s = cardShoe(); s.position.copy(pos); s.rotation.y = -0.5; this.group.add(s); }
  /** Register an overhead light anchor; a shared light pool lights the nearest tables. */
  lightAnchors: THREE.Vector3[] = [];
  addLight(x = 0, z = 0.7, _intensity = 7, _castShadow = true) { this.lightAnchors.push(new THREE.Vector3(x, this.top, z)); }
  addSign(_text: string, _sub: string, _pos: THREE.Vector3, _w = 0.9, _twoSided = false) { return; }
  private _unusedSign(text: string, sub: string, pos: THREE.Vector3, w = 0.9, twoSided = false) {
    const s = sign(text, sub, w); s.position.copy(pos); this.group.add(s);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, pos.y - 0.1, 8), mats.brass); pole.position.set(pos.x, (pos.y - 0.1) / 2, pos.z - 0.03); this.group.add(pole);
    if (twoSided) { const b = s.clone(); b.rotation.y = Math.PI; b.position.z -= 0.01; this.group.add(b); }
  }
  addStoolsArc(_n = 7, _radius = 1.75, _skip = -1) { return; }
  private _unusedStools(n = 7, radius = 1.75, skip = -1) {
    for (let i = 0; i < n; i++) {
      if (i === skip) continue;
      const a = Math.PI * (0.22 + (i / (n - 1)) * 0.56);
      const s = stool(); s.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius); s.lookAt(0, 0, 0); s.rotateY(Math.PI); this.group.add(s);
    }
  }
  addStoolsLine(_xs: number[], _z: number, _facing: 1 | -1) { return; }
  private _unusedStoolLine(xs: number[], z: number, facing: 1 | -1) {
    for (const x of xs) { const s = stool(); s.position.set(x, 0, z); s.rotation.y = facing > 0 ? 0 : Math.PI; this.group.add(s); }
  }
  /** Create invisible hit areas for spots (rotated with the felt). */
  buildSpots(y = this.top) {
    for (const s of this.spots) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial({ visible: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(s.x, y + 0.003 + (s.label || s.fill ? 0 : 0.002) + (s.w * s.h < 0.0005 ? 0.001 : 0), s.z); m.userData.spot = s; this.group.add(m); this.spotMeshes.push(m);
    }
  }
  spotById(id: string) { return this.spots.find((s) => s.id === id); }

  // ---------- lifecycle ----------
  update(dt: number, t: number) {
    this.dealer?.idle(t);
    for (const u of this.updaters) u(dt, t);
    if (this.active) this.renderLabels();
  }
  open(root: HTMLElement, onLeave: () => void) {
    this.active = true; this.onLeave = onLeave;
    this.coach.setEnabled(this.bank.coachOn(this.id));
    this.ui = el('div', 'game-ui', root);
    this.ui.innerHTML = `
      <div class="game-top"><span class="game-name">${this.name}</span>
        <label class="toggle"><input type="checkbox" class="g-coach" ${this.bank.coachOn(this.id) ? 'checked' : ''}> Coach</label>
        <button class="btn small g-rules">Rules & Payouts</button><button class="btn small g-tut">Tutorial</button><button class="btn small g-leave">Leave</button></div>
      <div class="bet-bar">
        <div class="chip-rack">${this.chips.map((v) => `<button class="chip-btn c${v} ${v === this.chipValue ? 'sel' : ''}" data-v="${v}">${v >= 1000 ? v / 1000 + 'K' : v}</button>`).join('')}</div>
        <div class="bet-amt">Bet: <b class="g-bet">$0</b></div>
        <div class="g-extra row"></div>
        <div class="row g-btns"></div>
      </div>
      <div class="g-status"></div>`;
    this.labelsEl = el('div', 'hand-labels', this.ctx.labelHost ?? root);
    if (!this.useChips) { (this.ui.querySelector('.chip-rack') as HTMLElement).classList.add('hidden'); (this.ui.querySelector('.bet-amt') as HTMLElement).classList.add('hidden'); }
    const q = (s: string) => this.ui.querySelector(s) as HTMLElement;
    q('.g-coach').addEventListener('change', (e) => { const on = (e.target as HTMLInputElement).checked; this.bank.setCoach(this.id, on); this.coach.setEnabled(on); this.refreshCoach(); });
    q('.g-rules').addEventListener('click', () => modal(`${this.name}: Rules & Payouts`, this.rulesHtml));
    q('.g-tut').addEventListener('click', () => this.startTutorial());
    q('.g-leave').addEventListener('click', () => this.leave());
    this.ui.querySelectorAll<HTMLButtonElement>('.chip-btn').forEach((b) => b.addEventListener('click', () => {
      this.chipValue = Number(b.dataset.v); audio.chip(1);
      this.ui.querySelectorAll('.chip-btn').forEach((x) => x.classList.toggle('sel', x === b));
      this.coach.event('chip');
    }));
    this.onOpen();
    if (!this.bank.tutorialDone(this.id) && this.bank.coachOn(this.id)) setTimeout(() => this.startTutorial(), 500);
    else this.refreshCoach();
  }
  protected leave() {
    if (this.busy || (!this.bettingOpen && this.hasLiveBets())) return toast('Finish the current round first.');
    this.refundUncommitted();
    this.close(); this.onLeave?.();
  }
  protected hasLiveBets() { return Object.keys(this.bets).length > 0; }
  close() { this.active = false; this.ui?.remove(); this.labelsEl?.remove(); this.coach.clearHint(); this.coach.explain(null); }
  protected startTutorial() {
    if (this.busy) return toast('Wait for this round to finish.');
    this.coach.setEnabled(true); this.bank.setCoach(this.id, true);
    (this.ui.querySelector('.g-coach') as HTMLInputElement).checked = true;
    this.coach.startTutorial(this.tutorial, () => { this.bank.setTutorialDone(this.id); this.refreshCoach(); });
  }
  /** Override: show the coach's current advice. */
  protected refreshCoach() {}
  protected setStatus(html: string) { const s = this.ui?.querySelector('.g-status') as HTMLElement; if (s) { s.innerHTML = html; s.classList.toggle('hidden', !html); } }
  protected setButtons(btns: Btn[]) {
    const host = this.ui.querySelector('.g-btns')!;
    host.innerHTML = '';
    for (const b of btns) {
      const e = el('button', `btn ${b.gold ? 'gold' : ''} g-b-${b.id}`, host as HTMLElement); e.textContent = b.label; e.disabled = !!b.disabled;
      e.addEventListener('click', () => { if (!this.busy) b.onClick(); });
    }
  }
  protected extra(): HTMLElement { return this.ui.querySelector('.g-extra') as HTMLElement; }
  protected showChips(on: boolean) { this.ui.querySelector('.chip-rack')!.classList.toggle('disabled', !on); }
  protected updateBetLabel() { const t = this.totalBet(); (this.ui.querySelector('.g-bet') as HTMLElement).textContent = fmt(t); }
  totalBet() { return Object.values(this.bets).reduce((a, b) => a + b, 0); }

  // ---------- pointer ----------
  hover(ray: THREE.Raycaster) {
    const hit = ray.intersectObjects(this.spotMeshes)[0];
    const s = hit?.object.userData.spot as Spot | undefined;
    this.coach.explain(s ? s.explain + (this.bets[s.id] ? `<br><i>Your bet here: ${fmt(this.bets[s.id])}</i>` : '') : null);
  }
  async click(ray: THREE.Raycaster, right = false) {
    const hit = ray.intersectObjects(this.spotMeshes)[0];
    if (!hit) return;
    const s = hit.object.userData.spot as Spot;
    if (!this.bettingOpen || this.busy) return toast('Bets are closed right now.');
    if (right) return this.removeChip(s.id);
    await this.placeChip(s.id, this.chipValue);
  }
  async placeChip(id: string, amount: number) {
    const err = this.canBet(id); if (err) return toast(err);
    const s = this.spotById(id);
    if (this.totalBet() + amount > this.bank.cash) return toast('Not enough money in your bankroll. Visit the Cashier.');
    if ((this.bets[id] ?? 0) + amount > this.limits.max) return toast(`Table maximum is ${fmt(this.limits.max)} per spot.`);
    if (s?.warn && !this.bets[id]) { const ok = await this.coach.warn(`About the ${s.name ?? id} bet`, s.warn); if (!ok) return; }
    this.bets[id] = (this.bets[id] ?? 0) + amount;
    this.renderStack(id); audio.chip(1); this.updateBetLabel(); this.onBetChanged();
    this.coach.event('bet');
  }
  removeChip(id: string) {
    if (!this.bets[id]) return;
    this.bets[id] = Math.max(0, this.bets[id] - this.chipValue);
    if (!this.bets[id]) delete this.bets[id];
    this.renderStack(id); audio.chip(1); this.updateBetLabel(); this.onBetChanged();
  }
  clearBets() { for (const id of Object.keys(this.bets)) { delete this.bets[id]; this.renderStack(id); } this.updateBetLabel(); this.onBetChanged(); }
  rebet() {
    this.clearBets();
    const total = Object.values(this.lastBets).reduce((a, b) => a + b, 0);
    if (total > this.bank.cash) return toast('Not enough money to repeat the last bet.');
    for (const [id, v] of Object.entries(this.lastBets)) { this.bets[id] = v; this.renderStack(id); }
    audio.chip(3); this.updateBetLabel(); this.onBetChanged(); this.coach.event('bet');
  }
  protected stackPos(id: string): THREE.Vector3 { const s = this.spotById(id)!; return new THREE.Vector3(s.x, this.top, s.z); }
  protected renderStack(id: string) {
    if (this.stacks[id]) { this.group.remove(this.stacks[id]); delete this.stacks[id]; }
    const v = this.bets[id]; if (!v) return;
    const st = makeStack(v); st.position.copy(this.stackPos(id)); this.group.add(st); this.stacks[id] = st;
  }
  /** Take the current bets from the bankroll. */
  protected commit(): boolean {
    const t = this.totalBet();
    if (t <= 0) { toast('Place a bet first: pick a chip, then click a betting spot.'); return false; }
    if (!this.bank.bet(this.id, t)) { toast('Not enough money.'); return false; }
    this.lastBets = { ...this.bets }; this.committed = true; return true;
  }
  committed = false;
  protected refundUncommitted() { if (!this.committed) this.clearBets(); }
  /** Add a bet during play (raise/double/play) and take it from the bankroll. */
  protected addBet(id: string, amount: number): boolean {
    if (!this.bank.bet(this.id, amount, id)) { toast('Not enough money.'); return false; }
    this.bets[id] = (this.bets[id] ?? 0) + amount; this.renderStack(id); audio.chip(3); this.updateBetLabel(); return true;
  }

  /** Resolve bets: map id -> total returned (stake + win). Animates & pays. Returns net. */
  protected async settle(returned: Record<string, number>, keep: string[] = [], bankless = false): Promise<number> {
    const stake = this.totalBet();
    let paid = 0;
    const winners: string[] = [], losers: string[] = [];
    for (const id of Object.keys(this.bets)) {
      const r = returned[id] ?? 0; paid += r;
      if (r > this.bets[id]) winners.push(id); else if (r === 0) losers.push(id);
    }
    // sweep losers
    if (losers.length) {
      this.dealer?.pose('right', 0.8); audio.chip(3);
      const items = losers.map((id) => ({ st: this.stacks[id], from: this.stacks[id]?.position.clone() })).filter((x) => x.st);
      await tween(450, (k) => items.forEach(({ st, from }) => st.position.lerpVectors(from!, this.trayPos, k)));
      items.forEach(({ st }) => this.group.remove(st));
      losers.forEach((id) => delete this.stacks[id]);
      this.dealer?.pose('right', 0);
    }
    // pay winners
    for (const id of winners) {
      const win = returned[id] - this.bets[id];
      const pay = makeStack(Math.round(win)); const from = this.trayPos.clone(); const to = this.stackPos(id).add(new THREE.Vector3(0.045, 0, 0.01));
      this.group.add(pay); this.dealer?.pose('left', 0.8); audio.chip(4);
      await tween(380, (k) => { pay.position.lerpVectors(from, to, k); pay.position.y += Math.sin(k * Math.PI) * 0.06; });
      this.dealer?.pose('left', 0);
      (this.stacks[id] ??= new THREE.Group()).userData.pay = pay;
    }
    if (paid > 0 && !bankless) this.bank.pay(this.id, paid, paid > stake ? 'win' : 'push');
    const net = paid - stake;
    if (net > 0) audio.win();
    await wait(winners.length ? 900 : 300);
    // clear table (keep standing bets)
    for (const id of Object.keys(this.bets)) {
      if (keep.includes(id) && returned[id] !== 0) continue;
      const st = this.stacks[id]; if (st) { this.group.remove(st); if (st.userData.pay) this.group.remove(st.userData.pay); }
      delete this.stacks[id]; delete this.bets[id];
    }
    this.committed = false;
    this.updateBetLabel();
    return net;
  }
  protected netToast(net: number, note = '') {
    toast(`${note ? note + ' · ' : ''}${net > 0 ? `<span class="pos">You win ${fmt(net)}</span>` : net < 0 ? `<span class="neg">You lose ${fmt(-net)}</span>` : 'Push: your bet is returned'}`, 3500);
  }

  // ---------- cards ----------
  async deal(card: Card | null, pos: THREE.Vector3, rotY = 0, faceUp = true, from = this.shoePos): Promise<THREE.Mesh> {
    const mesh = makeCard(faceUp ? card : null);
    mesh.userData.hidden = faceUp ? null : card;
    const start = from.clone().add(new THREE.Vector3(-0.03, 0.08, 0.05));
    mesh.position.copy(start); mesh.rotation.set(0, -0.5, Math.PI);
    this.group.add(mesh); this.cards.push(mesh);
    const target = pos.clone(); target.y = this.top + CARD_T / 2 + (pos.y > this.top ? pos.y - this.top : 0);
    this.dealer?.pose(pos.x > 0 ? 'left' : 'right', 0.9, pos.x * 0.3); audio.card();
    await tween(360, (k) => {
      mesh.position.lerpVectors(start, target, k); mesh.position.y += Math.sin(k * Math.PI) * 0.05;
      mesh.rotation.y = -0.5 + (rotY + 0.5) * k; mesh.rotation.z = faceUp ? Math.PI * (1 - k) : Math.PI;
    });
    this.dealer?.pose('right', 0.1); this.dealer?.pose('left', 0.1);
    await wait(60);
    return mesh;
  }
  async flip(mesh: THREE.Mesh, card?: Card) {
    const c = card ?? mesh.userData.hidden; if (!c) return;
    revealCard(mesh, c); mesh.userData.hidden = null; audio.flip();
    const y0 = mesh.position.y;
    await tween(380, (k) => { mesh.rotation.z = Math.PI * (1 - k); mesh.position.y = y0 + Math.sin(k * Math.PI) * 0.04; });
  }
  async moveCard(mesh: THREE.Mesh, to: THREE.Vector3, ms = 300) { const from = mesh.position.clone(); const t = to.clone(); t.y = mesh.position.y; await tween(ms, (k) => mesh.position.lerpVectors(from, t, k)); }
  async clearCards() {
    if (!this.cards.length) return;
    const all = this.cards.splice(0);
    const froms = all.map((m) => m.position.clone()), rz = all.map((m) => m.rotation.z);
    this.dealer?.pose('left', 0.7, 0.3);
    await tween(420, (k) => all.forEach((m, i) => { m.position.lerpVectors(froms[i], this.discardPos.clone().add(new THREE.Vector3(0, 0.06, 0)), k); m.rotation.z = rz[i] + (Math.PI - rz[i]) * k; }));
    this.dealer?.pose('left', 0);
    all.forEach((m) => this.group.remove(m));
    this.labels.clear();
  }

  // ---------- floating labels ----------
  setLabel(key: string, pos: THREE.Vector3 | null, text = '', cls = '') { if (!pos) this.labels.delete(key); else this.labels.set(key, { pos, text, cls }); }
  private renderLabels() {
    if (!this.labelsEl) return;
    const cam = this.ctx.camera;
    let html = '';
    for (const it of this.labels.values()) {
      const v = this.group.localToWorld(it.pos.clone()).project(cam);
      const host = this.ctx.labelHost; const W = host ? host.clientWidth : innerWidth, H = host ? host.clientHeight : innerHeight;
      html += `<div class="hand-total ${it.cls}" style="left:${(v.x * 0.5 + 0.5) * W}px;top:${(-v.y * 0.5 + 0.5) * H}px">${it.text}</div>`;
    }
    this.labelsEl.innerHTML = html;
  }
}

/** Standard short tutorial for bet-and-play games. */
export function basicTutorial(intro: string, bet: string, play: string, outro: string, dealBtn = 'deal'): TutorialStep[] {
  return [
    { text: intro },
    { text: 'Choose a chip value from the rack at the bottom (the selected chip is highlighted), then <b>click a betting spot on the felt</b> to place it. Right-click (or long-press on a phone) a spot to remove a chip. Hover over any spot to learn what it is.', highlight: '.chip-rack' },
    { text: bet, waitFor: 'bet' },
    { text: play, highlight: `.g-b-${dealBtn}`, waitFor: 'roundEnd' },
    { text: outro },
  ];
}
