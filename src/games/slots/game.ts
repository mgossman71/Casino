import * as THREE from 'three';
import { Ctx } from '../shell';
import { Machine } from '../common/machine';
import { STRIPS, LINES, PAYS, SCATTER_PAY, THEMES, spin, evaluate, Sym, LineWin } from './rules';
import { audio } from '../../core/audio';
import { toast, fmt } from '../../ui/hud';

const LINE_BETS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
export class SlotMachine extends Machine {
  id: string; name: string;
  theme: (typeof THEMES)[number];
  lineBet = 100;
  offsets = [0, 0, 0, 0, 0]; spinning = false; stopsAt: number[] = []; stopTimes: number[] = []; spinStart = 0;
  wins: LineWin[] = []; lastWin = 0; scatterHit = false;
  rulesHtml: string;
  tutorial = [
    { text: '<b>Video slots</b>: choose a bet per line (10 lines are always active), then press Spin. Matching symbols from left to right on a payline win.' },
    { text: 'The <b>wild</b> symbol substitutes for any symbol except the scatter. Three or more <b>scatters</b> anywhere pay a multiple of your total bet.' },
    { text: 'Press <b>Spin</b> (or the space bar).', highlight: '.g-b-spin', waitFor: 'roundEnd' },
    { text: 'Slots are pure chance: this machine returns about 93.5% of the money played over the long run. No strategy changes that. Set a budget and enjoy!' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY: number, themeIdx: number, n: number) {
    const theme = THEMES[themeIdx % THEMES.length];
    super(ctx, at, rotY, (themeIdx * 0.23 + 0.02) % 1, theme.name);
    this.theme = theme;
    this.id = 'slots'; this.name = `${theme.name} Slots #${n}`;
    const ic = theme.icons as Record<Sym, string>;
    this.rulesHtml = `<h4>How it works</h4><p>5 reels, 3 rows, and <b>10 paylines</b> that are always active. Your total bet is 10 × your line bet. Wins pay left to right on consecutive reels starting from reel 1.</p>
      <h4>Pays (× line bet)</h4><table class="pay"><tr><th>Symbol</th><th>3</th><th>4</th><th>5</th></tr>${(Object.keys(PAYS) as Sym[]).filter((s) => s !== 'S').map((s) => `<tr><td>${ic[s]} ${s === 'W' ? '(WILD)' : ''}</td><td>${PAYS[s][0]}</td><td>${PAYS[s][1]}</td><td>${PAYS[s][2]}</td></tr>`).join('')}</table>
      <p>${ic.S} <b>Scatter</b>: pays anywhere on the screen: 3 = ${SCATTER_PAY[3]}×, 4 = ${SCATTER_PAY[4]}×, 5 = ${SCATTER_PAY[5]}× your total bet.</p>
      <h4>The math</h4><p>Return to player ≈93.5% (house edge ≈6.5%). Each spin is random and independent: a machine is never "due". "Near misses" are meaningless.</p>`;
  }
  protected attract(t: number) { this.drawReels(t, true); }
  protected render(t: number) { this.updateSpin(t); this.drawReels(t, false); }
  protected onOpen() {
    this.controls();
    this.coach.hint('Slots: pure luck', 'There is no skill in slots. Every spin is independent, and the machine pays back ≈93.5% over time. Smaller bets make your bankroll last longer. Set a loss limit before you start.');
    this.keyH = (e: KeyboardEvent) => { if (e.code === 'Space' && this.active) { e.preventDefault(); this.doSpin(); } };
    addEventListener('keydown', this.keyH);
  }
  private keyH?: (e: KeyboardEvent) => void;
  close() { super.close(); if (this.keyH) removeEventListener('keydown', this.keyH); }
  private controls() {
    this.setButtons([
      { id: 'minus', label: '− Bet', onClick: () => this.chg(-1) },
      { id: 'plus', label: '+ Bet', onClick: () => this.chg(1) },
      { id: 'spin', label: `Spin (${fmt(this.lineBet * 10)})`, gold: true, onClick: () => this.doSpin() },
    ]);
  }
  private chg(d: number) { const i = LINE_BETS.indexOf(this.lineBet); this.lineBet = LINE_BETS[Math.max(0, Math.min(LINE_BETS.length - 1, i + d))]; audio.chip(1); this.controls(); }
  private doSpin() {
    if (this.spinning) return;
    const bet = this.lineBet * 10;
    if (!this.bank.bet(this.id, bet)) return toast('Not enough money. Visit the Cashier.');
    const r = spin();
    this.stopsAt = r.stops; this.spinning = true; this.spinStart = performance.now(); this.wins = []; this.lastWin = 0;
    this.stopTimes = [0, 1, 2, 3, 4].map((i) => this.spinStart + 900 + i * 280);
    this.busy = true; audio.flip();
  }
  private updateSpin(t: number) {
    if (!this.spinning) return;
    let allStopped = true;
    for (let r = 0; r < 5; r++) {
      const L = STRIPS[r].length;
      if (t < this.stopTimes[r]) { this.offsets[r] = (this.offsets[r] + 0.9) % L; allStopped = false; }
      else if (this.offsets[r] !== this.stopsAt[r]) { this.offsets[r] = this.stopsAt[r]; audio.card(); }
    }
    if (allStopped) {
      this.spinning = false; this.busy = false;
      const grid = STRIPS.map((s, r) => [0, 1, 2].map((row) => s[(this.stopsAt[r] + row) % s.length]));
      const ev = evaluate(grid, this.lineBet);
      this.wins = ev.wins; this.lastWin = ev.total; this.scatterHit = ev.scatters >= 3;
      if (ev.total > 0) { this.bank.pay(this.id, ev.total, 'win'); audio.win(); if (ev.total >= this.lineBet * 10 * 10) toast(`<b style="font-size:26px">BIG WIN ${fmt(ev.total)}!</b>`, 3000); }
      this.coach.event('roundEnd');
    }
  }
  private drawReels(t: number, idle: boolean) {
    const g = this.g, W = this.screenW, H = this.screenH;
    const [c1, c2] = this.theme.colors;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, c1); bg.addColorStop(1, '#000'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = c2; g.font = 'bold 38px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(this.theme.name.toUpperCase(), W / 2, 34);
    const x0 = 40, y0 = 70, cw = 144, ch = 140;
    const ic = this.theme.icons as Record<Sym, string>;
    for (let r = 0; r < 5; r++) {
      g.fillStyle = '#f8f2e0'; g.fillRect(x0 + r * cw + 4, y0, cw - 8, ch * 3);
      const strip = STRIPS[r], L = strip.length;
      const off = idle ? (r * 7 + Math.floor(t / 4000)) % L : this.offsets[r];
      const base = Math.floor(off), frac = off - base;
      g.save(); g.beginPath(); g.rect(x0 + r * cw + 4, y0, cw - 8, ch * 3); g.clip();
      for (let k = -1; k < 4; k++) {
        const sym = strip[(base + k + L) % L];
        const y = y0 + (k - frac) * ch + ch / 2;
        g.fillStyle = sym === 'W' ? '#c9142a' : sym === 'S' ? '#1a5ab8' : '#333';
        g.font = `bold ${ic[sym].length > 2 ? 46 : 84}px Georgia, "Apple Color Emoji"`;
        g.fillText(ic[sym], x0 + r * cw + cw / 2, y + 4);
        if (sym === 'W') { g.font = 'bold 18px Georgia'; g.fillText('WILD', x0 + r * cw + cw / 2, y + 54); }
      }
      if (this.spinning && t < this.stopTimes[r]) { g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x0 + r * cw + 4, y0, cw - 8, ch * 3); }
      g.restore();
      g.strokeStyle = c2; g.lineWidth = 3; g.strokeRect(x0 + r * cw + 4, y0, cw - 8, ch * 3);
    }
    // winning paylines
    if (!this.spinning && this.wins.length) {
      const w = this.wins[Math.floor(t / 900) % this.wins.length];
      g.strokeStyle = `hsl(${(w.line * 37) % 360},90%,60%)`; g.lineWidth = 6; g.beginPath();
      LINES[w.line].forEach((row, r) => { const x = x0 + r * cw + cw / 2, y = y0 + row * ch + ch / 2; r ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 22px Georgia'; g.fillText(`Line ${w.line + 1}: ${w.count} × ${ic[w.sym]} pays ${fmt(w.win)}`, W / 2, y0 + ch * 3 + 22);
    } else if (this.scatterHit) { g.fillStyle = '#fff'; g.font = 'bold 22px Georgia'; g.fillText('SCATTER PAY!', W / 2, y0 + ch * 3 + 22); }
    // meters
    g.fillStyle = '#000a'; g.fillRect(0, H - 60, W, 60);
    g.font = 'bold 22px Georgia'; g.fillStyle = '#ffd77a';
    g.textAlign = 'left'; g.fillText(`CREDIT ${fmt(this.bank.cash)}`, 20, H - 30);
    g.textAlign = 'center'; g.fillText(idle ? 'PLAY ME!' : `BET ${fmt(this.lineBet * 10)}  (${fmt(this.lineBet)} × 10 lines)`, W / 2, H - 30);
    g.textAlign = 'right'; g.fillText(`WIN ${fmt(this.lastWin)}`, W - 20, H - 30);
  }
}
