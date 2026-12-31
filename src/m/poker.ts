/** Mobile tables for the dealer-poker games: Three Card, Ultimate Texas Hold'em, Let It Ride, Caribbean Stud, Casino War and Pai Gow. */
import { Card, Shoe, newDeck } from '../cards/deck';
import { shuffle } from '../rng';
import { eval3, cat3, eval5, category, best5 } from '../cards/poker';
import { settle3, shouldPlay, PAIR_PLUS, ANTE_BONUS } from '../games/threecard/rules';
import { settleUTH, preflopRaise, equity, riverAdvice, BLIND_PAY, TRIPS_PAY } from '../games/uth/rules';
import { lirPay, ride3, ride4, LIR_PAY } from '../games/letitride/rules';
import { settleCSP, cspAdvice, CSP_PAY } from '../games/caribbean/rules';
import { settleWar, settleWarRound } from '../games/war/rules';
import { pgDeck, houseWay, validSplit, settlePG, describe5, PGCard, Split, fortune } from '../games/paigow/rules';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, BetSpots, handRow, dealTo, reveal, cardEl, sleep, resultBanner, lastLine, mtoast, sheet } from './kit';

const CHIPS = [5, 25, 100, 1000, 10000, 100000];
const HAND = ['High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush', 'Royal Flush'];
const H3 = ['High Card', 'Pair', 'Flush', 'Straight', 'Three of a Kind', 'Straight Flush'];
const payTable = (rows: [string, string][]) => `<table>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
const catRows = (pay: Partial<Record<number, number>>, names = HAND) => Object.entries(pay).sort((a, b) => Number(b[0]) - Number(a[0])).map(([c, p]) => [names[Number(c)], `${p} to 1`] as [string, string]);

/** Common frame: table + felt with dealer/player rows and a spot area. */
function frame(ctx: GameCtx, title: string, sub: string, rules: string, cls: string) {
  const t = new MTable(ctx.host, ctx.bank, { title, sub, chips: CHIPS, chip: 25, onBack: ctx.back, onRules: () => sheet(title, rules) });
  t.felt.classList.add('pk', cls);
  const top = el('div', 'pk-hands', '', t.felt);
  const spots = el('div', 'pk-spots', '', t.felt);
  return { t, top, spots };
}

// ---------------------------------------------------------------- Three Card Poker
export function mobileThreeCard(ctx: GameCtx): MGame {
  const lim = { min: 5, max: 100_000 };
  const { t, top, spots } = frame(ctx, 'Three Card Poker', `${fmt(lim.min)} – ${fmt(lim.max)} · dealer qualifies with Q-high`,
    `<h4>Play</h4><p>Bet the <b>Ante</b> (and optionally <b>Pair Plus</b>). Look at your 3 cards, then <b>Play</b> (a bet equal to the Ante) or <b>Fold</b>. The dealer needs Queen-high to qualify.</p><h4>Ante bonus</h4>${payTable(catRows(ANTE_BONUS, H3))}<h4>Pair Plus</h4>${payTable(catRows(PAIR_PLUS, H3))}<h4>Strategy</h4><p>Play Q-6-4 or better, fold anything worse.</p>`, 'tc');
  const dealer = handRow(top, 'DEALER'), player = handRow(top, 'YOU');
  const b = new BetSpots(t, ctx.bank, lim, {}, (x) => x.ante ?? 0);
  const row = el('div', 'ps-row', '', spots); b.add(row, 'pairplus', 'PAIR PLUS', 'up to 40:1'); b.add(row, 'ante', 'ANTE', 'play = ante', 'main');
  let pc: Card[] = [], dc: Card[] = [], dEls: HTMLElement[] = [], alive = true;
  b.onChange = () => { if (b.locked) return; t.bet(b.total() ? `Total bet <b>${fmt(b.total())}</b>` : 'Pick a chip, then tap Ante'); t.actions(b.buttons({ label: 'DEAL', disabled: !b.bets.ante || b.bets.ante < lim.min, onClick: () => void deal() })); t.hint('Place your bets', 'Ante is required; Pair Plus is an optional side bet that pays on your hand alone.'); };
  async function deal() {
    if (!b.take('threecard')) return;
    t.showTray(false); t.actions([]); dealer.clear(); player.clear(); dEls = [];
    const d = shuffle(newDeck()); pc = d.splice(0, 3); dc = d.splice(0, 3);
    for (let i = 0; i < 3; i++) { await dealTo(player.cards, pc[i], 150); dEls.push(await dealTo(dealer.cards, null, 150)); if (!alive) return; }
    player.cap(H3[cat3(eval3(pc))]);
    const a = shouldPlay(pc);
    t.actions([{ id: 'fold', label: 'Fold', rec: !a.play, onClick: () => void finish(false) }, { id: 'play', label: `Play ${fmt(b.bets.ante)}`, gold: true, rec: a.play, disabled: b.bets.ante > ctx.bank.cash, onClick: () => void finish(true) }]);
    t.hint(`Coach: ${a.play ? 'Play' : 'Fold'}`, a.reason);
  }
  async function finish(play: boolean) {
    t.actions([]); t.hint('');
    if (play && !ctx.bank.bet('threecard', b.bets.ante, 'play')) { mtoast('Not enough money.'); return; }
    for (let i = 0; i < 3; i++) { reveal(dEls[i], dc[i]); audio.flip(); await sleep(180); }
    dealer.cap(H3[cat3(eval3(dc))]);
    const r = settle3(pc, dc, b.bets.ante, b.bets.pairplus ?? 0, play);
    const staked = b.total() + (play ? b.bets.ante : 0), paid = r.main + r.pairPlus;
    if (paid > 0) ctx.bank.pay('threecard', paid, paid >= staked ? 'win' : 'push');
    resultBanner(t.felt, paid - staked, r.note.split(':')[0].toUpperCase().slice(0, 22));
    mtoast(r.note);
    await sleep(1300); if (!alive) return;
    b.end(); t.showTray(true); lastLine(t, paid - staked);
  }
  b.refresh();
  return { dispose() { alive = false; t.dispose(); } };
}

// ---------------------------------------------------------------- Ultimate Texas Hold'em
export function mobileUTH(ctx: GameCtx): MGame {
  const lim = { min: 5, max: 100_000 };
  const { t, top, spots } = frame(ctx, "Ultimate Texas Hold'em", `${fmt(lim.min)} – ${fmt(lim.max)} · dealer opens with a pair`,
    `<h4>Play</h4><ol><li>Bet the <b>Ante</b>; the <b>Blind</b> matches it. <b>Trips</b> is optional.</li><li>Before the flop: bet 4× or 3× the Ante, or check.</li><li>After the flop: bet 2×, or check.</li><li>After the river: bet 1×, or fold.</li></ol><p>You get one Play bet per hand: betting early pays the most. The dealer needs a pair to open; if not, the Ante pushes.</p><h4>Blind pays (when you win)</h4>${payTable(catRows(BLIND_PAY))}<h4>Trips</h4>${payTable(catRows(TRIPS_PAY))}`, 'uth');
  const dealer = handRow(top, 'DEALER'), board = handRow(top, 'BOARD', 'board'), player = handRow(top, 'YOU');
  const b = new BetSpots(t, ctx.bank, lim, { blind: 'ante' }, (x) => (x.ante ?? 0) * 4);
  const row = el('div', 'ps-row', '', spots); b.add(row, 'trips', 'TRIPS', 'up to 50:1'); b.add(row, 'ante', 'ANTE', '', 'main'); b.add(row, 'blind', 'BLIND', '= ante');
  let hole: Card[] = [], dc: Card[] = [], bd: Card[] = [], dEls: HTMLElement[] = [], bEls: HTMLElement[] = [], play = 0, alive = true;
  b.onChange = () => { if (b.locked) return; t.bet(b.total() ? `Total bet <b>${fmt(b.total())}</b> <small>(keep ${fmt((b.bets.ante ?? 0) * 4)} for a 4× bet)</small>` : 'Pick a chip, then tap Ante'); t.actions(b.buttons({ label: 'DEAL', disabled: !b.bets.ante || b.bets.ante < lim.min, onClick: () => void deal() })); t.hint('Place your bets', 'Ante and Blind are equal. Trips pays on three of a kind or better, even if you lose the hand.'); };
  const raise = (mult: number) => { const amt = b.bets.ante * mult; if (!ctx.bank.bet('uth', amt, `play${mult}x`)) { mtoast('Not enough money.'); return false; } play = amt; return true; };
  async function deal() {
    if (!b.take('uth')) return;
    t.showTray(false); t.actions([]); [dealer, board, player].forEach((r) => r.clear()); dEls = []; bEls = []; play = 0;
    const d = shuffle(newDeck()); hole = d.splice(0, 2); dc = d.splice(0, 2); bd = d.splice(0, 5);
    for (let i = 0; i < 2; i++) { await dealTo(player.cards, hole[i], 160); dEls.push(await dealTo(dealer.cards, null, 160)); }
    for (let i = 0; i < 5; i++) bEls.push(await dealTo(board.cards, null, 90));
    if (!alive) return;
    const a = preflopRaise(hole);
    t.actions([{ id: 'check', label: 'Check', rec: !a.raise, onClick: () => void flop() }, { id: 'b3', label: 'Bet 3×', onClick: () => { if (raise(3)) void showdown(); } }, { id: 'b4', label: 'Bet 4×', gold: true, rec: a.raise, onClick: () => { if (raise(4)) void showdown(); } }]);
    t.hint(`Coach: ${a.raise ? 'Bet 4×' : 'Check'}`, a.reason);
  }
  async function flop() {
    t.actions([]);
    for (let i = 0; i < 3; i++) { reveal(bEls[i], bd[i]); audio.flip(); await sleep(160); }
    player.cap(HAND[category(best5([...hole, ...bd.slice(0, 3)]).score)]);
    t.hint('Coach is thinking…'); await sleep(30);
    const e = equity(hole, bd.slice(0, 3), 900), w = e.win + e.tie / 2;
    t.actions([{ id: 'check', label: 'Check', rec: w <= 0.5, onClick: () => void river() }, { id: 'b2', label: 'Bet 2×', gold: true, rec: w > 0.5, onClick: () => { if (raise(2)) void showdown(); } }]);
    t.hint(`Coach: ${w > 0.5 ? 'Bet 2×' : 'Check'}`, `You are about ${Math.round(w * 100)}% to beat the dealer from here. Bet 2× when you are the favorite.`);
  }
  async function river() {
    t.actions([]);
    for (let i = 3; i < 5; i++) { reveal(bEls[i], bd[i]); audio.flip(); await sleep(160); }
    player.cap(HAND[category(best5([...hole, ...bd]).score)]);
    const a = riverAdvice(hole, bd);
    t.actions([{ id: 'fold', label: 'Fold', rec: !a.bet, onClick: () => void showdown(true) }, { id: 'b1', label: 'Bet 1×', gold: true, rec: a.bet, onClick: () => { if (raise(1)) void showdown(); } }]);
    t.hint(`Coach: ${a.bet ? 'Bet 1×' : 'Fold'}`, a.reason);
  }
  async function showdown(folded = false) {
    t.actions([]); t.hint('');
    for (let i = 0; i < 5; i++) if (bEls[i].classList.contains('down')) { reveal(bEls[i], bd[i]); audio.flip(); await sleep(140); }
    for (let i = 0; i < 2; i++) { reveal(dEls[i], dc[i]); audio.flip(); await sleep(200); }
    const r = settleUTH(hole, dc, bd, b.bets.ante, folded ? 0 : play, b.bets.trips ?? 0);
    player.cap(HAND[category(r.p.score)]); dealer.cap(HAND[category(r.d.score)] + (r.qualifies ? '' : ' · does not open'));
    const staked = b.total() + play;
    if (r.returned > 0) ctx.bank.pay('uth', r.returned, r.returned >= staked ? 'win' : 'push');
    resultBanner(t.felt, r.returned - staked); mtoast(r.note);
    await sleep(1400); if (!alive) return;
    b.end(); t.showTray(true); lastLine(t, r.returned - staked);
  }
  b.refresh();
  return { dispose() { alive = false; t.dispose(); } };
}

// ---------------------------------------------------------------- Let It Ride
export function mobileLetItRide(ctx: GameCtx): MGame {
  const lim = { min: 5, max: 100_000 };
  const { t, top, spots } = frame(ctx, 'Let It Ride', `${fmt(lim.min)} – ${fmt(lim.max)} · pair of 10s or better pays`,
    `<h4>Play</h4><ol><li>Bet the <b>$</b> spot: two more equal bets (1 and 2) go down automatically.</li><li>See your 3 cards: pull back bet 1, or let it ride.</li><li>The first shared card is shown: pull back bet 2, or let it ride.</li><li>The last shared card is shown. Your 5-card hand pays every bet still riding.</li></ol>${payTable(catRows(LIR_PAY).map(([a, p]) => [a === 'Pair' ? 'Pair of 10s or better' : a, p]))}`, 'lir');
  const comm = handRow(top, 'SHARED CARDS', 'board'), player = handRow(top, 'YOUR CARDS');
  const b = new BetSpots(t, ctx.bank, lim, { b1: 'b', b2: 'b' });
  const row = el('div', 'ps-row', '', spots); b.add(row, 'b1', '1', 'pull back'); b.add(row, 'b2', '2', 'pull back'); b.add(row, 'b', '$', 'always rides', 'main');
  let hand: Card[] = [], cc: Card[] = [], cEls: HTMLElement[] = [], alive = true;
  b.onChange = () => { if (b.locked) return; t.bet(b.total() ? `Total bet <b>${fmt(b.total())}</b> (3 × ${fmt(b.bets.b ?? 0)})` : 'Pick a chip, then tap $'); t.actions(b.buttons({ label: 'DEAL', disabled: !b.bets.b || b.bets.b < lim.min, onClick: () => void deal() })); t.hint('Place your bet', 'You never play against the dealer: you just need a pair of 10s or better.'); };
  async function deal() {
    if (!b.take('letitride')) return;
    t.showTray(false); t.actions([]); comm.clear(); player.clear(); cEls = [];
    const d = shuffle(newDeck()); hand = d.splice(0, 3); cc = d.splice(0, 2);
    for (const c of hand) await dealTo(player.cards, c, 170);
    for (let i = 0; i < 2; i++) cEls.push(await dealTo(comm.cards, null, 120));
    if (!alive) return;
    decide(1);
  }
  function decide(stage: 1 | 2) {
    const a = stage === 1 ? ride3(hand) : ride4([...hand, cc[0]]);
    const id = stage === 1 ? 'b1' : 'b2';
    t.actions([{ id: 'pull', label: `Pull back ${stage}`, rec: !a.ride, onClick: () => { ctx.bank.pay('letitride', b.bets[id], 'push', 'pulled'); delete b.bets[id]; b.refresh(); void next(stage); } },
      { id: 'ride', label: 'Let it ride', gold: true, rec: a.ride, onClick: () => void next(stage) }]);
    t.hint(`Coach: ${a.ride ? 'Let it ride' : `Pull back bet ${stage}`}`, a.reason);
  }
  async function next(stage: 1 | 2) {
    t.actions([]); t.hint('');
    reveal(cEls[stage - 1], cc[stage - 1]); audio.flip(); await sleep(450);
    if (stage === 1) { decide(2); return; }
    const all = [...hand, ...cc], m = lirPay(all), staked = b.total(), paid = m > 0 ? staked * (m + 1) : 0;
    player.cap(HAND[category(eval5(all))] + (m ? ` · pays ${m} to 1` : ''));
    if (paid > 0) ctx.bank.pay('letitride', paid, 'win');
    resultBanner(t.felt, paid - staked, m ? 'WINNER' : 'NO PAY');
    await sleep(1400); if (!alive) return;
    b.end(); t.showTray(true); lastLine(t, paid - staked);
  }
  b.refresh();
  return { dispose() { alive = false; t.dispose(); } };
}

// ---------------------------------------------------------------- Caribbean Stud
export function mobileCaribbean(ctx: GameCtx): MGame {
  const lim = { min: 5, max: 100_000 };
  const { t, top, spots } = frame(ctx, 'Caribbean Stud', `${fmt(lim.min)} – ${fmt(lim.max)} · dealer qualifies with A-K`,
    `<h4>Play</h4><p>Bet the <b>Ante</b>. You get 5 cards and see one dealer card. <b>Raise</b> (2× the Ante) or <b>Fold</b>. If the dealer doesn't qualify (Ace-King or better), the Ante wins and the Raise pushes. Otherwise the better hand wins, and the Raise pays by your hand:</p>${payTable(catRows(CSP_PAY).map(([a, p]) => [a === 'High Card' ? 'Ace-King' : a, p]))}`, 'csp');
  const dealer = handRow(top, 'DEALER'), player = handRow(top, 'YOU');
  const b = new BetSpots(t, ctx.bank, lim, {}, (x) => (x.ante ?? 0) * 2);
  const row = el('div', 'ps-row', '', spots); b.add(row, 'ante', 'ANTE', 'raise = 2× ante', 'main');
  let pc: Card[] = [], dc: Card[] = [], dEls: HTMLElement[] = [], alive = true;
  b.onChange = () => { if (b.locked) return; t.bet(b.total() ? `Ante <b>${fmt(b.total())}</b> <small>(keep ${fmt(b.total() * 2)} to raise)</small>` : 'Pick a chip, then tap Ante'); t.actions(b.buttons({ label: 'DEAL', disabled: !b.bets.ante || b.bets.ante < lim.min, onClick: () => void deal() })); t.hint('Place your Ante', 'You need to keep twice the Ante free for the Raise.'); };
  async function deal() {
    if (!b.take('caribbean')) return;
    t.showTray(false); t.actions([]); dealer.clear(); player.clear(); dEls = [];
    const d = shuffle(newDeck()); pc = d.splice(0, 5); dc = d.splice(0, 5);
    for (let i = 0; i < 5; i++) { await dealTo(player.cards, pc[i], 110); dEls.push(await dealTo(dealer.cards, i === 0 ? dc[0] : null, 110)); }
    if (!alive) return;
    player.cap(HAND[category(eval5(pc))]);
    const a = cspAdvice(pc, dc[0]);
    t.actions([{ id: 'fold', label: 'Fold', rec: !a.raise, onClick: () => void finish(false) }, { id: 'raise', label: `Raise ${fmt(b.bets.ante * 2)}`, gold: true, rec: a.raise, disabled: b.bets.ante * 2 > ctx.bank.cash, onClick: () => void finish(true) }]);
    t.hint(`Coach: ${a.raise ? 'Raise' : 'Fold'}`, a.reason);
  }
  async function finish(raised: boolean) {
    t.actions([]); t.hint('');
    if (raised && !ctx.bank.bet('caribbean', b.bets.ante * 2, 'raise')) { mtoast('Not enough money.'); return; }
    for (let i = 1; i < 5; i++) { reveal(dEls[i], dc[i]); audio.flip(); await sleep(150); }
    dealer.cap(HAND[category(eval5(dc))]);
    const r = settleCSP(pc, dc, b.bets.ante, raised), staked = b.bets.ante * (raised ? 3 : 1);
    if (r.returned > 0) ctx.bank.pay('caribbean', r.returned, r.returned >= staked ? 'win' : 'push');
    resultBanner(t.felt, r.returned - staked); mtoast(r.note);
    await sleep(1400); if (!alive) return;
    b.end(); t.showTray(true); lastLine(t, r.returned - staked);
  }
  b.refresh();
  return { dispose() { alive = false; t.dispose(); } };
}

