import { Bankroll } from '../bank/bankroll';
import { esc } from '../ui/auth';
import { fmt } from '../ui/hud';
import { tileArt } from './tileart';
import { loadFonts } from './assets';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '', parent?: HTMLElement) { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; parent?.appendChild(e); return e; }
export function panel(parent: HTMLElement, cls = '', html = '') { const p = el('div', `panel ${cls}`, html, parent); el('i', 'rv', '', p); return p; }

export function toast2(msg: string, ms = 2600) {
  const t = el('div', 'toast2', msg, document.body);
  setTimeout(() => (t.style.opacity = '0'), ms); setTimeout(() => t.remove(), ms + 500);
}
/** Confirmation styled like the panels. Resolves true for "Do it anyway". */
export function confirm2(title: string, body: string, ok = 'Do it anyway', cancel = 'Let me reconsider'): Promise<boolean> {
  return new Promise((res) => {
    const back = el('div', 'modal-back', '', document.body);
    const p = panel(back, '', `<h3>${title}</h3><p class="coachbody">${body}</p><div class="row2"><button class="btn2 gold" data-a="0">${cancel}</button><button class="btn2" data-a="1">${ok}</button></div>`);
    p.style.width = 'min(520px, 92vw)';
    back.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { back.remove(); res(b.dataset.a === '1'); }));
  });
}

export function topbar(root: HTMLElement, bank: Bankroll, nav: (to: string) => void, extra: { onOnline: () => void; onCage: () => void; onStats: () => void; onLeaders: () => void; onInvite: () => void; onAdmin?: () => void; onAccount: () => void; onHelp: () => void; onLogout: () => void }) {
  const bar = el('div', 'topbar', `
    <button class="menubtn" aria-label="Menu">☰</button>
    <div class="brand" data-go="lobby"><div class="mark">♠</div><div>HOUSE OF GOLD<small>CASINO</small></div></div>
    <nav class="nav"><a data-go="lobby">♣ PLAY</a><a data-k="lb">♛ RANKS</a><a data-k="stats">◷ STATS</a><a data-k="inv">✉ INVITE</a><a data-k="cage">⛁ CASHIER</a>${extra.onAdmin ? '<a data-k="admin">⚙ ADMIN</a>' : ''}<a data-k="help">? HELP</a></nav>
    <div class="spacer"></div>
    <span class="pill" data-k="online"><span class="dot"></span><span class="n">0</span> online</span>
    <div class="balance" title="Your bankroll"><span class="lbl">BANKROLL</span><b class="cash">$0</b></div>
    <button class="userbtn" data-k="acct" title="Account settings"><span class="uico">♛</span><span class="un">${esc(bank.me.username)}</span>${bank.me.role === 'admin' ? ' <small>admin</small>' : ''}</button>
    <button class="logout" data-k="logout" title="Log out">⏻ <span class="lt">Log out</span></button>`, root);
  const navEl = bar.querySelector('.nav') as HTMLElement;
  bar.querySelector('.menubtn')!.addEventListener('click', (e) => { e.stopPropagation(); navEl.classList.toggle('open'); });
  addEventListener('click', () => navEl.classList.remove('open'));
  bar.querySelectorAll<HTMLElement>('[data-go]').forEach((a) => a.addEventListener('click', () => nav(a.dataset.go!)));
  const map: Record<string, () => void> = { logout: extra.onLogout, lb: extra.onLeaders, stats: extra.onStats, inv: extra.onInvite, cage: extra.onCage, admin: extra.onAdmin ?? (() => {}), help: extra.onHelp, online: extra.onOnline, acct: extra.onAccount };
  bar.querySelectorAll<HTMLElement>('[data-k]').forEach((a) => a.addEventListener('click', () => map[a.dataset.k!]?.()));
  const upd = () => ((bar.querySelector('.cash') as HTMLElement).textContent = fmt(bank.cash));
  bank.onChange(upd); upd();
  return { setOnline: (n: number) => ((bar.querySelector('.n') as HTMLElement).textContent = String(n)) };
}

