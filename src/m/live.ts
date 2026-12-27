/** Mobile live tables (shared with other players, dealt by the server): Roulette, Baccarat, Craps, Blackjack, Hold'em and the private Duel. */
import type { Card } from '../cards/deck';
import type { Realtime } from '../net/realtime';
import { colorOf, numName, EU_WHEEL } from '../games/roulette/rules';
import { bacTotal } from '../games/baccarat/rules';
import { handTotal, isPair } from '../games/blackjack/rules';
import { basicStrategy } from '../games/blackjack/strategy';
import { best5, category } from '../cards/poker';
import { esc } from '../ui/auth';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, Action, cardEl, sleep, resultBanner, mtoast, sheet, spotChip, onSpot, buzz } from './kit';
import { drawWheel, rouletteBoard } from './roulette';

interface LivePlayer { name: string; seat: number; bets: Record<string, number>; ready: boolean; last?: { net: number }; me: boolean }
interface LiveBase { title: string; phase: 'idle' | 'betting' | 'playing' | 'results'; deadline: number; now: number; round: number; history: unknown[]; players: LivePlayer[]; mySeat: number }
const HAND = ['High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush', 'Royal Flush'];

/** Connection to one server room: join, sit, state updates, actions. */
class Link<S extends { now: number }> {
  st?: S; skew = 0; private unsub: (() => void)[] = []; private closed = false;
  constructor(private rt: Realtime, public room: string, private onState: (s: S, prev?: S) => void, private autoSit = true) {}
  open() {
    this.unsub.push(this.rt.on('room', (m) => { if (m.id !== this.room) return; const prev = this.st; this.st = m.state as S; this.skew = Date.now() - this.st.now; this.onState(this.st, prev); }));
    this.unsub.push(this.rt.on('roomEvent', (m) => { if (m.id !== this.room) return; if (m.e === 'sit' && m.name) mtoast(`${esc(String(m.name))} joined the table.`, '', 1600); if (m.e === 'stand' && m.name) mtoast(`${esc(String(m.name))} left the table.`, '', 1600); if (m.e === 'shuffle') mtoast('The dealer shuffles a new shoe.'); }));
    this.rt.send({ t: 'join', room: this.room });
    if (this.autoSit) this.send('sit');
  }
  close(stand = true) { if (this.closed) return; this.closed = true; if (stand) this.send('stand'); this.rt.send({ t: 'leave', room: this.room }); this.unsub.forEach((u) => u()); }
  send(a: string, extra: Record<string, unknown> = {}) { this.rt.send({ t: 'r', room: this.room, a, ...extra }); }
  left(deadline: number) { return Math.max(0, Math.ceil((deadline - (Date.now() - this.skew)) / 1000)); }
}

