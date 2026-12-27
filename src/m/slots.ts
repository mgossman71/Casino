/** Mobile video slots: 5×3 reels that spin and stop one by one, a bet stepper and a big SPIN button. */
import { spin as spinReels, evaluate, LINES, STRIPS, THEMES, PAYS, SCATTER_PAY, Sym } from '../games/slots/rules';
import { randInt } from '../rng';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, sleep, mtoast, sheet, buzz } from './kit';

const LINE_BETS = [0.1, 0.25, 1, 5, 25, 100, 500, 2500, 5000];
const PAD = 14; // filler symbols that scroll past before each reel stops

export function mobileSlots(ctx: GameCtx, themeIdx: number): MGame {
  const theme = THEMES[themeIdx];
  const icon = (s: Sym) => theme.icons[s];
  let lineBet = 1, busy = false, alive = true, auto = false;

  const t = new MTable(ctx.host, ctx.bank, {
    title: `${theme.name}`, sub: '5 reels · 10 lines · wild & scatter', chips: [], chip: 0, onBack: ctx.back,
    onRules: () => sheet(`${theme.name}: pays`, `<p>Your total bet is 10 × the line bet. Wins pay left to right along the 10 lines, as multiples of the line bet.</p><table>${(Object.keys(PAYS) as Sym[]).filter((s) => s !== 'S').map((s) => `<tr><td style="font-size:22px">${icon(s)}${s === 'W' ? ' <small>WILD</small>' : ''}</td><td>3: ${PAYS[s][0]}×</td><td>4: ${PAYS[s][1]}×</td><td>5: ${PAYS[s][2]}×</td></tr>`).join('')}</table><h4>Scatter ${icon('S')}</h4><p>Anywhere on the screen: 3 pay ${SCATTER_PAY[3]}×, 4 pay ${SCATTER_PAY[4]}×, 5 pay ${SCATTER_PAY[5]}× your total bet.</p><p>Wild ${icon('W')} stands in for every symbol except the scatter.</p>`),
  });
  t.showTray(false);
  t.felt.classList.add('sl');
  t.felt.style.setProperty('--sc1', theme.colors[0]); t.felt.style.setProperty('--sc2', theme.colors[1]);
  t.felt.innerHTML = `<div class="sl-sign">${theme.name.toUpperCase()}</div><div class="sl-machine"><div class="sl-reels"></div><svg class="sl-lines" viewBox="0 0 500 300" preserveAspectRatio="none"></svg></div><div class="sl-win"></div>`;
  const reelsEl = t.felt.querySelector('.sl-reels') as HTMLElement, linesSvg = t.felt.querySelector('.sl-lines') as SVGElement, winEl = t.felt.querySelector('.sl-win') as HTMLElement;
  const reels = [0, 1, 2, 3, 4].map(() => { const r = el('div', 'sl-reel', '<div class="sl-strip"></div>', reelsEl); return r.querySelector('.sl-strip') as HTMLElement; });
  const sizeCells = () => { const h = reelsEl.clientHeight / 3; if (h > 0) t.felt.style.setProperty('--cell', `${h}px`); };
  const ro = new ResizeObserver(sizeCells); ro.observe(reelsEl);
  let grid = spinReels().grid;
  const fill = (strip: HTMLElement, syms: Sym[]) => { strip.innerHTML = syms.map((s) => `<div class="sl-cell ${s === 'W' ? 'wild' : s === 'S' ? 'scat' : ''}">${icon(s)}</div>`).join(''); };
  reels.forEach((s, i) => fill(s, grid[i]));

  const controls = () => {
    const bet = lineBet * 10;
    t.bet(`Bet <b>${fmt(bet)}</b> <small>(${fmt(lineBet)} × 10 lines)</small>`);
    t.actions([
      { id: 'minus', label: '−', disabled: busy || lineBet === LINE_BETS[0], onClick: () => { lineBet = LINE_BETS[Math.max(0, LINE_BETS.indexOf(lineBet) - 1)]; controls(); } },
      { id: 'spin', label: auto ? 'STOP AUTO' : 'SPIN', gold: true, disabled: busy && !auto, onClick: () => { if (auto) { auto = false; controls(); } else void spin(); } },
      { id: 'plus', label: '+', disabled: busy || lineBet === LINE_BETS[LINE_BETS.length - 1], onClick: () => { lineBet = LINE_BETS[Math.min(LINE_BETS.length - 1, LINE_BETS.indexOf(lineBet) + 1)]; controls(); } },
      { id: 'auto', label: 'Auto ×10', disabled: busy, onClick: () => { auto = true; void autoplay(); } },
      { id: 'max', label: 'Max bet', disabled: busy, onClick: () => { lineBet = LINE_BETS.filter((b) => b * 10 <= ctx.bank.cash).pop() ?? LINE_BETS[0]; controls(); } },
    ]);
    t.hint('Pure luck', 'Slots have no strategy. Pick a bet you are comfortable losing and enjoy the ride.');
  };
  async function autoplay() { for (let i = 0; i < 10 && auto && alive; i++) { const ok = await spin(); if (!ok) break; await sleep(500); } auto = false; if (alive) controls(); }

  async function spin(): Promise<boolean> {
    if (busy) return false;
    const bet = lineBet * 10;
    if (!ctx.bank.bet('slots', bet)) { mtoast('Not enough money. Visit the Cashier.'); auto = false; return false; }
    busy = true; controls(); winEl.textContent = ''; linesSvg.innerHTML = ''; reelsEl.querySelectorAll('.sl-cell.hitc').forEach((c) => c.classList.remove('hitc'));
    const res = spinReels(); grid = res.grid;
    audio.chip(1);
    sizeCells(); const cellH = reelsEl.clientHeight / 3;
    reels.forEach((strip, i) => {
      const filler = Array.from({ length: PAD + i * 3 }, () => STRIPS[i][randInt(STRIPS[i].length)]);
      fill(strip, [...grid[i], ...filler, ...[...strip.querySelectorAll('.sl-cell')].slice(0, 3).map(() => STRIPS[i][randInt(STRIPS[i].length)])]);
      const travel = (filler.length + 3) * cellH;
      strip.style.transition = 'none'; strip.style.transform = `translateY(${-travel}px)`;
      void strip.offsetHeight;
      strip.style.transition = `transform ${0.9 + i * 0.28}s cubic-bezier(.25,.1,.25,1.12)`; strip.style.transform = 'translateY(0)';
    });
    for (let i = 0; i < 5; i++) { await sleep(i ? 280 : 900); audio.card(); buzz(8); }
    await sleep(250); if (!alive) return false;
    reels.forEach((s, i) => { s.style.transition = 'none'; fill(s, grid[i]); s.style.transform = 'translateY(0)'; });
    const ev = evaluate(grid, lineBet);
    if (ev.total > 0) {
      ctx.bank.pay('slots', ev.total, 'win'); audio.win?.(); buzz([20, 40, 20]);
      const cells = [...reelsEl.querySelectorAll('.sl-reel')].map((r) => [...r.querySelectorAll('.sl-cell')]);
      for (const w of ev.wins) {
        const ln = LINES[w.line];
        for (let r = 0; r < w.count; r++) cells[r][ln[r]].classList.add('hitc');
        const pts = ln.map((row, reel) => `${reel * 100 + 50},${row * 100 + 50}`).join(' ');
        linesSvg.insertAdjacentHTML('beforeend', `<polyline points="${pts}" />`);
      }
      if (ev.scatterWin) cells.forEach((col) => col.forEach((c, i) => { if (grid[cells.indexOf(col)][i] === 'S') c.classList.add('hitc'); }));
      const big = ev.total >= bet * 10;
      winEl.innerHTML = `<b class="${big ? 'big' : ''}">${big ? 'BIG WIN ' : 'WIN '}${fmt(ev.total)}</b>`;
    } else winEl.innerHTML = '<span>No win this time</span>';
    busy = false; if (!auto) controls();
    return true;
  }

  controls();
  return { dispose() { alive = false; auto = false; ro.disconnect(); t.dispose(); } };
}
