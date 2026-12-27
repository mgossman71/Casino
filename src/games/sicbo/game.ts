import * as THREE from 'three';
import { Shell, Ctx, Spot } from '../shell';
import { buildOval } from '../common/oval';
import { sicboBets, settleSB, SBBet } from './rules';
import { DiceRoller } from '../common/dice';
import { tween, wait } from '../../core/tween';
import { audio } from '../../core/audio';
import { toast } from '../../ui/hud';

export class SicBo extends Shell {
  id = 'sicbo'; name = 'Sic Bo';
  defs = sicboBets();
  dice!: DiceRoller; dome!: THREE.Mesh;
  rulesHtml = `<h4>Goal</h4><p>Sic Bo ("precious dice") is an ancient Chinese game. Three dice are shaken in a covered dish. Bet on what they will show.</p>
  <h4>Bets and payouts</h4><table class="pay"><tr><td>Small (total 4–10) / Big (11–17)</td><td>1:1 (lose on any triple) · edge 2.78%</td></tr><tr><td>Odd / Even</td><td>1:1 (lose on any triple) · 2.78%</td></tr><tr><td>Single number (1–6)</td><td>1:1 per die showing it (2:1 for two, 3:1 for three) · 7.87%</td></tr><tr><td>Combination (two different numbers)</td><td>5:1 · 16.7%</td></tr><tr><td>Specific double</td><td>10:1 · 18.5%</td></tr><tr><td>Any triple</td><td>30:1 · 13.9%</td></tr><tr><td>Specific triple</td><td>180:1 · 16.2%</td></tr><tr><td>Totals 4/17 · 5/16 · 6/15 · 7/14 · 8/13 · 9–12</td><td>60 · 30 · 17 · 12 · 8 · 6 to 1</td></tr></table>
  <p><b>Best bets: Big and Small.</b> Most other bets have house edges between 8% and 18%.</p>`;
  tutorial = [
    { text: '<b>Sic Bo</b>: three dice are shaken under a glass dome. You bet on the result.' },
    { text: 'The simplest bets are <b>SMALL</b> (total 4–10) and <b>BIG</b> (total 11–17). Each pays 1:1 and wins almost half the time. Pick a chip and click BIG or SMALL.', waitFor: 'bet' },
    { text: 'Press <b>Shake</b>!', highlight: '.g-b-shake', waitFor: 'roundEnd' },
    { text: 'Hover over any box on the felt to see its payout and house edge. The coach warns you before high-edge bets.' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.limits = { min: 500, max: 200_000 };
    this.spots = this.makeSpots();
    buildOval(this, { L: 2.4, W: 1.25, color: '#123d72', sign: 'SIC BO', signSub: '$500 – $200,000', stools: [-0.6, 0, 0.6] });
    this.dice = new DiceRoller(this.group, { minX: -0.075, maxX: 0.075, minZ: -0.53, maxZ: -0.38, floorY: this.top + 0.012 }, 3, 0.024, '#f4f1ea', () => audio.chip(1));
    for (const d of this.dice.dice) (d.mesh.material as THREE.MeshPhysicalMaterial[]).forEach((m, i) => { m.map = makeSicboFace(d.mesh.userData.faces[i]); });
    this.dice.place(new THREE.Vector3(-0.025, this.top + 0.012, -0.455));
    this.updaters.push((dt) => this.dice.update(dt));
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.012, 48), new THREE.MeshPhysicalMaterial({ color: '#c9a043', metalness: 1, roughness: 0.25 }));
    plate.position.set(0, this.top + 0.006, -0.455); this.group.add(plate);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(0.1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transmission: 0.95, roughness: 0.02, thickness: 0.004, ior: 1.5 }));
    this.dome.position.set(0, this.top + 0.012, -0.455); this.group.add(this.dome);
  }
  private makeSpots(): Spot[] {
    const S: Spot[] = [];
    const ex = (b: SBBet) => `<b>${b.name}</b><br>Pays ${b.pays === 'single' ? '1:1 per matching die (2:1 for two, 3:1 for three)' : b.pays + ' to 1'}<br>House edge ${b.edge}`;
    const add = (id: string, x: number, z: number, w: number, h: number, label: string, extra: Partial<Spot> = {}) => {
      const b = this.defs.find((d) => d.id === id)!;
      const edge = parseFloat(b.edge);
      S.push({ id, x, z, w, h, label, explain: ex(b), name: b.name, warn: edge >= 10 ? `${b.name} has a house edge of about <b>${b.edge}</b>. Big or Small has only 2.78%.` : undefined, ...extra });
    };
    add('small', -0.78, -0.3, 0.32, 0.14, 'SMALL', { sub: '4-10 · 1 to 1' });
    add('big', 0.78, -0.3, 0.32, 0.14, 'BIG', { sub: '11-17 · 1 to 1' });
    add('odd', -0.78, -0.14, 0.32, 0.12, 'ODD'); add('even', 0.78, -0.14, 0.32, 0.12, 'EVEN');
    [1, 2, 3].forEach((n, i) => add(`double${n}`, -0.52 + i * 0.11, -0.3, 0.1, 0.14, `${n}${n}`, { sub: '10:1' }));
    [4, 5, 6].forEach((n, i) => add(`double${n}`, 0.3 + i * 0.11, -0.3, 0.1, 0.14, `${n}${n}`, { sub: '10:1' }));
    add('anytriple', 0, -0.3, 0.3, 0.14, 'ANY TRIPLE', { sub: '30 to 1' });
    for (let n = 1; n <= 6; n++) add(`triple${n}`, -0.55 + (n - 1) * 0.22, -0.14, 0.2, 0.12, `${n}${n}${n}`, { sub: '180:1', fill: '#5e1020' });
    for (let t = 4; t <= 17; t++) add(`total${t}`, -0.91 + (t - 4) * 0.14, 0.02, 0.13, 0.14, String(t), { sub: `${this.defs.find((d) => d.id === `total${t}`)!.pays}:1` });
    let i = 0;
    for (let a = 1; a <= 6; a++) for (let c = a + 1; c <= 6; c++) add(`combo${a}${c}`, -0.91 + i++ * 0.13, 0.18, 0.12, 0.14, `${a}·${c}`, { sub: '5:1' });
    for (let n = 1; n <= 6; n++) add(`single${n}`, -0.75 + (n - 1) * 0.3, 0.35, 0.28, 0.13, `${['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][n - 1]} ${n}`, { font: 0.06 });
    return S;
  }
  seat() { return { pos: new THREE.Vector3(0, this.top + 1.3, 1.05), look: new THREE.Vector3(0, this.top, -0.02) }; }
  protected onOpen() { this.betting(); }
  private betting() { this.bettingOpen = true; this.showChips(true); this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'shake', label: 'Shake', gold: true, onClick: () => this.shake() }]); }
  protected refreshCoach() { if (this.bettingOpen) this.coach.hint('Best bets: <span class="rec">BIG or SMALL</span>', 'They pay 1:1 with a 2.78% house edge. Triples, doubles and combinations pay big, but have much higher house edges (14–18%).'); }
  private async shake() {
    if (!this.totalBet()) return toast('Place a bet first.');
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint();
    this.dealer?.pose('right', 0.9); this.dealer?.pose('left', 0.9);
    const base = this.dome.position.clone();
    const p = this.dice.throw(new THREE.Vector3(-0.02, this.top + 0.06, -0.455), new THREE.Vector3(0.3, 1, 0.2), 0.6);
    await tween(900, (k) => { this.dome.position.set(base.x + Math.sin(k * 40) * 0.01, base.y + Math.abs(Math.sin(k * 20)) * 0.01, base.z); });
    this.dome.position.copy(base); this.dealer?.pose('right', 0); this.dealer?.pose('left', 0);
    const d = await p;
    await tween(500, (k) => (this.dome.position.y = base.y + k * 0.18));
    const total = d[0] + d[1] + d[2];
    toast(`<b style="font-size:24px">${d.join(' · ')} = ${total}</b>${d[0] === d[1] && d[1] === d[2] ? '<br>TRIPLE!' : ''}`, 2200);
    await wait(700);
    const ret: Record<string, number> = {};
    for (const [id, st] of Object.entries(this.bets)) ret[id] = settleSB(this.defs.find((b) => b.id === id)!, st, d);
    const net = await this.settle(ret); this.netToast(net, `Total ${total}`);
    await tween(400, (k) => (this.dome.position.y = base.y + 0.18 * (1 - k)));
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
}
function makeSicboFace(n: number) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
  x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 128, 128);
  const P: Record<number, [number, number][]> = { 1: [[64, 64]], 2: [[34, 34], [94, 94]], 3: [[30, 30], [64, 64], [98, 98]], 4: [[34, 34], [94, 34], [34, 94], [94, 94]], 5: [[32, 32], [96, 32], [64, 64], [32, 96], [96, 96]], 6: [[34, 28], [94, 28], [34, 64], [94, 64], [34, 100], [94, 100]] };
  x.fillStyle = n === 1 || n === 4 ? '#c8102e' : '#111';
  for (const [a, b] of P[n]) { x.beginPath(); x.arc(a, b, n === 1 ? 18 : 11, 0, Math.PI * 2); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
