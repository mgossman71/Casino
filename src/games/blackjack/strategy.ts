import { Card } from '../../cards/deck';
import { Action, cardValue, handTotal, isPair } from './rules';

/** Basic strategy for 6-deck, dealer stands soft 17, DAS, late surrender. */
export interface Advice { action: Action; reason: string }

const up = (c: Card) => (c.rank === 'A' ? 11 : cardValue(c));
const dn = (u: number) => (u === 11 ? 'an Ace' : `a ${u}`);

export function basicStrategy(cards: Card[], upcard: Card, legal: Action[]): Advice {
  const u = up(upcard);
  const { total, soft } = handTotal(cards);
  const can = (a: Action) => legal.includes(a);
  const weak = u >= 2 && u <= 6;
  const bust = `The dealer shows ${dn(u)}, a weak card: they bust often, so let them take the risk.`;
  const strong = `The dealer shows ${dn(u)}, a strong card. They will likely make 17 or more, so you need to improve your hand.`;

  // Surrender
  if (can('surrender') && !soft && !isPair(cards)) {
    if (total === 16 && u >= 9) return { action: 'surrender', reason: `Hard 16 against ${dn(u)} is the worst hand in blackjack. Surrendering gives up half your bet, which loses less on average than playing it out.` };
    if (total === 15 && u === 10) return { action: 'surrender', reason: 'Hard 15 against a 10 wins less than 25% of the time. Giving up half the bet is cheaper.' };
  }

  // Pairs
  if (can('split') && isPair(cards)) {
    const p = cardValue(cards[0]);
    const r = (s: string): Advice => ({ action: 'split', reason: s });
    if (cards[0].rank === 'A') return r('Always split Aces. Each Ace starts a new hand worth 11, with a great chance at 21.');
    if (p === 8) return r('Always split 8s. A 16 is the worst total, but two hands that each start with 8 are much better.');
    if (p === 9 && u !== 7 && u !== 10 && u !== 11) return r(`Split 9s against ${dn(u)}. Two hands starting with 9 beat a single 18 here.`);
    if ((p === 7 || p === 2 || p === 3) && u <= 7) return r(`Split ${p}s against ${dn(u)}. The dealer is vulnerable, so get more money on the table.`);
    if (p === 6 && u <= 6) return r(`Split 6s against ${dn(u)}. A 12 is weak, but the dealer is likely to bust.`);
    if (p === 4 && (u === 5 || u === 6)) return r('Split 4s only against a 5 or 6, the dealer\'s weakest cards.');
  }

  // Soft totals
  if (soft && cards.length >= 2) {
    const d = (reason: string): Advice => can('double') ? { action: 'double', reason } : { action: total >= 18 ? 'stand' : 'hit', reason: reason + ' (You can\'t double now.)' };
    if (total >= 19) return { action: 'stand', reason: `Soft ${total} is a strong hand. Stand.` };
    if (total === 18) {
      if (u >= 3 && u <= 6) return d(`Double soft 18 against ${dn(u)}. You can't bust with one card, and the dealer is weak.`);
      if (u >= 9) return { action: 'hit', reason: `Soft 18 is not good enough against ${dn(u)}. Hitting is safe because the Ace can count as 1.` };
      return { action: 'stand', reason: `Soft 18 against ${dn(u)} is a likely winner or push. Stand.` };
    }
    if (total === 17 && u >= 3 && u <= 6) return d(`Double soft 17 against ${dn(u)}.`);
    if ((total === 15 || total === 16) && u >= 4 && u <= 6) return d(`Double soft ${total} against ${dn(u)}.`);
    if ((total === 13 || total === 14) && u >= 5 && u <= 6) return d(`Double soft ${total} against ${dn(u)}.`);
    return { action: 'hit', reason: `Soft ${total} can't bust with one more card, so hit and improve it.` };
  }

  // Hard totals
  if (total >= 17) return { action: 'stand', reason: `Hard ${total}: any hit is too likely to bust you. Stand.` };
  if (total >= 13) return weak ? { action: 'stand', reason: bust } : { action: 'hit', reason: strong };
  if (total === 12) return u >= 4 && u <= 6 ? { action: 'stand', reason: bust } : { action: 'hit', reason: `12 against ${dn(u)}: only a 10-value card busts you, and standing loses more.` };
  if (total === 11 && u !== 11 && can('double')) return { action: 'double', reason: 'Double on 11. Many cards are 10s, so you will often make 21.' };
  if (total === 10 && u <= 9 && can('double')) return { action: 'double', reason: `Double on 10 against ${dn(u)}. You have the advantage, so double your money.` };
  if (total === 9 && u >= 3 && u <= 6 && can('double')) return { action: 'double', reason: `Double on 9 against ${dn(u)}, a weak dealer card.` };
  return { action: 'hit', reason: `${total} can't bust. Hit.` };
}
