import { freeScene, isMobileDevice } from './perf';
import '../ui/style.css';
import './v2.css';
import * as THREE from 'three';
import { ensureLoggedIn } from '../ui/auth';
import { Bankroll } from '../bank/bankroll';
import { Realtime } from '../net/realtime';
import { Hud } from '../ui/hud';
import { audio } from '../core/audio';
import { Stage } from './stage';
import { topbar, lobby, tablePage, el, toast2, GAMES, confirm2 } from './ui';
import { loadFonts } from './assets';
import { GameView } from './gameview';
import { BlackjackView } from './blackjack';
import { RouletteView } from './roulette';
import { legacyPage, mountLegacy } from './legacy';
import { CardStrip } from './cardstrip';
import { Entrance } from './entrance';
import { FloorMap } from './floormap';
import { initRewards } from '../ui/rewards';
import type { Engine } from '../core/engine';
import type { Ctx, Shell } from '../games/shell';
import { ThreeCardPoker } from '../games/threecard/game';
import { CasinoWar } from '../games/war/game';
import { CaribbeanStud } from '../games/caribbean/game';
import { LetItRide } from '../games/letitride/game';
import { UltimateTexas } from '../games/uth/game';
import { PaiGow } from '../games/paigow/game';
import { Baccarat } from '../games/baccarat/game';
import { Craps } from '../games/craps/game';
import { SicBo } from '../games/sicbo/game';
import { BigSix } from '../games/bigsix/game';
import { SlotMachine } from '../games/slots/game';
import { VideoPoker } from '../games/videopoker/game';
import { Keno } from '../games/keno/game';
import { HoldemRoom } from '../games/holdem/game';
import { LiveRoulette } from '../games/live/roulette';
import { LiveBaccarat } from '../games/live/baccarat';
import { LiveCraps } from '../games/live/craps';
import { LiveBlackjack } from '../games/live/blackjack';
import { DuelTable } from '../games/live/duel';

document.body.classList.add('v2');
const bg = el('div', '', '', document.body); bg.id = 'bg';
el('div', 'credit', 'Backdrop: <a href="https://commons.wikimedia.org/wiki/File:Rio_casino_interior.jpg" target="_blank" rel="noopener">"Rio casino interior"</a> (Wikimedia Commons, CC BY-SA 4.0) · <a href="https://commons.wikimedia.org/wiki/File:Casino_interior,_Las_Vegas,_Nevada_LCCN2011636120.tif" target="_blank" rel="noopener">Carol M. Highsmith</a> (public domain) · textures: Poly Haven (CC0)', document.body);
const me = await ensureLoggedIn();
await loadFonts();
const bank = new Bankroll(me);
const rt = new Realtime();
rt.on('balance', (m) => bank.setFromServer(Number(m.cash)));
const app = document.getElementById('app')!;
// Account dialogs (cashier, stats, invites, admin…) come from the HUD module, without its old toolbar.
const hidden = el('div', 'hidden', '', document.body);
const hud = new Hud(hidden, bank, { quality: 'high', setQuality() {} } as unknown as Engine);
const bar = topbar(app, bank, (to) => go(to), {
  onOnline: () => hud.onlineList(), onCage: () => hud.cage(), onStats: () => void hud.stats(), onLeaders: () => void hud.leaderboard(),
  onInvite: () => void hud.invites(), onAdmin: me.role === 'admin' ? () => void hud.admin() : undefined, onAccount: () => hud.account(), onHelp: () => hud.help(),
  onLogout: () => void logout(),
});
async function logout() {
  if (legacy?.shell.active && !legacy.leave()) return; // finish the round first
  if (bank.pending) await new Promise((r) => setTimeout(r, 1200));
  await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => {});
  location.href = '/';
}
initRewards(bank);
rt.on('presence', (m) => { bar.setOnline((m.online as string[]).length); hud.setOnline(m.online as string[], m.users as { id: number; name: string }[]); });
hud.onChallenge = (to, game, stake) => rt.send({ t: 'challenge', op: 'send', to, game, stake });
rt.on('challengeInvite', (m) => hud.challengeInvite(String(m.from), String(m.game), Number(m.stake), Number(m.need), (yes) => rt.send({ t: 'challenge', op: yes ? 'accept' : 'decline', id: m.id })));
let pendingPrivate: { room: string; title: string } | null = null;
rt.on('challengeStart', (m) => {
  pendingPrivate = { room: String(m.room), title: String(m.title) };
  toast2(`Challenge accepted: ${String(m.title).replace(/[<>&]/g, '')}`);
  go(m.game === 'holdem' ? 'private-holdem' : 'duel');
});
rt.on('toast', (m) => { if (!legacy) toast2(String(m.msg).replace(/[<>&]/g, '')); });