/** Shared frame for the betting-round tables: status strip with countdown and players, chip tray, Clear / Ready. */
function roundTable<S extends LiveBase>(ctx: GameCtx, room: string, title: string, sub: string, rules: string, cls: string, onState: (s: S, prev: S | undefined, h: RoundHelpers<S>) => void) {
  const t = new MTable(ctx.host, ctx.bank, { title, sub, chips: [5, 25, 100, 1000, 10000, 100000], chip: 25, onBack: ctx.back, onRules: () => sheet(title, rules) });
  t.felt.classList.add('lv', ...cls.split(' '));
  const status = el('div', 'lv-status', '', t.felt);
  const body = el('div', 'lv-body', '', t.felt);
  let shownResult = -1;
  const h: RoundHelpers<S> = {
    t, body, link: null as unknown as Link<S>,
    me: () => h.link.st?.players.find((p) => p.me),
    canBet: () => h.link.st?.phase === 'idle' || h.link.st?.phase === 'betting',
    bet: (spot: string) => { if (!h.canBet()) return mtoast('Bets are closed. Wait for the next round.'); if (t.chip > ctx.bank.cash) return mtoast('Not enough money.'); audio.chip(1); h.link.send('bet', { spot, amount: t.chip }); },
    unbet: (spot: string) => { if (h.canBet()) h.link.send('unbet', { spot, amount: t.chip }); },
    myTotal: () => Object.values(h.me()?.bets ?? {}).reduce((a, b) => a + b, 0),
    buttons: (extra: Action[] = []) => {
      const s = h.link.st; const me = h.me(); const tot = h.myTotal();
      t.actions([{ id: 'clear', label: 'Clear', disabled: !h.canBet() || !tot, onClick: () => h.link.send('clear') }, ...extra,
        { id: 'ready', label: me?.ready ? 'Ready ✓' : 'Ready', gold: true, disabled: s?.phase !== 'betting' || !tot || !!me?.ready, onClick: () => h.link.send('ready') }]);
    },
    showResult: (label?: string) => { const s = h.link.st, me = h.me(); if (!s || !me?.last || shownResult === s.round) return; shownResult = s.round; resultBanner(t.felt, me.last.net, label); },
  };
  const renderStatus = () => {
    const s = h.link.st; if (!s) return;
    const ph = s.phase === 'idle' ? 'Place your bets' : s.phase === 'betting' ? `Bets close in <b>${h.link.left(s.deadline)}s</b>` : s.phase === 'playing' ? 'No more bets!' : 'Results';
    status.innerHTML = `<span class="lv-ph ${s.phase}">${ph}</span><span class="lv-who">👥 ${s.players.map((p) => `${esc(p.name)}${p.me ? ' (you)' : ''}${p.ready ? ' ✓' : ''}`).join(', ')}</span>`;
  };
  h.link = new Link<S>(ctx.rt, room, (s, prev) => { renderStatus(); t.showTray(h.canBet()); t.bet(h.myTotal() ? `Your bets <b>${fmt(h.myTotal())}</b>` : h.canBet() ? 'Pick a chip and tap a bet' : ''); onState(s, prev, h); });
  const timer = setInterval(renderStatus, 500);
  t.hint('Live table', 'Everyone at the table shares the same result. Betting closes when the timer runs out or everyone presses Ready.');
  h.link.open();
  return { h, dispose() { clearInterval(timer); h.link.close(); t.dispose(); } };
}
interface RoundHelpers<S extends LiveBase> { t: MTable; body: HTMLElement; link: Link<S>; me(): LivePlayer | undefined; canBet(): boolean; bet(spot: string): void; unbet(spot: string): void; myTotal(): number; buttons(extra?: Action[]): void; showResult(label?: string): void }

// ---------------------------------------------------------------- Live Roulette
interface RS extends LiveBase { result: number | null; variant: 'eu' | 'us' }
export function liveRoulette(ctx: GameCtx): MGame {
  let angle = 0, spunRound = -1, spots: Map<string, HTMLElement> | null = null, cv: HTMLCanvasElement, ball: HTMLElement, hist: HTMLElement;
  const r = roundTable<RS>(ctx, 'live-roulette', 'Live Roulette', 'European · one wheel for everyone · $1 – $100,000',
    '<p>Everyone bets on the same spin. Tap a number or an outside bet to place the selected chip; press and hold to take a chip back. Press <b>Ready</b> when you are done, or wait for the timer.</p><p>Straight up pays 35 to 1, dozens and columns 2 to 1, red/black, odd/even and 1-18/19-36 pay even money. Single zero: 2.7% house edge.</p>', 'rl',
    (s, prev, h) => {
      if (!spots) {
        h.body.innerHTML = `<div class="rl-top"><div class="rl-wheelbox"><div class="rl-ptr">▼</div><canvas class="rl-wheel" width="520" height="520"></canvas><div class="rl-ball"></div></div><div class="rl-hist"></div></div><div class="rl-board"></div>`;
        cv = h.body.querySelector('.rl-wheel') as HTMLCanvasElement; ball = h.body.querySelector('.rl-ball') as HTMLElement; hist = h.body.querySelector('.rl-hist') as HTMLElement;
        drawWheel(cv, EU_WHEEL);
        spots = rouletteBoard(h.body.querySelector('.rl-board') as HTMLElement, 'eu', (k) => h.bet(k), (k) => h.unbet(k));
      }
      const mine = h.me()?.bets ?? {};
      for (const [k, sp] of spots) { spotChip(sp, mine[k] ?? 0); const others = s.players.filter((p) => !p.me && p.bets[k]).length; sp.classList.toggle('others', others > 0); }
      hist.innerHTML = (s.history as number[]).slice(-12).reverse().map((n) => `<span class="${colorOf(n)}">${numName(n)}</span>`).join('');
      if (s.result !== null && s.phase === 'playing' && spunRound !== s.round) {
        spunRound = s.round; const idx = EU_WHEEL.indexOf(s.result), seg = 360 / EU_WHEEL.length;
        ball.classList.remove('on'); angle = angle - (angle % 360) + 360 * 6 - idx * seg + (Math.random() - 0.5) * seg * 0.5; cv.style.transform = `rotate(${angle}deg)`;
        setTimeout(() => { ball.classList.add('on'); audio.chip(2); }, 4300);
      }
      if (s.phase === 'results' && s.result !== null) h.showResult(`${numName(s.result)} ${colorOf(s.result).toUpperCase()}`);
      h.buttons();
    });
  return { dispose: r.dispose };
}

