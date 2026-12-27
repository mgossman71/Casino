/** Mobile Sic Bo, Big Six Wheel and Video Keno. */
import { sicboBets, settleSB, SBBet, TOTAL_PAY } from '../games/sicbo/rules';
import { WHEEL, SEG_TYPES, edgeFor } from '../games/bigsix/rules';
import { KENO_PAY, kenoRTP } from '../games/keno/rules';
import { randInt, shuffle } from '../rng';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, BetSpots, sleep, resultBanner, lastLine, mtoast, sheet, buzz } from './kit';

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = (v: number, cls = '') => `<div class="cr-die ${cls}">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`;
const mini = (v: number) => `<span class="sb-mini">${die(v, 'w')}</span>`;

// ---------------------------------------------------------------- Sic Bo
export function mobileSicBo(ctx: GameCtx): MGame {
  const lim = { min: 5, max: 200_000 };
  const defs = new Map(sicboBets().map((d) => [d.id, d] as [string, SBBet]));
  const t = new MTable(ctx.host, ctx.bank, { title: 'Sic Bo', sub: `${fmt(lim.min)} – ${fmt(lim.max)} · three dice`, chips: [5, 25, 100, 1000, 10000, 100000], chip: 25, onBack: ctx.back,
    onRules: () => sheet('Sic Bo', `<p>Three dice are shaken under a dome. Bet on what they will show.</p><table><tr><td>Small (4-10) / Big (11-17)</td><td>1 to 1 · lose on any triple</td></tr><tr><td>Odd / Even</td><td>1 to 1 · lose on any triple</td></tr><tr><td>Single number</td><td>1:1 per die showing it</td></tr><tr><td>Double</td><td>10 to 1</td></tr><tr><td>Specific triple</td><td>180 to 1</td></tr><tr><td>Any triple</td><td>30 to 1</td></tr><tr><td>Two-dice combination</td><td>5 to 1</td></tr>${Object.entries(TOTAL_PAY).filter(([k]) => Number(k) <= 10).map(([k, v]) => `<tr><td>Total ${k} or ${21 - Number(k)}</td><td>${v} to 1</td></tr>`).join('')}</table><p>Coach tip: Small, Big, Odd and Even have the lowest house edge (2.78%).</p>`) });
  t.felt.classList.add('sb');
  t.felt.innerHTML = `<div class="sb-dome"><div class="sb-dice">${die(4, 'w')}${die(5, 'w')}${die(6, 'w')}</div></div><div class="sb-board"></div>`;
  const diceEl = t.felt.querySelector('.sb-dice') as HTMLElement, board = t.felt.querySelector('.sb-board') as HTMLElement;
  const b = new BetSpots(t, ctx.bank, lim);
  const sec = (title: string, cls: string) => { el('h5', '', title, board); return el('div', `sb-grid ${cls}`, '', board); };
  const g1 = sec('Even-money bets · 2.78% edge', 'c4'); b.add(g1, 'small', 'SMALL', '4–10'); b.add(g1, 'odd', 'ODD'); b.add(g1, 'even', 'EVEN'); b.add(g1, 'big', 'BIG', '11–17');
  const g2 = sec('Single number · 1:1 per die', 'c6'); for (let n = 1; n <= 6; n++) b.add(g2, `single${n}`, mini(n));
  const g3 = sec('Totals', 'c7'); for (let s = 4; s <= 17; s++) b.add(g3, `total${s}`, String(s), `${TOTAL_PAY[s]}:1`);
  const g4 = sec('Doubles · 10:1', 'c6'); for (let n = 1; n <= 6; n++) b.add(g4, `double${n}`, `${mini(n)}${mini(n)}`);
  const g5 = sec('Triples · 180:1 · any triple 30:1', 'c7'); for (let n = 1; n <= 6; n++) b.add(g5, `triple${n}`, `${n}${n}${n}`); b.add(g5, 'anytriple', 'ANY');
  const g6 = sec('Combinations · 5:1', 'c5'); for (let a = 1; a <= 6; a++) for (let c = a + 1; c <= 6; c++) b.add(g6, `combo${a}${c}`, `${a}–${c}`);
  let alive = true;
  b.onChange = () => { if (b.locked) return; t.bet(b.total() ? `Total bet <b>${fmt(b.total())}</b>` : 'Pick a chip, then tap the board'); t.actions(b.buttons({ label: 'ROLL', disabled: b.total() < lim.min, onClick: () => void roll() })); t.hint('Place your bets', 'Big and Small are the best bets on the table. Scroll for totals, doubles, triples and combinations.'); };
  async function roll() {
    if (!b.take('sicbo')) return;
    t.showTray(false); t.actions([]); t.hint('');
    const d = [randInt(6) + 1, randInt(6) + 1, randInt(6) + 1];
    diceEl.classList.add('rolling'); buzz([10, 30, 10, 30, 10]);
    for (let i = 0; i < 10; i++) { diceEl.innerHTML = die(randInt(6) + 1, 'w') + die(randInt(6) + 1, 'w') + die(randInt(6) + 1, 'w'); audio.card(); await sleep(75); }
    diceEl.innerHTML = d.map((v) => die(v, 'w')).join(''); diceEl.classList.remove('rolling'); if (!alive) return;
    let paid = 0; for (const [k, s] of Object.entries(b.bets)) { const r = settleSB(defs.get(k)!, s, d); paid += r; if (r) b.spots.get(k)?.classList.add('hit'); }
    const staked = b.total(); if (paid > 0) ctx.bank.pay('sicbo', paid, 'win');
    const sum = d[0] + d[1] + d[2];
    resultBanner(t.felt, paid - staked, `${d.join(' · ')} = ${sum}`);
    await sleep(1600); if (!alive) return;
    b.spots.forEach((s) => s.classList.remove('hit')); b.end(); t.showTray(true); lastLine(t, paid - staked, 'Last roll');
  }
  b.refresh();
  return { dispose() { alive = false; t.dispose(); } };
}

