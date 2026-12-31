import { Card, newDeck } from '../../cards/deck';
import { eval5, category, C, RV, combos } from '../../cards/poker';
import { shuffle } from '../../rng';
/** Joker is { rank: 'A', suit: 'J' as any } marked by joker flag. */
export type PGCard = Card & { joker?: boolean };
export const JOKER: PGCard = { rank: 'A', suit: 'S', joker: true };
export function pgDeck(): PGCard[] { return shuffle([...newDeck(), { ...JOKER }]); }

/** 5-card score with the joker: may be any card for straight/flush/SF, otherwise an Ace. */
export function eval5j(h: PGCard[]): number {
  const j = h.findIndex((c) => c.joker);
  if (j < 0) return eval5(h);
  const rest = h.filter((_, i) => i !== j);
  let best = eval5([...rest, { rank: 'A', suit: 'S' }]);
  best = Math.max(best, eval5([...rest, { rank: 'A', suit: rest[0].suit }]));
  for (const c of newDeck()) {
    const s = eval5([...rest, c]);
    const cat = category(s);
    if ((cat === C.Straight || cat === C.Flush || cat === C.StraightFlush || cat === C.Royal) && s > best) best = s;
  }
  return best;
}
/** 2-card score: pair beats non-pair; joker = Ace. */
export function eval2(h: PGCard[]): number {
  const v = h.map((c) => (c.joker ? 14 : RV[c.rank])).sort((a, b) => b - a);
  return (v[0] === v[1] ? 1000 : 0) + v[0] * 15 + v[1];
}
export interface Split { high: PGCard[]; low: PGCard[] }
export const validSplit = (s: Split) => {
  const h = eval5j(s.high), l = eval2(s.low);
  // high must outrank low: compare low as a pair/high-card within 5-card ranking terms
  const hc = category(h);
  if (l >= 1000) { const pr = Math.floor((l - 1000) / 15); if (hc === C.High) return false; if (hc === C.Pair) { const p = pairRank(s.high); return p >= pr; } return true; }
  if (hc > C.High) return true;
  const hv = s.high.map((c) => (c.joker ? 14 : RV[c.rank])).sort((a, b) => b - a);
  const lv = s.low.map((c) => (c.joker ? 14 : RV[c.rank])).sort((a, b) => b - a);
  return hv[0] > lv[0] || (hv[0] === lv[0] && hv[1] >= lv[1]);
};
function pairRank(h: PGCard[]) { const v = h.map((c) => (c.joker ? 14 : RV[c.rank])); return Math.max(...v.filter((x, i) => v.indexOf(x) !== i), 0); }

export function allSplits(seven: PGCard[]): Split[] {
  return combos([0, 1, 2, 3, 4, 5, 6], 2).map(([a, b]) => ({ low: [seven[a], seven[b]], high: seven.filter((_, i) => i !== a && i !== b) })).filter(validSplit);
}

