import { Card } from '../../cards/deck';
import { eval5, category, C, RV } from '../../cards/poker';
export const CSP_PAY: Partial<Record<C, number>> = { [C.High]: 1, [C.Pair]: 1, [C.TwoPair]: 2, [C.Trips]: 3, [C.Straight]: 4, [C.Flush]: 5, [C.FullHouse]: 7, [C.Quads]: 20, [C.StraightFlush]: 50, [C.Royal]: 100 };
export function qualifies(d: Card[]) {
  const s = eval5(d);
  if (category(s) > C.High) return true;
  const v = d.map((c) => RV[c.rank]);
  return v.includes(14) && v.includes(13);
}
/** Returned amount. raised: raise = 2x ante. */
export function settleCSP(p: Card[], d: Card[], ante: number, raised: boolean) {
  if (!raised) return { returned: 0, note: 'Folded' };
  const raise = ante * 2;
  if (!qualifies(d)) return { returned: ante * 2 + raise, note: 'Dealer does not qualify (needs Ace-King or better): Ante wins 1:1, Raise pushes' };
  const ps = eval5(p), ds = eval5(d);
  if (ps > ds) return { returned: ante * 2 + raise * (1 + (CSP_PAY[category(ps)] ?? 1)), note: 'You win' };
  if (ps === ds) return { returned: ante + raise, note: 'Tie: push' };
  return { returned: 0, note: 'Dealer wins' };
}
/** Simplified near-optimal strategy. */
export function cspAdvice(p: Card[], up: Card): { raise: boolean; reason: string } {
  const s = eval5(p);
  if (category(s) >= C.Pair) return { raise: true, reason: 'Always raise with a pair or better.' };
  const v = p.map((c) => RV[c.rank]).sort((a, b) => b - a);
  if (!(v[0] === 14 && v[1] === 13)) return { raise: false, reason: 'Without at least Ace-King you cannot beat a qualifying dealer hand. Fold.' };
  const u = RV[up.rank];
  if (v.slice(2).includes(u)) return { raise: true, reason: 'Ace-King where one of your other cards matches the dealer\'s upcard: raise. The match makes it less likely the dealer pairs that card.' };
  if (v[2] >= 11 && u < v[2]) return { raise: true, reason: 'Ace-King with a Jack or Queen that beats the dealer\'s upcard: raise.' };
  if (u === 14 || u === 13) return { raise: true, reason: 'Ace-King against a dealer Ace or King: raise. The dealer is less likely to have a pair.' };
  return { raise: false, reason: 'Ace-King with weak side cards. Folding is very slightly better here.' };
}
