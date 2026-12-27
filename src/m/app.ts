/** House of Gold — mobile app (phones & tablets). Touch-first 2D tables; shares accounts, money and rules with desktop. */
import '../ui/style.css';
import './m.css';
import { ensureLoggedIn, esc } from '../ui/auth';
import { Bankroll } from '../bank/bankroll';
import { Realtime } from '../net/realtime';
import { Hud } from '../ui/hud';
import type { Engine } from '../core/engine';
import { audio } from '../core/audio';
import { loadFonts } from '../art/canvas';
import { tileArt } from '../art/tileart';
import { GAMES, GameInfo } from '../games/catalog';
import { initRewards, openDailySpin } from '../ui/rewards';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { mtoast, GameCtx, MGame, sheet, buzz } from './kit';
import { mobileBlackjack } from './blackjack';
import { mobileRoulette } from './roulette';
import { mobileSlots } from './slots';
import { mobileVideoPoker } from './videopoker';
import { mobileBaccarat } from './baccarat';
import { mobileCraps } from './craps';
import { mobileThreeCard, mobileUTH, mobileLetItRide, mobileCaribbean, mobileWar, mobilePaiGow } from './poker';
import { mobileSicBo, mobileBigSix, mobileKeno } from './wheels';
import { liveRoulette, liveBaccarat, liveCraps, liveBlackjack, mobileHoldem, mobileDuel } from './live';

document.body.classList.add('m');
// mobile web-app setup: no pinch zoom, draw under the notch, add-to-home-screen
const vp = document.querySelector('meta[name=viewport]') ?? el('meta', '', '', document.head); vp.setAttribute('name', 'viewport');
vp.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
for (const [n, c] of [['apple-mobile-web-app-capable', 'yes'], ['mobile-web-app-capable', 'yes'], ['apple-mobile-web-app-status-bar-style', 'black-translucent'], ['theme-color', '#140b05'], ['apple-mobile-web-app-title', 'House of Gold']]) {
  const m = el('meta', '', '', document.head); m.setAttribute('name', n); m.setAttribute('content', c);
}
const man = el('link', '', '', document.head) as HTMLLinkElement; man.rel = 'manifest'; man.href = '/manifest.webmanifest';
// portrait only: lock where the browser allows it (installed Android app), otherwise show a "rotate back" screen
el('div', 'm-rotate', '<i>📱</i><b>Please turn your phone upright</b><span>House of Gold is designed for portrait mode.</span>', document.body);
try { void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('portrait')?.catch(() => {}); } catch { /* not supported */ }

/** Games with a mobile table. The rest show "Desktop only" for now. */
const MOBILE: Record<string, (ctx: GameCtx) => MGame> = {
  blackjack: (c) => mobileBlackjack(c),
  spanish21: (c) => mobileBlackjack(c, true),
  roulette: (c) => mobileRoulette(c, 'eu'),
  'roulette-us': (c) => mobileRoulette(c, 'us'),
  'slots-0': (c) => mobileSlots(c, 0), 'slots-1': (c) => mobileSlots(c, 1), 'slots-2': (c) => mobileSlots(c, 2), 'slots-3': (c) => mobileSlots(c, 3),
  'vp-jacks': (c) => mobileVideoPoker(c, 'jacks'), 'vp-deuces': (c) => mobileVideoPoker(c, 'deuces'), 'vp-dbonus': (c) => mobileVideoPoker(c, 'dbonus'),
  baccarat: (c) => mobileBaccarat(c, false), minibac: (c) => mobileBaccarat(c, true),
  craps: (c) => mobileCraps(c),
  threecard: (c) => mobileThreeCard(c), uth: (c) => mobileUTH(c), letitride: (c) => mobileLetItRide(c), caribbean: (c) => mobileCaribbean(c), war: (c) => mobileWar(c), paigow: (c) => mobilePaiGow(c),
  sicbo: (c) => mobileSicBo(c), bigsix: (c) => mobileBigSix(c), keno: (c) => mobileKeno(c),
  'live-roulette': (c) => liveRoulette(c), 'live-baccarat': (c) => liveBaccarat(c), 'live-craps': (c) => liveCraps(c), 'live-blackjack': (c) => liveBlackjack(c),
  'holdem-5': (c) => mobileHoldem(c, 'poker-500', "Hold'em $250/$500"), 'holdem-10': (c) => mobileHoldem(c, 'poker-1000', "Hold'em $500/$1,000"), 'holdem-25': (c) => mobileHoldem(c, 'poker-2500', "Hold'em $1,250/$2,500"),
  'private-holdem': (c) => (pendingPrivate ? mobileHoldem(c, pendingPrivate.room, pendingPrivate.title) : noPrivate(c)),
  duel: (c) => (pendingPrivate ? mobileDuel(c, pendingPrivate.room) : noPrivate(c)),
};
let pendingPrivate: { room: string; title: string } | null = null;
function noPrivate(c: GameCtx): MGame { mtoast('Private tables open when a challenge is accepted.'); setTimeout(c.back, 0); return { dispose() {} }; }

