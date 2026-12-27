import { shuffle } from '../rng';

export const SUITS = ['S', 'H', 'D', 'C'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'] as const;
export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];
export interface Card { rank: Rank; suit: Suit }

export function newDeck(): Card[] {
  const d: Card[] = [];
  for (const suit of SUITS) for (const rank of RANKS) d.push({ rank, suit });
  return d;
}

/** Multi-deck shoe with a cut card. */
export class Shoe {
  private cards: Card[] = [];
  private cut = 0;
  constructor(public decks = 6, public penetration = 0.75, public filter: (c: Card) => boolean = () => true) { this.reshuffle(); }
  reshuffle() {
    this.cards = [];
    for (let i = 0; i < this.decks; i++) this.cards.push(...newDeck().filter(this.filter));
    shuffle(this.cards);
    this.cut = Math.floor(this.cards.length * (1 - this.penetration));
  }
  get needsShuffle() { return this.cards.length <= this.cut; }
  get remaining() { return this.cards.length; }
  draw(): Card {
    if (!this.cards.length) this.reshuffle();
    return this.cards.pop()!;
  }
  /** For tests / tutorial: stack the next cards (first item dealt first). */
  stack(cards: Card[]) { this.cards.push(...[...cards].reverse()); }
}

export function cardName(c: Card): string {
  const r: Record<string, string> = { A: 'Ace', T: '10', J: 'Jack', Q: 'Queen', K: 'King' };
  const s: Record<Suit, string> = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };
  return `${r[c.rank] ?? c.rank} of ${s[c.suit]}`;
}
