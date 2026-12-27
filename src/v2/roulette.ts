import * as THREE from 'three';
import { GameView, GuideStep } from './gameview';
import { Stage } from './stage';
import { Page } from './ui';
import { Bankroll } from '../bank/bankroll';
import { rouletteTable, rouletteWheel, RL, rlRow, rlCol } from './tables';
import { allBets, BetDef, EU_WHEEL, US_WHEEL, REDS, colorOf, numName, houseEdge, settle, Variant } from '../games/roulette/rules';
import { chipStack, CHIP_T } from './chips';
import { tween, wait } from '../core/tween';
import { audio } from '../core/audio';
import { fmt, modal } from '../ui/hud';

interface Spot { id: string; x: number; z: number; w: number; h: number; def: BetDef }
const WHEEL_AT = new THREE.Vector3(-1.0, 0.092, 0);
const TRAY = new THREE.Vector3(-0.3, 0, -0.5);

export class RouletteView extends GameView {
  id: string; order: number[]; slots: number;
  defs: BetDef[]; spots: Spot[] = []; hits: THREE.Mesh[] = [];
  bets: Record<string, number> = {}; lastBets: Record<string, number> = {}; busy = false;
  wheel: ReturnType<typeof rouletteWheel>; dolly?: THREE.Mesh; ballRel: number | null = null; spinning = false;
  constructor(stage: Stage, page: Page, bank: Bankroll, private variant: Variant = 'eu') {
    super(stage, page, bank);
    this.id = variant === 'eu' ? 'roulette-eu' : 'roulette-us';
    this.order = variant === 'eu' ? EU_WHEEL : US_WHEEL; this.slots = this.order.length;
    this.defs = allBets(variant);
    this.buildSpots();
    stage.root.add(rouletteTable((g, px, s) => this.drawLayout(g, px, s)));
    this.wheel = rouletteWheel(this.order, (n) => (colorOf(n) === 'red' ? '#a3121c' : colorOf(n) === 'black' ? '#141414' : '#0d6b34'), numName);
    this.wheel.group.position.copy(WHEEL_AT); stage.root.add(this.wheel.group);
    for (const sp of this.spots) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sp.w, sp.h), new THREE.MeshBasicMaterial({ visible: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(sp.x, 0.002 + (sp.w * sp.h < 0.004 ? 0.002 : 0), sp.z); m.userData.spot = sp; stage.root.add(m); this.hits.push(m);
    }
    stage.frame(new THREE.Vector3(-0.1, 0, 0.1), 0.95, 2.4);
    stage.onUpdate((dt) => { if (!this.spinning) { this.wheel.rotor.rotation.y += dt * 0.25; if (this.ballRel !== null) this.placeBall(); } });
    page.sub.textContent = variant === 'eu' ? 'Single zero · House edge 2.7% on every bet · $1–$100,000 per spot' : 'Double zero · House edge 5.26% (top line 7.89%) · $1–$100,000 per spot';
    page.top.querySelector('.name')!.textContent = 'Croupier';
    page.bottom.querySelector('.name')!.textContent = bank.me.username;
    const upd = () => (page.bottom.querySelector('.right')!.textContent = fmt(bank.cash)); bank.onChange(upd); upd();
    page.game.querySelector('h3')!.insertAdjacentHTML('beforeend', ' <button class="btn2" style="float:right;font-size:13px;padding:4px 10px" data-rules>Rules</button>');
    page.game.querySelector('[data-rules]')!.addEventListener('click', () => modal('Roulette: Rules & Payouts', `<p>Predict where the ball will land on the 37-pocket wheel (1–36 plus 0).</p><table class="pay"><tr><td>Straight up (1 number)</td><td>35:1</td></tr><tr><td>Split (2)</td><td>17:1</td></tr><tr><td>Street (3)</td><td>11:1</td></tr><tr><td>Corner (4)</td><td>8:1</td></tr><tr><td>Six line (6)</td><td>5:1</td></tr><tr><td>Dozen / Column</td><td>2:1</td></tr><tr><td>Red/Black · Odd/Even · 1-18/19-36</td><td>1:1</td></tr></table><p>Click the center of a number for a straight bet, the line between two numbers for a split, a corner where four numbers meet for a corner bet, and the near edge of a column for a street.</p>`));
    this.init([1, 5, 25, 100, 1000, 25000]);
    this.chip = 5;
    this.ready();
  }
  guideSteps(): GuideStep[] {
    return [
      { text: '<b>Roulette</b>: the ball lands in one of 37 pockets. You win if you bet on that number, or on a group of numbers that includes it.' },
      { text: '<b>Outside bets</b> (Red/Black, Odd/Even, 1-18/19-36) win almost half the time and pay 1:1. Pick a chip and click <b>RED</b> on the felt.', waitFor: 'bet' },
      { text: '<b>Inside bets</b> pay more: a single number pays 35:1. Hover over any spot to see what it covers. Press <b>Spin</b> when you\'re ready.', waitFor: 'roundEnd' },
      { text: 'Every bet on this wheel has the same 2.7% house edge, so choose whatever is fun. Bigger payouts just mean you win less often.' },
    ];
  }
  private buildSpots() {
    const get = (id: string) => this.defs.find((d) => d.id === id)!;
    const add = (id: string, x: number, z: number, w: number, h: number) => this.spots.push({ id, x, z, w, h, def: get(id) });
    const { cw, ch, x0 } = RL;
    for (let n = 1; n <= 36; n++) {
      const c = Math.floor((n - 1) / 3), r = (n - 1) % 3;
      add(`s${n}`, rlCol(c), rlRow(r), cw * 0.7, ch * 0.7);
      if (r < 2) add(`sp${n}-${n + 1}`, rlCol(c), rlRow(r) - ch / 2, cw * 0.6, ch * 0.3);
      if (c < 11) add(`sp${n}-${n + 3}`, rlCol(c) + cw / 2, rlRow(r), cw * 0.3, ch * 0.6);
      if (c < 11 && r < 2) add(`c${n}`, rlCol(c) + cw / 2, rlRow(r) - ch / 2, cw * 0.3, ch * 0.3);
      if (r === 0) { add(`st${n}`, rlCol(c), rlRow(0) + ch / 2, cw * 0.6, ch * 0.3); if (c < 11) add(`six${n}`, rlCol(c) + cw / 2, rlRow(0) + ch / 2, cw * 0.3, ch * 0.3); }
    }
    if (this.variant === 'eu') add('s0', x0 - cw, rlRow(1), cw * 0.9, ch * 2.8);
    else { add('s0', x0 - cw, rlRow(0) - ch / 4, cw * 0.9, ch * 1.3); add('s37', x0 - cw, rlRow(2) + ch / 4, cw * 0.9, ch * 1.3); add('basket', x0 - cw / 2, rlRow(0) + ch / 2, cw * 0.3, ch * 0.3); }
    for (let c = 0; c < 3; c++) add(`col${3 - c}`, rlCol(12), rlRow(2 - c), cw * 0.9, ch * 0.9);
    for (let d = 0; d < 3; d++) add(`d${d + 1}`, rlCol(d * 4 + 1.5), rlRow(0) + ch * 1.05, cw * 3.9, ch * 0.75);
    ['low', 'even', 'red', 'black', 'odd', 'high'].forEach((id, i) => add(id, rlCol(i * 2 + 0.5), rlRow(0) + ch * 1.9, cw * 1.9, ch * 0.7));
  }
  private drawLayout(g: CanvasRenderingContext2D, px: (x: number, z: number) => [number, number], s: number) {
    const { cw, ch, x0 } = RL, INK = '#ecd394';
    const rect = (x: number, z: number, w: number, h: number, fill?: string) => { const [a, b] = px(x - w / 2, z - h / 2); g.beginPath(); g.rect(a, b, w * s, h * s); if (fill) { g.fillStyle = fill; g.fill(); } g.lineWidth = 7; g.strokeStyle = INK; g.stroke(); };
    const text = (t: string, x: number, z: number, size: number, color = INK, rot = 0, font = 'Cinzel') => { const [a, b] = px(x, z); g.save(); g.translate(a, b); g.rotate(rot); g.fillStyle = color; g.font = `700 ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0); g.restore(); };
    for (let n = 1; n <= 36; n++) {
      const c = Math.floor((n - 1) / 3), r = (n - 1) % 3;
      rect(rlCol(c), rlRow(r), cw, ch);
      const [a, b] = px(rlCol(c), rlRow(r)); g.beginPath(); g.ellipse(a, b, cw * s * 0.34, ch * s * 0.3, 0, 0, Math.PI * 2); g.fillStyle = REDS.has(n) ? '#a3121c' : '#121212'; g.fill();
      text(String(n), rlCol(c), rlRow(r) + 0.003, 100, '#fbf3df', -Math.PI / 2, '"EB Garamond"');
    }
    // zero
    const [za, zb] = px(x0 - cw * 1.5, rlRow(2) - ch / 2), [zc, zd] = px(x0 - cw / 2, rlRow(0) + ch / 2);
    g.beginPath(); g.moveTo(zc, zb); g.lineTo(za + 60, zb); g.lineTo(za, (zb + zd) / 2); g.lineTo(za + 60, zd); g.lineTo(zc, zd); g.closePath(); g.fillStyle = '#0d6b34'; g.fill(); g.lineWidth = 7; g.strokeStyle = INK; g.stroke();
    if (this.variant === 'eu') text('0', x0 - cw, rlRow(1), 130, '#fbf3df', -Math.PI / 2, '"EB Garamond"');
    else { const [ma, mb] = px(x0 - cw * 1.5, rlRow(1)), [mc] = px(x0 - cw / 2, 0); g.beginPath(); g.moveTo(ma + 40, mb); g.lineTo(mc, mb); g.strokeStyle = INK; g.lineWidth = 7; g.stroke(); text('0', x0 - cw, rlRow(0) - ch / 4, 110, '#fbf3df', -Math.PI / 2, '"EB Garamond"'); text('00', x0 - cw, rlRow(2) + ch / 4, 100, '#fbf3df', -Math.PI / 2, '"EB Garamond"'); }
    for (let c = 0; c < 3; c++) { rect(rlCol(12), rlRow(2 - c), cw, ch); text('2 to 1', rlCol(12), rlRow(2 - c), 50, INK, -Math.PI / 2); }
    ['1st 12', '2nd 12', '3rd 12'].forEach((t, d) => { rect(rlCol(d * 4 + 1.5), rlRow(0) + ch * 1.05, cw * 4, ch * 0.8); text(t, rlCol(d * 4 + 1.5), rlRow(0) + ch * 1.05, 80); });
    ['1 to 18', 'EVEN', '', '', 'ODD', '19 to 36'].forEach((t, i) => {
      const x = rlCol(i * 2 + 0.5), z = rlRow(0) + ch * 1.9; rect(x, z, cw * 2, ch * 0.8);
      if (i === 2 || i === 3) { const [a, b] = px(x, z); g.beginPath(); g.moveTo(a - 110, b); g.lineTo(a, b - 50); g.lineTo(a + 110, b); g.lineTo(a, b + 50); g.closePath(); g.fillStyle = i === 2 ? '#a3121c' : '#121212'; g.fill(); g.strokeStyle = INK; g.lineWidth = 5; g.stroke(); }
      else text(t, x, z, 70);
    });
    text("HOUSE OF GOLD CASINO", 0.55, -0.42, 70);
    text(this.variant === 'eu' ? 'European Roulette · Single Zero' : 'American Roulette · Double Zero', 0.55, -0.34, 46, INK, 0, '"EB Garamond"');
  }
  private spotAt(e: PointerEvent) { const h = this.stage.pick(e, this.hits); return h ? (h.object.userData.spot as Spot) : null; }
  protected explainAt(e: PointerEvent) {
    const sp = this.spotAt(e); if (!sp) return null;
    const d = sp.def;
    return `<b>${d.name}</b><br>Covers ${d.nums.length} number${d.nums.length > 1 ? 's' : ''} · pays <b>${d.pays} to 1</b><br>Wins ${(100 * d.nums.length / this.slots).toFixed(1)}% of spins · edge ${(houseEdge(this.variant, d) * 100).toFixed(2)}%${this.bets[sp.id] ? `<br><i>Your bet: ${fmt(this.bets[sp.id])}</i>` : ''}`;
  }
  protected async onClick(e: PointerEvent, right: boolean) {
    const sp = this.spotAt(e); if (!sp || this.busy) return;
    if (sp.id === 'basket' && !right && !this.bets.basket && !(await this.warn('The top line is the worst bet here', 'The 5-number bet (0, 00, 1, 2, 3) has a 7.89% house edge. Every other bet on this wheel has 5.26%.'))) return;
    const cur = this.bets[sp.id] ?? 0;
    const next = right ? Math.max(0, cur - this.chip) : cur + this.chip;
    if (!right && this.total() + this.chip > this.bank.cash) return this.toast('Not enough money in your bankroll.');
    if (next > 100_000) return this.toast('Table maximum is $100,000 per spot.');
    if (next) this.bets[sp.id] = next; else delete this.bets[sp.id];
    this.showStack(sp.id, next, new THREE.Vector3(sp.x, 0, sp.z));
    audio.chip(1); if (!right) this.event('bet');
    this.ready();
  }
  private total() { return Object.values(this.bets).reduce((a, b) => a + b, 0); }
  private ready() {
    this.page.betAmt.textContent = fmt(this.total());
    this.betButtons([
      { id: 'clear', label: 'Clear', disabled: this.busy || !this.total(), onClick: () => { for (const id of Object.keys(this.bets)) this.showStack(id, 0, new THREE.Vector3()); this.bets = {}; this.ready(); } },
      { id: 'rebet', label: 'Rebet', disabled: this.busy || !Object.keys(this.lastBets).length, onClick: () => { const t = Object.values(this.lastBets).reduce((a, b) => a + b, 0); if (t > this.bank.cash) return this.toast('Not enough money.'); for (const id of Object.keys(this.bets)) this.showStack(id, 0, new THREE.Vector3()); this.bets = { ...this.lastBets }; for (const [id, v] of Object.entries(this.bets)) { const sp = this.spots.find((s) => s.id === id)!; this.showStack(id, v, new THREE.Vector3(sp.x, 0, sp.z)); } audio.chip(3); this.ready(); this.event('bet'); } },
    ]);
    this.actions([{ id: 'spin', label: 'Spin', gold: true, disabled: this.busy || !this.total(), onClick: () => void this.spin() }]);
    if (!this.busy) this.hint('Place your bets', `Hover over the felt to see what each spot covers and pays. ${Object.keys(this.bets).length ? `You have ${Object.keys(this.bets).length} bet${Object.keys(this.bets).length > 1 ? 's' : ''} totaling ${fmt(this.total())}.` : ''}`);
  }
  private async spin() {
    const t = this.total(); if (!t) return;
    if (!this.bank.bet(this.id, t)) return this.toast('Not enough money.');
    this.busy = true; this.lastBets = { ...this.bets }; this.ready(); this.hint('No more bets!', 'The ball is in motion.');
    if (this.dolly) { this.stage.root.remove(this.dolly); this.dolly = undefined; }
    const result = this.order[Math.floor(Math.random() * this.order.length)];
    await this.animateSpin(result);
    const sp = this.spots.find((s) => s.id === `s${result}`)!;
    this.dolly = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.07, 32), new THREE.MeshPhysicalMaterial({ color: '#f4f4f4', roughness: 0.05, transmission: 0.7, thickness: 0.02, clearcoat: 1 }));
    this.dolly.position.set(sp.x, 0.035, sp.z); this.dolly.castShadow = true; this.stage.root.add(this.dolly);
    this.toast(`<span style="font-family:Cinzel;font-size:26px">${numName(result)} ${colorOf(result).toUpperCase()}</span>`, 2200);
    await wait(700);
    let paid = 0;
    for (const [id, stake] of Object.entries(this.bets)) {
      const s = this.spots.find((x) => x.id === id)!; const at = new THREE.Vector3(s.x, 0, s.z);
      const r = settle(s.def, stake, result); paid += r;
      if (r > stake) await this.payStack(id, r - stake, at, TRAY); else await this.sweepStack(id, TRAY);
    }
    if (paid > 0) { this.bank.pay(this.id, paid, 'win'); audio.win(); }
    const net = paid - t;
    this.pushHistory(`<span style="background:${colorOf(result) === 'red' ? '#a3121c' : colorOf(result) === 'black' ? '#141414' : '#0d6b34'};color:#fff">${numName(result)}</span>`);
    this.toast(net > 0 ? `<span style="color:#8ef0c0">You win ${fmt(net)}</span>` : net < 0 ? `<span style="color:#ffb3b3">You lose ${fmt(-net)}</span>` : 'Push', 2600);
    await wait(1500);
    for (const k of [...this.stacks.keys()]) { this.stage.root.remove(this.stacks.get(k)!); this.setLabel(`chip:${k}`, null); } this.stacks.clear();
    this.bets = {}; this.busy = false; this.event('roundEnd'); this.ready();
  }
  private pocketAngle(num: number) { return ((this.order.indexOf(num) + 0.5) / this.order.length) * Math.PI * 2; }
  private placeBall() { const a = (this.ballRel ?? 0) - this.wheel.rotor.rotation.y; this.wheel.ball.position.set(Math.sin(a) * this.wheel.pocketR, -0.012, -Math.cos(a) * this.wheel.pocketR); }
  private async animateSpin(result: number) {
    this.spinning = true; this.ballRel = null;
    const T = 7800, rotor = this.wheel.rotor, r0 = rotor.rotation.y, wr = 2.0;
    const rotorAt = (k: number) => r0 + wr * (T / 1000) * (k - (k * k) / 2);
    const target = this.pocketAngle(result) - rotorAt(1);
    const b0 = Math.random() * Math.PI * 2, wb = 10.5;
    const free = (k: number) => b0 + wb * (T / 1000) * (k - (k * k) / 2) * 0.9;
    let corr = target - free(1); corr -= Math.round(corr / (Math.PI * 2)) * Math.PI * 2;
    let lastTick = 0; audio.flip();
    await tween(T, (k) => {
      rotor.rotation.y = rotorAt(k);
      const gk = k < 0.55 ? 0 : (k - 0.55) / 0.45, a = free(k) + corr * gk * gk * (3 - 2 * gk);
      const rad = k < 0.55 ? this.wheel.trackR : k < 0.82 ? this.wheel.trackR - ((k - 0.55) / 0.27) * (this.wheel.trackR - this.wheel.pocketR) + Math.abs(Math.sin(k * 70)) * 0.02 * (1 - gk) : this.wheel.pocketR;
      const y = k < 0.55 ? 0.032 : k < 0.82 ? 0.032 - ((k - 0.55) / 0.27) * 0.044 + Math.abs(Math.sin(k * 70)) * 0.012 * (1 - gk) : -0.012;
      this.wheel.ball.position.set(Math.sin(a) * rad, y, -Math.cos(a) * rad);
      if (k > 0.55 && k < 0.86 && k - lastTick > 0.025) { lastTick = k; audio.chip(1); }
    }, (t) => t);
    this.ballRel = this.pocketAngle(result); this.spinning = false;
  }
}
void chipStack; void CHIP_T;