// ---------------------------------------------------------------- Live Baccarat
interface BS extends LiveBase { coup: { player: Card[]; banker: Card[]; order: ('P' | 'B')[]; winner: string } | null }
export function liveBaccarat(ctx: GameCtx): MGame {
  let built = false, dealtRound = -1, alive = true;
  const spots = new Map<string, HTMLElement>();
  let handsEl: Record<'P' | 'B', HTMLElement>, road: HTMLElement;
  const r = roundTable<BS>(ctx, 'live-baccarat', 'Live Baccarat', 'One shoe for everyone · $25 – $1,000,000',
    '<p>Everyone bets on the same coup. Player pays 1:1, Banker 1:1 less 5%, Tie 8:1, pairs 11:1. Banker has the lowest house edge.</p>', 'bc',
    (s, _prev, h) => {
      if (!built) {
        built = true;
        h.body.innerHTML = `<div class="bc-hands"><div class="bc-hand p"><h4>PLAYER</h4><div class="bc-cards"></div><div class="bj-total"></div></div><div class="bc-hand b"><h4>BANKER</h4><div class="bc-cards"></div><div class="bj-total"></div></div></div><div class="bc-road"></div><div class="bc-spots"><div class="bc-pairs"></div><div class="bc-main"></div></div>`;
        handsEl = { P: h.body.querySelector('.bc-hand.p') as HTMLElement, B: h.body.querySelector('.bc-hand.b') as HTMLElement }; road = h.body.querySelector('.bc-road') as HTMLElement;
        const mk = (parent: Element, k: string, label: string, sub: string, cls: string) => { const sp = el('button', `bc-s ${cls}`, `<b>${label}</b><small>${sub}</small>`, parent as HTMLElement); spots.set(k, sp); onSpot(sp, () => h.bet(k), () => h.unbet(k)); };
        const pairs = h.body.querySelector('.bc-pairs')!, main = h.body.querySelector('.bc-main')!;
        mk(pairs, 'ppair', 'P PAIR', '11 : 1', 'pair'); mk(pairs, 'tie', 'TIE', '8 : 1', 'tie'); mk(pairs, 'bpair', 'B PAIR', '11 : 1', 'pair');
        mk(main, 'player', 'PLAYER', '1 : 1', 'player'); mk(main, 'banker', 'BANKER', '1 : 1 less 5%', 'banker');
      }
      const mine = h.me()?.bets ?? {}; for (const [k, sp] of spots) spotChip(sp, mine[k] ?? 0);
      road.innerHTML = (s.history as string[]).slice(-30).map((x) => `<i class="${x}">${x}</i>`).join('');
      if (s.coup && s.phase === 'playing' && dealtRound !== s.round) {
        dealtRound = s.round; const coup = s.coup;
        void (async () => {
          for (const k of ['P', 'B'] as const) { (handsEl[k].querySelector('.bc-cards') as HTMLElement).innerHTML = ''; (handsEl[k].querySelector('.bj-total') as HTMLElement).textContent = ''; handsEl[k].classList.remove('win'); }
          const shown = { P: 0, B: 0 };
          for (const who of coup.order) {
            const cs = who === 'P' ? coup.player : coup.banker; const c = cs[shown[who]++];
            (handsEl[who].querySelector('.bc-cards') as HTMLElement).appendChild(cardEl(c, `deal ${shown[who] === 3 ? 'third' : ''}`)); audio.card();
            (handsEl[who].querySelector('.bj-total') as HTMLElement).textContent = String(bacTotal(cs.slice(0, shown[who])));
            await sleep(650); if (!alive) return;
          }
          if (coup.winner !== 'tie') handsEl[coup.winner === 'player' ? 'P' : 'B'].classList.add('win');
        })();
      }
      if (s.phase === 'results' && s.coup) h.showResult(s.coup.winner === 'tie' ? 'TIE' : `${s.coup.winner.toUpperCase()} WINS`);
      if (s.phase === 'idle' && !s.coup) for (const k of ['P', 'B'] as const) handsEl[k].classList.remove('win');
      h.buttons();
    });
  return { dispose() { alive = false; r.dispose(); } };
}

