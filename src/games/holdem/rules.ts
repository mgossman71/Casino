import { Card } from '../../cards/deck';
import { best5, remainingDeck, RV } from '../../cards/poker';
import { randInt } from '../../rng';

/** Monte Carlo equity of `hole` against `opponents` random hands. */
export function holdemEquity(hole: Card[], board: Card[], opponents: number, samples = 600): number {
  const deck = remainingDeck([...hole, ...board]);
  let score = 0;
  const need = 5 - board.length;
  for (let s = 0; s < samples; s++) {
    const used = new Set<number>(); const pick = () => { let k; do k = randInt(deck.length); while (used.has(k)); used.add(k); return deck[k]; };
    const bd = [...board]; for (let i = 0; i < need; i++) bd.push(pick());
    const me = best5([...hole, ...bd]).score;
    let best = -1, ties = 0;
    for (let o = 0; o < opponents; o++) { const sc = best5([pick(), pick(), ...bd]).score; if (sc > best) { best = sc; ties = 0; } if (sc === best) ties++; }
    if (me > best) score += 1; else if (me === best) score += 1 / (ties + 1);
  }
  return score / samples;
}
/** Chen-like preflop strength 0..1 */
export function preflopStrength(h: Card[]): number {
  const [a, b] = [RV[h[0].rank], RV[h[1].rank]].sort((x, y) => y - x);
  let s = a / 14 * 0.5;
  if (a === b) s += 0.35 + a / 14 * 0.15;
  if (h[0].suit === h[1].suit) s += 0.06;
  const gap = a - b; if (gap === 1) s += 0.05; else if (gap === 2) s += 0.02; else if (gap > 4) s -= 0.06;
  s += b / 14 * 0.15;
  return Math.max(0, Math.min(1, s));
}
export type Act = 'fold' | 'check' | 'call' | 'bet' | 'raise';
/** Simple AI: compares equity to pot odds with a personality-based aggression. */
export function aiDecide(equity: number, toCall: number, pot: number, canRaise: boolean, aggression: number): Act {
  const potOdds = toCall / (pot + toCall || 1);
  const r = Math.random();
  if (toCall === 0) {
    if (equity > 0.6 - aggression * 0.15 && canRaise) return 'bet';
    if (r < aggression * 0.12 && canRaise) return 'bet'; // bluff
    return 'check';
  }
  if (equity > 0.7 - aggression * 0.1 && canRaise) return 'raise';
  if (equity >= potOdds * (1.1 - aggression * 0.2)) return 'call';
  if (r < aggression * 0.05) return 'call';
  return 'fold';
}
