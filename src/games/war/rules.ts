import { Card } from '../../cards/deck';
import { RV } from '../../cards/poker';
export const warRank = (c: Card) => RV[c.rank];
/** Returns the amounts returned to the player for each stake. */
export function settleWar(p: Card, d: Card, ante: number, tieBet: number) {
  const r = warRank(p) - warRank(d);
  return { result: r > 0 ? 'win' : r < 0 ? 'lose' : 'tie', ante: r > 0 ? ante * 2 : 0, tie: r === 0 ? tieBet * 11 : 0 } as const;
}
/** After going to war: raise equals ante. Win: ante pushes, raise pays 1:1. Tie: raise 1:1 + bonus equal to ante. Lose: both lost. */
export function settleWarRound(p: Card, d: Card, ante: number) {
  const r = warRank(p) - warRank(d);
  if (r > 0) return { result: 'win' as const, returned: ante + ante * 2 };
  if (r === 0) return { result: 'tie' as const, returned: ante + ante * 2 + ante };
  return { result: 'lose' as const, returned: 0 };
}