// ---------------------------------------------------------------- Live Craps
interface CS extends LiveBase { point: number | null; dice: [number, number] | null; shooter: number; lastRoll: { dice: [number, number] } | null }
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dieHtml = (v: number) => `<div class="cr-die">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`;
export function liveCraps(ctx: GameCtx): MGame {
  let built = false, rolledRound = -1, alive = true;
  const spots = new Map<string, HTMLElement>();
  let puck: HTMLElement, msg: HTMLElement, dice: HTMLElement, come: HTMLElement;
  const r = roundTable<CS>(ctx, 'live-craps', 'Live Craps', 'Shared dice · take turns as the shooter · $5 – $500,000',
    '<p>One set of dice for the whole table; players take turns as the shooter (the shooter changes on a seven-out). Bet the <b>Pass Line</b> on the come-out roll, then take <b>Odds</b> once a point is set. Tap to bet, press and hold to take a bet down (contract bets stay up once a point is set).</p>', 'cr',
    (s, _prev, h) => {
      if (!built) {
        built = true;
        h.body.innerHTML = `<div class="cr-status"><span class="cr-puck">OFF</span><span class="cr-msg"></span></div><div class="cr-dice">${dieHtml(6)}${dieHtml(1)}</div><div class="cr-come"></div><div class="cr-spots"></div>`;
        puck = h.body.querySelector('.cr-puck') as HTMLElement; msg = h.body.querySelector('.cr-msg') as HTMLElement; dice = h.body.querySelector('.cr-dice') as HTMLElement; come = h.body.querySelector('.cr-come') as HTMLElement;
        const board = h.body.querySelector('.cr-spots') as HTMLElement;
        const mk = (parent: HTMLElement, k: string, label: string, sub: string, cls = '') => { const sp = el('button', `cr-s ${cls}`, `<b>${label}</b><small>${sub}</small>`, parent); spots.set(k, sp); onSpot(sp, () => h.bet(k), () => h.unbet(k)); };
        const r1 = el('div', 'cr-row', '', board); mk(r1, 'pass', 'PASS LINE', 'even money', 'big'); mk(r1, 'odds_pass', 'ODDS', '0% edge', 'odds');
        const r2 = el('div', 'cr-row', '', board); mk(r2, 'come', 'COME', '1 : 1'); mk(r2, 'field', 'FIELD', '2 ×2 · 12 ×3'); mk(r2, 'place6', 'PLACE 6', '7 : 6'); mk(r2, 'place8', 'PLACE 8', '7 : 6');
        const r3 = el('div', 'cr-row', '', board); mk(r3, 'dpass', "DON'T PASS", 'bar 12', 'dark'); mk(r3, 'dcome', "DON'T COME", 'bar 12', 'dark'); mk(r3, 'any7', 'ANY 7', '4 : 1', 'dark'); mk(r3, 'hard8', 'HARD 8', '9 : 1', 'dark');
      }
      const mine = h.me()?.bets ?? {}; for (const [k, sp] of spots) spotChip(sp, mine[k] ?? 0);
      const on = s.point !== null; puck.textContent = on ? `ON ${s.point}` : 'OFF'; puck.classList.toggle('on', on);
      const shooter = s.players.find((p) => p.seat === s.shooter);
      msg.innerHTML = `${on ? `Point is <b>${s.point}</b>` : 'Come-out roll'}${shooter ? ` · shooter: <b>${shooter.me ? 'you' : esc(shooter.name)}</b>` : ''}`;
      come.textContent = Object.entries(mine).filter(([k]) => /^(d?come)\d+$/.test(k)).map(([k, v]) => `${k.startsWith('dcome') ? "Don't come" : 'Come'} ${k.replace(/\D/g, '')}: ${fmt(v)}`).join(' · ');
      spots.get('odds_pass')?.classList.toggle('off', !on || !mine.pass);
      if (s.lastRoll && s.phase === 'playing' && rolledRound !== s.round) {
        rolledRound = s.round; const d = s.lastRoll.dice;
        void (async () => { dice.classList.add('rolling'); buzz([10, 30, 10]); for (let i = 0; i < 8; i++) { dice.innerHTML = dieHtml(1 + Math.floor(Math.random() * 6)) + dieHtml(1 + Math.floor(Math.random() * 6)); audio.card(); await sleep(70); if (!alive) return; } dice.innerHTML = dieHtml(d[0]) + dieHtml(d[1]); dice.classList.remove('rolling'); })();
      }
      if (s.phase === 'results' && s.lastRoll) h.showResult(String(s.lastRoll.dice[0] + s.lastRoll.dice[1]));
      h.buttons([{ id: 'odds', label: 'Max odds', disabled: !on || !h.canBet() || (!mine.pass && !mine.dpass), onClick: () => h.link.send('odds') }]);
    });
  return { dispose() { alive = false; r.dispose(); } };
}

