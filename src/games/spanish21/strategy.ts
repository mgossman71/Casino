import { Card } from '../../cards/deck';
import { Action, cardValue, handTotal, isPair } from '../blackjack/rules';
import { Advice } from '../blackjack/strategy';
/** Simplified Spanish 21 basic strategy (dealer hits soft 17, 10s removed). */
export function spanishStrategy(cards: Card[], upcard: Card, legal: Action[]): Advice {
  const u = upcard.rank === 'A' ? 11 : cardValue(upcard);
  const { total, soft } = handTotal(cards);
  const can = (a: Action) => legal.includes(a);
  const n = cards.length;
  const dn = u === 11 ? 'an Ace' : `a ${u}`;
  if (can('surrender') && !soft && n === 2 && ((total === 17 && u === 11) || (total === 16 && u >= 10)))
    return { action: 'surrender', reason: `Without the 10s, hard ${total} against ${dn} is even worse than in regular blackjack. Surrender to save half the bet.` };
  if (can('split') && isPair(cards)) {
    const p = cardValue(cards[0]);
    if (cards[0].rank === 'A' || p === 8) return { action: 'split', reason: 'Always split Aces and 8s.' };
    if (p === 9 && ![7, 10, 11].includes(u)) return { action: 'split', reason: `Split 9s against ${dn}.` };
    if ((p === 2 || p === 3 || p === 7) && u <= 7 && (p !== 2 || u >= 3)) return { action: 'split', reason: `Split ${p}s against a weak dealer card.` };
    if (p === 6 && u >= 4 && u <= 6) return { action: 'split', reason: 'Split 6s against a 4, 5 or 6.' };
  }
  if (soft) {
    if (total >= 19) return { action: 'stand', reason: `Soft ${total} is strong. Stand.` };
    if (total === 18) {
      if (can('double') && n === 2 && u >= 4 && u <= 6) return { action: 'double', reason: 'Double soft 18 against a 4–6.' };
      return u >= 9 ? { action: 'hit', reason: 'Soft 18 is too weak against a 9, 10 or Ace, and you can\'t bust.' } : { action: 'stand', reason: 'Soft 18: stand.' };
    }
    if (can('double') && n === 2 && u >= 5 && u <= 6 && total >= 15) return { action: 'double', reason: `Double soft ${total} against ${dn}.` };
    return { action: 'hit', reason: `Soft ${total} can't bust. Hit. Remember, 5-card 21s pay a bonus!` };
  }
  // Spanish 21: stand on 12-16 less often; more card bonuses
  if (total >= 17) return { action: 'stand', reason: `Hard ${total}: stand.` };
  if (total >= 13 && total <= 16 && u >= 2 && u <= 6) {
    const stand = n <= (total === 13 ? 3 : total === 14 ? 3 : 5) && !(total === 13 && u <= 3);
    if (stand) return { action: 'stand', reason: `The dealer shows ${dn} and may bust. Stand.` };
    return { action: 'hit', reason: `With ${n} cards, Spanish 21 strategy hits ${total} to chase the 5-card bonus and improve the hand.` };
  }
  if (total === 12 || total <= 16) {
    if (total === 11 && can('double') && n <= 4) return { action: 'double', reason: 'Double on 11. Spanish 21 lets you double on any number of cards.' };
    if (total === 10 && can('double') && n <= 4 && u <= 7) return { action: 'double', reason: `Double on 10 against ${dn}.` };
    if (total === 9 && can('double') && n === 2 && u >= 4 && u <= 6) return { action: 'double', reason: `Double on 9 against ${dn}.` };
    return { action: 'hit', reason: `${total} against ${dn}: hit. Without the 10s you bust less often than in regular blackjack.` };
  }
  return { action: 'hit', reason: 'Hit.' };
}