export interface GameInfo { id: string; name: string; blurb: string; art: string; tone?: string; group: string; tag?: string; limits?: string; badge?: string }
export const GAMES: GameInfo[] = [
  { id: 'blackjack', name: 'Blackjack', blurb: 'Beat the dealer to 21. Blackjack pays 3 to 2.', art: '🂡', group: 'Table Games', limits: '$1K – $500K', badge: 'HOT' },
  { id: 'spanish21', name: 'Spanish 21', blurb: 'No tens in the deck, but player 21 always wins.', art: '🂮', tone: 'blue', group: 'Table Games', limits: '$1K – $500K' },
  { id: 'baccarat', name: 'Baccarat', blurb: 'Player or Banker: closest to nine wins.', art: '🂹', tone: 'red', group: 'Table Games', limits: '$2.5K – $1M' },
  { id: 'minibac', name: 'Mini Baccarat', blurb: 'Baccarat at a cosy half-round table.', art: '🃉', group: 'Table Games', limits: '$1K – $500K' },
  { id: 'war', name: 'Casino War', blurb: 'High card wins. On a tie, go to war.', art: '🃎', tone: 'blue', group: 'Table Games', limits: '$500 – $500K' },
  { id: 'threecard', name: 'Three Card Poker', blurb: 'Ante, Play and Pair Plus.', art: '🃁', tone: 'red', group: 'Poker Games', limits: '$500 – $100K' },
  { id: 'uth', name: "Ultimate Texas Hold'em", blurb: "Hold'em against the dealer. Bet big early.", art: '🂾', group: 'Poker Games', limits: '$500 – $100K' },
  { id: 'letitride', name: 'Let It Ride', blurb: 'Pull back bets or let them ride to a big hand.', art: '🃛', tone: 'blue', group: 'Poker Games', limits: '$500 – $100K' },
  { id: 'caribbean', name: 'Caribbean Stud', blurb: 'Five-card stud against the dealer.', art: '🂻', group: 'Poker Games', limits: '$500 – $100K' },
  { id: 'paigow', name: 'Pai Gow Poker', blurb: 'Split seven cards into two hands.', art: '🃟', tone: 'red', group: 'Poker Games', limits: '$1K – $200K' },
  { id: 'roulette', name: 'European Roulette', blurb: 'Single zero, 2.7% house edge.', art: '◉', tone: 'red', group: 'Dice & Wheels', limits: '$100 – $100K' },
  { id: 'roulette-us', name: 'American Roulette', blurb: 'Double zero, the classic Vegas wheel.', art: '◎', group: 'Dice & Wheels', limits: '$100 – $100K' },
  { id: 'craps', name: 'Craps', blurb: 'The liveliest game on the floor.', art: '⚅', group: 'Dice & Wheels', limits: '$500 – $500K', badge: 'HOT' },
  { id: 'sicbo', name: 'Sic Bo', blurb: 'Three dice under a glass dome.', art: '⚂', tone: 'blue', group: 'Dice & Wheels', limits: '$500 – $200K' },
  { id: 'bigsix', name: 'Big Six Wheel', blurb: 'Spin the giant money wheel.', art: '☸', tone: 'red', group: 'Dice & Wheels', limits: '$100 – $50K' },
  { id: 'slots-0', name: 'Golden Dragon Slots', blurb: 'Five reels, ten lines.', art: '🐉', tone: 'red', group: 'Machines', limits: '$100 – $50K', badge: 'HOT' },
  { id: 'slots-1', name: 'Lucky Sevens Slots', blurb: 'Classic sevens and cherries.', art: '7', tone: 'blue', group: 'Machines', limits: '$100 – $50K' },
  { id: 'slots-2', name: "Pharaoh's Gold Slots", blurb: 'Treasures of the Nile.', art: '👑', tone: 'dark', group: 'Machines', limits: '$100 – $50K', badge: 'JACKPOT' },
  { id: 'slots-3', name: 'Ocean Treasure Slots', blurb: 'Pearls of the deep.', art: '🐚', tone: 'blue', group: 'Machines', limits: '$100 – $50K' },
  { id: 'vp-jacks', name: 'Jacks or Better', blurb: 'Video poker, 9/6 full pay.', art: '🃏', tone: 'dark', group: 'Machines', limits: '$25 – $25K', badge: 'BEST ODDS' },
  { id: 'vp-deuces', name: 'Deuces Wild', blurb: 'Video poker, all twos wild.', art: '🃂', tone: 'dark', group: 'Machines', limits: '$25 – $25K', badge: 'BEST ODDS' },
  { id: 'vp-dbonus', name: 'Double Bonus Poker', blurb: 'Video poker, big quad payouts.', art: '🃑', tone: 'dark', group: 'Machines', limits: '$25 – $25K' },
  { id: 'keno', name: 'Video Keno', blurb: 'Pick up to ten numbers.', art: '⑧', tone: 'dark', group: 'Machines', limits: '$100 – $2.5K' },
  { id: 'live-blackjack', name: 'Live Blackjack', blurb: 'Up to seven real players, one dealer.', art: '🂡', group: 'Live with Other Players', tag: 'LIVE', limits: '$1K – $500K', badge: 'NEW' },
  { id: 'live-roulette', name: 'Live Roulette', blurb: 'Everyone bets on the same spin.', art: '◉', tone: 'red', group: 'Live with Other Players', tag: 'LIVE', limits: '$100 – $100K', badge: 'NEW' },
  { id: 'live-baccarat', name: 'Live Baccarat', blurb: 'Shared coup, shared suspense.', art: '🂹', tone: 'red', group: 'Live with Other Players', tag: 'LIVE', limits: '$2.5K – $1M', badge: 'NEW' },
  { id: 'live-craps', name: 'Live Craps', blurb: 'Take turns as the shooter.', art: '⚅', group: 'Live with Other Players', tag: 'LIVE', limits: '$500 – $500K', badge: 'NEW' },
  { id: 'holdem-5', name: "Hold'em $250/$500", blurb: 'Limit poker vs real players (bots fill seats).', art: '♠', tone: 'blue', group: 'Poker Room', tag: 'LIVE', limits: 'Buy-in $20K' },
  { id: 'holdem-10', name: "Hold'em $500/$1K", blurb: 'Limit poker vs real players.', art: '♠', tone: 'blue', group: 'Poker Room', tag: 'LIVE', limits: 'Buy-in $40K' },
  { id: 'holdem-25', name: "Hold'em $1,250/$2,500", blurb: 'Higher stakes limit poker.', art: '♠', tone: 'blue', group: 'Poker Room', tag: 'LIVE', limits: 'Buy-in $100K' },
];