// ---------------------------------------------------------------- Live Blackjack
interface BJH { cards: Card[]; bet: number; done: boolean; doubled: boolean; split: boolean; result?: string }
interface BJS extends LiveBase { dealer: (Card | null)[]; hands: Record<string, BJH[]>; turn: { seat: number; hand: number } | null }
export function liveBlackjack(ctx: GameCtx): MGame {
  let built = false;
  let dealerEl: HTMLElement, othersEl: HTMLElement, mineEl: HTMLElement, circle: HTMLButtonElement;
  const total = (cs: Card[]) => { const t = handTotal(cs); return t.soft && t.total < 21 ? `${t.total - 10}/${t.total}` : String(t.total); };
  const cards = (cs: (Card | null)[]) => cs.map((c) => cardEl(c).outerHTML).join('');
  const r = roundTable<BJS>(ctx, 'live-blackjack', 'Live Blackjack', 'Up to 7 players · $10 – $500,000 · 3:2',
    '<p>Everyone plays against the same dealer. Bet in the circle, press Ready, then play your hand when it is your turn (25 seconds). 6 decks, dealer stands on all 17s, blackjack pays 3 to 2.</p>', 'bj lvbj',
    (s, _prev, h) => {
      if (!built) {
        built = true;
        h.body.innerHTML = `<div class="bj-row dealer"><h4 class="lv-lab">DEALER</h4><div class="bj-cards"></div><div class="bj-total"></div></div><div class="lv-others"></div><div class="lv-mine"></div><button class="bj-circle lv-circle"><span class="bj-stack"></span><em>TAP TO BET</em></button>`;
        dealerEl = h.body.querySelector('.dealer') as HTMLElement; othersEl = h.body.querySelector('.lv-others') as HTMLElement; mineEl = h.body.querySelector('.lv-mine') as HTMLElement; circle = h.body.querySelector('.lv-circle') as HTMLButtonElement;
        onSpot(circle, () => h.bet('main'), () => h.unbet('main'));
      }
      const me = h.me(), mySeat = s.mySeat;
      const dc = s.dealer.filter((c): c is Card => !!c);
      (dealerEl.querySelector('.bj-cards') as HTMLElement).innerHTML = cards(s.dealer);
      (dealerEl.querySelector('.bj-total') as HTMLElement).textContent = dc.length ? total(dc) : '';
      othersEl.innerHTML = s.players.filter((p) => !p.me).map((p) => { const hs = s.hands[p.seat] ?? []; return `<div class="lv-other ${s.turn?.seat === p.seat ? 'turn' : ''}"><b>${esc(p.name)}</b>${hs.map((x) => `<span>${x.cards.length ? total(x.cards) : ''}${x.result ? ` · ${x.result}` : ''}</span>`).join(' ') || (p.bets.main ? `<span>bet ${fmt(p.bets.main)}</span>` : '<span>watching</span>')}</div>`; }).join('');
      const mine = s.hands[mySeat] ?? [];
      mineEl.innerHTML = mine.map((x, i) => `<div class="bj-row player ${s.turn?.seat === mySeat && s.turn.hand === i ? 'active' : ''}"><div class="bj-cards">${cards(x.cards)}</div><div class="bj-total">${total(x.cards)}</div><div class="bj-hbet">${fmt(x.bet)}${x.result ? ` · ${x.result}` : ''}</div></div>`).join('');
      mineEl.dataset.n = String(mine.length);
      const betting = h.canBet(); circle.classList.toggle('gone', !betting); spotChip(circle, me?.bets.main ?? 0); circle.classList.toggle('has', !!me?.bets.main);
      const myTurn = s.turn && s.turn.seat === mySeat ? mine[s.turn.hand] : null;
      if (myTurn && dc.length) {
        const legal: ('hit' | 'stand' | 'double' | 'split')[] = ['hit', 'stand'];
        if (myTurn.cards.length === 2 && !myTurn.doubled) legal.push('double');
        if (isPair(myTurn.cards) && mine.length < 4) legal.push('split');
        const adv = basicStrategy(myTurn.cards, dc[0], legal);
        h.t.actions(legal.map((a) => ({ id: a, label: a[0].toUpperCase() + a.slice(1), gold: a === 'hit' || a === 'stand', rec: adv.action === a, disabled: (a === 'double' || a === 'split') && myTurn.bet > ctx.bank.cash, onClick: () => { h.link.send('act', { act: a }); h.t.actions([]); } })));
        h.t.hint(`Your turn · ${h.link.left(s.deadline)}s · coach: ${adv.action}`, adv.reason); buzz(20);
      } else if (betting) { h.buttons(); h.t.hint('Live table', 'Tap the circle to bet, then press Ready. The hand starts when everyone is ready or the timer runs out.'); }
      else { h.t.actions([]); h.t.hint(s.turn ? 'Waiting for other players' : s.phase === 'results' ? 'Results' : 'Dealing…'); }
      if (s.phase === 'results') h.showResult();
    });
  return { dispose: r.dispose };
}