const me = await ensureLoggedIn();
await loadFonts();
const bank = new Bankroll(me);
bank.onError = (m) => mtoast(m);
const rt = new Realtime();
rt.on('balance', (m) => bank.setFromServer(Number(m.cash)));
rt.on('toast', (m) => mtoast(String(m.msg).replace(/[<>&]/g, '')));
// head-to-head challenges (sent from Ranks → online players, or More → … on desktop)
rt.on('challengeStart', (m) => { pendingPrivate = { room: String(m.room), title: String(m.title) }; mtoast(`Challenge accepted: ${String(m.title).replace(/[<>&]/g, '')}`); location.hash = `#/m/play/${m.game === 'holdem' ? 'private-holdem' : 'duel'}`; });
addEventListener('pointerdown', () => audio.start(), { once: true });

const app = document.getElementById('app')!;
app.innerHTML = `
  <header class="m-top"><div class="m-logo"><i>♠</i><span>HOUSE OF GOLD</span></div><div class="m-spacer"></div><div class="m-bal"><small>BANKROLL</small><b></b></div></header>
  <main class="m-main"></main>
  <nav class="m-tabs">
    <button data-t="lobby" class="on"><i>♣</i>Games</button><button data-t="bonus"><i>🎁</i>Bonus</button><button data-t="ranks"><i>♛</i>Ranks</button><button data-t="cash"><i>⛁</i>Cashier</button><button data-t="more"><i>☰</i>More</button>
  </nav>`;
const main = app.querySelector('.m-main') as HTMLElement, balEl = app.querySelector('.m-bal b') as HTMLElement, tabs = app.querySelector('.m-tabs') as HTMLElement;
const updBal = () => (balEl.textContent = fmt(bank.cash)); bank.onChange(updBal); updBal();
initRewards(bank, app.querySelector('.m-bal'));