export function lobby(root: HTMLElement, onPick: (id: string) => void, onChallenge: () => void) {
  const l = el('div', 'lobby', `<h1>Welcome to the House of Gold</h1><p class="lead">Pick a table. Every game has a coach to teach you as you play.</p>`, root);
  // featured banner row
  const hero = el('div', 'hero-row', '', l);
  const feat = GAMES.find((g) => g.id === 'live-blackjack')!;
  const fb = el('div', 'hero-card', `<div class="hero-art"></div><div class="hero-txt"><span class="badge live"><i></i>LIVE NOW</span><h3>${feat.name}</h3><p>${feat.blurb} Sit with real players at the big table.</p><button class="btn2 gold">Play now</button></div>`, hero);
  fb.addEventListener('click', () => onPick(feat.id));
  const promo = el('div', 'hero-card promo', `<div class="promo-wheel">🎁</div><div class="hero-txt"><span class="badge hot">FREE</span><h3>Daily Bonus &amp; Spin</h3><p>Collect your daily bonus, keep your streak going, and spin the wheel for up to $2,000,000 every day.</p><button class="btn2 gold">Spin now</button></div>`, hero);
  promo.addEventListener('click', () => (document.querySelector('.rw-gift:not(.hidden)') as HTMLElement | null)?.click() ?? toast2('You already spun today. Come back tomorrow!'));
  const queue: { img: HTMLElement; g: GameInfo }[] = [];
  let i = 0;
  const groups = [...new Set(GAMES.map((g) => g.group))];
  for (const gr of groups) {
    const list = GAMES.filter((x) => x.group === gr);
    el('h2', '', `${gr.toUpperCase()} <small>${list.length} games</small>`, l);
    const grid = el('div', 'grid', '', l);
    for (const g of list) {
      const c = el('div', 'game-card', `<div class="gc-art"></div>
        ${g.tag === 'LIVE' ? '<span class="badge live"><i></i>LIVE</span>' : ''}${g.badge ? `<span class="badge ${g.badge === 'HOT' ? 'hot' : g.badge === 'NEW' ? 'new' : 'odds'}">${g.badge}</span>` : ''}
        <div class="gc-hover"><p>${g.blurb}</p><span class="play">PLAY</span></div>
        ${g.limits ? `<div class="gc-limits">${g.limits}</div>` : ''}`, grid);
      c.style.animationDelay = `${Math.min(i++, 20) * 30}ms`;
      c.title = g.name; c.tabIndex = 0;
      c.addEventListener('click', () => onPick(g.id));
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter') onPick(g.id); });
      queue.push({ img: c.querySelector('.gc-art') as HTMLElement, g });
    }
  }
  el('h2', '', 'CHALLENGE A PLAYER', l);
  const p = panel(l, '', `<p class="coachbody">Play head-to-head against another member: heads-up Hold'em or a high-card duel at private tables.</p><button class="btn2 gold">See who's online</button>`);
  p.querySelector('button')!.addEventListener('click', onChallenge);
  // paint art lazily as tiles come into view (a few per frame so scrolling stays smooth)
  const paint = (img: HTMLElement, g: GameInfo) => { if (!img.dataset.done) { img.dataset.done = '1'; img.style.backgroundImage = `url(${tileArt(g.id, g.name)})`; } };
  const pending = new Set<{ img: HTMLElement; g: GameInfo }>();
  let raf = 0;
  const pump = () => { raf = 0; const t0 = performance.now(); for (const q of pending) { paint(q.img, q.g); pending.delete(q); if (performance.now() - t0 > 24) break; } if (pending.size) raf = requestAnimationFrame(pump); };
  const io = new IntersectionObserver((ents) => { for (const e of ents) if (e.isIntersecting) { const q = queue.find((x) => x.img === e.target); if (q) { pending.add(q); io.unobserve(e.target); } } if (!raf && pending.size) raf = requestAnimationFrame(pump); }, { root: null, rootMargin: '300px' });
  void loadFonts().then(() => {
    (fb.querySelector('.hero-art') as HTMLElement).style.backgroundImage = `url(${tileArt(feat.id, '')})`;
    queue.forEach((q) => io.observe(q.img));
  });
  return l;
}