const main = el('div', '', '', app); main.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column';
let view: GameView | null = null; let stage: Stage | null = null;
let legacy: ReturnType<typeof mountLegacy> | null = null;
let strip: CardStrip | null = null;
let entrance: Entrance | null = null;
let floor: FloorMap | null = null;
/** The floor map is built once and reused; it's also built in the background before it's first needed. */
let floorCache: FloorMap | null = null;
function getFloor() { return (floorCache ??= new FloorMap((g) => go(g))); }
function prewarmFloor() {
  if (floorCache || isMobileDevice()) return; // phones: don't hold a second 3D scene in memory
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500));
  idle(() => { if (!floorCache) { getFloor().warm(); } }, { timeout: 4000 });
}
let currentHash = location.hash;
let leavingForRoute = false;
addEventListener('pointerdown', () => audio.start(), { once: true });

const O = new THREE.Vector3(0, 0, 0);
/** Games that bring their own table and controls (hosted inside the close-up stage). */
const LEGACY: Record<string, { title: string; make: (ctx: Ctx) => Shell }> = {
  threecard: { title: 'Three Card Poker', make: (c) => new ThreeCardPoker(c, O) },
  uth: { title: "Ultimate Texas Hold'em", make: (c) => new UltimateTexas(c, O) },
  letitride: { title: 'Let It Ride', make: (c) => new LetItRide(c, O) },
  caribbean: { title: 'Caribbean Stud Poker', make: (c) => new CaribbeanStud(c, O) },
  paigow: { title: 'Pai Gow Poker', make: (c) => new PaiGow(c, O) },
  fortunepaigow: { title: 'Fortune Pai Gow Poker', make: (c) => new PaiGow(c, O, 0, true) },
  war: { title: 'Casino War', make: (c) => new CasinoWar(c, O) },
  baccarat: { title: 'Baccarat', make: (c) => new Baccarat(c, O) },
  minibac: { title: 'Mini Baccarat', make: (c) => new Baccarat(c, O, 0, true) },
  craps: { title: 'Craps', make: (c) => new Craps(c, O) },
  sicbo: { title: 'Sic Bo', make: (c) => new SicBo(c, O) },
  bigsix: { title: 'Big Six Wheel', make: (c) => new BigSix(c, O) },
  'slots-0': { title: 'Golden Dragon Slots', make: (c) => new SlotMachine(c, O, 0, 0, 1) },
  'slots-1': { title: 'Lucky Sevens Slots', make: (c) => new SlotMachine(c, O, 0, 1, 2) },
  'slots-2': { title: "Pharaoh's Gold Slots", make: (c) => new SlotMachine(c, O, 0, 2, 3) },
  'slots-3': { title: 'Ocean Treasure Slots', make: (c) => new SlotMachine(c, O, 0, 3, 4) },
  'vp-jacks': { title: 'Jacks or Better', make: (c) => new VideoPoker(c, O, 0, 'jacks', 1) },
  'vp-deuces': { title: 'Deuces Wild', make: (c) => new VideoPoker(c, O, 0, 'deuces', 1) },
  'vp-dbonus': { title: 'Double Bonus Poker', make: (c) => new VideoPoker(c, O, 0, 'dbonus', 1) },
  keno: { title: 'Video Keno', make: (c) => new Keno(c, O, 0, 1) },
  'live-blackjack': { title: 'Live Blackjack', make: (c) => new LiveBlackjack(c, O) },
  'live-roulette': { title: 'Live European Roulette', make: (c) => new LiveRoulette(c, O) },
  'live-baccarat': { title: 'Live Baccarat', make: (c) => new LiveBaccarat(c, O) },
  'live-craps': { title: 'Live Craps', make: (c) => new LiveCraps(c, O) },
  'holdem-5': { title: "Live Hold'em $250/$500", make: (c) => new HoldemRoom(c, O, 0, 500, 1) },
  'holdem-10': { title: "Live Hold'em $500/$1,000", make: (c) => new HoldemRoom(c, O, 0, 1000, 2) },
  'holdem-25': { title: "Live Hold'em $1,250/$2,500", make: (c) => new HoldemRoom(c, O, 0, 2500, 3) },
  'private-holdem': { title: 'Private Heads-up Table', make: (c) => { const h = new HoldemRoom(c, O, 0, 1000, 1); h.privateTable = true; if (pendingPrivate) h.bind(pendingPrivate.room, pendingPrivate.title); return h; } },
  duel: { title: 'Private Duel Table', make: (c) => { const d = new DuelTable(c, O); if (pendingPrivate) d.bind(pendingPrivate.room); return d; } },
};
const NATIVE = ['blackjack', 'spanish21', 'roulette', 'roulette-us'];