// account dialogs (cashier, ranks, stats, invites, admin…) are shared with desktop
const hud = new Hud(el('div', 'hidden', '', document.body), bank, { quality: 'low', setQuality() {} } as unknown as Engine);
hud.onChallenge = (to, game, stake) => rt.send({ t: 'challenge', op: 'send', to, game, stake });
rt.on('challengeInvite', (m) => hud.challengeInvite(String(m.from), String(m.game), Number(m.stake), Number(m.need), (yes) => rt.send({ t: 'challenge', op: yes ? 'accept' : 'decline', id: m.id })));
rt.on('presence', (m) => hud.setOnline(m.online as string[], m.users as { id: number; name: string }[]));
tabs.querySelectorAll<HTMLButtonElement>('[data-t]').forEach((b) => b.addEventListener('click', () => {
  buzz();
  const t = b.dataset.t!;
  if (t === 'lobby') { location.hash = '#/m'; return; }
  if (t === 'bonus') openDailySpin();
  if (t === 'ranks') void hud.leaderboard();
  if (t === 'cash') hud.cage();
  if (t === 'more') more();
}));
function more() {
  const s = sheet(esc(me.username), `<div class="m-menu">
    <button data-k="stats">◷ My stats</button><button data-k="duel">⚔ Challenge a player</button><button data-k="inv">✉ Invite a friend</button><button data-k="acct">♛ Account &amp; password</button>
    ${me.role === 'admin' ? '<button data-k="admin">⚙ Admin</button>' : ''}<button data-k="help">? Help</button>
    <button data-k="desk">🖥 Switch to the desktop version</button><button data-k="out" class="danger">⏻ Log out</button></div>`);
  const map: Record<string, () => void> = {
    stats: () => void hud.stats(), duel: () => hud.onlineList(), inv: () => void hud.invites(), acct: () => hud.account(), admin: () => void hud.admin(), help: () => hud.help(),
    desk: () => { localStorage.setItem('gf.mobile', '0'); location.href = '/'; },
    out: async () => { if (bank.pending) await new Promise((r) => setTimeout(r, 1200)); await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => {}); location.href = '/'; },
  };
  s.el.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => b.addEventListener('click', () => { s.close(); map[b.dataset.k!]?.(); }));
}

// ---------- routing ----------
let game: MGame | null = null;
function route() {
  game?.dispose(); game = null; main.innerHTML = '';
  const m = location.hash.match(/^#\/m\/play\/([\w-]+)/);
  const id = m?.[1];
  document.body.classList.toggle('m-playing', !!id);
  tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', !id && b.dataset.t === 'lobby'));
  if (id && MOBILE[id]) { game = MOBILE[id]({ bank, host: main, back: () => (location.hash = '#/m'), rt }); return; }
  lobby();
}
addEventListener('hashchange', route);

function lobby() {
  const l = el('div', 'm-lobby', `<h1>Welcome back, ${esc(me.username)}</h1>`, main);
  const promo = el('button', 'm-promo', `<span class="m-pgift">🎁</span><div><b>Daily Bonus &amp; Spin</b><small>Spin for up to $2,000,000 every day</small></div><span class="m-go">SPIN</span>`, l);
  promo.addEventListener('click', openDailySpin);
  const groups = [...new Set(GAMES.map((g) => g.group))];
  // playable on mobile first
  const order = (g: GameInfo) => (MOBILE[g.id] ? 0 : 1);
  const queue: { img: HTMLElement; g: GameInfo }[] = [];
  for (const gr of groups) {
    const list = GAMES.filter((x) => x.group === gr).sort((a, b) => order(a) - order(b));
    el('h2', '', `${gr} <small>${list.filter((g) => MOBILE[g.id]).length ? `${list.filter((g) => MOBILE[g.id]).length} on mobile` : 'desktop only for now'}</small>`, l);
    const grid = el('div', 'm-grid', '', l);
    for (const g of list) {
      const ok = !!MOBILE[g.id];
      const c = el('button', `m-tile ${ok ? '' : 'off'}`, `<div class="m-art"></div>${g.badge && ok ? `<span class="m-badge ${g.badge === 'HOT' ? 'hot' : 'new'}">${g.badge}</span>` : ''}${ok ? '' : '<span class="m-soon">DESKTOP ONLY · COMING SOON</span>'}${g.limits && ok ? `<span class="m-lim">${g.limits}</span>` : ''}`, grid);
      c.setAttribute('aria-label', g.name);
      c.addEventListener('click', () => { buzz(); if (ok) location.hash = `#/m/play/${g.id}`; else mtoast(`${g.name} is coming to mobile soon. You can play it on a computer today.`); });
      queue.push({ img: c.querySelector('.m-art') as HTMLElement, g });
    }
  }
  const io = new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { const q = queue.find((x) => x.img === e.target)!; io.unobserve(e.target); requestAnimationFrame(() => (q.img.style.backgroundImage = `url(${tileArt(q.g.id, q.g.name)})`)); }
  }, { rootMargin: '200px' });
  queue.forEach((q) => io.observe(q.img));
}
route();