// ---------------------------------------------------------------- Casino War
export function mobileWar(ctx: GameCtx): MGame {
  const lim = { min: 5, max: 500_000 };
  const shoe = new Shoe(6);
  const { t, top, spots } = frame(ctx, 'Casino War', `${fmt(lim.min)} – ${fmt(lim.max)} · tie pays 10 to 1`,
    `<p>You and the dealer each get one card; the higher card wins even money (Aces high). On a tie you can <b>go to war</b> (add a bet equal to your Ante: win and the raise pays 1:1 while the Ante pushes; tie again and you also get a bonus) or <b>surrender</b> half your Ante.</p><p>The <b>Tie</b> side bet pays 10 to 1 but has an 18.6% house edge.</p><p>Coach tip: always go to war.</p>`, 'war');
  const dealer = handRow(top, 'DEALER'), player = handRow(top, 'YOU');
  const b = new BetSpots(t, ctx.bank, lim, {}, (x) => x.ante ?? 0);
  const row = el('div', 'ps-row', '', spots); b.add(row, 'tie', 'TIE', '10 : 1'); b.add(row, 'ante', 'ANTE', 'even money', 'main');
  let alive = true;
  b.onChange = () => { if (b.locked) return; t.bet(b.total() ? `Total bet <b>${fmt(b.total())}</b>` : 'Pick a chip, then tap Ante'); t.actions(b.buttons({ label: 'DEAL', disabled: !b.bets.ante || b.bets.ante < lim.min, onClick: () => void deal() })); t.hint('High card wins', 'Bet the Ante. Skip the Tie bet: its house edge is very high.'); };
  let tiePaid = 0, extra = 0;
  async function deal() {
    if (!b.take('war')) return;
    t.showTray(false); t.actions([]); dealer.clear(); player.clear(); tiePaid = 0; extra = 0;
    if (shoe.needsShuffle) shoe.reshuffle();
    const p = shoe.draw(), d = shoe.draw();
    await dealTo(player.cards, p, 300); await dealTo(dealer.cards, d, 400); if (!alive) return;
    const r = settleWar(p, d, b.bets.ante, b.bets.tie ?? 0);
    if (r.result !== 'tie') return done(r.ante, r.result === 'win' ? 'YOU WIN' : 'DEALER WINS');
    tiePaid = r.tie;
    if (tiePaid) ctx.bank.pay('war', tiePaid, 'win', 'tie bet');
    mtoast(tiePaid ? `Tie! Your Tie bet pays ${fmt(tiePaid - (b.bets.tie ?? 0))}.` : "It's a tie!");
    t.actions([{ id: 'sur', label: 'Surrender', onClick: () => done(b.bets.ante / 2, 'SURRENDERED') },
      { id: 'war', label: `Go to war (${fmt(b.bets.ante)})`, gold: true, rec: true, disabled: b.bets.ante > ctx.bank.cash, onClick: () => void war() }]);
    t.hint('Coach: go to war', 'Going to war has a lower house edge than surrendering.');
  }
  async function war() {
    if (!ctx.bank.bet('war', b.bets.ante, 'war')) return mtoast('Not enough money.');
    extra = b.bets.ante; t.actions([]); t.hint('');
    for (let i = 0; i < 3; i++) await dealTo(dealer.cards, null, 90);
    const p = shoe.draw(), d = shoe.draw();
    await dealTo(player.cards, p, 300); await dealTo(dealer.cards, d, 400); if (!alive) return;
    const r = settleWarRound(p, d, b.bets.ante);
    void done(r.returned, r.result === 'lose' ? 'DEALER WINS' : r.result === 'tie' ? 'WAR TIE · BONUS' : 'YOU WIN THE WAR');
  }
  /** `returned`: what the main bet(s) give back (tie-bet winnings were paid already). */
  async function done(returned: number, label: string) {
    t.actions([]); t.hint('');
    const staked = b.total() + extra, net = returned + tiePaid - staked;
    if (returned > 0) ctx.bank.pay('war', returned, returned >= b.bets.ante + extra ? 'win' : 'push');
    resultBanner(t.felt, net, label);
    await sleep(1400); if (!alive) return;
    b.end(); t.showTray(true); lastLine(t, net);
  }
  b.refresh();
  return { dispose() { alive = false; t.dispose(); } };
}