const lobbyView = () => (localStorage.getItem('gf.view') === 'floor' ? 'floor' : 'tiles');
function go(to: string) {
  if (to === 'lobby') to = lobbyView();
  location.hash = to === 'entrance' ? '' : to === 'floor' || to === 'tiles' ? `#/${to}` : `#/play/${to}`;
}
/** Toggle between the floor map and the tile list. */
function viewSwitch(active: 'floor' | 'tiles') {
  const bar = el('div', 'viewswitch', `<div class="seg"><button data-v="floor" class="${active === 'floor' ? 'on' : ''}">▦ Floor map</button><button data-v="tiles" class="${active === 'tiles' ? 'on' : ''}">☷ Game list</button></div><label class="gfx">Graphics <select><option value="auto">Auto</option><option value="high">High</option><option value="low">Low (saves CPU)</option></select></label><button class="btn2 small-out">⟵ Palace entrance</button><button class="btn2 to-mobile" title="Touch-friendly version for phones and tablets">📱 Mobile version</button>`, main);
  bar.querySelector('.to-mobile')!.addEventListener('click', () => { localStorage.setItem('gf.mobile', '1'); location.href = '/'; });
  const sel = bar.querySelector('.gfx select') as HTMLSelectElement;
  sel.value = localStorage.getItem('gf.quality') ?? 'auto';
  sel.addEventListener('change', () => { if (sel.value === 'auto') localStorage.removeItem('gf.quality'); else localStorage.setItem('gf.quality', sel.value); floorCache?.dispose(); floorCache = null; route(); });
  bar.querySelectorAll<HTMLButtonElement>('[data-v]').forEach((b) => b.addEventListener('click', () => { localStorage.setItem('gf.view', b.dataset.v!); go(b.dataset.v!); }));
  bar.querySelector('.small-out')!.addEventListener('click', () => go('entrance'));
}
function teardown() {
  view?.dispose(); view = null;
  strip?.dispose(); strip = null;
  legacy?.dispose(); legacy = null;
  if (stage) { freeScene(stage.scene, stage.renderer); stage = null; }
  entrance?.dispose(); entrance = null;
  // phones: free the map when leaving it (memory is tight); computers keep it for instant return
  if (floor && isMobileDevice()) { floor.dispose(); floorCache = null; } else floor?.hide();
  floor = null;
  document.body.classList.remove('entrance-mode');
  main.innerHTML = '';
}
async function route() {
  // leaving a game mid-round would forfeit committed bets: ask the game to leave cleanly first
  const cur = legacy;
  leavingForRoute = true;
  const refused = !!cur && cur.shell.active && !cur.leave();
  leavingForRoute = false;
  if (cur && refused) {
    if (!(await confirm2('Round in progress', 'Leaving now forfeits any bets already on the table. Leave anyway?', 'Leave anyway', 'Stay'))) { history.replaceState(null, '', currentHash || '#'); return; }
    cur.shell.close();
  }
  currentHash = location.hash;
  teardown();
  const id = /^#\/play\/([\w-]+)/.exec(location.hash)?.[1];
  if (!location.hash || location.hash === '#' || location.hash === '#/') {
    // palace entrance with the fountain show
    document.body.classList.add('entrance-mode');
    const host = el('div', 'entrance-host', '', main);
    entrance = new Entrance(host, () => go(lobbyView()));
    if (lobbyView() === 'floor') setTimeout(prewarmFloor, 2500); // build the map while the fountains play
    return;
  }
  if (location.hash === '#/floor') {
    bg.className = 'lobby'; viewSwitch('floor');
    if (isMobileDevice() && !floorCache) {
      // phones: let the entrance's graphics memory be released before building the map
      const ph = el('div', 'floorhost floor-loading', '<div>Opening the casino floor…</div>', main);
      await new Promise((r) => setTimeout(r, 400));
      if (location.hash !== '#/floor') return;
      ph.remove();
    }
    floor = getFloor(); floor.show(main, (g) => go(g));
    if (import.meta.env.DEV || localStorage.getItem('gf.debug') === '1') (window as unknown as Record<string, unknown>).__floor = floor;
    return;
  }
  if (!id || (!NATIVE.includes(id) && !LEGACY[id])) {
    bg.className = 'lobby'; viewSwitch('tiles');
    lobby(main, (g) => go(g), () => hud.onlineList());
    prewarmFloor();
    return;
  }
  bg.className = '';
  if ((id === 'private-holdem' || id === 'duel') && !pendingPrivate) { toast2('Private tables open when a challenge is accepted.'); go('lobby'); return; }
  if (NATIVE.includes(id)) {
    const info = GAMES.find((g) => g.id === id)!;
    const page = tablePage(main, { title: info.name, topName: '', bottomName: '' });
    stage = new Stage(page.wrap);
    stage.renderer.domElement.style.position = 'absolute'; stage.renderer.domElement.style.inset = '0';
    view = id === 'blackjack' || id === 'spanish21' ? new BlackjackView(stage, page, bank, id === 'spanish21') : new RouletteView(stage, page, bank, id === 'roulette' ? 'eu' : 'us');
  } else {
    const def = LEGACY[id];
    const page = legacyPage(main, def.title, bank);
    stage = new Stage(page.wrap);
    stage.renderer.domElement.style.position = 'absolute'; stage.renderer.domElement.style.inset = '0';
    const mine = mountLegacy(stage, page, bank, rt, def.make, () => { if (legacy === mine && !leavingForRoute) { legacy = null; go('lobby'); } });
    legacy = mine;
  }
  if (stage) strip = new CardStrip(stage, stage.host);
  if (import.meta.env.DEV || localStorage.getItem('gf.debug') === '1') (window as unknown as Record<string, unknown>).__v2 = { view, stage, legacy };
}
let routing: Promise<void> = Promise.resolve();
addEventListener('hashchange', () => { routing = routing.then(route); });
void route();
