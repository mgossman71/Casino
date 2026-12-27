/** Mobile Craps: the main bets as big tap spots, everything else in a "More bets" sheet, big dice and a puck. */
import { CrapsTable, POINTS, PROPS, MAX_ODDS, CRAPS_EDGE } from '../games/craps/rules';
import { randInt } from '../rng';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';
import { MTable, GameCtx, MGame, sleep, resultBanner, mtoast, sheet, spotChip, onSpot, buzz } from './kit';

const MAX = 500_000, MIN = 5;
const NAMES: Record<string, string> = { pass: 'Pass Line', dpass: "Don't Pass", come: 'Come', dcome: "Don't Come", field: 'Field', odds_pass: 'Pass Odds', odds_dpass: 'Lay Odds',
  ...Object.fromEntries(POINTS.map((n) => [`place${n}`, `Place ${n}`])), hard4: 'Hard 4', hard6: 'Hard 6', hard8: 'Hard 8', hard10: 'Hard 10', big6: 'Big 6', big8: 'Big 8',
  ...Object.fromEntries(Object.entries(PROPS).map(([k, p]) => [k, p.name])) };
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dieHtml = (v: number) => `<div class="cr-die">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`;

/** The table lives as long as the app: leaving and coming back keeps your bets and the point. */
let saved: CrapsTable | null = null;

