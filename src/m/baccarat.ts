/** Mobile Baccarat / Mini Baccarat: big Player · Tie · Banker spots, cards dealt in real order, bead-road history. */
import { Shoe } from '../cards/deck';
import { playCoup, settleBac, bacTotal } from '../games/baccarat/rules';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, cardEl, sleep, resultBanner, mtoast, sheet, spotChip, onSpot } from './kit';

export function mobileBaccarat(ctx: GameCtx, mini: boolean): MGame {
  const id = mini ? 'minibac' : 'baccarat';
  const lim = mini ? { min: 10, max: 500_000 } : { min: 25, max: 1_000_000 };
  const shoe = new Shoe(8, 0.85);
  let bets: Record<string, number> = {}, last: Record<string, number> = {}, busy = false, alive = true;
  const road: ('P' | 'B' | 'T')[] = [];

  const t = new MTable(ctx.host, ctx.bank, {
    title: mini ? 'Mini Baccarat' : 'Baccarat', sub: `${fmt(lim.min)} – ${fmt(lim.max)} · Banker pays 1:1 less 5%`,
    chips: [5, 25, 100, 1000, 10000, 100000], chip: 25, onBack: ctx.back,
    onRules: () => sheet('Baccarat', `<p>Bet on which hand finishes closest to 9: <b>Player</b> or <b>Banker</b>. Cards count face value; tens and faces count 0; only the last digit of the total matters. The dealer draws third cards by fixed rules, so there are no decisions to make.</p><table><tr><td>Player</td><td>1 to 1</td><td>1.24% edge</td></tr><tr><td>Banker</td><td>1 to 1 less 5%</td><td>1.06% edge</td></tr><tr><td>Tie</td><td>8 to 1</td><td>14.4% edge</td></tr><tr><td>Player / Banker pair</td><td>11 to 1</td><td>10.4% edge</td></tr></table><p>Coach tip: Banker is the best bet on the table; skip the Tie.</p>`),
  });
  t.felt.classList.add('bc');
  t.felt.innerHTML = `<div class="bc-hands"><div class="bc-hand p"><h4>PLAYER</h4><div class="bc-cards"></div><div class="bj-total"></div></div><div class="bc-hand b"><h4>BANKER</h4><div class="bc-cards"></div><div class="bj-total"></div></div></div>
    <div class="bc-road"></div><div class="bc-spots"></div>`;
  const hands = { P: t.felt.querySelector('.bc-hand.p') as HTMLElement, B: t.felt.querySelector('.bc-hand.b') as HTMLElement };
  const roadEl = t.felt.querySelector('.bc-road') as HTMLElement, spotsEl = t.felt.querySelector('.bc-spots') as HTMLElement;
  const spots = new Map<string, HTMLElement>();
  const mk = (k: string, label: string, sub: string, cls: string, parent = spotsEl) => {
    const s = el('button', `bc-s ${cls}`, `<b>${label}</b><small>${sub}</small>`, parent); spots.set(k, s); onSpot(s, () => add(k), () => remove(k));
  };
  const pairs = el('div', 'bc-pairs', '', spotsEl);
  mk('ppair', 'P PAIR', '11 : 1', 'pair', pairs); mk('tie', 'TIE', '8 : 1', 'tie', pairs); mk('bpair', 'B PAIR', '11 : 1', 'pair', pairs);
  const main = el('div', 'bc-main', '', spotsEl);
  mk('player', 'PLAYER', '1 : 1', 'player', main); mk('banker', 'BANKER', '1 : 1 less 5%', 'banker', main);

  const total = () => Object.values(bets).reduce((a, b) => a + b, 0);
  const refresh = () => { for (const [k, s] of spots) spotChip(s, bets[k] ?? 0); t.bet(total() ? `Total bet <b>${fmt(total())}</b>` : 'Pick a chip, then tap Player or Banker'); controls(); };
  function add(k: string) {
    if (busy) return;
    if ((bets[k] ?? 0) + t.chip > lim.max) return mtoast(`Table maximum is ${fmt(lim.max)}.`);
    if (total() + t.chip > ctx.bank.cash) return mtoast('Not enough money.');
    bets[k] = (bets[k] ?? 0) + t.chip; audio.chip(1); refresh();
  }
  function remove(k: string) { if (busy || !bets[k]) return; bets[k] = Math.max(0, bets[k] - t.chip); if (!bets[k]) delete bets[k]; refresh(); }
  function controls() {
    const tt = total(), lt = Object.values(last).reduce((a, b) => a + b, 0);
    t.actions([
      { id: 'clear', label: 'Clear', disabled: busy || !tt, onClick: () => { bets = {}; refresh(); } },
      { id: 'rebet', label: 'Rebet', disabled: busy || tt > 0 || !lt || lt > ctx.bank.cash, onClick: () => { bets = { ...last }; refresh(); } },
      { id: 'deal', label: 'DEAL', gold: true, disabled: busy || tt < lim.min, onClick: () => void deal() },
    ]);
    if (!busy) t.hint(bets.tie ? 'Coach: skip the Tie' : 'Coach: Banker is the best bet', bets.tie ? 'The Tie pays 8 to 1 but has a 14% house edge.' : `Banker has the lowest house edge (1.06%). Minimum total bet ${fmt(lim.min)}.`);
  }
  function renderRoad() { roadEl.innerHTML = road.slice(-30).map((r) => `<i class="${r}">${r}</i>`).join(''); }

  async function deal() {
    const tt = total(); if (busy || tt < lim.min) return;
    if (!ctx.bank.bet(id, tt)) return mtoast('Not enough money.');
    busy = true; last = { ...bets }; controls(); t.hint(''); t.showTray(false);
    for (const h of Object.values(hands)) { (h.querySelector('.bc-cards') as HTMLElement).innerHTML = ''; (h.querySelector('.bj-total') as HTMLElement).textContent = ''; h.classList.remove('win'); }
    if (shoe.needsShuffle) { shoe.reshuffle(); mtoast('Shuffling a new shoe'); }
    const r = playCoup(shoe);
    const shown = { P: 0, B: 0 };
    for (const who of r.order) {
      const cs = who === 'P' ? r.player : r.banker; const c = cs[shown[who]++];
      const box = hands[who].querySelector('.bc-cards') as HTMLElement;
      const ce = cardEl(c, `deal ${shown[who] === 3 ? 'third' : ''}`); box.appendChild(ce); audio.card();
      (hands[who].querySelector('.bj-total') as HTMLElement).textContent = String(bacTotal(cs.slice(0, shown[who])));
      await sleep(shown[who] === 3 ? 750 : 420); if (!alive) return;
    }
    const w = r.winner === 'player' ? 'P' : r.winner === 'banker' ? 'B' : 'T';
    if (w !== 'T') hands[w].classList.add('win');
    let paid = 0; for (const [k, s] of Object.entries(bets)) paid += settleBac(k, s, r);
    paid = Math.round(paid * 100) / 100;
    if (paid > 0) ctx.bank.pay(id, paid, paid >= tt ? 'win' : 'push');
    road.push(w); renderRoad();
    resultBanner(t.felt, paid - tt, w === 'P' ? 'PLAYER WINS' : w === 'B' ? 'BANKER WINS' : 'TIE');
    await sleep(1500); if (!alive) return;
    bets = {}; busy = false; t.showTray(true); refresh();
    t.bet(`Last hand: <b class="${paid - tt >= 0 ? 'pos' : 'neg'}">${paid - tt >= 0 ? '+' : '−'}${fmt(Math.abs(paid - tt))}</b>`);
  }

  refresh();
  return { dispose() { alive = false; t.dispose(); } };
}
