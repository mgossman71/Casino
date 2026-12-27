/** Mobile Roulette (European / American): spinning wheel on top, a vertical betting board that fits a phone. */
import { allBets, settle, EU_WHEEL, US_WHEEL, colorOf, numName, Variant, BetDef } from '../games/roulette/rules';
import { randInt } from '../rng';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, sleep, resultBanner, mtoast, sheet, spotChip, onSpot } from './kit';

const MAX = 100_000, MIN = 1;

export function drawWheel(cv: HTMLCanvasElement, wheel: number[]) {
  const S = cv.width, g = cv.getContext('2d')!, c = S / 2, R = S / 2 - 6, n = wheel.length, seg = (Math.PI * 2) / n;
  g.clearRect(0, 0, S, S);
  const rim = g.createRadialGradient(c, c * 0.7, 10, c, c, R); rim.addColorStop(0, '#8a5a2a'); rim.addColorStop(1, '#2a1406');
  g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fillStyle = rim; g.fill(); g.lineWidth = 5; g.strokeStyle = '#e8c779'; g.stroke();
  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + i * seg - seg / 2, a1 = a0 + seg, num = wheel[i];
    g.beginPath(); g.moveTo(c, c); g.arc(c, c, R * 0.9, a0, a1); g.closePath();
    g.fillStyle = colorOf(num) === 'green' ? '#0f8a3c' : colorOf(num) === 'red' ? '#c1121f' : '#141414'; g.fill();
    g.strokeStyle = '#e8c779'; g.lineWidth = 1.2; g.stroke();
    g.save(); g.translate(c, c); g.rotate(i * seg); g.fillStyle = '#fff'; g.font = `700 ${S * 0.045}px "EB Garamond", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(numName(num), 0, -R * 0.8); g.restore();
  }
  const cone = g.createRadialGradient(c - 20, c - 20, 5, c, c, R * 0.6); cone.addColorStop(0, '#c08a4c'); cone.addColorStop(1, '#3a1c08');
  g.beginPath(); g.arc(c, c, R * 0.6, 0, Math.PI * 2); g.fillStyle = cone; g.fill(); g.strokeStyle = '#e8c779'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#e8c779'; for (let i = 0; i < 4; i++) { g.save(); g.translate(c, c); g.rotate((i * Math.PI) / 2 + 0.3); g.fillRect(-4, -R * 0.48, 8, R * 0.48); g.restore(); }
  g.beginPath(); g.arc(c, c, R * 0.1, 0, Math.PI * 2); g.fill();
}

/** The phone betting board: zero(s), 1-36 in three columns, columns, dozens and even-money bets. */
export function rouletteBoard(board: HTMLElement, variant: Variant, add: (id: string) => void, remove: (id: string) => void) {
  const spots = new Map<string, HTMLElement>();
  const spot = (parent: HTMLElement, bid: string, label: string, cls: string) => {
    const s = el('button', `rl-s ${cls}`, `<span>${label}</span>`, parent); spots.set(bid, s);
    onSpot(s, () => add(bid), () => remove(bid)); return s;
  };
  const zeros = el('div', `rl-zeros n${variant === 'eu' ? 1 : 2}`, '', board);
  spot(zeros, 's0', '0', 'green'); if (variant === 'us') spot(zeros, 's37', '00', 'green');
  const grid = el('div', 'rl-grid', '', board);
  for (let r = 0; r < 12; r++) for (let c = 1; c <= 3; c++) { const n = r * 3 + c; spot(grid, `s${n}`, String(n), colorOf(n)); }
  const cols = el('div', 'rl-row3', '', board); ['col1', 'col2', 'col3'].forEach((k) => spot(cols, k, '2 to 1', 'out'));
  const doz = el('div', 'rl-row3', '', board); [['d1', '1st 12'], ['d2', '2nd 12'], ['d3', '3rd 12']].forEach(([k, l]) => spot(doz, k, l, 'out'));
  const even = el('div', 'rl-row3', '', board); [['low', '1–18'], ['even', 'EVEN'], ['red', '◆'], ['black', '◆'], ['odd', 'ODD'], ['high', '19–36']].forEach(([k, l]) => spot(even, k, l, `out ${k === 'red' ? 'redd' : k === 'black' ? 'blackd' : ''}`));
  return spots;
}

export function mobileRoulette(ctx: GameCtx, variant: Variant): MGame {
  const id = variant === 'eu' ? 'roulette-eu' : 'roulette-us';
  const wheel = variant === 'eu' ? EU_WHEEL : US_WHEEL;
  const defs = new Map(allBets(variant).map((d) => [d.id, d] as [string, BetDef]));
  let bets: Record<string, number> = {}, last: Record<string, number> = {}, busy = false, alive = true, angle = 0;
  const history: number[] = [];

  const t = new MTable(ctx.host, ctx.bank, {
    title: variant === 'eu' ? 'European Roulette' : 'American Roulette', sub: `${fmt(MIN)} – ${fmt(MAX)} per spot · ${variant === 'eu' ? 'single zero, 2.7% edge' : 'double zero, 5.26% edge'}`,
    chips: [1, 5, 25, 100, 1000, 25000], chip: 5, onBack: ctx.back,
    onRules: () => sheet('Roulette payouts', `<table><tr><td>Straight up (one number)</td><td>35 to 1</td></tr><tr><td>Dozen or column</td><td>2 to 1</td></tr><tr><td>Red/Black, Odd/Even, 1-18/19-36</td><td>1 to 1</td></tr></table><h4>How to bet</h4><p>Pick a chip, then tap a number or an outside bet. Tap again to add more; press and hold to remove a chip. Splits and corners are on the desktop version.</p><h4>Odds</h4><p>${variant === 'eu' ? 'One zero: the house edge is 2.7% on every bet.' : 'Two zeros: the house edge is 5.26% (7.89% on the top line). European roulette is the better deal.'}</p>`),
  });
  t.felt.classList.add('rl');
  t.felt.innerHTML = `<div class="rl-top"><div class="rl-wheelbox"><div class="rl-ptr">▼</div><canvas class="rl-wheel" width="520" height="520"></canvas><div class="rl-ball"></div></div><div class="rl-hist"></div></div><div class="rl-board"></div>`;
  const cv = t.felt.querySelector('.rl-wheel') as HTMLCanvasElement, ball = t.felt.querySelector('.rl-ball') as HTMLElement, histEl = t.felt.querySelector('.rl-hist') as HTMLElement;
  drawWheel(cv, wheel);
  const board = t.felt.querySelector('.rl-board') as HTMLElement;
  const spots = rouletteBoard(board, variant, (k) => add(k), (k) => remove(k));

  const total = () => Object.values(bets).reduce((a, b) => a + b, 0);
  const refresh = () => {
    for (const [k, s] of spots) spotChip(s, bets[k] ?? 0);
    t.bet(total() ? `Total bet <b>${fmt(total())}</b>` : 'Pick a chip, then tap the board');
    controls();
  };
  function add(k: string) {
    if (busy) return;
    if ((bets[k] ?? 0) + t.chip > MAX) return mtoast(`Table maximum is ${fmt(MAX)} per spot.`);
    if (total() + t.chip > ctx.bank.cash) return mtoast('Not enough money in your bankroll.');
    bets[k] = (bets[k] ?? 0) + t.chip; audio.chip(1); refresh();
  }
  function remove(k: string) { if (busy || !bets[k]) return; bets[k] = Math.max(0, bets[k] - t.chip); if (!bets[k]) delete bets[k]; refresh(); }
  function controls() {
    const tt = total(), lt = Object.values(last).reduce((a, b) => a + b, 0);
    t.actions([
      { id: 'clear', label: 'Clear', disabled: busy || !tt, onClick: () => { bets = {}; refresh(); } },
      { id: 'rebet', label: 'Rebet', disabled: busy || tt > 0 || !lt || lt > ctx.bank.cash, onClick: () => { bets = { ...last }; refresh(); } },
      { id: 'spin', label: 'SPIN', gold: true, disabled: busy || !tt, onClick: () => void spin() },
    ]);
    if (!busy) t.hint(tt ? 'Ready to spin' : 'Place your bets', tt ? 'Every roulette bet has the same house edge, so bet what you enjoy.' : 'Outside bets (red/black, odd/even) win almost half the time; a single number pays 35 to 1.');
  }

  async function spin() {
    const tt = total(); if (busy || !tt) return;
    if (!ctx.bank.bet(id, tt)) return mtoast('Not enough money.');
    busy = true; last = { ...bets }; controls(); t.hint(''); t.showTray(false);
    const idx = randInt(wheel.length), result = wheel[idx];
    const seg = 360 / wheel.length;
    angle = angle - (angle % 360) + 360 * 5 - idx * seg + (Math.random() - 0.5) * seg * 0.5;
    ball.classList.remove('on'); cv.style.transform = `rotate(${angle}deg)`;
    await sleep(4300); if (!alive) return;
    ball.classList.add('on'); audio.chip(2);
    let paid = 0; for (const [k, s] of Object.entries(bets)) paid += settle(defs.get(k)!, s, result);
    if (paid > 0) ctx.bank.pay(id, paid, 'win');
    history.unshift(result); histEl.innerHTML = history.slice(0, 12).map((n) => `<span class="${colorOf(n)}">${numName(n)}</span>`).join('');
    spots.get(`s${result}`)?.classList.add('hit');
    resultBanner(t.felt, paid - tt, `${numName(result)} ${colorOf(result).toUpperCase()}`);
    await sleep(1600); if (!alive) return;
    spots.get(`s${result}`)?.classList.remove('hit');
    bets = {}; busy = false; t.showTray(true); refresh();
    t.bet(`Last spin: <b class="${paid - tt >= 0 ? 'pos' : 'neg'}">${paid - tt >= 0 ? '+' : '−'}${fmt(Math.abs(paid - tt))}</b>`);
  }

  refresh();
  return { dispose() { alive = false; t.dispose(); } };
}