export function mobileCraps(ctx: GameCtx): MGame {
  const id = 'craps';
  const table = (saved ??= new CrapsTable());
  let busy = false, alive = true;
  const spots = new Map<string, HTMLElement>();

  const t = new MTable(ctx.host, ctx.bank, {
    title: 'Craps', sub: `${fmt(MIN)} – ${fmt(MAX)} · 3-4-5× odds`, chips: [5, 25, 100, 1000, 10000, 100000], chip: 25, onBack: ctx.back,
    onRules: () => sheet('How to play craps', `<h4>Come-out roll</h4><p>Bet the <b>Pass Line</b> and roll. 7 or 11 wins, 2, 3 or 12 loses. Any other number becomes the <b>point</b> (the puck turns ON).</p><h4>Point rolls</h4><p>Roll the point again before a 7 and the Pass Line wins. A 7 first and it loses. Add <b>Odds</b> behind your Pass Line once the point is set: they pay true odds with no house edge.</p><h4>Other bets</h4><p><b>Come</b> works like a new Pass Line during a point. <b>Field</b> is a one-roll bet on 2, 3, 4, 9, 10, 11, 12 (2 pays double, 12 triple). <b>Place 6/8</b> win whenever that number rolls before a 7 (pay 7 to 6).</p><h4>House edge</h4><table>${Object.entries(CRAPS_EDGE).slice(0, 12).map(([k, v]) => `<tr><td>${NAMES[k] ?? k}</td><td>${v}</td></tr>`).join('')}</table><p>Tap a spot to bet, press and hold to take a bet down (where the rules allow).</p>`),
  });
  t.felt.classList.add('cr');
  t.felt.innerHTML = `<div class="cr-status"><span class="cr-puck">OFF</span><span class="cr-msg"></span></div><div class="cr-dice">${dieHtml(6)}${dieHtml(1)}</div><div class="cr-come"></div><div class="cr-spots"></div>`;
  const puck = t.felt.querySelector('.cr-puck') as HTMLElement, msg = t.felt.querySelector('.cr-msg') as HTMLElement, diceEl = t.felt.querySelector('.cr-dice') as HTMLElement, comeEl = t.felt.querySelector('.cr-come') as HTMLElement;
  const board = t.felt.querySelector('.cr-spots') as HTMLElement;
  const mk = (parent: HTMLElement, k: string, label: string, sub: string, cls = '') => {
    const s = el('button', `cr-s ${cls}`, `<b>${label}</b><small>${sub}</small>`, parent); spots.set(k, s); onSpot(s, () => add(k), () => remove(k)); return s;
  };
  const r1 = el('div', 'cr-row', '', board); mk(r1, 'pass', 'PASS LINE', 'even money', 'big'); mk(r1, 'odds_pass', 'ODDS', 'true odds · 0% edge', 'odds');
  const r2 = el('div', 'cr-row', '', board); mk(r2, 'come', 'COME', 'even money'); mk(r2, 'field', 'FIELD', '2 ×2 · 12 ×3'); mk(r2, 'place6', 'PLACE 6', '7 : 6'); mk(r2, 'place8', 'PLACE 8', '7 : 6');
  const r3 = el('div', 'cr-row', '', board); mk(r3, 'dpass', "DON'T PASS", 'bar 12', 'dark'); mk(r3, 'dcome', "DON'T COME", 'bar 12', 'dark');
  const moreBtn = el('button', 'cr-s more', '<b>MORE BETS</b><small>place · hardways · props</small>', r3);
  moreBtn.addEventListener('click', () => {
    buzz();
    const s = sheet('More bets', '<div class="cr-more"></div><p class="cr-note">Tap to add the selected chip, press and hold to remove.</p>');
    const box = s.el.querySelector('.cr-more') as HTMLElement;
    const sec = (title: string, items: [string, string][]) => { el('h4', '', title, box); const g = el('div', 'cr-mgrid', '', box); for (const [k, sub] of items) mk(g, k, NAMES[k].toUpperCase(), sub); };
    sec('Place bets', [['place4', '9 : 5'], ['place5', '7 : 5'], ['place9', '7 : 5'], ['place10', '9 : 5']]);
    sec('Hardways', [['hard4', '7 : 1'], ['hard6', '9 : 1'], ['hard8', '9 : 1'], ['hard10', '7 : 1']]);
    sec('One-roll props', Object.entries(PROPS).map(([k, p]) => [k, `${p.pays} : 1`] as [string, string]));
    sec('Big 6 / 8', [['big6', '1 : 1'], ['big8', '1 : 1']]);
    refresh();
    const obs = new MutationObserver(() => { if (!document.body.contains(box)) { for (const k of [...spots.keys()]) if (!document.body.contains(spots.get(k)!)) spots.delete(k); obs.disconnect(); } });
    obs.observe(document.body, { childList: true });
  });

  const total = () => Object.values(table.bets).reduce((a, b) => a + b, 0);
  function refresh() {
    for (const [k, s] of spots) spotChip(s, table.bets[k] ?? 0);
    const on = table.point !== null;
    puck.textContent = on ? `ON ${table.point}` : 'OFF'; puck.classList.toggle('on', on);
    msg.innerHTML = on ? `Point is <b>${table.point}</b>: roll it again before a 7` : 'Come-out roll';
    const come = POINTS.flatMap((n) => [table.bets[`come${n}`] ? `Come ${n}: ${fmt(table.bets[`come${n}`])}` : '', table.bets[`dcome${n}`] ? `Don't come ${n}: ${fmt(table.bets[`dcome${n}`])}` : '']).filter(Boolean);
    comeEl.textContent = come.join(' · ');
    spots.get('odds_pass')?.classList.toggle('off', !on || !table.bets.pass);
    t.bet(total() ? `On the table <b>${fmt(total())}</b>` : 'Pick a chip, then tap the Pass Line');
    controls();
  }
  function add(k: string) {
    if (busy) return;
    const why = table.canBet(k); if (why) return mtoast(why);
    let amt = t.chip;
    if (k === 'odds_pass' || k === 'odds_dpass') { const max = table.maxOdds(k) - (table.bets[k] ?? 0); if (max <= 0) return mtoast(`Maximum odds on ${table.point} are ${MAX_ODDS[table.point!]}× your line bet.`); amt = Math.min(amt, max); }
    if ((table.bets[k] ?? 0) + amt > MAX) return mtoast(`Table maximum is ${fmt(MAX)}.`);
    if (!ctx.bank.bet(id, amt, k)) return mtoast('Not enough money.');
    table.bets[k] = (table.bets[k] ?? 0) + amt; audio.chip(1); refresh();
  }
  function remove(k: string) {
    if (busy || !table.bets[k]) return;
    if ((k === 'pass' && table.point) || /^(come|dcome)\d+$/.test(k)) return mtoast("A contract bet can't be taken down once the point is set.");
    const amt = Math.min(t.chip, table.bets[k]); table.bets[k] -= amt; if (!table.bets[k]) delete table.bets[k];
    ctx.bank.pay(id, amt, 'push', 'take down'); audio.chip(1); refresh();
  }
  function controls() {
    const on = table.point !== null;
    const needOdds = on && table.bets.pass ? table.maxOdds('odds_pass') - (table.bets.odds_pass ?? 0) : 0;
    t.actions([
      { id: 'odds', label: 'Max odds', disabled: busy || needOdds <= 0 || needOdds > ctx.bank.cash, onClick: () => { if (ctx.bank.bet(id, needOdds, 'odds_pass')) { table.bets.odds_pass = (table.bets.odds_pass ?? 0) + needOdds; audio.chip(2); refresh(); } } },
      { id: 'roll', label: 'ROLL', gold: true, disabled: busy || !total(), onClick: () => void roll() },
    ]);
    if (busy) return;
    if (!on) t.hint(table.bets.pass || table.bets.dpass ? 'Ready for the come-out' : 'Bet the Pass Line', table.bets.pass || table.bets.dpass ? '7 or 11 wins the Pass Line; 2, 3 or 12 loses.' : 'The Pass Line is the classic bet with a low 1.41% house edge.');
    else t.hint(needOdds > 0 ? 'Coach: take your odds' : `Point is ${table.point}`, needOdds > 0 ? 'Odds behind the Pass Line pay true odds: zero house edge. Tap "Max odds".' : 'Place 6 and 8 are good extra bets (1.52% edge). Skip the props.');
  }

  async function roll() {
    if (busy || !total()) return;
    busy = true; controls(); t.hint(''); t.showTray(false);
    const a = randInt(6) + 1, b = randInt(6) + 1;
    diceEl.classList.add('rolling'); buzz([10, 30, 10, 30, 10]);
    for (let i = 0; i < 8; i++) { diceEl.innerHTML = dieHtml(randInt(6) + 1) + dieHtml(randInt(6) + 1); audio.card(); await sleep(70); }
    diceEl.innerHTML = dieHtml(a) + dieHtml(b); diceEl.classList.remove('rolling'); audio.chip(1);
    const results = table.roll(a, b);
    let net = 0;
    for (const r of results) {
      if (r.kind === 'win') { const pay = r.winnings + (r.remove ? r.stake : 0); if (pay > 0) ctx.bank.pay(id, pay, 'win', r.id); net += r.winnings; }
      else if (r.kind === 'lose') net -= r.stake;
      else if (r.kind === 'push' && r.remove && !r.note?.startsWith('moved')) { ctx.bank.pay(id, r.stake, 'push', r.id); }
    }
    for (const [k, sp] of spots) spotChip(sp, table.bets[k] ?? 0);
    const s = a + b;
    const label = s === 7 ? 'SEVEN' : s === 11 ? 'YO-LEVEN' : s === 2 ? 'ACES' : s === 12 ? 'BOXCARS' : String(s);
    if (results.length) resultBanner(t.felt, Math.round(net * 100) / 100, `${label}${a === b && [4, 6, 8, 10].includes(s) ? ' (HARD)' : ''}`);
    else mtoast(`${label}`);
    await sleep(results.length ? 1400 : 600); if (!alive) return;
    busy = false; t.showTray(true); refresh();
  }

  refresh();
  return { dispose() { alive = false; t.dispose(); } };
}