/** House way (simplified): maximize a weighted strength of both hands, never fouling. */
export function houseWay(seven: PGCard[]): Split {
  let best: Split | null = null, bestScore = -Infinity;
  for (const s of allSplits(seven)) {
    const h = eval5j(s.high), l = eval2(s.low);
    const hc = category(h);
    // Normalized strengths: favor balanced splits (two pair split, etc.)
    const highStr = hc * 10 + (h % 15 ** 5) / 15 ** 5 * 10;
    const lowStr = l >= 1000 ? 60 + (l - 1000) / 15 : (Math.floor(l / 15) - 6) * 3 + (l % 15) / 5;
    const score = highStr + lowStr * 0.9;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return best!;
}
/** Compare: +1 player wins, -1 dealer wins, 0 tie (copy goes to dealer). */
function cmp(a: number, b: number) { return a > b ? 1 : -1; }
export function settlePG(p: Split, d: Split, bet: number) {
  const hi = cmp(eval5j(p.high), eval5j(d.high)), lo = cmp(eval2(p.low), eval2(d.low));
  if (hi > 0 && lo > 0) return { returned: bet + bet * 0.95, note: 'You win both hands (5% commission)' };
  if (hi < 0 && lo < 0) return { returned: 0, note: 'Dealer wins both hands' };
  return { returned: bet, note: 'Push: one hand each' };
}
export const describe5 = (h: PGCard[]) => ['High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush', 'Royal Flush'][category(eval5j(h))];

/** Fortune side bet: pays on the best hand in all 7 cards, win or lose against the dealer. */
export const FORTUNE_PAYS: { name: string; pays: number }[] = [
  { name: '7-Card Straight Flush (natural)', pays: 8000 },
  { name: 'Royal Flush + Royal Match', pays: 2000 },
  { name: '7-Card Straight Flush (joker)', pays: 1000 },
  { name: 'Five Aces', pays: 400 },
  { name: 'Royal Flush (natural)', pays: 150 },
  { name: 'Straight Flush', pays: 50 },
  { name: 'Four of a Kind', pays: 25 },
  { name: 'Full House', pays: 5 },
  { name: 'Flush', pays: 4 },
  { name: 'Three of a Kind', pays: 3 },
  { name: 'Straight', pays: 2 },
];
const FP = (name: string) => FORTUNE_PAYS.find((p) => p.name === name)!;

/** True if the 7 cards make a 7-card straight flush (joker fills one gap or extends an end). */
function sevenSF(seven: PGCard[]): boolean {
  const real = seven.filter((c) => !c.joker);
  if (real.some((c) => c.suit !== real[0].suit)) return false;
  for (const aceLow of [false, true]) {
    const v = real.map((c) => (aceLow && c.rank === 'A' ? 1 : RV[c.rank])).sort((a, b) => a - b);
    if (new Set(v).size !== v.length) return false;
    const span = v[v.length - 1] - v[0] + 1;
    if (span === 7 || (real.length === 6 && span === 6 && (v[0] > 1 || v[5] < 14))) return true;
  }
  return false;
}

/** Evaluates the Fortune side bet. Returns the winning line (if any) and the amount returned (stake + winnings). */
export function fortune(seven: PGCard[], bet: number): { name: string | null; pays: number; returned: number } {
  if (!bet) return { name: null, pays: 0, returned: 0 };
  const hasJoker = seven.some((c) => c.joker);
  let hit: { name: string; pays: number } | null = null;
  if (sevenSF(seven)) hit = FP(hasJoker ? '7-Card Straight Flush (joker)' : '7-Card Straight Flush (natural)');
  else if (hasJoker && seven.filter((c) => !c.joker && c.rank === 'A').length === 4) hit = FP('Five Aces');
  else {
    // natural royal + royal match: royal without joker, and the other two cards are a suited K-Q
    for (const five of combos(seven, 5)) {
      if (five.some((c) => c.joker) || category(eval5(five)) !== C.Royal) continue;
      const rest = seven.filter((c) => !five.includes(c));
      const rm = rest.every((c) => !c.joker) && rest[0].suit === rest[1].suit && new Set(rest.map((c) => c.rank)).size === 2 && rest.every((c) => c.rank === 'K' || c.rank === 'Q');
      hit = FP(rm ? 'Royal Flush + Royal Match' : 'Royal Flush (natural)');
      if (rm) break;
    }
    if (!hit) {
      const cat = Math.max(...combos(seven, 5).map((f) => category(eval5j(f))));
      const name = cat >= C.StraightFlush ? 'Straight Flush' : ({ [C.Quads]: 'Four of a Kind', [C.FullHouse]: 'Full House', [C.Flush]: 'Flush', [C.Trips]: 'Three of a Kind', [C.Straight]: 'Straight' } as Record<number, string>)[cat];
      if (name) hit = FP(name);
    }
  }
  if (!hit) return { name: null, pays: 0, returned: 0 };
  return { name: hit.name, pays: hit.pays, returned: bet * (hit.pays + 1) };
}