/** Table page layout: left = seat bars + 3D stage, right = panels. */
export function tablePage(root: HTMLElement, opts: { title: string; topName: string; bottomName: string }) {
  const page = el('div', 'tablepage', '', root);
  const left = el('div', 'leftcol', '', page);
  const top = panel(left, 'seatbar', `<span class="dot" style="background:#7a6a55"></span><span class="name">${opts.topName}</span><span class="right"></span>`);
  const wrap = el('div', 'stagewrap', '', left);
  const labels = el('div', 'labels', '', wrap);
  const viewBtn = el('button', 'btn2 viewbtn', '⟲ RECENTER', wrap);
  const bottom = panel(left, 'seatbar', `<span class="dot"></span><span class="name">${opts.bottomName}</span><span class="right"></span>`);
  const right = el('div', 'rightcol', '', page);
  const game = panel(right, '', `<h3>${opts.title}</h3><div class="sub"></div><div class="row2 actions"></div>`);
  const coach = panel(right, '', `<h3>✦ Coach</h3><div class="seg cmode"><button data-m="off">Off</button><button data-m="on" class="on">Hints</button><button data-m="guide">Guided</button></div><div class="coachbody" style="margin-top:10px"></div>`);
  const bet = panel(right, '', `<h3>Your Bet</h3><div class="chips"></div><div class="betline"><span>On the table</span><b class="betamt">$0</b></div><div class="row2 betbtns"></div>`);
  const hist = panel(right, '', `<h3>History</h3><div class="history"></div>`);
  return { page, wrap, labels, viewBtn, top, bottom, game, coach, bet, hist,
    sub: game.querySelector('.sub') as HTMLElement, actions: game.querySelector('.actions') as HTMLElement,
    coachBody: coach.querySelector('.coachbody') as HTMLElement, coachMode: coach.querySelector('.cmode') as HTMLElement,
    chips: bet.querySelector('.chips') as HTMLElement, betAmt: bet.querySelector('.betamt') as HTMLElement, betBtns: bet.querySelector('.betbtns') as HTMLElement,
    history: hist.querySelector('.history') as HTMLElement };
}
export type Page = ReturnType<typeof tablePage>;

export function buttons(host: HTMLElement, list: { id: string; label: string; gold?: boolean; rec?: boolean; disabled?: boolean; danger?: boolean; onClick: () => void }[]) {
  host.innerHTML = '';
  for (const b of list) { const e = el('button', `btn2 ${b.gold ? 'gold' : ''} ${b.rec ? 'rec' : ''} ${b.danger ? 'danger' : ''}`, b.label, host); e.dataset.id = b.id; e.disabled = !!b.disabled; e.addEventListener('click', b.onClick); }
}
const CHIP_CSS: Record<number, [string, string, string]> = { 1: ['#f1ede4', '#1f4fa8', '#1f4fa8'], 5: ['#b5121b', '#f1ede4', '#fff'], 25: ['#16703a', '#f1ede4', '#fff'], 100: ['#141414', '#f1ede4', '#fff'], 500: ['#5d2a8a', '#f3d270', '#f3d270'], 1000: ['#e3a816', '#141414', '#141414'], 5000: ['#8c3d12', '#f1ede4', '#fff'], 10000: ['#1d6f8c', '#f1ede4', '#fff'], 25000: ['#2f7d3a', '#f3d270', '#f3d270'], 100000: ['#a01848', '#f3d270', '#f3d270'], 500000: ['#e9e4d6', '#a01848', '#a01848'] };
export function chipPicker(host: HTMLElement, values: number[], initial: number, onPick: (v: number) => void) {
  host.innerHTML = '';
  for (const v of values) {
    const [bg, br, fg] = CHIP_CSS[v];
    const b = el('button', `chipbtn ${v === initial ? 'sel' : ''}`, v >= 1000 ? `${v / 1000}K` : String(v), host);
    b.style.background = bg; b.style.borderColor = br; b.style.color = fg;
    b.addEventListener('click', () => { host.querySelectorAll('.chipbtn').forEach((x) => x.classList.toggle('sel', x === b)); onPick(v); });
  }
}
