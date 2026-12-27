import * as THREE from 'three';
import { Shell, Ctx, Spot } from '../shell';
import { buildOval } from '../common/oval';
import { CrapsTable, CRAPS_EDGE, POINTS, PLACE_PAY, TRUE_ODDS, HARD_PAY, PROPS, Result } from './rules';
import { DiceRoller } from '../common/dice';
import { makeStack } from '../../assets/models';
import { makeCanvas, canvasTex } from '../../assets/textures';
import { tween, wait } from '../../core/tween';
import { audio } from '../../core/audio';
import { toast, fmt } from '../../ui/hud';

const NB = (n: number) => 0.45 + POINTS.indexOf(n) * 0.19; // number box x
const BOX_Z = -0.44;

export class Craps extends Shell {
  id = 'craps'; name = 'Craps';
  t = new CrapsTable();
  dice!: DiceRoller;
  puck = new THREE.Mesh();
  rolling = false;
  rulesHtml = `<h4>Goal</h4><p>Craps is a dice game where everyone bets on the shooter's rolls. Each round has two phases.</p>
  <h4>1. Come-out roll (the puck says OFF)</h4><p>Bet the <b>Pass Line</b>. A roll of 7 or 11 wins. 2, 3 or 12 ("craps") loses. Any other number (4, 5, 6, 8, 9, 10) becomes the <b>point</b>, and the puck flips to ON over that number.</p>
  <h4>2. Point phase</h4><p>The shooter keeps rolling. If the point rolls again before a 7, Pass Line wins 1:1. If a 7 rolls first ("seven out"), Pass Line loses.</p>
  <h4>Best bets</h4><ul><li><b>Pass Line</b> (1.41%) and <b>Don't Pass</b> (1.36%), the opposite of Pass.</li><li><b>Odds</b>: after a point is set, add Odds behind your Pass Line. They pay true odds (no house edge!): 2:1 on 4/10, 3:2 on 5/9, 6:5 on 6/8. Max 3-4-5× here.</li><li><b>Come / Don't Come</b>: like Pass/Don't Pass, but made during the point phase. The dealer moves your chips to the number that rolls.</li><li><b>Place 6 or 8</b>: pays 7:6 if that number rolls before a 7 (1.52%).</li></ul>
  <h4>Other bets</h4><table class="pay"><tr><td>Place 5/9 · Place 4/10</td><td>7:5 · 9:5</td></tr><tr><td>Field (one roll: 2,3,4,9,10,11,12)</td><td>1:1, 2 pays 2:1, 12 pays 3:1</td></tr><tr><td>Big 6 / Big 8</td><td>1:1</td></tr><tr><td>Hard 6/8 · Hard 4/10</td><td>9:1 · 7:1</td></tr><tr><td>Any 7 · Any Craps</td><td>4:1 · 7:1</td></tr><tr><td>2 or 12 · 3 or 11</td><td>30:1 · 15:1</td></tr></table>
  <p>The center ("proposition") bets look exciting, but they have the highest house edges in the casino (9–17%).</p>`;
  tutorial = [
    { text: '<b>Welcome to Craps!</b> It looks complicated, but you only need one bet to start: the <b>Pass Line</b>.' },
    { text: 'The puck shows <b>OFF</b>, so this is a come-out roll. Pick a chip and click the <b>PASS LINE</b> on the felt.', waitFor: 'bet' },
    { text: 'Press <b>Roll</b> to throw the dice. 7 or 11 wins right away, 2/3/12 loses, and anything else becomes the point.', highlight: '.g-b-roll', waitFor: 'rolled' },
    { text: 'If a point was set, the puck flips ON. Now you can add <b>Odds</b> (the best bet in the casino, with zero house edge) using the "Max Odds" button. Keep rolling until the point or a 7 shows up.', waitFor: 'roundEnd' },
    { text: 'That\'s a full round of craps! Hover over any bet to learn about it. The coach warns you before you place a bet with a high house edge.' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0) {
    super(ctx, at, rotY);
    this.limits = { min: 500, max: 500_000 };
    this.spots = this.makeSpots();
    const L = 3.6, W = 1.4;
    buildOval(this, { L, W, color: '#0d5a34', tub: true, sign: 'CRAPS', signSub: '$500 – $500,000 · 3-4-5× odds', stools: [], dealer: true,
      draw: (c, px, sc) => {
        // mirrored decorative layout on the left half
        c.save(); c.strokeStyle = '#eadcae'; c.fillStyle = '#f1e4b8'; c.lineWidth = 4; c.textAlign = 'center'; c.textBaseline = 'middle';
        for (const s of this.spots) {
          if (!s.label || Math.abs(s.x) < 0.33) continue;
          const [x, y] = px(-s.x, s.z); const w = s.w * sc, h = s.h * sc;
          c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, Math.min(w, h) * 0.12); if (s.fill) { c.fillStyle = s.fill; c.fill(); c.fillStyle = '#f1e4b8'; } c.stroke();
          let size = Math.min(h * 0.42, (w * 1.6) / Math.max(3, s.label.length)); c.font = `bold ${size}px Georgia`;
          while (c.measureText(s.label).width > w * 0.92 && size > 6) { size--; c.font = `bold ${size}px Georgia`; }
          c.fillText(s.label, x, y);
        }
        const [a, b] = px(-0.32, -0.42), [d, e] = px(0.32, 0.4); c.strokeRect(a, b, d - a, e - b);
        c.restore();
      } });
    this.dealer?.group.position.set(0, 0, -W / 2 - 0.4);
    this.addStoolsLine([], 0, 1);
    this.dice = new DiceRoller(this.group, { minX: -1.72, maxX: 1.72, minZ: -0.62, maxZ: 0.62, floorY: this.top }, 2, 0.03, '#c8102e', () => audio.chip(1));
    this.dice.place(new THREE.Vector3(0.05, this.top, -0.5));
    this.updaters.push((dt) => this.dice.update(dt));
    // puck
    const [cv, cx] = makeCanvas(256, 256);
    const drawPuck = (on: boolean) => { cx.clearRect(0, 0, 256, 256); cx.fillStyle = on ? '#fafafa' : '#111'; cx.beginPath(); cx.arc(128, 128, 124, 0, Math.PI * 2); cx.fill(); cx.fillStyle = on ? '#111' : '#fafafa'; cx.font = 'bold 90px Georgia'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(on ? 'ON' : 'OFF', 128, 132); };
    drawPuck(false);
    const pt = canvasTex(cv);
    this.puck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 32), [new THREE.MeshStandardMaterial({ color: '#888' }), new THREE.MeshStandardMaterial({ map: pt }), new THREE.MeshStandardMaterial({ color: '#888' })]);
    this.puck.userData.draw = (on: boolean) => { drawPuck(on); pt.needsUpdate = true; };
    this.puck.castShadow = true; this.group.add(this.puck); this.movePuck(true);
  }
  private makeSpots(): Spot[] {
    const e = (id: string) => (CRAPS_EDGE[id] ? `House edge ${CRAPS_EDGE[id]}` : '');
    const S: Spot[] = [];
    const warnFor = (id: string) => { const edge = parseFloat(CRAPS_EDGE[id] ?? '0'); return edge >= 9 ? `This bet has a house edge of <b>${CRAPS_EDGE[id]}</b>. Compare that with 1.41% on the Pass Line, or 0% on Odds. You lose much more over time with center bets.` : undefined; };
    const add = (s: Spot) => S.push({ ...s, warn: s.warn ?? warnFor(s.id), name: s.name ?? s.label });
    add({ id: 'dcome', x: 0.27, z: BOX_Z, w: 0.12, h: 0.22, label: "DON'T COME", font: 0.022, explain: `<b>Don't Come</b>: the opposite of Come. Wins on 2 or 3, pushes on 12, loses on 7 or 11. Otherwise it moves behind a number and wins if a 7 rolls before that number. ${e('dcome')}` });
    for (const n of POINTS) add({ id: `place${n}`, x: NB(n), z: BOX_Z, w: 0.18, h: 0.22, label: n === 6 ? 'SIX' : n === 9 ? 'NINE' : String(n), font: 0.07, explain: `<b>Place ${n}</b>: wins if ${n} rolls before a 7. Pays ${PLACE_PAY[n][0]}:${PLACE_PAY[n][1]}. Off on the come-out. ${e('place' + n)}${n === 6 || n === 8 ? '<br>Bet in multiples of $6 so the 7:6 payout comes out even.' : ''}` });
    add({ id: 'come', x: 0.93, z: -0.22, w: 1.15, h: 0.18, label: 'COME', font: 0.1, explain: `<b>Come</b>: works just like the Pass Line, but you make it after a point is set. 7 or 11 wins, 2/3/12 loses, any other number moves your bet onto that number. ${e('come')}` });
    add({ id: 'field', x: 0.93, z: -0.03, w: 1.15, h: 0.17, label: 'FIELD  2 · 3 · 4 · 9 · 10 · 11 · 12', font: 0.045, explain: `<b>Field</b>: a one-roll bet. Wins on 2, 3, 4, 9, 10, 11, 12 (2 pays double, 12 pays triple); loses on 5, 6, 7, 8. ${e('field')}` });
    add({ id: 'dpass', x: 0.93, z: 0.14, w: 1.15, h: 0.1, label: "DON'T PASS BAR 12", font: 0.04, explain: `<b>Don't Pass</b>: the opposite of the Pass Line. On the come-out, wins on 2 or 3, pushes on 12, loses on 7 or 11. Then wins if a 7 rolls before the point. ${e('dpass')}` });
    add({ id: 'pass', x: 0.93, z: 0.28, w: 1.35, h: 0.14, label: 'PASS LINE', font: 0.08, explain: `<b>Pass Line</b>: the basic craps bet. On the come-out, 7 or 11 wins and 2/3/12 loses. Otherwise, the point must roll again before a 7. Pays 1:1. ${e('pass')}` });
    add({ id: 'odds_pass', x: 0.93, z: 0.41, w: 0.6, h: 0.08, label: 'PASS ODDS', font: 0.03, explain: `<b>Pass Odds</b>: an extra bet behind your Pass Line once a point is set. Pays true odds (2:1 on 4/10, 3:2 on 5/9, 6:5 on 6/8). <b>Zero house edge</b>: the best bet in the casino.` });
    add({ id: 'odds_dpass', x: 1.53, z: 0.14, w: 0.12, h: 0.1, label: 'DP ODDS', font: 0.02, explain: '<b>Lay Odds</b> on Don\'t Pass: wins if a 7 rolls before the point. Pays true odds (1:2 on 4/10, 2:3 on 5/9, 5:6 on 6/8). Zero house edge.' });
    add({ id: 'big6', x: 1.55, z: -0.15, w: 0.12, h: 0.12, label: 'BIG 6', fill: '#b3121f', font: 0.03, explain: `<b>Big 6</b>: wins if a 6 rolls before a 7, pays 1:1. Placing the 6 pays more for the same bet. ${e('big6')}` });
    add({ id: 'big8', x: 1.55, z: 0.0, w: 0.12, h: 0.12, label: 'BIG 8', fill: '#b3121f', font: 0.03, explain: `<b>Big 8</b>: wins if an 8 rolls before a 7, pays 1:1. ${e('big8')}` });
    // center props
    for (const [n, x, z] of [[6, -0.12, -0.32], [10, 0.12, -0.32], [8, -0.12, -0.16], [4, 0.12, -0.16]] as const)
      add({ id: `hard${n}`, x, z, w: 0.22, h: 0.14, label: `HARD ${n}`, sub: `${HARD_PAY[n]} to 1`, explain: `<b>Hard ${n}</b>: wins if ${n} rolls as a pair (${n / 2}-${n / 2}) before a 7 or an "easy" ${n}. Pays ${HARD_PAY[n]}:1. ${e('hard' + n)}` });
    add({ id: 'any7', x: 0, z: -0.02, w: 0.46, h: 0.1, label: 'SEVEN  4 to 1', fill: '#7a1220', font: 0.04, explain: `<b>Any Seven</b>: a one-roll bet that the next roll is 7. Pays 4:1. ${e('any7')}` });
    const pr: [string, number, string][] = [['two', -0.17, '2'], ['three', -0.06, '3'], ['twelve', 0.06, '12'], ['yo', 0.17, '11']];
    for (const [id, x, l] of pr) add({ id, x, z: 0.12, w: 0.1, h: 0.14, label: l, sub: `${PROPS[id].pays}:1`, explain: `<b>${PROPS[id].name}</b>: a one-roll bet. Pays ${PROPS[id].pays}:1. ${e(id)}` });
    add({ id: 'anycraps', x: 0, z: 0.27, w: 0.46, h: 0.1, label: 'ANY CRAPS  7 to 1', fill: '#7a1220', font: 0.032, explain: `<b>Any Craps</b>: a one-roll bet that the next roll is 2, 3 or 12. Pays 7:1. ${e('anycraps')}` });
    return S;
  }
  protected stackPos(id: string): THREE.Vector3 {
    const m = /^(come|comeodds|dcome|dcomeodds)(\d+)$/.exec(id);
    if (m) { const n = +m[2]; const dx = m[1] === 'come' ? -0.04 : m[1] === 'comeodds' ? 0.04 : m[1] === 'dcome' ? -0.04 : 0.04; return new THREE.Vector3(NB(n) + dx, this.top, m[1].startsWith('d') ? BOX_Z - 0.07 : BOX_Z + 0.06); }
    return super.stackPos(id);
  }
  protected movePuck(off: boolean) {
    (this.puck.userData.draw as (o: boolean) => void)(!off);
    const to = off ? new THREE.Vector3(0.27, this.top + 0.006, BOX_Z - 0.08) : new THREE.Vector3(NB(this.t.point!), this.top + 0.006, BOX_Z - 0.07);
    const from = this.puck.position.clone(); if (from.lengthSq() === 0) { this.puck.position.copy(to); return; }
    tween(400, (k) => { this.puck.position.lerpVectors(from, to, k); this.puck.position.y += Math.sin(k * Math.PI) * 0.03; });
  }
  seat() { return { pos: new THREE.Vector3(0.35, this.top + 1.75, 1.35), look: new THREE.Vector3(0.3, this.top, -0.02) }; }
  protected canBet(id: string) { return this.t.canBet(id); }
  protected hasLiveBets() { return false; }
  protected onOpen() { this.bettingOpen = true; this.controls(); }
  protected controls() {
    this.setButtons([
      { id: 'odds', label: 'Max Odds', disabled: !this.t.point || (!this.t.bets.pass && !this.t.bets.dpass), onClick: () => this.maxOdds() },
      { id: 'take', label: 'Take Down Bets', onClick: () => this.takeDown() },
      { id: 'roll', label: 'Roll Dice', gold: true, onClick: () => this.roll() },
    ]);
    this.setStatus(this.t.point ? `Point is <b>${this.t.point}</b>. Roll a ${this.t.point} before a 7!` : 'Come-out roll: the puck is <b>OFF</b>.');
  }
  protected refreshCoach() {
    const b = this.t.bets;
    if (!this.t.point) {
      this.coach.hint('Come-out roll', b.pass || b.dpass ? 'Your line bet is in. Roll the dice! 7 or 11 wins Pass, and 2, 3 or 12 loses it.' : 'Start with a <b>Pass Line</b> bet (house edge 1.41%), or Don\'t Pass (1.36%) if you\'d rather bet against the shooter.');
    } else {
      const tips: string[] = [];
      if (b.pass && (b.odds_pass ?? 0) < this.t.maxOdds('odds_pass')) tips.push('<b>Take Odds</b> behind your Pass Line: they pay true odds with zero house edge. Use "Max Odds".');
      if (!b.place6 && !b.place8) tips.push('Placing the <b>6 and 8</b> ($6 each, or multiples) has a low 1.52% edge.');
      tips.push('A Come bet works like a new Pass Line bet for the next roll.');
      this.coach.hint(`Point is ${this.t.point}`, tips.join('<br>'));
    }
  }
  // Craps keeps bets in action between rolls: money leaves the bankroll when chips are placed.
  async placeChip(id: string, amount: number) {
    const err = this.canBet(id); if (err) return toast(err);
    const s = this.spotById(id);
    if (id === 'odds_pass' || id === 'odds_dpass') { const max = this.t.maxOdds(id); if ((this.t.bets[id] ?? 0) + amount > max) return toast(`Maximum odds here are ${fmt(max)}.`); }
    if (amount > this.bank.cash) return toast('Not enough money in your bankroll.');
    if (s?.warn && !this.t.bets[id]) { const ok = await this.coach.warn(`About ${s.name}`, s.warn); if (!ok) return; }
    this.bank.bet(this.id, amount, id);
    this.t.bets[id] = (this.t.bets[id] ?? 0) + amount; this.syncStack(id); audio.chip(1); this.coach.event('bet'); this.controls(); this.refreshCoach();
  }
  removeChip(id: string) {
    if (!this.t.bets[id]) return;
    if ((id === 'pass' && this.t.point) || /^(come|dcome)\d+$/.test(id)) return toast('A contract bet can\'t be taken down once the point is set.');
    const amt = Math.min(this.chipValue, this.t.bets[id]);
    this.t.bets[id] -= amt; if (!this.t.bets[id]) delete this.t.bets[id];
    this.bank.pay(this.id, amt, 'push', 'take down'); this.syncStack(id); audio.chip(1); this.controls();
  }
  private takeDown() {
    for (const id of Object.keys(this.t.bets)) {
      if ((id === 'pass' && this.t.point) || /^(come|dcome)\d+$/.test(id)) continue;
      this.bank.pay(this.id, this.t.bets[id], 'push', 'take down'); delete this.t.bets[id]; this.syncStack(id);
    }
    audio.chip(3); this.controls();
  }
  private maxOdds() {
    for (const id of ['odds_pass', 'odds_dpass'] as const) {
      const need = this.t.maxOdds(id) - (this.t.bets[id] ?? 0);
      if (need > 0) { if (need > this.bank.cash) return toast('Not enough money for full odds.'); this.bank.bet(this.id, need, id); this.t.bets[id] = (this.t.bets[id] ?? 0) + need; this.syncStack(id); }
    }
    audio.chip(3); this.coach.event('odds'); this.controls(); this.refreshCoach();
  }
  protected syncStack(id: string) { this.bets = this.t.bets; this.renderStack(id); this.updateBetLabel(); }
  totalBet() { return Object.values(this.t.bets).reduce((a, b) => a + b, 0); }
  private async roll() {
    if (this.rolling) return;
    if (!Object.keys(this.t.bets).length && !(await this.coach.warn('No bets on the table', 'You haven\'t placed a bet. Roll anyway just to watch?'))) return;
    this.rolling = true; this.busy = true; this.bettingOpen = false; this.setButtons([]); this.coach.clearHint();
    this.setStatus('Dice are out…');
    const res = await this.dice.throw(new THREE.Vector3(1.35, this.top + 0.15, 0.35), new THREE.Vector3(-1, 0.05, -0.15), 3.6);
    const [a, b] = res; const s = a + b;
    const wasOff = !this.t.point;
    const results = this.t.roll(a, b);
    const call = s === 7 ? (wasOff ? 'Seven, winner!' : 'Seven out!') : s === 11 ? 'Yo-leven!' : s === 2 ? 'Aces! Craps.' : s === 12 ? 'Twelve, craps!' : s === 3 ? 'Ace-deuce, craps!' : a === b ? `${s}, the hard way!` : `${s}, easy ${s}`;
    toast(`<b style="font-size:24px">${a} + ${b} = ${s}</b><br>${call}`, 2200);
    await wait(500);
    await this.resolve(results);
    if (wasOff !== !this.t.point) this.movePuck(!this.t.point);
    if (wasOff && this.t.point) toast(`The point is ${this.t.point}.`);
    // stickman gathers the dice
    const from = this.dice.dice.map((d) => d.mesh.position.clone());
    this.dealer?.pose('right', 0.9);
    await tween(500, (k) => this.dice.dice.forEach((d, i) => d.mesh.position.lerpVectors(from[i], new THREE.Vector3(0.05 + i * 0.03, this.top + 0.01, -0.5), k)));
    this.dice.place(new THREE.Vector3(0.05, this.top, -0.5)); this.dealer?.pose('right', 0);
    this.rolling = false; this.busy = false; this.bettingOpen = true;
    this.coach.event('rolled');
    if (results.some((r) => r.id === 'pass' && r.remove) || results.some((r) => r.id === 'dpass' && r.remove)) this.coach.event('roundEnd');
    this.controls(); this.refreshCoach();
  }
  protected async resolve(results: Result[], bankless = false) {
    let net = 0;
    for (const r of results) {
      if (r.kind === 'win') {
        const pay = r.winnings + (r.remove ? r.stake : 0);
        if (!bankless) this.bank.pay(this.id, pay, 'win', r.id); net += r.winnings;
        const st = makeStack(Math.max(1, Math.round(r.winnings))); const to = this.stackPos(r.id).add(new THREE.Vector3(0.045, 0, 0));
        this.group.add(st); audio.chip(3);
        await tween(300, (k) => st.position.lerpVectors(this.trayPos, to, k));
        setTimeout(() => this.group.remove(st), 1200);
      } else if (r.kind === 'lose') { net -= r.stake; }
      else if (r.kind === 'push' && r.remove && !r.note?.startsWith('moved')) { if (!bankless) this.bank.pay(this.id, r.stake, 'push', r.id); }
    }
    // re-render all stacks
    this.bets = this.t.bets;
    const ids = new Set([...Object.keys(this.stacks), ...Object.keys(this.t.bets)]);
    const losers = results.filter((r) => r.kind === 'lose').map((r) => this.stacks[r.id]).filter(Boolean);
    if (losers.length) { this.dealer?.pose('left', 0.8); const froms = losers.map((s) => s.position.clone()); await tween(400, (k) => losers.forEach((s, i) => s.position.lerpVectors(froms[i], this.trayPos, k))); this.dealer?.pose('left', 0); }
    for (const id of ids) this.renderStack(id);
    this.updateBetLabel();
    if (net > 0) audio.win();
    if (results.length) this.netToast(net, results.filter((r) => r.kind !== 'push' || r.note).slice(0, 4).map((r) => `${this.spotById(r.id)?.name ?? r.id.replace(/(\d+)$/, ' $1')} ${r.kind === 'push' ? r.note ?? 'push' : r.kind}`).join(', '));
    void TRUE_ODDS;
  }
}