// ---------------------------------------------------------------- Pai Gow Poker
function pgEl(c: PGCard) { if (!c.joker) return cardEl(c); const e = el('div', 'mcard joker', '<div class="mc-in"><div class="mc-f jk"><b>JOKER</b><i>★</i></div></div>'); return e; }
const lowName = (l: PGCard[]) => { const v = l.map((c) => (c.joker ? 'A' : c.rank.replace('T', '10'))); return v[0] === v[1] ? `Pair of ${v[0]}s` : `${v.join('-')} high`; };

export function mobilePaiGow(ctx: GameCtx, fortuneMode = false): MGame {
  const gid = fortuneMode ? 'fortunepaigow' : 'paigow';
  const lim = { min: 10, max: 200_000 };
  const { t, top, spots } = frame(ctx, fortuneMode ? 'Fortune Pai Gow' : 'Pai Gow Poker', `${fmt(lim.min)} – ${fmt(lim.max)} · 5% commission on wins`,
    `<p>You get 7 cards. Split them into a <b>5-card high hand</b> and a <b>2-card low hand</b>; the high hand must beat the low hand. Win both against the dealer and you win (less 5%); win one each and it's a push; the dealer wins ties.</p><p>The Joker is wild in straights and flushes, otherwise it counts as an Ace.</p>${fortuneMode ? '<p><b>Fortune</b> is an optional side bet on the best hand in your 7 cards: Straight 2:1, Trips 3:1, Flush 4:1, Full House 5:1, Quads 25:1, Straight Flush 50:1, natural Royal 150:1, Five Aces 400:1, 7-card straight flush 1,000:1 (8,000:1 without the joker). House edge ≈7.8%.</p>' : ''}<p>Tap two cards to make your low hand, or press <b>House way</b> to let the dealer set it the standard way.</p>`, 'pg');
  const dealerHigh = handRow(top, 'DEALER HIGH', 'dhi'), dealerLow = handRow(top, 'DEALER LOW', 'dlo');
  const mine = handRow(top, 'YOUR 7 CARDS · tap 2 for the low hand', 'mine');
  const b = new BetSpots(t, ctx.bank, lim);
  const row = el('div', 'ps-row', '', spots); if (fortuneMode) b.add(row, 'fortune', 'FORTUNE', 'up to 8,000:1'); b.add(row, 'bet', 'BET', 'even money less 5%', 'main');
  let seven: PGCard[] = [], low = new Set<number>(), dSeven: PGCard[] = [], alive = true, cardEls: HTMLElement[] = [];
  b.onChange = () => { if (b.locked) return; t.bet(b.total() ? `Bet <b>${fmt(b.total())}</b>` : 'Pick a chip, then tap Bet'); t.actions(b.buttons({ label: 'DEAL', disabled: !b.bets.bet || b.bets.bet < lim.min, onClick: () => void deal() })); t.hint('Place your bet', 'Pai Gow is slow and steady: about 40% of hands push.'); };
  const split = (): Split => ({ low: [...low].map((i) => seven[i]), high: seven.filter((_, i) => !low.has(i)) });
  function render() {
    cardEls.forEach((e, i) => e.classList.toggle('low', low.has(i)));
    if (low.size === 2) {
      const s = split(), ok = validSplit(s);
      mine.cap(`High: <b>${describe5(s.high)}</b> · Low: <b>${lowName(s.low)}</b>${ok ? '' : ' · <span class="neg">foul: high must beat low</span>'}`);
    } else mine.cap(`Pick ${2 - low.size} more card${low.size === 1 ? '' : 's'} for the low hand`);
    const hw = houseWay(seven), hwIdx = hw.low.map((c) => seven.indexOf(c)), isHW = low.size === 2 && hwIdx.every((i) => low.has(i));
    t.actions([{ id: 'hw', label: 'House way', rec: !isHW, onClick: () => { low = new Set(hwIdx); render(); } },
      { id: 'go', label: 'Set hands', gold: true, rec: isHW, disabled: low.size !== 2 || !validSplit(split()), onClick: () => void showdown() }]);
    t.hint(isHW ? 'Coach: that is the house way' : 'Coach: try the house way', `House way here: low hand ${lowName(hw.low)}, high hand ${describe5(hw.high)}.`);
  }
  async function deal() {
    if (!b.take(gid)) return;
    t.showTray(false); t.actions([]); [dealerHigh, dealerLow, mine].forEach((r) => r.clear()); low = new Set(); cardEls = [];
    const d = pgDeck(); seven = d.splice(0, 7); dSeven = d.splice(0, 7);
    for (let i = 0; i < 7; i++) {
      const e = pgEl(seven[i]); e.classList.add('deal', 'tap'); mine.cards.appendChild(e); cardEls.push(e); audio.card();
      e.addEventListener('click', () => { if (!b.locked || !t.actionsEl.children.length) return; if (low.has(i)) low.delete(i); else if (low.size < 2) low.add(i); else return mtoast('The low hand has 2 cards. Tap one to take it back first.'); audio.chip(1); render(); });
      await sleep(110); if (!alive) return;
    }
    render();
  }
  async function showdown() {
    const p = split(); t.actions([]); t.hint('');
    const dw = houseWay(dSeven);
    for (const c of dw.high) { dealerHigh.cards.appendChild(pgEl(c)); audio.card(); await sleep(90); }
    for (const c of dw.low) { dealerLow.cards.appendChild(pgEl(c)); audio.card(); await sleep(90); }
    dealerHigh.cap(describe5(dw.high)); dealerLow.cap(lowName(dw.low));
    const r = settlePG(p, dw, b.bets.bet), f = fortune(seven, b.bets.fortune ?? 0), staked = b.total(), paid = Math.round((r.returned + f.returned) * 100) / 100;
    if (paid > 0) ctx.bank.pay(gid, paid, paid > staked ? 'win' : 'push');
    const net = Math.round((paid - staked) * 100) / 100;
    resultBanner(t.felt, net, f.name ? 'FORTUNE!' : r.returned > b.bets.bet ? 'YOU WIN' : r.returned === b.bets.bet ? 'PUSH' : 'DEALER WINS'); mtoast(r.note + (b.bets.fortune ? (f.name ? ` · Fortune: ${f.name} pays ${f.pays}:1` : ' · Fortune loses') : ''));
    await sleep(1500); if (!alive) return;
    b.end(); t.showTray(true); lastLine(t, net);
  }
  b.refresh();
  return { dispose() { alive = false; t.dispose(); } };
}
