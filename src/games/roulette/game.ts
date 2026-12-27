import * as THREE from 'three';
import { Shell, Ctx, Spot } from '../shell';
import { buildOval } from '../common/oval';
import { allBets, BetDef, Variant, EU_WHEEL, US_WHEEL, REDS, numName, colorOf, houseEdge, settle } from './rules';
import { rouletteWheel } from '../../v2/tables';
import { tween, wait } from '../../core/tween';
import { audio } from '../../core/audio';
import { toast, fmt } from '../../ui/hud';

const CW = 0.105, CH = 0.12, X0 = -0.33;
const zRow = (r: number) => 0.12 - r * CH;
const xCol = (c: number) => X0 + c * CW;

export class Roulette extends Shell {
  id: string; name: string;
  defs: BetDef[]; history: number[] = [];
  wheel = new THREE.Group(); rotor = new THREE.Group(); ball!: THREE.Mesh; dolly?: THREE.Mesh;
  order: number[];
  rulesHtml: string;
  tutorial = [
    { text: '<b>Roulette</b>: the ball lands in one of the numbered pockets. You win if you bet on that number, or on a group of numbers that includes it.' },
    { text: '<b>Inside bets</b> (on the numbers): bet a single number (pays 35:1), or click the line between numbers for a split (17:1), the corner where four numbers meet (8:1), and so on.' },
    { text: '<b>Outside bets</b> (around the edge): Red/Black, Odd/Even, 1-18/19-36 pay 1:1. Dozens and columns pay 2:1. They win more often but pay less.' },
    { text: 'Pick a chip, then click <b>RED</b> on the felt to place a bet.', waitFor: 'bet' },
    { text: 'Now press <b>Spin</b> and watch the ball!', highlight: '.g-b-spin', waitFor: 'roundEnd' },
    { text: 'Every roulette bet has the same house edge (except the 5-number top line on the American wheel), so pick whatever is fun! Hover over any spot to see its payout.' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0, private variant: Variant = 'eu') {
    super(ctx, at, rotY);
    this.id = variant === 'eu' ? 'roulette-eu' : 'roulette-us';
    this.name = variant === 'eu' ? 'European Roulette' : 'American Roulette';
    this.limits = { min: 100, max: 100_000 };
    this.order = variant === 'eu' ? EU_WHEEL : US_WHEEL;
    this.defs = allBets(variant);
    const edge = variant === 'eu' ? '2.70%' : '5.26%';
    this.rulesHtml = `<h4>Goal</h4><p>Predict where the ball will land. ${variant === 'eu' ? 'The European wheel has 37 pockets: 1–36 and a single 0.' : 'The American wheel has 38 pockets: 1–36, 0 and 00.'}</p>
      <h4>Payouts</h4><table class="pay"><tr><td>Straight up (1 number)</td><td>35 to 1</td></tr><tr><td>Split (2)</td><td>17 to 1</td></tr><tr><td>Street (3)</td><td>11 to 1</td></tr><tr><td>Corner (4)</td><td>8 to 1</td></tr>${variant === 'us' ? '<tr><td>Top line 0-00-1-2-3 (5)</td><td>6 to 1</td></tr>' : ''}<tr><td>Six line (6)</td><td>5 to 1</td></tr><tr><td>Dozen / Column (12)</td><td>2 to 1</td></tr><tr><td>Red/Black, Odd/Even, 1-18/19-36</td><td>1 to 1</td></tr></table>
      <h4>Placing inside bets</h4><p>Click the center of a number for a straight bet, the line between two numbers for a split, the spot where four numbers meet for a corner, the near edge of a column for a street, and where two streets meet on that edge for a six line.</p>
      <h4>House edge</h4><p><b>${edge}</b> on every bet${variant === 'us' ? ', except the top line (7.89%)' : ''}. ${variant === 'us' ? 'The European wheel nearby has about half the house edge. Play there when you can!' : 'European roulette has half the house edge of American roulette.'} No betting system can change the edge.</p>`;
    this.spots = this.makeSpots();
    buildOval(this, {
      L: 3.0, W: 1.3, color: '#0d5a34', sign: variant === 'eu' ? 'EUROPEAN ROULETTE' : 'AMERICAN ROULETTE', signSub: variant === 'eu' ? 'Single zero · $100 – $100,000' : 'Double zero · $100 – $100,000', stools: [-0.1, 0.5, 1.1],
      draw: (c, px, sc) => {
        c.strokeStyle = '#eadcae'; c.lineWidth = 4;
        const [a, b] = px(X0 - CW * 1.5, zRow(2) - CH / 2), [d, e] = px(xCol(12) + CW / 2, zRow(0) + CH / 2);
        c.strokeRect(a, b, d - a, e - b);
        void sc;
      },
    });
    this.buildWheel();
  }
  private makeSpots(): Spot[] {
    const S: Spot[] = [];
    const get = (id: string) => this.defs.find((d) => d.id === id)!;
    const ex = (d: BetDef) => `<b>${d.name}</b><br>Covers ${d.nums.length} number${d.nums.length > 1 ? 's' : ''} · pays <b>${d.pays} to 1</b><br>Chance to win: ${(100 * d.nums.length / (this.variant === 'eu' ? 37 : 38)).toFixed(1)}% · House edge ${(houseEdge(this.variant, d) * 100).toFixed(2)}%`;
    const add = (id: string, x: number, z: number, w: number, h: number, extra: Partial<Spot> = {}) => { const d = get(id); S.push({ id, x, z, w, h, explain: ex(d), name: d.name, ...extra }); };
    for (let n = 1; n <= 36; n++) {
      const c = Math.floor((n - 1) / 3), r = (n - 1) % 3;
      add(`s${n}`, xCol(c), zRow(r), CW * 0.7, CH * 0.7, { label: String(n), fill: REDS.has(n) ? '#b3121f' : '#151515', font: 0.05 });
      if (r < 2) add(`sp${n}-${n + 1}`, xCol(c), zRow(r) - CH / 2, CW * 0.6, CH * 0.3);
      if (c < 11) add(`sp${n}-${n + 3}`, xCol(c) + CW / 2, zRow(r), CW * 0.3, CH * 0.6);
      if (c < 11 && r < 2) add(`c${n}`, xCol(c) + CW / 2, zRow(r) - CH / 2, CW * 0.3, CH * 0.3);
      if (r === 0) { add(`st${n}`, xCol(c), zRow(0) + CH / 2, CW * 0.6, CH * 0.3); if (c < 11) add(`six${n}`, xCol(c) + CW / 2, zRow(0) + CH / 2, CW * 0.3, CH * 0.3); }
    }
    if (this.variant === 'eu') {
      add('s0', X0 - CW, zRow(1), CW * 0.9, CH * 2.8, { label: '0', fill: '#0c7a3a', font: 0.06 });
      add('tr012', X0 - CW / 2, zRow(0) - CH / 2, CW * 0.3, CH * 0.3); add('tr023', X0 - CW / 2, zRow(1) - CH / 2, CW * 0.3, CH * 0.3);
      add('fb', X0 - CW / 2, zRow(0) + CH / 2, CW * 0.3, CH * 0.3);
    } else {
      add('s0', X0 - CW, zRow(0) - CH / 4, CW * 0.9, CH * 1.3, { label: '0', fill: '#0c7a3a', font: 0.06 });
      add('s37', X0 - CW, zRow(2) + CH / 4, CW * 0.9, CH * 1.3, { label: '00', fill: '#0c7a3a', font: 0.05 });
      add('basket', X0 - CW / 2, zRow(0) + CH / 2, CW * 0.3, CH * 0.3, { warn: 'The 5-number top line (0, 00, 1, 2, 3) is the worst bet on the American wheel: its house edge is 7.89%, compared with 5.26% for every other bet.' });
    }
    for (let c = 0; c < 3; c++) add(`col${3 - c}`, xCol(12), zRow(2 - c), CW * 0.9, CH * 0.9, { label: '2 to 1', font: 0.03 });
    for (let d = 0; d < 3; d++) add(`d${d + 1}`, xCol(d * 4 + 1.5), zRow(0) + CH * 1.05, CW * 3.9, CH * 0.7, { label: ['1st 12', '2nd 12', '3rd 12'][d], font: 0.045 });
    const ev: [string, string, string?][] = [['low', '1-18'], ['even', 'EVEN'], ['red', '◆', '#b3121f'], ['black', '◆', '#151515'], ['odd', 'ODD'], ['high', '19-36']];
    ev.forEach(([id, label, color], i) => add(id, xCol(i * 2 + 0.5), zRow(0) + CH * 1.85, CW * 1.9, CH * 0.65, color ? { label: id.toUpperCase(), fill: color, font: 0.04 } : { label, font: 0.04 }));
    return S;
  }
  private buildWheel() {
    const w = rouletteWheel(this.order, (n) => (colorOf(n) === 'red' ? '#a3121c' : colorOf(n) === 'black' ? '#141414' : '#0d6b34'), numName);
    this.wheel = w.group; this.rotor = w.rotor; this.ball = w.ball;
    this.wheel.position.set(-1.0, this.top + 0.092, 0);
    this.group.add(this.wheel);
    this.updaters.push((dt) => { if (!this.spinning) { this.rotor.rotation.y += dt * 0.25; this.ballRel !== null && this.placeBallInPocket(); } });
  }
  private spinning = false; private ballRel: number | null = null;
  private pocketAngle(num: number) { const i = this.order.indexOf(num); return ((i + 0.5) / this.order.length) * Math.PI * 2; }
  private placeBallInPocket() {
    // pocket at texture angle θ appears at angle (θ - rotorY) in (sin, -cos) form
    const a = (this.ballRel ?? 0) - this.rotor.rotation.y;
    this.ball.position.set(Math.sin(a) * 0.255, -0.012, -Math.cos(a) * 0.255);
  }
  seat() { return { pos: new THREE.Vector3(-0.1, this.top + 1.7, 1.55), look: new THREE.Vector3(-0.15, this.top, 0.08) }; }
  protected onOpen() { this.betting(); }
  protected betting() {
    this.bettingOpen = true; this.showChips(true);
    this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'spin', label: 'Spin', gold: true, onClick: () => this.spin() }]);
    this.setStatus(this.history.length ? `Recent: ${this.history.slice(-12).reverse().map((n) => `<b style="color:${colorOf(n) === 'red' ? '#ff6b6b' : colorOf(n) === 'green' ? '#8ef0a0' : '#ddd'}">${numName(n)}</b>`).join(' ')}` : '');
  }
  protected refreshCoach() {
    if (!this.bettingOpen) return;
    const n = Object.keys(this.bets).length;
    this.coach.hint('Place your bets', `Hover over any spot to see what it covers and what it pays. ${this.variant === 'us' ? 'Tip: the <b>European</b> wheel next door has half the house edge (2.7% vs 5.26%).' : 'European roulette has one of the lower house edges on the floor (2.7%).'}${n ? `<br>You have ${n} bet${n > 1 ? 's' : ''} totaling ${fmt(this.totalBet())}.` : ''} Outside bets (red/black and so on) win almost half the time. Single numbers rarely hit but pay 35:1.`);
  }
  protected onBetChanged() { this.refreshCoach(); }
  private async spin() {
    if (!this.totalBet()) return toast('Place at least one bet.');
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint(); this.setStatus('No more bets!');
    if (this.dolly) { this.group.remove(this.dolly); this.dolly = undefined; }
    const result = this.order[Math.floor(Math.random() * this.order.length)];
    await this.animateSpin(result);
    this.history.push(result);
    toast(`<b style="font-size:26px">${numName(result)} ${colorOf(result).toUpperCase()}</b>`, 2000);
    // dolly on winning number
    const sp = this.spotById(`s${result}`)!;
    this.dolly = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.06, 16), new THREE.MeshPhysicalMaterial({ color: '#eee', transmission: 0.6, roughness: 0.1, thickness: 0.02 }));
    this.dolly.position.set(sp.x, this.top + 0.03, sp.z); this.group.add(this.dolly);
    await wait(900);
    const ret: Record<string, number> = {};
    for (const [id, stake] of Object.entries(this.bets)) ret[id] = settle(this.defs.find((d) => d.id === id)!, stake, result);
    const net = await this.settle(ret);
    this.netToast(net, `${numName(result)} ${colorOf(result)}`);
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
  protected async animateSpin(result: number) {
    this.spinning = true; this.ballRel = null;
    const T = 7500;
    const r0 = this.rotor.rotation.y, wr = 2.2; // rad/s rotor
    const b0 = Math.random() * Math.PI * 2, wb = 11; // ball travels opposite to the rotor (in α terms)
    // final rotor angle
    const rotorAt = (k: number) => r0 + wr * (T / 1000) * (k - k * k / 2);
    const rEnd = rotorAt(1);
    const target = this.pocketAngle(result) - rEnd;
    const ballFree = (k: number) => b0 + wb * (T / 1000) * (k - k * k / 2) * 0.9;
    const corr = target - ballFree(1);
    const corrN = corr - Math.round(corr / (Math.PI * 2)) * Math.PI * 2;
    let lastTick = 0;
    audio.flip();
    await tween(T, (k) => {
      this.rotor.rotation.y = rotorAt(k);
      const g = k < 0.55 ? 0 : (k - 0.55) / 0.45;
      const a = ballFree(k) + corrN * g * g * (3 - 2 * g);
      const rad = k < 0.55 ? 0.405 : k < 0.8 ? 0.405 - (k - 0.55) / 0.25 * 0.15 + Math.abs(Math.sin(k * 60)) * 0.02 * (1 - g) : 0.255;
      const y = k < 0.55 ? 0.032 : k < 0.8 ? 0.032 - (k - 0.55) / 0.25 * 0.044 + Math.abs(Math.sin(k * 60)) * 0.012 * (1 - g) : -0.012;
      this.ball.position.set(Math.sin(a) * rad, y, -Math.cos(a) * rad);
      if (k > 0.55 && k - lastTick > 0.03 && k < 0.85) { lastTick = k; audio.chip(1); }
    }, (t) => t);
    this.ballRel = this.pocketAngle(result);
    this.spinning = false;
  }
}
