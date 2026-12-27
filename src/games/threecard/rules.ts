import { Card } from '../../cards/deck';
import { eval3, cat3, C3, RV } from '../../cards/poker';
export const PAIR_PLUS: Record<number, number> = { [C3.Pair]: 1, [C3.Flush]: 3, [C3.Straight]: 6, [C3.Trips]: 30, [C3.StraightFlush]: 40 };
export const ANTE_BONUS: Record<number, number> = { [C3.Straight]: 1, [C3.Trips]: 4, [C3.StraightFlush]: 5 };
export const dealerQualifies = (d: Card[]) => cat3(eval3(d)) > C3.High || Math.max(...d.map((c) => RV[c.rank])) >= 12;

/** Q-6-4 rule: play with Q-6-4 or better. */
export function shouldPlay(h: Card[]): { play: boolean; reason: string } {
  const s = eval3(h);
  if (cat3(s) > C3.High) return { play: true, reason: 'Any pair or better is always a Play.' };
  const v = h.map((c) => RV[c.rank]).sort((a, b) => b - a);
  const ok = v[0] > 12 || (v[0] === 12 && (v[1] > 6 || (v[1] === 6 && v[2] >= 4)));
  return ok
    ? { play: true, reason: `The optimal rule is to play Q-6-4 or better. Your ${v.map(n => ({ 14: 'A', 13: 'K', 12: 'Q', 11: 'J', 10: 'T' } as Record<number, string>)[n] ?? n).join('-')} qualifies.` }
    : { play: false, reason: 'The optimal rule is to play Q-6-4 or better. Your hand is weaker, so folding loses less on average.' };
}

/** Returns total returned for ante+play (play = ante if played) and pair plus. */
export function settle3(player: Card[], dealer: Card[], ante: number, pairPlus: number, played: boolean) {
  const ps = eval3(player), ds = eval3(dealer), pc = cat3(ps);
  let a = 0, p = 0, note = '';
  const bonus = played ? ante * (ANTE_BONUS[pc] ?? 0) : 0;
  if (played) {
    if (!dealerQualifies(dealer)) { a = ante * 2; p = ante; note = 'Dealer does not qualify (needs Queen-high): Ante wins, Play pushes'; }
    else if (ps > ds) { a = ante * 2; p = ante * 2; note = 'You beat the dealer'; }
    else if (ps === ds) { a = ante; p = ante; note = 'Tie: push'; }
    else note = 'Dealer wins';
  } else note = 'Folded';
  const pp = pairPlus && PAIR_PLUS[pc] ? pairPlus * (PAIR_PLUS[pc] + 1) : 0;
  return { main: a + p + bonus, ante: a + bonus, play: p, bonus, pairPlus: pp, note };
}
