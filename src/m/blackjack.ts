/** Mobile Blackjack / Spanish 21: 2D table, big thumb buttons, same rules and coach as desktop. */
import { Shoe } from '../cards/deck';
import { BlackjackRound, RULES, handTotal, isBlackjack, Action } from '../games/blackjack/rules';
import { basicStrategy } from '../games/blackjack/strategy';
import { spanishStrategy } from '../games/spanish21/strategy';
import { RULES_HTML, SPANISH_RULES_HTML } from '../games/blackjack/help';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, cardEl, reveal, sleep, resultBanner, mtoast, sheet } from './kit';

const LABEL: Record<Action, string> = { hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split', surrender: 'Surrender' };

export function mobileBlackjack(ctx: GameCtx, spanish = false): MGame {
  const id = spanish ? 'spanish21' : 'blackjack';
  const shoe = new Shoe(RULES.decks, 0.75, spanish ? (c) => c.rank !== 'T' : undefined);
  const strategy = spanish ? spanishStrategy : basicStrategy;
  let round = new BlackjackRound(shoe, spanish);
  let bet = 0, lastBet = 0, busy = false, alive = true;

  const t = new MTable(ctx.host, ctx.bank, {
    title: spanish ? 'Spanish 21' : 'Blackjack', sub: `${fmt(RULES.minBet)} – ${fmt(RULES.maxBet)} · Blackjack pays 3:2`,
    chips: [5, 25, 100, 1000, 10000, 100000], chip: 25, onBack: ctx.back,
    onRules: () => sheet(spanish ? 'Spanish 21 rules' : 'Blackjack rules', spanish ? SPANISH_RULES_HTML : RULES_HTML),
  });
  t.felt.classList.add('bj');
  t.felt.innerHTML = `<div class="bj-arc">${spanish ? 'SPANISH 21 · PLAYER 21 ALWAYS WINS' : 'BLACKJACK PAYS 3 TO 2'}<small>Dealer stands on all 17s · Insurance pays 2 to 1</small></div>
    <div class="bj-row dealer"><div class="bj-cards"></div><div class="bj-total"></div></div>
    <div class="bj-hands"></div>
    <button class="bj-circle" aria-label="Betting circle: tap to add a chip"><span class="bj-stack"></span><em>TAP TO BET</em></button>`;
  const dealerCards = t.felt.querySelector('.dealer .bj-cards') as HTMLElement, dealerTotal = t.felt.querySelector('.dealer .bj-total') as HTMLElement;
  const handsEl = t.felt.querySelector('.bj-hands') as HTMLElement, circle = t.felt.querySelector('.bj-circle') as HTMLButtonElement, stack = circle.querySelector('.bj-stack') as HTMLElement;
  let handEls: HTMLElement[] = [], dealerEls: HTMLElement[] = [];

  const canBet = () => !busy && (round.phase === 'betting' || round.phase === 'settled');
  const setBet = (v: number) => {
    bet = Math.max(0, Math.min(v, RULES.maxBet, ctx.bank.cash));
    stack.textContent = bet ? fmt(bet) : ''; circle.classList.toggle('has', bet > 0);
    t.bet(bet ? `Bet <b>${fmt(bet)}</b>` : 'Tap the circle to bet');
    if (canBet()) betting();
  };
  circle.addEventListener('click', () => { if (!canBet()) return; if (round.phase === 'settled') clearTable(); audio.chip(1); setBet(bet + t.chip); });

  function clearTable() { round = new BlackjackRound(shoe, spanish); dealerCards.innerHTML = ''; handsEl.innerHTML = ''; dealerTotal.textContent = ''; handEls = []; dealerEls = []; circle.classList.remove('gone'); }

  function betting() {
    t.showTray(true);
    const list = [{ id: 'clear', label: 'Clear', disabled: !bet, onClick: () => setBet(0) },
      { id: 'rebet', label: lastBet ? `Rebet ${fmt(lastBet)}` : 'Rebet', disabled: !lastBet || lastBet > ctx.bank.cash, onClick: () => { if (round.phase === 'settled') clearTable(); setBet(lastBet); } },
      { id: 'deal', label: 'Deal', gold: true, disabled: bet < RULES.minBet, onClick: () => void deal() }];
    t.actions(list);
    t.hint(bet < RULES.minBet ? 'Place your bet' : 'Ready', bet < RULES.minBet ? `Pick a chip below, then tap the circle. Minimum ${fmt(RULES.minBet)}.` : 'Press Deal when you are happy with your bet.');
  }

  function renderTotals(showHole: boolean) {
    const d = showHole ? round.dealer : round.dealer.slice(0, 1);
    const dt = handTotal(d); dealerTotal.textContent = d.length ? (dt.soft && dt.total < 21 ? `${dt.total - 10}/${dt.total}` : String(dt.total)) : '';
    round.hands.forEach((h, i) => {
      const tt = handTotal(h.cards); const el2 = handEls[i]?.querySelector('.bj-total') as HTMLElement | null;
      if (el2) el2.textContent = isBlackjack(h.cards) && !h.fromSplit ? 'BJ' : tt.total > 21 ? 'BUST' : tt.soft && tt.total < 21 ? `${tt.total - 10}/${tt.total}` : String(tt.total);
      handEls[i]?.classList.toggle('active', round.phase === 'player' && i === round.active && round.hands.length > 1);
    });
  }
  function ensureHandEls() {
    while (handEls.length < round.hands.length) {
      const h = el('div', 'bj-row player', `<div class="bj-cards"></div><div class="bj-total"></div><div class="bj-hbet"></div>`, handsEl); handEls.push(h);
    }
    handsEl.dataset.n = String(round.hands.length);
  }
  async function syncCards() {
    ensureHandEls();
    for (let i = 0; i < round.hands.length; i++) {
      const box = handEls[i].querySelector('.bj-cards') as HTMLElement; const h = round.hands[i];
      (handEls[i].querySelector('.bj-hbet') as HTMLElement).textContent = fmt(h.bet);
      // a split moves the second card to the new hand: rebuild when counts don't match
      if (box.children.length > h.cards.length) box.innerHTML = '';
      while (box.children.length < h.cards.length) { const c = cardEl(h.cards[box.children.length], 'deal'); box.appendChild(c); audio.card(); await sleep(170); }
    }
  }

  async function deal() {
    if (!canBet() || bet < RULES.minBet) return;
    if (!ctx.bank.bet(id, bet, 'main')) { mtoast('Not enough money. Visit the Cashier.'); return; }
    if (round.phase === 'settled') clearTable();
    busy = true; lastBet = bet; t.showTray(false); t.actions([]); t.hint('');
    circle.classList.add('gone');
    round = new BlackjackRound(shoe, spanish); round.deal(bet);
    if (shoe.needsShuffle) { shoe.reshuffle(); mtoast('Shuffling a new shoe'); }
    ensureHandEls();
    const pBox = handEls[0].querySelector('.bj-cards') as HTMLElement;
    (handEls[0].querySelector('.bj-hbet') as HTMLElement).textContent = fmt(bet);
    const seq: [HTMLElement, () => HTMLElement][] = [
      [pBox, () => cardEl(round.hands[0].cards[0], 'deal')], [dealerCards, () => cardEl(round.dealer[0], 'deal')],
      [pBox, () => cardEl(round.hands[0].cards[1], 'deal')], [dealerCards, () => cardEl(null, 'deal')],
    ];
    for (const [box, make] of seq) { const c = make(); box.appendChild(c); if (box === dealerCards) dealerEls.push(c); audio.card(); await sleep(260); if (!alive) return; }
    renderTotals(false);
    busy = false; next();
  }

  function next() {
    if (round.phase === 'insurance') {
      const amt = Math.floor(round.hands[0].bet / 2);
      t.hint('Insurance?', 'The dealer shows an Ace. Insurance pays 2 to 1 if the dealer has blackjack. The coach says: never take it, it costs you over the long run.');
      t.actions([{ id: 'no', label: 'No insurance', gold: true, rec: true, onClick: () => { round.declineInsurance(); void after(); } },
        { id: 'yes', label: `Insure ${fmt(amt)}`, disabled: amt > ctx.bank.cash, onClick: () => { if (!ctx.bank.bet(id, amt, 'insurance')) return mtoast('Not enough money.'); round.takeInsurance(amt); void after(); } }]);
      return;
    }
    if (round.phase === 'player') {
      renderTotals(false);
      const legal = round.legal(), adv = strategy(round.hand.cards, round.upcard, legal);
      const order: Action[] = ['hit', 'stand', 'double', 'split', 'surrender'];
      t.actions(order.filter((a) => legal.includes(a)).map((a) => ({ id: a, label: LABEL[a], gold: a === 'stand' || a === 'hit', rec: a === adv.action, disabled: round.cost(a) > ctx.bank.cash, onClick: () => void act(a) })));
      t.hint(`Coach: ${LABEL[adv.action]}`, adv.reason);
      return;
    }
    void finish();
  }
  async function after() { t.actions([]); if (round.phase === 'settled') mtoast(isBlackjack(round.dealer) ? 'The dealer has blackjack.' : 'Blackjack!'); next(); }

  async function act(a: Action) {
    if (busy) return;
    const cost = round.cost(a); if (cost && !ctx.bank.bet(id, cost, a)) { mtoast('Not enough money.'); return; }
    busy = true; t.actions([]);
    round.act(a);
    await syncCards(); renderTotals(false);
    busy = false; if (alive) next();
  }

  async function finish() {
    busy = true; t.actions([]); t.hint('');
    await syncCards();
    reveal(dealerEls[1], round.dealer[1]); audio.flip(); renderTotals(true); await sleep(450);
    while (dealerEls.length < round.dealer.length) { const c = cardEl(round.dealer[dealerEls.length], 'deal'); dealerCards.appendChild(c); dealerEls.push(c); audio.card(); renderTotals(true); await sleep(480); if (!alive) return; }
    const staked = round.hands.reduce((s, h) => s + h.bet, 0) + round.insuranceBet;
    const paid = round.outcomes.reduce((s, o) => s + o.payout, 0) + round.insurancePayout;
    if (paid > 0) ctx.bank.pay(id, paid, paid >= staked ? 'win' : 'push');
    round.outcomes.forEach((o, i) => handEls[i]?.classList.add(`res-${o.result}`));
    const net = paid - staked;
    const label = round.outcomes.length === 1 ? { blackjack: 'BLACKJACK!', win: 'YOU WIN', push: 'PUSH', lose: 'DEALER WINS', bust: 'BUST', surrender: 'SURRENDERED' }[round.outcomes[0].result] : undefined;
    resultBanner(t.felt, net, label);
    if (net > 0) audio.win?.();
    busy = false; circle.classList.remove('gone'); setBet(0);
    t.bet(`Last hand: <b class="${net >= 0 ? 'pos' : 'neg'}">${net >= 0 ? '+' : '−'}${fmt(Math.abs(net))}</b>`);
  }

  setBet(0);
  return { dispose() { alive = false; t.dispose(); } };
}
