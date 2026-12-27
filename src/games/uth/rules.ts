import { Card } from '../../cards/deck';
import { best5, category, C, RV, remainingDeck, combos } from '../../cards/poker';
import { randInt } from '../../rng';
export const BLIND_PAY: Partial<Record<C, number>> = { [C.Royal]: 500, [C.StraightFlush]: 50, [C.Quads]: 10, [C.FullHouse]: 3, [C.Flush]: 1.5, [C.Straight]: 1 };
export const TRIPS_PAY: Partial<Record<C, number>> = { [C.Royal]: 50, [C.StraightFlush]: 40, [C.Quads]: 30, [C.FullHouse]: 8, [C.Flush]: 7, [C.Straight]: 4, [C.Trips]: 3 };

/** Total returned for ante, blind, play, trips. play=0 means folded. */
export function settleUTH(hole: Card[], dealer: Card[], board: Card[], ante: number, play: number, trips: number) {
  const p = best5([...hole, ...board]), d = best5([...dealer, ...board]);
  const pc = category(p.score);
  const tr = trips && TRIPS_PAY[pc] ? trips * (TRIPS_PAY[pc]! + 1) : 0;
  const by = { ante: 0, blind: 0, play: 0, trips: tr };
  if (!play) return { returned: tr, by, note: 'Folded', p, d, qualifies: false };
  const qualifies = category(d.score) >= C.Pair;
  let note: string;
  if (p.score > d.score) {
    by.play = play * 2; by.ante = qualifies ? ante * 2 : ante; by.blind = BLIND_PAY[pc] ? ante * (BLIND_PAY[pc]! + 1) : ante;
    note = 'You win' + (qualifies ? '' : ' (dealer did not qualify: Ante pushes)');
  } else if (p.score === d.score) { by.play = play; by.ante = ante; by.blind = ante; note = 'Tie: everything pushes'; }
  else { by.ante = qualifies ? 0 : ante; note = 'Dealer wins' + (qualifies ? '' : ' (dealer did not qualify: Ante pushes)'); }
  return { returned: by.ante + by.blind + by.play + by.trips, by, note, p, d, qualifies };
}

const n = (c: Card) => RV[c.rank];
/** Simplified optimal preflop strategy (Wizard of Odds). */
export function preflopRaise(h: Card[]): { raise: boolean; reason: string } {
  const [a, b] = [n(h[0]), n(h[1])].sort((x, y) => y - x);
  const suited = h[0].suit === h[1].suit;
  const pair = a === b;
  if (pair && a >= 3) return { raise: true, reason: 'Raise 4x with any pair of 3s or better.' };
  if (a === 14) return { raise: true, reason: 'Raise 4x with any Ace.' };
  if (a === 13 && (b >= 5 || suited)) return { raise: true, reason: 'Raise 4x with K-5 or better, or any suited King.' };
  if (a === 12 && (b >= 8 || (suited && b >= 6))) return { raise: true, reason: 'Raise 4x with Q-8 or better, or Q-6 suited or better.' };
  if (a === 11 && (b >= 10 || (suited && b >= 8))) return { raise: true, reason: 'Raise 4x with J-T, or J-8 suited or better.' };
  return { raise: false, reason: 'This hand is too weak to raise 4x before the flop. Check and see the flop for free.' };
}

/** Monte Carlo win-probability vs random dealer hand. */
export function equity(hole: Card[], board: Card[], samples = 1500): { win: number; tie: number } {
  const deck = remainingDeck([...hole, ...board]);
  let w = 0, t = 0;
  const need = 5 - board.length;
  for (let i = 0; i < samples; i++) {
    const picks: Card[] = []; const used = new Set<number>();
    while (picks.length < need + 2) { const k = randInt(deck.length); if (!used.has(k)) { used.add(k); picks.push(deck[k]); } }
    const bd = [...board, ...picks.slice(0, need)];
    const ps = best5([...hole, ...bd]).score, ds = best5([...picks.slice(need), ...bd]).score;
    if (ps > ds) w++; else if (ps === ds) t++;
  }
  return { win: w / samples, tie: t / samples };
}

/** Exact river decision: compares EV(bet 1x) vs EV(fold) over all dealer hands (ignores trips/blind side effects except blind pay). */
export function riverAdvice(hole: Card[], board: Card[]): { bet: boolean; reason: string; win: number } {
  const deck = remainingDeck([...hole, ...board]);
  const ps = best5([...hole, ...board]);
  let ev = 0, wins = 0, cnt = 0;
  for (const d of combos(deck, 2)) {
    const r = settleUTH(hole, d, board, 1, 1, 0);
    ev += r.returned - 3; cnt++; if (r.p.score > r.d.score) wins++;
  }
  ev /= cnt;
  const bet = ev > -2;
  return { bet, win: wins / cnt, reason: `You win ${(100 * wins / cnt).toFixed(0)}% of the time against the dealer's possible hands. Betting 1x averages ${ev >= 0 ? '+' : ''}${ev.toFixed(2)} antes; folding always loses 2 antes (Ante + Blind). ${bet ? 'Betting loses less.' : 'Folding loses less.'} (${['High Card','Pair','Two Pair','Trips','Straight','Flush','Full House','Quads','Straight Flush','Royal'][category(ps.score)]})` };
}