// ---------------------------------------------------------------- Live Hold'em
interface Seat { name: string; bot: boolean; stack: number; bet: number; folded: boolean; allIn: boolean; inHand: boolean; lastAct?: string; cards: (Card | null)[]; me: boolean }
interface PS { title: string; sb: number; bb: number; buyIn: number; handOn: boolean; seats: (Seat | null)[]; me: number; button: number; toAct: number; deadline: number; board: Card[]; pot: number; toCall: number; betSize: number; canRaise: boolean; showdown: { seat: number; hand: string }[] | null; lastResult: string; now: number; waiting: boolean }
export function mobileHoldem(ctx: GameCtx, room: string, title: string): MGame {
  const t = new MTable(ctx.host, ctx.bank, { title, sub: 'Limit poker · real players, bots fill seats', chips: [], chip: 0, onBack: ctx.back,
    onRules: () => sheet("Texas Hold'em", `<p>You get 2 private cards; 5 shared cards come in three steps (flop, turn, river) with a betting round after each. Best five-card hand wins the pot.</p><h4>Limit betting</h4><p>Bets and raises are a fixed size: one big blind before the flop and on the flop, two big blinds on the turn and river, at most 4 bets per round.</p><p>Sitting down buys in for 40 big blinds from your bankroll; standing up returns your chips. Miss 3 turns in a row and you are stood up.</p>`) });
  t.showTray(false); t.felt.classList.add('ph');
  t.felt.innerHTML = `<div class="ph-seats"></div><div class="ph-center"><div class="ph-board"></div><div class="ph-pot"></div><div class="ph-result"></div></div><div class="ph-me"><div class="ph-hole"></div><div class="ph-mine"></div></div>`;
  const seatsEl = t.felt.querySelector('.ph-seats') as HTMLElement, boardEl = t.felt.querySelector('.ph-board') as HTMLElement, potEl = t.felt.querySelector('.ph-pot') as HTMLElement, resEl = t.felt.querySelector('.ph-result') as HTMLElement;
  const holeEl = t.felt.querySelector('.ph-hole') as HTMLElement, mineEl = t.felt.querySelector('.ph-mine') as HTMLElement;
  let lastTurnBuzz = -1;
  const link = new Link<PS>(ctx.rt, room, (s) => {
    const me = s.me >= 0 ? s.seats[s.me] : null;
    seatsEl.innerHTML = s.seats.map((x, i) => i === s.me ? '' : `<div class="ph-seat ${x ? '' : 'empty'} ${s.toAct === i && s.handOn ? 'turn' : ''} ${x?.folded ? 'folded' : ''}">${x ? `<b>${x.bot ? '🤖 ' : ''}${esc(x.name)}</b><span>${fmt(x.stack)}</span>${x.inHand ? `<div class="ph-sc">${x.cards.map((c) => cardEl(c).outerHTML).join('')}</div>` : ''}${x.bet ? `<em>${fmt(x.bet)}</em>` : ''}${x.lastAct ? `<small>${x.lastAct}</small>` : ''}${s.button === i ? '<i class="ph-btn">D</i>' : ''}` : '<span>empty</span>'}</div>`).join('');
    boardEl.innerHTML = s.board.map((c) => cardEl(c).outerHTML).join('') + Array.from({ length: 5 - s.board.length }, () => '<div class="mcard ph-slot"></div>').join('');
    potEl.innerHTML = s.pot ? `Pot <b>${fmt(s.pot)}</b>` : '';
    resEl.innerHTML = s.lastResult ? esc(s.lastResult) : '';
    if (me) {
      const hole = me.cards.filter((c): c is Card => !!c);
      holeEl.innerHTML = me.cards.map((c) => cardEl(c).outerHTML).join('');
      const hand = hole.length === 2 ? (s.board.length ? HAND[category(best5([...hole, ...s.board]).score)] : `${hole.map((c) => c.rank.replace('T', '10')).join('-')}${hole[0].suit === hole[1].suit ? ' suited' : ''}`) : '';
      mineEl.innerHTML = `<b>${esc(me.name)} (you)</b> · stack ${fmt(me.stack)}${me.bet ? ` · in ${fmt(me.bet)}` : ''}${hand ? `<br><span>${hand}</span>` : ''}${s.button === s.me ? ' <i class="ph-btn">D</i>' : ''}`;
    } else { holeEl.innerHTML = ''; mineEl.innerHTML = s.waiting ? 'On the waiting list: you will sit at the next hand.' : `Watching · buy-in ${fmt(s.buyIn)}`; }
    const myTurn = me && s.handOn && s.toAct === s.me && !me.folded;
    if (myTurn) {
      if (lastTurnBuzz !== s.deadline) { lastTurnBuzz = s.deadline; buzz([20, 40, 20]); }
      const act = (a: string) => { link.send('act', { act: a }); t.actions([]); };
      t.actions(s.toCall > 0
        ? [{ id: 'fold', label: 'Fold', onClick: () => act('fold') }, { id: 'call', label: `Call ${fmt(s.toCall)}`, gold: true, onClick: () => act('call') }, ...(s.canRaise ? [{ id: 'raise', label: `Raise ${fmt(s.betSize)}`, onClick: () => act('raise') }] : [])]
        : [{ id: 'check', label: 'Check', gold: true, onClick: () => act('check') }, { id: 'bet', label: `Bet ${fmt(s.betSize)}`, onClick: () => act('bet') }]);
      t.hint(`Your turn · ${link.left(s.deadline)}s`, s.toCall > 0 ? `It costs ${fmt(s.toCall)} to stay in.` : 'Nobody has bet: you can check for free.');
    } else if (me) {
      const btns: Action[] = [{ id: 'stand', label: s.handOn && me.inHand && !me.folded ? 'Stand after hand' : 'Stand up', onClick: () => link.send('stand') }];
      if (!me.inHand && me.stack < s.buyIn) btns.unshift({ id: 'rebuy', label: `Top up to ${fmt(s.buyIn)}`, onClick: () => link.send('rebuy') });
      t.actions(btns); t.hint(s.handOn ? (me.inHand && !me.folded ? 'Waiting for your turn' : 'Waiting for the next hand') : 'Next hand starting soon');
    } else if (s.waiting) { t.actions([{ id: 'leave', label: 'Leave waiting list', onClick: () => link.send('stand') }]); t.hint('Waiting for a seat'); }
    else { t.actions([{ id: 'sit', label: `Sit down (${fmt(s.buyIn)})`, gold: true, disabled: s.buyIn > ctx.bank.cash, onClick: () => link.send('sit') }]); t.hint('Live poker room', `Sit down to buy in for ${fmt(s.buyIn)}. Computer players fill empty seats; real players can join any time.`); }
    t.bet(me ? `At the table <b>${fmt(me.stack)}</b>` : '');
  }, false);
  link.open();
  return { dispose() { link.close(true); t.dispose(); } };
}

