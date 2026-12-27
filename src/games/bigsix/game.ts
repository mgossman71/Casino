import * as THREE from 'three';
import { Shell, Ctx } from '../shell';
import { buildOval } from '../common/oval';
import { WHEEL, SEG_TYPES, edgeFor } from './rules';
import { mats } from '../../assets/models';
import { makeCanvas, canvasTex } from '../../assets/textures';
import { tween, wait } from '../../core/tween';
import { audio } from '../../core/audio';
import { toast } from '../../ui/hud';

export class BigSix extends Shell {
  id = 'bigsix'; name = 'Big Six Wheel';
  wheel = new THREE.Group(); clapper = new THREE.Group();
  rulesHtml = `<h4>Goal</h4><p>Also called the Money Wheel or Wheel of Fortune. Bet on the symbol where the wheel will stop. Higher-paying symbols appear less often on the wheel.</p>
  <h4>The wheel (54 spaces)</h4><table class="pay">${Object.values(SEG_TYPES).map((s) => `<tr><td>${s.label} (${WHEEL.filter((w) => w.id === s.id).length} spaces)</td><td>${s.pays} to 1 · edge ${(edgeFor(s.id) * 100).toFixed(1)}%</td></tr>`).join('')}</table>
  <p>The <b>$1</b> bet has the lowest house edge (11.1%), but that's still high next to most table games. Big Six is pure luck and pure fun.</p>`;
  tutorial = [
    { text: 'The <b>Big Six Wheel</b> is a giant spinning wheel. Bet on a symbol: if the wheel stops on it, you win that symbol\'s payout.' },
    { text: 'Pick a chip and click <b>$1</b> (pays 1:1). It\'s on 24 of the 54 spaces.', waitFor: 'bet' },
    { text: 'Press <b>Spin</b>!', highlight: '.g-b-spin', waitFor: 'roundEnd' },
    { text: 'That\'s it. Rarer symbols pay more, but the house edge is high on every bet. It\'s best enjoyed with small bets.' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.limits = { min: 100, max: 50_000 };
    const ids = ['s1', 's2', 's5', 's10', 's20', 'joker', 'logo'] as const;
    this.spots = ids.map((id, i) => {
      const s = SEG_TYPES[id]; const n = WHEEL.filter((w) => w.id === id).length;
      return { id, x: -0.78 + i * 0.26, z: 0.05, w: 0.23, h: 0.3, label: s.label, sub: `${s.pays} to 1`, fill: s.color, ink: id === 's1' ? '#222' : '#fff', explain: `<b>${s.label}</b>: ${n} of 54 spaces · pays ${s.pays} to 1<br>House edge ${(edgeFor(id) * 100).toFixed(1)}%`, warn: edgeFor(id) > 0.17 ? `This bet's house edge is ${(edgeFor(id) * 100).toFixed(1)}%. The $1 bet is the "best" here, at 11.1%.` : undefined, name: s.label };
    });
    buildOval(this, { L: 2.1, W: 0.8, color: '#5e1020', sign: 'BIG SIX', signSub: '$100 – $50,000', stools: [-0.5, 0.5], light: true });
    this.buildWheel();
  }
  private buildWheel() {
    const [cv, cx] = makeCanvas(2048, 2048); cx.translate(1024, 1024);
    WHEEL.forEach((s, i) => {
      const a0 = (i / 54) * Math.PI * 2 - Math.PI / 54, a1 = a0 + (Math.PI * 2) / 54;
      cx.fillStyle = s.color; cx.beginPath(); cx.moveTo(0, 0); cx.arc(0, 0, 1000, -a1, -a0); cx.fill();
      cx.strokeStyle = '#c9a043'; cx.lineWidth = 6; cx.stroke();
      cx.save(); cx.rotate(-(a0 + a1) / 2); cx.fillStyle = s.id === 's1' ? '#222' : '#fff'; cx.font = `bold ${s.label.length > 3 ? 38 : 64}px Georgia`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      cx.translate(820, 0); cx.rotate(Math.PI / 2); cx.fillText(s.label, 0, 0); cx.restore();
    });
    cx.fillStyle = '#3a1a0a'; cx.beginPath(); cx.arc(0, 0, 520, 0, Math.PI * 2); cx.fill();
    cx.fillStyle = '#e8c15a'; cx.font = 'bold 120px Georgia'; cx.textAlign = 'center'; cx.fillText('BIG SIX', 0, 40);
    const face = new THREE.Mesh(new THREE.CircleGeometry(1.1, 108), new THREE.MeshPhysicalMaterial({ map: canvasTex(cv), roughness: 0.35, clearcoat: 0.8 }));
    face.position.z = 0.045; this.wheel.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.05, 16, 108), mats.brass); rim.position.z = 0.03; this.wheel.add(rim);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.08, 64), mats.wood); back.rotation.x = Math.PI / 2; this.wheel.add(back);
    for (let i = 0; i < 54; i++) { const a = (i / 54) * Math.PI * 2 + Math.PI / 54; const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.07, 8), mats.chrome); peg.rotation.x = Math.PI / 2; peg.position.set(Math.cos(a) * 1.06, Math.sin(a) * 1.06, 0.08); this.wheel.add(peg); }
    const bulbs = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd27a', emissiveIntensity: 2 });
    for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; const b = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), bulbs); b.position.set(Math.cos(a) * 1.22, Math.sin(a) * 1.22 + 2.4, -0.35); this.group.add(b); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.14, 24), mats.brass); hub.rotation.x = Math.PI / 2; hub.position.z = 0.07; this.wheel.add(hub);
    this.wheel.position.set(0, 2.4, -0.35); this.group.add(this.wheel);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.4, 0.22), mats.wood); post.position.set(0, 1.2, -0.55); this.group.add(post);
    // clapper (leather flap) at the top
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.01), new THREE.MeshStandardMaterial({ color: '#2a1408' })); flap.position.y = -0.09; this.clapper.add(flap);
    this.clapper.position.set(0, 2.4 + 1.2, -0.28); this.group.add(this.clapper);
    this.wheel.rotation.z = Math.PI / 2;
  }
  seat() { return { pos: new THREE.Vector3(0, 2.15, 3.4), look: new THREE.Vector3(0, 1.75, -0.2) }; }
  protected onOpen() { this.betting(); }
  private betting() { this.bettingOpen = true; this.showChips(true); this.setButtons([{ id: 'clear', label: 'Clear', onClick: () => this.clearBets() }, { id: 'rebet', label: 'Rebet', onClick: () => this.rebet() }, { id: 'spin', label: 'Spin', gold: true, onClick: () => this.spin() }]); }
  protected refreshCoach() { if (this.bettingOpen) this.coach.hint('Just for fun', 'Every Big Six bet has a house edge of 11% or more. The <b>$1</b> symbol is the least bad bet. Keep your bets small and enjoy the spin.'); }
  private async spin() {
    if (!this.totalBet()) return toast('Place a bet first.');
    if (!this.commit()) return;
    this.bettingOpen = false; this.busy = true; this.showChips(false); this.setButtons([]); this.coach.clearHint();
    const k = Math.floor(Math.random() * 54);
    const segA = (k / 54) * Math.PI * 2;
    const start = this.wheel.rotation.z;
    let end = Math.PI / 2 - segA; const turns = 4 + Math.random() * 2;
    while (end < start + turns * Math.PI * 2) end += Math.PI * 2;
    end += (Math.random() - 0.5) * (Math.PI * 2 / 54) * 0.6;
    let lastPeg = Math.floor(start / ((Math.PI * 2) / 54));
    this.dealer?.pose('right', 1, 0.5);
    await tween(6500, (t) => {
      this.wheel.rotation.z = start + (end - start) * t;
      const peg = Math.floor(this.wheel.rotation.z / ((Math.PI * 2) / 54));
      if (peg !== lastPeg) { lastPeg = peg; audio.chip(1); this.clapper.rotation.z = 0.4; } else this.clapper.rotation.z *= 0.85;
    }, (t) => 1 - Math.pow(1 - t, 3));
    this.dealer?.pose('right', 0);
    const seg = WHEEL[k];
    toast(`<b style="font-size:24px">${seg.label}!</b>`, 2000);
    await wait(600);
    const ret: Record<string, number> = {}; for (const [id, st] of Object.entries(this.bets)) ret[id] = id === seg.id ? st * (seg.pays + 1) : 0;
    const net = await this.settle(ret); this.netToast(net, seg.label);
    this.busy = false; this.coach.event('roundEnd'); this.betting(); this.refreshCoach();
  }
}
