/** Mobile video poker: five big cards to tap and hold, DEAL / DRAW, pay table, and the same best-hold coach as desktop. */
import { Card, newDeck } from '../cards/deck';
import { shuffle } from '../rng';
import { PAYTABLES, VPGame, vpHand, bestHold } from '../games/videopoker/rules';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, cardEl, reveal, sleep, mtoast, sheet, buzz } from './kit';

const DENOMS = [0.25, 1, 5, 25, 100, 1000, 5000];

export function mobileVideoPoker(ctx: GameCtx, game: VPGame): MGame {
  const pt = PAYTABLES[game];
  let denom = 1, coins = 5, phase: 'idle' | 'dealt' = 'idle', hand: Card[] = [], deck: Card[] = [], held = [false, false, false, false, false];
  let advice: { mask: number; ev: number } | null = null, busy = false, alive = true, worker: Worker | null = null, req = 0;

  const t = new MTable(ctx.host, ctx.bank, {
    title: pt.name.replace(/ \(.*\)/, ''), sub: `${pt.name.match(/\((.*)\)/)?.[1] ?? ''} · tap cards to hold`, chips: [], chip: 0, onBack: ctx.back,
    onRules: () => sheet(pt.name, `<table>${pt.rows.map(([n, p]) => `<tr><td>${n}</td><td>${n.includes('Royal') && !n.includes('Wild') ? '250 (800 with 5 coins)' : p}</td></tr>`).join('')}</table><p>Pays are per coin. Always play 5 coins: the Royal Flush bonus is part of the return. With perfect play this game returns ${game === 'jacks' ? '99.5%' : game === 'deuces' ? '100.8%' : '100.2%'}. The coach shows the best hold every hand.</p>`),
  });
  t.showTray(false);
  t.felt.classList.add('vp');
  t.felt.innerHTML = `<div class="vp-pay"></div><div class="vp-result"></div><div class="vp-cards"></div><div class="vp-credit"></div>`;
  const payEl = t.felt.querySelector('.vp-pay') as HTMLElement, resEl = t.felt.querySelector('.vp-result') as HTMLElement, cardsEl = t.felt.querySelector('.vp-cards') as HTMLElement;
  const slots = [0, 1, 2, 3, 4].map((i) => {
    const s = el('button', 'vp-slot', '<em>HELD</em>', cardsEl); s.appendChild(cardEl(null));
    s.addEventListener('click', () => { if (phase !== 'dealt' || busy) return; held[i] = !held[i]; buzz(); audio.chip(1); render(); });
    return s;
  });
  const renderPay = (hit?: string | null) => { payEl.innerHTML = pt.rows.map(([n, p]) => `<div class="${n === hit ? 'hit' : ''}"><span>${n}</span><b>${(n.includes('Royal') && !n.includes('Wild') && coins === 5 ? 800 : n.includes('Royal') && !n.includes('Wild') ? 250 : p) * coins}</b></div>`).join(''); };
  function render() {
    slots.forEach((s, i) => { s.classList.toggle('held', held[i]); s.classList.toggle('adv', phase === 'dealt' && !!advice && !!(advice.mask & (1 << i))); });
    const bet = denom * coins;
    t.bet(`Bet <b>${fmt(bet)}</b> <small>(${coins} × ${fmt(denom)})</small>`);
    if (phase === 'idle') {
      t.actions([
        { id: 'coin', label: `Coin ${fmt(denom)}`, disabled: busy, onClick: () => { denom = DENOMS[(DENOMS.indexOf(denom) + 1) % DENOMS.length]; render(); } },
        { id: 'deal', label: 'DEAL', gold: true, disabled: busy, onClick: () => void deal() },
        { id: 'coins', label: `Coins ${coins}`, disabled: busy, onClick: () => { coins = (coins % 5) + 1; renderPay(); render(); } },
      ]);
      t.hint('Deal a hand', coins < 5 ? 'Play 5 coins: the Royal Flush pays 800 per coin only with max coins.' : 'Choose your coin size, then press Deal.');
    } else {
      const match = advice && held.every((h, i) => h === !!(advice!.mask & (1 << i)));
      t.actions([{ id: 'best', label: 'Best hold', disabled: !advice || busy, onClick: () => { if (advice) { held = held.map((_, i) => !!(advice!.mask & (1 << i))); render(); } } },
        { id: 'draw', label: 'DRAW', gold: true, rec: !!match, disabled: busy, onClick: () => void draw() }]);
      t.hint(advice ? (match ? 'Coach: perfect hold' : 'Coach suggests a different hold') : 'Coach is thinking…', advice ? `The glowing cards are the best hold (expected return ${(advice.ev * coins * denom).toFixed(2)} on ${fmt(coins * denom)}).` : '');
    }
  }
  function askCoach() {
    advice = null; const id = ++req;
    try {
      worker ??= new Worker(new URL('../games/videopoker/worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => { if (e.data.id === req && alive) { advice = e.data; render(); } };
      worker.postMessage({ id, hand, game });
    } catch { advice = bestHold(hand, game); render(); }
  }
  async function deal() {
    if (!ctx.bank.bet('videopoker', denom * coins)) return mtoast('Not enough money.');
    busy = true; resEl.textContent = ''; renderPay();
    deck = shuffle(newDeck()); hand = deck.splice(0, 5); held = [false, false, false, false, false]; phase = 'dealt';
    slots.forEach((s) => { const c = s.querySelector('.mcard') as HTMLElement; c.classList.add('down'); });
    await sleep(200);
    for (let i = 0; i < 5; i++) { reveal(slots[i].querySelector('.mcard') as HTMLElement, hand[i]); audio.card(); await sleep(110); }
    const now = vpHand(hand, game); if (now) resEl.innerHTML = `<span>${now}</span>`;
    busy = false; askCoach(); render();
  }
  async function draw() {
    busy = true; render();
    const idx = [0, 1, 2, 3, 4].filter((i) => !held[i]);
    idx.forEach((i) => (slots[i].querySelector('.mcard') as HTMLElement).classList.add('down'));
    await sleep(320);
    hand = hand.map((c, i) => (held[i] ? c : deck.shift()!));
    for (const i of idx) { reveal(slots[i].querySelector('.mcard') as HTMLElement, hand[i]); audio.card(); await sleep(110); }
    const res = vpHand(hand, game);
    const row = res ? pt.rows.find((r) => r[0] === res)! : null;
    let per = row ? row[1] : 0;
    if (res && res.includes('Royal') && !res.includes('Wild') && coins < 5) per = 250;
    const win = per * coins * denom;
    if (win) { ctx.bank.pay('videopoker', win, 'win'); audio.win?.(); buzz([20, 40, 20]); resEl.innerHTML = `<b>${res}</b> <span>WIN ${fmt(win)}</span>`; }
    else resEl.innerHTML = '<span>Game over</span>';
    renderPay(res);
    phase = 'idle'; held = [false, false, false, false, false]; advice = null; busy = false; render();
  }

  renderPay(); render();
  return { dispose() { alive = false; worker?.terminate(); t.dispose(); } };
}