// ---------------------------------------------------------------- Private High-Card Duel
interface DS { title: string; stake: number; me: string; opp: string; oppPresent: boolean; ready: boolean; oppReady: boolean; myCard: Card | null; oppCard: Card | null; round: number; myScore: number; oppScore: number; lastMsg: string; now: number }
export function mobileDuel(ctx: GameCtx, room: string): MGame {
  const t = new MTable(ctx.host, ctx.bank, { title: 'High-Card Duel', sub: 'Head to head · no house edge', chips: [], chip: 0, onBack: ctx.back,
    onRules: () => sheet('High-Card Duel', '<p>Each round both players put in the agreed stake and get one card. The higher card (Ace high) takes both stakes; a tie returns them. No house edge and no strategy: pure 50/50.</p>') });
  t.showTray(false); t.felt.classList.add('du');
  t.felt.innerHTML = `<div class="du-side opp"><b></b><div class="du-card"></div></div><div class="du-score"></div><div class="du-side mine"><div class="du-card"></div><b></b></div><div class="du-msg"></div>`;
  let shown = -1;
  const link = new Link<DS>(ctx.rt, room, (s) => {
    (t.felt.querySelector('.opp b') as HTMLElement).innerHTML = `${esc(s.opp)}${s.oppPresent ? '' : ' (not here)'}${s.oppReady ? ' ✓' : ''}`;
    (t.felt.querySelector('.mine b') as HTMLElement).textContent = `${s.me} (you)`;
    (t.felt.querySelector('.du-score') as HTMLElement).textContent = `${s.myScore} – ${s.oppScore}`;
    if (s.round !== shown && s.myCard) { shown = s.round; (t.felt.querySelector('.mine .du-card') as HTMLElement).replaceChildren(cardEl(s.myCard, 'deal')); (t.felt.querySelector('.opp .du-card') as HTMLElement).replaceChildren(cardEl(s.oppCard, 'deal')); audio.card(); }
    (t.felt.querySelector('.du-msg') as HTMLElement).textContent = s.lastMsg;
    t.bet(`Stake <b>${fmt(s.stake)}</b> per round`);
    t.actions([{ id: 'deal', label: s.ready ? 'Waiting for opponent…' : `Deal (${fmt(s.stake)})`, gold: true, disabled: s.ready || !s.oppPresent, onClick: () => link.send('deal') }]);
    t.hint(s.oppPresent ? 'Pure 50/50' : 'Waiting for your opponent to join', 'Both players press Deal to play a round.');
  }, false);
  link.open();
  return { dispose() { link.close(false); t.dispose(); } };
}
