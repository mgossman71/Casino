import * as THREE from 'three';
import { Ctx } from '../shell';
import { Machine } from '../common/machine';
import { PAYTABLES, VPGame, vpHand, bestHold } from './rules';
import { Card, newDeck, cardName } from '../../cards/deck';
import { shuffle } from '../../rng';
import { cardFace, cardBack } from '../../assets/textures';
import { audio } from '../../core/audio';
import { toast, fmt } from '../../ui/hud';

const DENOMS = [0.25, 1, 5, 25, 100, 1000, 5000];
export class VideoPoker extends Machine {
  id = 'videopoker'; name: string;
  game: VPGame; denom = 1; coins = 5;
  hand: Card[] = []; held = [false, false, false, false, false]; deck: Card[] = [];
  phase: 'idle' | 'dealt' = 'idle'; result: string | null = null; lastWin = 0;
  advice: { mask: number; ev: number } | null = null;
  worker?: Worker; reqId = 0;
  get rulesHtml() {
    return `<h4>How to play</h4><ol><li>Choose a coin size and number of coins (1–5), then press <b>Deal</b>.</li><li>Click cards on the screen to <b>HOLD</b> the ones you want to keep.</li><li>Press <b>Draw</b>: the cards you didn't hold are replaced. Your final hand is paid from the pay table.</li></ol>
    <h4>${PAYTABLES[this.game].name}: pays per coin</h4><table class="pay">${PAYTABLES[this.game].rows.map(([n, p]) => `<tr><td>${n}</td><td>${n.includes('Royal') && !n.includes('Wild') ? '250 (800 with 5 coins)' : p}</td></tr>`).join('')}</table>
    ${this.game === 'deuces' ? '<p>All 2s are <b>wild</b>.</p>' : ''}
    <h4>Strategy</h4><p>Video poker is a game of skill: with perfect play these pay tables return <b>${this.game === 'jacks' ? '99.5%' : this.game === 'deuces' ? '100.8%' : '100.2%'}</b>. Always play <b>5 coins</b>, because the Royal Flush bonus is part of that return. The coach computes the mathematically best hold for every hand.</p>`;
  }
  tutorial = [
    { text: '<b>Video Poker</b> is draw poker against a pay table, not against anyone else. Make the best five-card hand you can.' },
    { text: 'Press <b>Deal</b> to get 5 cards.', highlight: '.g-b-deal', waitFor: 'deal' },
    { text: 'Click the cards on the screen that you want to <b>HOLD</b>. The coach shows the best hold (the one with the highest expected return).', waitFor: 'draw' },
    { text: 'Your new cards are in. The pay table at the top shows what you won. Unlike slots, your decisions matter here!' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY: number, game: VPGame, n: number) {
    super(ctx, at, rotY, game === 'jacks' ? 0.6 : game === 'deuces' ? 0.33 : 0.85, PAYTABLES[game].name.split(' (')[0]);
    this.game = game; this.name = `${PAYTABLES[game].name} #${n}`;
  }
  protected attract(t: number) { this.draw(t, true); }
  protected render(t: number) { this.draw(t, false); }
  protected onOpen() { this.controls(); this.refreshCoach(); }
  private controls() {
    if (this.phase === 'idle') this.setButtons([
      { id: 'denom', label: `Coin ${fmt(this.denom)}`, onClick: () => { this.denom = DENOMS[(DENOMS.indexOf(this.denom) + 1) % DENOMS.length]; audio.chip(1); this.controls(); } },
      { id: 'coins', label: `Coins: ${this.coins}`, onClick: () => { this.coins = (this.coins % 5) + 1; audio.chip(1); this.controls(); this.refreshCoach(); } },
      { id: 'deal', label: `Deal (${fmt(this.denom * this.coins)})`, gold: true, onClick: () => this.deal5() },
    ]);
    else this.setButtons([
      { id: 'best', label: 'Coach Hold', disabled: !this.advice || !this.coach.enabled, onClick: () => { if (this.advice) { this.held = this.held.map((_, i) => !!(this.advice!.mask & (1 << i))); audio.card(); } } },
      { id: 'draw', label: 'Draw', gold: true, onClick: () => this.draw5() },
    ]);
  }
  protected refreshCoach() {
    if (this.phase === 'idle') return this.coach.hint(this.coins < 5 ? '<span class="rec">Play 5 coins</span>' : 'Ready to deal', this.coins < 5 ? 'The Royal Flush pays 800 per coin only when you bet 5 coins (250 otherwise). Playing fewer coins costs you about 1.5% of return. Lower the coin size instead.' : 'Press Deal. After the deal, the coach computes the best cards to hold out of all 32 possible holds.');
    if (!this.advice) return this.coach.hint('Thinking…', 'The coach is working out the best hold.');
    const keep = this.hand.filter((_, i) => this.advice!.mask & (1 << i));
    this.coach.hint(`Best hold: <span class="rec">${keep.length ? keep.map((c) => c.rank.replace('T', '10') + { S: '♠', H: '♥', D: '♦', C: '♣' }[c.suit]).join(' ') : 'Discard all'}</span>`, `Expected return of this hold: <b>${this.advice.ev.toFixed(3)}</b> coins per coin bet. Out of all 32 possible holds, this one averages the most. Press <b>Coach Hold</b> to apply it.`);
  }
  private deal5() {
    if (!this.bank.bet(this.id, this.denom * this.coins)) return toast('Not enough money.');
    this.deck = shuffle(newDeck()); this.hand = this.deck.splice(0, 5); this.held = [false, false, false, false, false];
    this.phase = 'dealt'; this.result = vpHand(this.hand, this.game); this.lastWin = 0; this.advice = null;
    audio.card(); this.controls(); this.coach.event('deal'); this.refreshCoach();
    this.computeAdvice();
  }
  private computeAdvice() {
    const id = ++this.reqId;
    try {
      this.worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => { if (e.data.id === this.reqId) { this.advice = e.data; this.controls(); this.refreshCoach(); } };
      this.worker.postMessage({ id, hand: this.hand, game: this.game });
    } catch { this.advice = bestHold(this.hand, this.game); this.controls(); this.refreshCoach(); }
  }
  private async draw5() {
    const mask = this.held.reduce((m, h, i) => m | (h ? 1 << i : 0), 0);
    if (this.advice && mask !== this.advice.mask && this.coach.enabled) {
      const evs = (this.advice as unknown as { evs?: number[] }).evs;
      const mine = evs ? evs[mask].toFixed(3) : '?';
      if (!(await this.coach.warn('That isn\'t the best hold', `Your hold returns <b>${mine}</b> on average; the best hold returns <b>${this.advice.ev.toFixed(3)}</b>. Choose "Let me reconsider" and the coach will set the best hold for you.`))) { this.held = this.held.map((_, i) => !!(this.advice!.mask & (1 << i))); return; }
    }
    this.hand = this.hand.map((c, i) => (this.held[i] ? c : this.deck.shift()!));
    audio.card();
    this.result = vpHand(this.hand, this.game);
    const row = this.result ? PAYTABLES[this.game].rows.find((r) => r[0] === this.result)! : null;
    let per = row ? row[1] : 0;
    if (this.result && this.result.includes('Royal') && !this.result.includes('Wild') && this.coins < 5) per = 250;
    this.lastWin = per * this.coins * this.denom;
    if (this.lastWin) { this.bank.pay(this.id, this.lastWin, 'win'); audio.win(); }
    this.phase = 'idle'; this.advice = null; this.coach.event('draw'); this.coach.event('roundEnd'); this.controls(); this.refreshCoach();
  }
  protected screenClick(x: number, y: number) {
    if (this.phase !== 'dealt') return;
    if (y < 300 || y > 520) return;
    const i = Math.floor((x - 30) / 150); if (i < 0 || i > 4) return;
    this.held[i] = !this.held[i]; audio.card();
    toast(`${this.held[i] ? 'Holding' : 'Released'} ${cardName(this.hand[i])}`, 900);
  }
  private draw(t: number, idle: boolean) {
    const g = this.g, W = this.screenW, H = this.screenH;
    g.fillStyle = '#0a1a6e'; g.fillRect(0, 0, W, H);
    const rows = PAYTABLES[this.game].rows;
    g.font = 'bold 17px monospace'; g.textBaseline = 'middle';
    rows.forEach(([n, p], i) => {
      const y = 16 + i * 22, hit = this.result === n && this.phase === 'idle' && this.lastWin > 0;
      if (hit) { g.fillStyle = '#c9142a'; g.fillRect(20, y - 10, W - 40, 21); }
      g.fillStyle = '#ffe94a'; g.textAlign = 'left'; g.fillText(n.toUpperCase(), 30, y);
      g.textAlign = 'right';
      for (let c = 1; c <= 5; c++) g.fillText(String(n.includes('Royal') && !n.includes('Wild') && c === 5 ? 4000 : n.includes('Royal') && !n.includes('Wild') ? 250 * c : p * c), 380 + c * 80, y);
    });
    g.strokeStyle = '#ffe94a'; g.strokeRect(380 + this.coins * 80 - 70, 4, 78, rows.length * 22 + 2);
    const cards = idle || !this.hand.length ? null : this.hand;
    for (let i = 0; i < 5; i++) {
      const x = 30 + i * 150, y = 310;
      const img = (cards ? cardFace(cards[i]) : cardBack()).image as HTMLCanvasElement;
      g.drawImage(img, x, y, 140, 195);
      if (cards && this.held[i] && this.phase === 'dealt') { g.fillStyle = '#ffe94a'; g.font = 'bold 28px Georgia'; g.textAlign = 'center'; g.fillText('HELD', x + 70, y - 18); }
      if (cards && this.advice && this.phase === 'dealt' && this.coach.enabled && this.advice.mask & (1 << i)) { g.strokeStyle = '#4fbf7f'; g.lineWidth = 4; g.strokeRect(x - 3, y - 3, 146, 201); }
    }
    g.textAlign = 'center'; g.font = 'bold 30px Georgia'; g.fillStyle = '#fff';
    if (this.phase === 'idle' && this.hand.length && !idle) g.fillText(this.lastWin ? `${this.result!.toUpperCase()}  WIN ${fmt(this.lastWin)}` : 'GAME OVER', W / 2, 270);
    else if (this.phase === 'dealt') g.fillText(this.result ? this.result.toUpperCase() : 'CLICK CARDS TO HOLD', W / 2, 270);
    else if (idle) { g.globalAlpha = 0.5 + 0.5 * Math.sin(t / 400); g.fillText('PLAY VIDEO POKER', W / 2, 270); g.globalAlpha = 1; }
    g.font = 'bold 20px Georgia'; g.fillStyle = '#ffd77a';
    g.textAlign = 'left'; g.fillText(`CREDIT ${fmt(this.bank.cash)}`, 20, H - 22);
    g.textAlign = 'right'; g.fillText(`BET ${this.coins} × ${fmt(this.denom)}`, W - 20, H - 22);
  }
}
