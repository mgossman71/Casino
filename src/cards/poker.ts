import { Card, Rank, Suit, newDeck } from './deck';

export const RV: Record<Rank, number> = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, T: 10, J: 11, Q: 12, K: 13, A: 14 };
export const CAT = ['High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush', 'Royal Flush'] as const;
export enum C { High, Pair, TwoPair, Trips, Straight, Flush, FullHouse, Quads, StraightFlush, Royal }

/** Score a 5-card hand; higher is better. cat = Math.floor(score / 15**5). */
export function eval5(cards: Card[]): number {
  const v = cards.map((c) => RV[c.rank]).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  let straightHigh = 0;
  const uniq = [...new Set(v)];
  if (uniq.length === 5) {
    if (v[0] - v[4] === 4) straightHigh = v[0];
    else if (v[0] === 14 && v[1] === 5) straightHigh = 5;
  }
  const counts = new Map<number, number>();
  for (const x of v) counts.set(x, (counts.get(x) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const kick = groups.map((g) => g[0]);
  const s = (cat: number, ks: number[]) => ks.reduce((acc, k, i) => acc + k * 15 ** (4 - i), cat * 15 ** 5);
  if (straightHigh && flush) return s(straightHigh === 14 ? C.Royal : C.StraightFlush, [straightHigh]);
  if (groups[0][1] === 4) return s(C.Quads, kick);
  if (groups[0][1] === 3 && groups[1][1] === 2) return s(C.FullHouse, kick);
  if (flush) return s(C.Flush, v);
  if (straightHigh) return s(C.Straight, [straightHigh]);
  if (groups[0][1] === 3) return s(C.Trips, kick);
  if (groups[0][1] === 2 && groups[1][1] === 2) return s(C.TwoPair, kick);
  if (groups[0][1] === 2) return s(C.Pair, kick);
  return s(C.High, v);
}
export const category = (score: number) => Math.floor(score / 15 ** 5) as C;
export const catName = (score: number) => CAT[category(score)];

/** Best 5-card score from 5-7 cards, plus the cards used. */
export function best5(cards: Card[]): { score: number; hand: Card[] } {
  if (cards.length < 5) throw new Error(`best5 needs at least 5 cards (got ${cards.length})`);
  let best = -1, hand: Card[] = cards;
  for (const h of combos(cards, 5)) { const sc = eval5(h); if (sc > best) { best = sc; hand = h; } }
  return { score: best, hand };
}
export function combos<T>(arr: T[], k: number): T[][] {
  const out: T[][] = [];
  const rec = (start: number, cur: T[]) => {
    if (cur.length === k) { out.push(cur.slice()); return; }
    for (let i = start; i <= arr.length - (k - cur.length); i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); }
  };
  rec(0, []);
  return out;
}

/** Three-card poker ranking. */
export enum C3 { High, Pair, Flush, Straight, Trips, StraightFlush }
export const CAT3 = ['High Card', 'Pair', 'Flush', 'Straight', 'Three of a Kind', 'Straight Flush'];
export function eval3(cards: Card[]): number {
  const v = cards.map((c) => RV[c.rank]).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  let sh = 0;
  if (new Set(v).size === 3) { if (v[0] - v[2] === 2) sh = v[0]; else if (v[0] === 14 && v[1] === 3 && v[2] === 2) sh = 3; }
  const s = (cat: number, ks: number[]) => ks.reduce((a, k, i) => a + k * 15 ** (2 - i), cat * 15 ** 3);
  if (sh && flush) return s(C3.StraightFlush, [sh]);
  if (v[0] === v[2]) return s(C3.Trips, [v[0]]);
  if (sh) return s(C3.Straight, [sh]);
  if (flush) return s(C3.Flush, v);
  if (v[0] === v[1] || v[1] === v[2]) { const p = v[1]; const k = v[0] === v[1] ? v[2] : v[0]; return s(C3.Pair, [p, k]); }
  return s(C3.High, v);
}
export const cat3 = (score: number) => Math.floor(score / 15 ** 3) as C3;

export function remainingDeck(exclude: Card[]): Card[] {
  const ex = new Set(exclude.map((c) => c.rank + c.suit));
  return newDeck().filter((c) => !ex.has(c.rank + c.suit));
}
export const cardKey = (c: Card) => c.rank + c.suit;
export const parse = (s: string): Card[] => s.split(/\s+/).filter(Boolean).map((t) => ({ rank: t[0] as Rank, suit: t[1] as Suit }));