// ---------------------------------------------------------------- Big Six
function drawBig6(cv: HTMLCanvasElement) {
  const S = cv.width, g = cv.getContext('2d')!, c = S / 2, R = S / 2 - 8, n = WHEEL.length, seg = (Math.PI * 2) / n;
  g.beginPath(); g.arc(c, c, R + 4, 0, Math.PI * 2); g.fillStyle = '#3a1c08'; g.fill(); g.lineWidth = 8; g.strokeStyle = '#e8c779'; g.stroke();
  WHEEL.forEach((s, i) => {
    const a0 = -Math.PI / 2 + i * seg - seg / 2;
    g.beginPath(); g.moveTo(c, c); g.arc(c, c, R, a0, a0 + seg); g.closePath(); g.fillStyle = s.color; g.fill(); g.strokeStyle = '#e8c779'; g.lineWidth = 1.5; g.stroke();
    g.save(); g.translate(c, c); g.rotate(i * seg); g.fillStyle = s.id === 's1' ? '#1a1208' : '#fff';
    g.font = `700 ${s.label.length > 3 ? S * 0.028 : S * 0.042}px "Cinzel", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.translate(0, -R * 0.78); g.rotate(-Math.PI / 2); g.fillText(s.label, 0, 0); g.restore();
  });
  const hub = g.createRadialGradient(c - 10, c - 10, 4, c, c, R * 0.25); hub.addColorStop(0, '#fff0b8'); hub.addColorStop(1, '#8a5a1c');
  g.beginPath(); g.arc(c, c, R * 0.22, 0, Math.PI * 2); g.fillStyle = hub; g.fill();
  g.fillStyle = '#3a1c08'; g.font = `700 ${S * 0.045}px "Cinzel", Georgia, serif`; g.textAlign = 'center'; g.fillText('BIG SIX', c, c + S * 0.015);
}
export function mobileBigSix(ctx: GameCtx): MGame {
  const lim = { min: 1, max: 50_000 };
  const t = new MTable(ctx.host, ctx.bank, { title: 'Big Six Wheel', sub: `${fmt(lim.min)} – ${fmt(lim.max)} · 54 spaces`, chips: [1, 5, 25, 100, 1000, 10000], chip: 5, onBack: ctx.back,
    onRules: () => sheet('Big Six Wheel', `<p>Bet on the symbol the wheel stops on. Each pays its number to 1.</p><table>${Object.values(SEG_TYPES).map((s) => `<tr><td>${s.label}</td><td>${WHEEL.filter((w) => w.id === s.id).length} of 54</td><td>${s.pays} to 1</td><td>${(edgeFor(s.id) * 100).toFixed(1)}% edge</td></tr>`).join('')}</table><p>Every Big Six bet has a high house edge; $1 is the least bad.</p>`) });
  t.felt.classList.add('b6');
  t.felt.innerHTML = `<div class="b6-wheelbox"><div class="b6-ptr">▼</div><canvas class="b6-wheel" width="600" height="600"></canvas></div><div class="b6-spots"></div>`;
  const cv = t.felt.querySelector('.b6-wheel') as HTMLCanvasElement; drawBig6(cv);
  const b = new BetSpots(t, ctx.bank, lim);
  const grid = t.felt.querySelector('.b6-spots') as HTMLElement;
  for (const s of Object.values(SEG_TYPES)) { const sp = b.add(grid, s.id, s.label, `${s.pays} : 1`); sp.style.setProperty('--seg', s.color); if (s.id === 's1') sp.classList.add('light'); }
  let angle = 0, alive = true;
  b.onChange = () => { if (b.locked) return; t.bet(b.total() ? `Total bet <b>${fmt(b.total())}</b>` : 'Pick a chip, then tap a symbol'); t.actions(b.buttons({ label: 'SPIN', disabled: !b.total(), onClick: () => void spin() })); t.hint('Just for fun', 'Every Big Six bet has a house edge of 11% or more. The $1 symbol is the least bad bet.'); };
  async function spin() {
    if (!b.take('bigsix')) return;
    t.showTray(false); t.actions([]); t.hint('');
    const idx = randInt(WHEEL.length), seg = 360 / WHEEL.length, res = WHEEL[idx];
    angle = angle - (angle % 360) + 360 * 6 - idx * seg + (Math.random() - 0.5) * seg * 0.6;
    cv.style.transform = `rotate(${angle}deg)`;
    for (let i = 0; i < 26; i++) { await sleep(60 + i * 6); audio.card(); }
    await sleep(500); if (!alive) return;
    const stake = b.bets[res.id] ?? 0, paid = stake ? stake * (res.pays + 1) : 0, staked = b.total();
    if (paid) { ctx.bank.pay('bigsix', paid, 'win'); b.spots.get(res.id)?.classList.add('hit'); }
    resultBanner(t.felt, paid - staked, res.label);
    await sleep(1600); if (!alive) return;
    b.spots.forEach((s) => s.classList.remove('hit')); b.end(); t.showTray(true); lastLine(t, paid - staked, 'Last spin');
  }
  b.refresh();
  return { dispose() { alive = false; t.dispose(); } };
}

// ---------------------------------------------------------------- Video Keno
const KBETS = [1, 5, 25, 100, 500, 2500];
let kenoPicks = new Set<number>();
export function mobileKeno(ctx: GameCtx): MGame {
  const t = new MTable(ctx.host, ctx.bank, { title: 'Video Keno', sub: 'Pick 1–10 numbers · 20 are drawn', chips: [], chip: 0, onBack: ctx.back,
    onRules: () => { const n = Math.max(1, kenoPicks.size); sheet('Keno pays', `<p>Pick 1 to 10 numbers. The machine draws 20 of 80. Pays depend on how many of your numbers are drawn (pays shown are "for 1": the total you get back per $1 bet).</p><h4>With ${n} pick${n > 1 ? 's' : ''}</h4><table>${Object.entries(KENO_PAY[n]).sort((a, b) => Number(b[0]) - Number(a[0])).map(([h, p]) => `<tr><td>Catch ${h}</td><td>${p} for 1</td></tr>`).join('')}</table><p>Return with ${n} pick${n > 1 ? 's' : ''}: ${(kenoRTP(n) * 100).toFixed(1)}%.</p>`); } });
  t.showTray(false); t.felt.classList.add('kn');
  t.felt.innerHTML = `<div class="kn-grid"></div><div class="kn-pay"></div>`;
  const grid = t.felt.querySelector('.kn-grid') as HTMLElement, payEl = t.felt.querySelector('.kn-pay') as HTMLElement;
  const cells: HTMLElement[] = [];
  let bet = 5, busy = false, alive = true;
  for (let n = 1; n <= 80; n++) {
    const c = el('button', 'kn-c', String(n), grid); cells.push(c);
    c.addEventListener('click', () => { if (busy) return; clearDraw(); if (kenoPicks.has(n)) kenoPicks.delete(n); else if (kenoPicks.size < 10) kenoPicks.add(n); else return mtoast('Up to 10 numbers.'); buzz(); audio.chip(1); render(); });
  }
  const clearDraw = () => cells.forEach((c) => c.classList.remove('drawn', 'hit'));
  function render() {
    cells.forEach((c, i) => c.classList.toggle('pick', kenoPicks.has(i + 1)));
    const n = kenoPicks.size;
    payEl.innerHTML = n ? Object.entries(KENO_PAY[n]).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 5).map(([h, p]) => `<span>Catch ${h}: <b>${fmt(p * bet)}</b></span>`).join('') : '<span>Tap 1 to 10 numbers</span>';
    t.bet(`Bet <b>${fmt(bet)}</b> · ${n} pick${n === 1 ? '' : 's'}`);
    t.actions([
      { id: 'quick', label: 'Quick pick', disabled: busy, onClick: () => { clearDraw(); kenoPicks = new Set(shuffle(Array.from({ length: 80 }, (_, i) => i + 1)).slice(0, Math.max(n, 6))); render(); } },
      { id: 'bet', label: `Bet ${fmt(bet)}`, disabled: busy, onClick: () => { bet = KBETS[(KBETS.indexOf(bet) + 1) % KBETS.length]; render(); } },
      { id: 'play', label: 'PLAY', gold: true, disabled: busy || !n, onClick: () => void play() },
      { id: 'clear', label: 'Clear', disabled: busy || !n, onClick: () => { kenoPicks = new Set(); clearDraw(); render(); } },
    ]);
    if (!busy) t.hint(n ? `${n} pick${n === 1 ? '' : 's'}: ${(kenoRTP(n) * 100).toFixed(0)}% return` : 'Pick your numbers', n ? 'Keno is pure luck. Keep your bets small; the big prizes are rare.' : 'Tap up to 10 numbers, or use Quick pick.');
  }
  async function play() {
    const n = kenoPicks.size; if (!n || busy) return;
    if (!ctx.bank.bet('keno', bet)) return mtoast('Not enough money.');
    busy = true; clearDraw(); render(); t.hint('');
    const draw = shuffle(Array.from({ length: 80 }, (_, i) => i + 1)).slice(0, 20);
    let hits = 0;
    for (const d of draw) { const c = cells[d - 1]; c.classList.add('drawn'); if (kenoPicks.has(d)) { c.classList.add('hit'); hits++; buzz(15); audio.chip(1); } else audio.card(); await sleep(110); if (!alive) return; }
    const per = KENO_PAY[n][hits] ?? 0, paid = per * bet;
    if (paid) ctx.bank.pay('keno', paid, 'win');
    resultBanner(t.felt, paid - bet, `CAUGHT ${hits} OF ${n}`);
    busy = false; render(); lastLine(t, paid - bet, 'Last game');
  }
  render();
  return { dispose() { alive = false; t.dispose(); } };
}
