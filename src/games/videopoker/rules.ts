import { Card, newDeck } from '../../cards/deck';
import { RV } from '../../cards/poker';
export type VPGame = 'jacks' | 'deuces' | 'dbonus';
export const PAYTABLES: Record<VPGame, { name: string; rows: [string, number][] }> = {
  jacks: { name: 'Jacks or Better (9/6)', rows: [['Royal Flush', 800], ['Straight Flush', 50], ['Four of a Kind', 25], ['Full House', 9], ['Flush', 6], ['Straight', 4], ['Three of a Kind', 3], ['Two Pair', 2], ['Jacks or Better', 1]] },
  deuces: { name: 'Deuces Wild (Full Pay)', rows: [['Natural Royal Flush', 800], ['Four Deuces', 200], ['Wild Royal Flush', 25], ['Five of a Kind', 15], ['Straight Flush', 9], ['Four of a Kind', 5], ['Full House', 3], ['Flush', 2], ['Straight', 2], ['Three of a Kind', 1]] },
  dbonus: { name: 'Double Bonus (10/7)', rows: [['Royal Flush', 800], ['Straight Flush', 50], ['Four Aces', 160], ['Four 2s-4s', 80], ['Four 5s-Ks', 50], ['Full House', 10], ['Flush', 7], ['Straight', 5], ['Three of a Kind', 3], ['Two Pair', 1], ['Jacks or Better', 1]] },
};

function analyze(vals: number[], suits: string[], wild: number) {
  const counts = new Array(15).fill(0);
  for (const v of vals) counts[v]++;
  const flush = suits.length === 0 || suits.every((s) => s === suits[0]);
  // straight possible with wilds?
  let straight = false, royal = false;
  const uniq = new Set(vals);
  if (uniq.size === vals.length) {
    for (let lo = 1; lo <= 10; lo++) {
      const need = [0, 1, 2, 3, 4].map((k) => (lo + k === 1 ? 14 : lo + k));
      if (vals.every((v) => need.includes(v))) { straight = true; if (lo === 10) royal = true; }
    }
  }
  const sorted = counts.slice().sort((a, b) => b - a);
  return { counts, flush, straight, royal, top: sorted[0] + wild, second: sorted[1] };
}

/** Returns the paytable row name, or null. */
export function vpHand(hand: Card[], game: VPGame): string | null {
  if (game === 'deuces') {
    const wild = hand.filter((c) => c.rank === '2').length;
    const nat = hand.filter((c) => c.rank !== '2');
    const a = analyze(nat.map((c) => RV[c.rank]), nat.map((c) => c.suit), wild);
    if (wild === 0 && a.flush && a.royal) return 'Natural Royal Flush';
    if (wild === 4) return 'Four Deuces';
    if (a.flush && a.royal) return 'Wild Royal Flush';
    if (a.top >= 5) return 'Five of a Kind';
    if (a.flush && a.straight) return 'Straight Flush';
    if (a.top === 4) return 'Four of a Kind';
    if (a.top === 3 && a.second === 2) return 'Full House';
    if (a.flush) return 'Flush';
    if (a.straight) return 'Straight';
    if (a.top === 3) return 'Three of a Kind';
    return null;
  }
  const vals = hand.map((c) => RV[c.rank]);
  const a = analyze(vals, hand.map((c) => c.suit), 0);
  if (a.flush && a.royal) return 'Royal Flush';
  if (a.flush && a.straight) return 'Straight Flush';
  if (a.top === 4) {
    if (game === 'jacks') return 'Four of a Kind';
    const q = a.counts.indexOf(4);
    return q === 14 ? 'Four Aces' : q <= 4 ? 'Four 2s-4s' : 'Four 5s-Ks';
  }
  if (a.top === 3 && a.second === 2) return 'Full House';
  if (a.flush) return 'Flush';
  if (a.straight) return 'Straight';
  if (a.top === 3) return 'Three of a Kind';
  if (a.top === 2 && a.second === 2) return 'Two Pair';
  if (a.top === 2) { const p = a.counts.findIndex((c, i) => c === 2 && i >= 11); if (p >= 11) return 'Jacks or Better'; }
  return null;
}
export const payFor = (hand: Card[], game: VPGame) => { const h = vpHand(hand, game); return h ? PAYTABLES[game].rows.find((r) => r[0] === h)![1] : 0; };

/** Exhaustive expected value of each of the 32 holds. Returns best hold mask and EVs. */
export function bestHold(hand: Card[], game: VPGame): { mask: number; ev: number; evs: number[] } {
  const keys = new Set(hand.map((c) => c.rank + c.suit));
  const deck = newDeck().filter((c) => !keys.has(c.rank + c.suit));
  const evs: number[] = [];
  const pt = new Map(PAYTABLES[game].rows);
  const tmp: Card[] = new Array(5);
  for (let mask = 0; mask < 32; mask++) {
    const held = hand.filter((_, i) => mask & (1 << i));
    const need = 5 - held.length;
    let total = 0, n = 0;
    for (let i = 0; i < held.length; i++) tmp[i] = held[i];
    const rec = (start: number, depth: number) => {
      if (depth === need) { const h = vpHand(tmp, game); total += h ? pt.get(h)! : 0; n++; return; }
      for (let i = start; i <= deck.length - (need - depth); i++) { tmp[held.length + depth] = deck[i]; rec(i + 1, depth + 1); }
    };
    rec(0, 0);
    evs.push(total / n);
  }
  let best = 0; for (let m = 1; m < 32; m++) if (evs[m] > evs[best] + 1e-12) best = m;
  return { mask: best, ev: evs[best], evs };
}
