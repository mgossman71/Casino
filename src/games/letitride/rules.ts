import { Card } from '../../cards/deck';
import { eval5, category, C, RV } from '../../cards/poker';
export const LIR_PAY: Partial<Record<C, number>> = { [C.Pair]: 1, [C.TwoPair]: 2, [C.Trips]: 3, [C.Straight]: 5, [C.Flush]: 8, [C.FullHouse]: 11, [C.Quads]: 50, [C.StraightFlush]: 200, [C.Royal]: 1000 };
export function lirPay(hand: Card[]): number {
  const s = eval5(hand), c = category(s);
  if (c === C.Pair) { const v = hand.map((x) => RV[x.rank]); const p = v.find((x, i) => v.indexOf(x) !== i)!; return p >= 10 ? 1 : 0; }
  return LIR_PAY[c] ?? 0;
}
const vals = (h: Card[]) => h.map((c) => RV[c.rank]);
function straightDraw(v: number[], need: number, maxGap: number) {
  const u = [...new Set(v.map((x) => (x === 14 ? [14, 1] : [x])).flat())].sort((a, b) => a - b);
  for (let lo = 1; lo <= 10; lo++) { const inn = u.filter((x) => x >= lo && x <= lo + 4); if (new Set(inn).size >= need && (need - inn.length) <= maxGap) return { lo, inn }; }
  return null;
}
/** Bet 1 decision after seeing 3 cards. Returns true to let it ride. */
export function ride3(h: Card[]): { ride: boolean; reason: string } {
  const v = vals(h), suited = h.every((c) => c.suit === h[0].suit);
  if (new Set(v).size < 3) { const p = v.find((x, i) => v.indexOf(x) !== i)!; if (p >= 10) return { ride: true, reason: 'You already have a paying hand (a pair of 10s or better), so let it ride.' }; }
  if (v.some((x, i) => v.indexOf(x) !== i)) return { ride: false, reason: 'A small pair does not pay yet. Pull back bet 1.' };
  if (v.every((x) => x === v[0])) return { ride: true, reason: 'Three of a kind: let it ride!' };
  if (suited) {
    const s = [...v].sort((a, b) => a - b), high = v.filter((x) => x >= 10).length;
    const span = s[2] - s[0];
    if (span <= 2 && s[0] >= 3) return { ride: true, reason: 'A three-card straight flush draw (consecutive and suited): let it ride.' };
    if (span <= 3 && high >= 1) return { ride: true, reason: 'A suited straight-flush draw with one gap and a high card: let it ride.' };
    if (span <= 4 && high >= 2) return { ride: true, reason: 'A suited straight-flush draw with two gaps and two high cards: let it ride.' };
  }
  return { ride: false, reason: 'No paying hand and no strong draw. Pull back bet 1 to save money.' };
}
/** Bet 2 decision after 4 cards. */
export function ride4(h: Card[]): { ride: boolean; reason: string } {
  if (hasPaying4(h)) return { ride: true, reason: 'You already have a paying hand, so let it ride.' };
  const suitCount = Math.max(...['S', 'H', 'D', 'C'].map((s) => h.filter((c) => c.suit === s).length));
  if (suitCount === 4) return { ride: true, reason: 'A four-card flush draw (9 outs for an 8:1 payout): let it ride.' };
  const v = vals(h), u = [...new Set(v)].sort((a, b) => a - b);
  const open = u.length === 4 && u[3] - u[0] === 3 && u[0] >= 2 && u[3] <= 13;
  if (open) return { ride: true, reason: 'An open-ended straight draw (8 outs for a 5:1 payout): let it ride.' };
  const high = v.filter((x) => x >= 10).length;
  if (u.length === 4 && straightDraw(v, 4, 1) && high >= 4) return { ride: true, reason: 'An inside straight draw with four high cards: let it ride.' };
  return { ride: false, reason: 'Not enough outs to justify the bet. Pull back bet 2.' };
}
function hasPaying4(h: Card[]) {
  const v = vals(h); const c = new Map<number, number>(); v.forEach((x) => c.set(x, (c.get(x) ?? 0) + 1));
  return [...c.entries()].some(([r, k]) => k >= 3 || (k === 2 && r >= 10)) || [...c.values()].filter((k) => k === 2).length === 2;
}
void straightDraw;
