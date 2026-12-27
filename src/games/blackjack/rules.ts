import { Card, Shoe } from '../../cards/deck';

/** House rules: 6 decks, dealer stands soft 17, BJ pays 3:2, DAS, split to 4, late surrender, insurance 2:1. */
export const RULES = { decks: 6, dealerHitsSoft17: false, bjPays: 1.5, maxHands: 4, surrender: true, minBet: 1000, maxBet: 500_000 };

export function cardValue(c: Card): number {
  if (c.rank === 'A') return 11;
  if ('TJQK'.includes(c.rank)) return 10;
  return Number(c.rank);
}

export function handTotal(cards: Card[]): { total: number; soft: boolean } {
  let total = 0, aces = 0;
  for (const c of cards) { total += cardValue(c); if (c.rank === 'A') aces++; }
  while (total > 21 && aces) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}
export const isBlackjack = (cards: Card[]) => cards.length === 2 && handTotal(cards).total === 21;
export const isPair = (cards: Card[]) => cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1]);

export type Action = 'hit' | 'stand' | 'double' | 'split' | 'surrender';

export interface Hand { cards: Card[]; bet: number; done: boolean; doubled: boolean; fromSplit: boolean; splitAces: boolean; surrendered: boolean }

export type Phase = 'betting' | 'insurance' | 'player' | 'dealer' | 'settled';

export interface Outcome { hand: number; result: 'blackjack' | 'win' | 'push' | 'lose' | 'bust' | 'surrender'; payout: number }

/** Pure blackjack round state machine (no rendering). Payouts include returned stake. */
export class BlackjackRound {
  hands: Hand[] = [];
  dealer: Card[] = [];
  active = 0;
  phase: Phase = 'betting';
  insuranceBet = 0;
  outcomes: Outcome[] = [];
  insurancePayout = 0;

  constructor(public shoe: Shoe, public spanish = false) {}

  deal(bet: number) {
    this.hands = [{ cards: [this.shoe.draw()], bet, done: false, doubled: false, fromSplit: false, splitAces: false, surrendered: false }];
    this.dealer = [this.shoe.draw()];
    this.hands[0].cards.push(this.shoe.draw());
    this.dealer.push(this.shoe.draw());
    this.active = 0;
    if (this.dealer[0].rank === 'A') this.phase = 'insurance';
    else this.afterInsurance();
  }

  get upcard() { return this.dealer[0]; }
  get hand() { return this.hands[this.active]; }

  takeInsurance(amount: number) { this.insuranceBet = amount; this.afterInsurance(); }
  declineInsurance() { this.afterInsurance(); }

  private afterInsurance() {
    const dealerBJ = isBlackjack(this.dealer);
    const peek = this.dealer[0].rank === 'A' || cardValue(this.dealer[0]) === 10;
    if (this.insuranceBet) this.insurancePayout = dealerBJ ? this.insuranceBet * 3 : 0;
    if ((peek && dealerBJ) || isBlackjack(this.hands[0].cards)) { this.settle(); return; }
    this.phase = 'player';
  }

  legal(): Action[] {
    if (this.phase !== 'player') return [];
    const h = this.hand;
    const a: Action[] = ['hit', 'stand'];
    if ((h.cards.length === 2 || (this.spanish && !h.doubled)) && !h.splitAces) a.push('double');
    if (isPair(h.cards) && this.hands.length < RULES.maxHands && !h.splitAces) a.push('split');
    if (RULES.surrender && h.cards.length === 2 && this.hands.length === 1) a.push('surrender');
    return a;
  }

  /** Extra stake the action requires from the bankroll. */
  cost(a: Action) { return a === 'double' || a === 'split' ? this.hand.bet : 0; }

  act(a: Action) {
    if (!this.legal().includes(a)) throw new Error(`illegal action ${a}`);
    const h = this.hand;
    switch (a) {
      case 'hit': h.cards.push(this.shoe.draw()); if (handTotal(h.cards).total >= 21) h.done = true; break;
      case 'stand': h.done = true; break;
      case 'double': h.bet *= 2; h.doubled = true; h.cards.push(this.shoe.draw()); h.done = true; break;
      case 'surrender': h.surrendered = true; h.done = true; break;
      case 'split': {
        const aces = h.cards[0].rank === 'A';
        const second: Hand = { cards: [h.cards.pop()!], bet: h.bet, done: false, doubled: false, fromSplit: true, splitAces: aces, surrendered: false };
        h.fromSplit = true; h.splitAces = aces;
        h.cards.push(this.shoe.draw()); second.cards.push(this.shoe.draw());
        this.hands.splice(this.active + 1, 0, second);
        if (aces) { h.done = true; second.done = true; }
        else if (handTotal(h.cards).total === 21) h.done = true;
        break;
      }
    }
    this.advance();
  }

  private advance() {
    while (this.active < this.hands.length && this.hand.done) this.active++;
    if (this.active >= this.hands.length) {
      this.active = this.hands.length - 1;
      this.playDealer();
    } else if (handTotal(this.hand.cards).total === 21) { this.hand.done = true; this.advance(); }
  }

  private playDealer() {
    this.phase = 'dealer';
    const live = this.hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21);
    if (live) {
      for (;;) {
        const { total, soft } = handTotal(this.dealer);
        if (total < 17 || (total === 17 && soft && (RULES.dealerHitsSoft17 || this.spanish))) this.dealer.push(this.shoe.draw());
        else break;
      }
    }
    this.settle();
  }

  private settle() {
    const d = handTotal(this.dealer).total;
    const dBJ = isBlackjack(this.dealer);
    this.outcomes = this.hands.map((h, i): Outcome => {
      const p = handTotal(h.cards).total;
      const pBJ = isBlackjack(h.cards) && !h.fromSplit;
      if (h.surrendered) return { hand: i, result: 'surrender', payout: h.bet / 2 };
      if (pBJ && (!dBJ || this.spanish)) return { hand: i, result: 'blackjack', payout: h.bet * (1 + RULES.bjPays) };
      if (this.spanish && p === 21 && !h.doubled) {
        const bonus = h.cards.length >= 7 ? 3 : h.cards.length === 6 ? 2 : h.cards.length === 5 ? 1.5 : 1;
        return { hand: i, result: 'win', payout: h.bet * (1 + bonus) };
      }
      if (this.spanish && p === 21) return { hand: i, result: 'win', payout: h.bet * 2 };
      if (dBJ) return pBJ ? { hand: i, result: 'push', payout: h.bet } : { hand: i, result: 'lose', payout: 0 };
      if (p > 21) return { hand: i, result: 'bust', payout: 0 };
      if (d > 21 || p > d) return { hand: i, result: 'win', payout: h.bet * 2 };
      if (p === d) return { hand: i, result: 'push', payout: h.bet };
      return { hand: i, result: 'lose', payout: 0 };
    });
    this.phase = 'settled';
  }
}
