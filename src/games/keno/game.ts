import * as THREE from 'three';
import { Ctx } from '../shell';
import { Machine } from '../common/machine';
import { KENO_PAY, hitProb, kenoRTP } from './rules';
import { randInt } from '../../rng';
import { audio } from '../../core/audio';
import { tween } from '../../core/tween';
import { toast, fmt } from '../../ui/hud';

const BETS = [100, 250, 500, 1000, 2500];
export class Keno extends Machine {
  id = 'keno'; name = 'Video Keno';
  picks = new Set<number>(); drawn: number[] = []; bet = 100; lastWin = 0; drawing = false;
  onDraw?: (drawn: number[]) => void;
  rulesHtml = `<h4>How to play</h4><ol><li>Pick 1 to 10 numbers ("spots") from 1–80 by clicking them on the screen, or press <b>Quick Pick</b>.</li><li>Choose your bet and press <b>Play</b>. The machine draws 20 numbers.</li><li>You're paid by how many of your spots were drawn ("catches"), using the pay table for the number of spots you picked.</li></ol>
  <h4>Pay table ("for 1" includes your bet)</h4><table class="pay"><tr><th>Spots</th><th>Catches → pays</th><th>Return</th></tr>${Object.entries(KENO_PAY).map(([s, t]) => `<tr><td>${s}</td><td>${Object.entries(t).map(([h, p]) => `${h}→${p}`).join(', ')}</td><td>${(kenoRTP(+s) * 100).toFixed(1)}%</td></tr>`).join('')}</table>
  <p>Keno has one of the highest house edges in the casino (roughly 20–35%), but you can win huge amounts for small bets.</p>`;
  tutorial = [
    { text: '<b>Keno</b> is a lottery-style game. Pick numbers, and the machine draws 20 of the 80.' },
    { text: 'Click some numbers on the screen (up to 10), or press <b>Quick Pick</b>.', waitFor: 'pick' },
    { text: 'Press <b>Play</b> to draw 20 numbers.', highlight: '.g-b-play', waitFor: 'roundEnd' },
    { text: 'The table at the right shows what each number of catches pays. Keno odds are long, so keep your bets small.' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY: number, n: number) { super(ctx, at, rotY, 0.08, 'KENO'); this.name = `Video Keno #${n}`; }
  protected attract(t: number) { this.draw(t, true); }
  protected render(t: number) { this.draw(t, false); }
  protected onOpen() { this.controls(); this.refreshCoach(); }
  private controls() {
    this.setButtons([
      { id: 'bet', label: `Bet ${fmt(this.bet)}`, onClick: () => { this.bet = BETS[(BETS.indexOf(this.bet) + 1) % BETS.length]; audio.chip(1); this.controls(); } },
      { id: 'clear', label: 'Clear', onClick: () => { this.picks.clear(); this.drawn = []; this.refreshCoach(); } },
      { id: 'qp', label: 'Quick Pick', onClick: () => { const n = this.picks.size || 6; this.picks.clear(); while (this.picks.size < n) this.picks.add(1 + randInt(80)); this.drawn = []; audio.card(); this.coach.event('pick'); this.refreshCoach(); } },
      { id: 'play', label: 'Play', gold: true, onClick: () => this.play() },
    ]);
  }
  protected refreshCoach() {
    const s = this.picks.size;
    if (!s) return this.coach.hint('Pick your spots', 'Choose 1–10 numbers. Which numbers you pick doesn\'t matter, since every number is equally likely, but how <b>many</b> you pick changes the pay table and the return.');
    const best = Object.entries(KENO_PAY).sort((a, b) => kenoRTP(+b[0]) - kenoRTP(+a[0]))[0][0];
    const rows = Object.entries(KENO_PAY[s]).map(([h, p]) => `${h} catches: 1 in ${Math.round(1 / hitProb(s, +h)).toLocaleString()} → pays ${p}`).join('<br>');
    this.coach.hint(`${s}-spot ticket returns ${(kenoRTP(s) * 100).toFixed(1)}%`, `${rows}<br><i>The best return on this machine is the ${best}-spot ticket (${(kenoRTP(+best) * 100).toFixed(1)}%).</i>`);
  }
  protected screenClick(x: number, y: number) {
    if (this.drawing) return;
    const c = Math.floor((x - 20) / 52), r = Math.floor((y - 70) / 52);
    if (c < 0 || c > 9 || r < 0 || r > 7) return;
    const n = r * 10 + c + 1;
    if (this.picks.has(n)) this.picks.delete(n); else if (this.picks.size < 10) this.picks.add(n); else return toast('Maximum 10 spots.');
    this.drawn = []; audio.card(); this.coach.event('pick'); this.refreshCoach();
  }
  private async play() {
    if (this.drawing) return;
    if (!this.picks.size) return toast('Pick at least one number.');
    if (!this.bank.bet(this.id, this.bet)) return toast('Not enough money.');
    this.drawing = true; this.busy = true; this.drawn = []; this.lastWin = 0;
    const pool = Array.from({ length: 80 }, (_, i) => i + 1);
    for (let i = 0; i < 20; i++) {
      const k = randInt(pool.length); this.drawn.push(pool.splice(k, 1)[0]);
      if (this.picks.has(this.drawn[i])) audio.chip(2); else audio.card();
      await tween(150, () => {});
    }
    const hits = this.drawn.filter((n) => this.picks.has(n)).length;
    const pay = (KENO_PAY[this.picks.size][hits] ?? 0) * this.bet;
    this.lastWin = pay;
    if (pay) { this.bank.pay(this.id, pay, 'win'); audio.win(); }
    toast(`${hits} of ${this.picks.size} caught${pay ? ` · You win ${fmt(pay)}` : ''}`, 2500);
    this.onDraw?.(this.drawn);
    this.drawing = false; this.busy = false; this.coach.event('roundEnd');
  }
  private draw(t: number, idle: boolean) {
    const g = this.g, W = this.screenW, H = this.screenH;
    g.fillStyle = '#05123a'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ff5544'; g.font = 'bold 34px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KENO', 280, 34);
    const dr = new Set(this.drawn);
    for (let n = 1; n <= 80; n++) {
      const r = Math.floor((n - 1) / 10), c = (n - 1) % 10, x = 20 + c * 52, y = 70 + r * 52;
      const picked = this.picks.has(n), hit = dr.has(n);
      const blink = idle && (Math.floor(t / 300) * 7 + n * 13) % 80 < 6;
      g.fillStyle = picked && hit ? '#1fbf4a' : hit || blink ? '#e0a415' : picked ? '#c9142a' : '#1a2a6a';
      g.beginPath(); g.roundRect(x, y, 48, 48, 8); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 20px Georgia'; g.fillText(String(n), x + 24, y + 25);
    }
    // pay table
    g.textAlign = 'left'; g.fillStyle = '#ffe94a'; g.font = 'bold 18px Georgia'; g.fillText(`${this.picks.size || '–'} SPOT PAYS`, 560, 80);
    if (this.picks.size) Object.entries(KENO_PAY[this.picks.size]).reverse().forEach(([h, p], i) => { g.fillStyle = '#fff'; g.fillText(`Catch ${h}: ${fmt(p * this.bet)}`, 560, 115 + i * 28); });
    g.fillStyle = '#ffd77a'; g.font = 'bold 20px Georgia';
    g.fillText(`CREDIT ${fmt(this.bank.cash)}`, 20, H - 22);
    g.textAlign = 'right'; g.fillText(`BET ${fmt(this.bet)}   WIN ${fmt(this.lastWin)}`, W - 20, H - 22);
    if (this.drawn.length) { g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(`Caught ${this.drawn.filter((n) => this.picks.has(n)).length}`, 560, 470); }
  }
}
