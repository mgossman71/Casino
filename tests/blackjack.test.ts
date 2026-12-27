import { describe, it, expect } from 'vitest';
import { Shoe, Card, Rank } from '../src/cards/deck';
import { BlackjackRound, handTotal } from '../src/games/blackjack/rules';
import { basicStrategy } from '../src/games/blackjack/strategy';
import { Bankroll } from '../src/bank/bankroll';

const c = (r: Rank): Card => ({ rank: r, suit: 'S' });
// deal order: P1, D1, P2, D2, then hits
function round(cards: Rank[]) { const s = new Shoe(1); s.stack(cards.map(c)); const r = new BlackjackRound(s); return r; }

describe('blackjack', () => {
  it('totals soft hands', () => {
    expect(handTotal([c('A'), c('6')])).toEqual({ total: 17, soft: true });
    expect(handTotal([c('A'), c('6'), c('9')])).toEqual({ total: 16, soft: false });
  });
  it('pays blackjack 3:2', () => {
    const r = round(['A', '9', 'K', '7']); r.deal(100);
    expect(r.outcomes[0]).toMatchObject({ result: 'blackjack', payout: 250 });
  });
  it('dealer stands on soft 17', () => {
    const r = round(['T', 'A', '8', '6']); r.deal(10); r.declineInsurance?.();
    if (r.phase === 'insurance') r.declineInsurance();
    r.act('stand');
    expect(handTotal(r.dealer).total).toBe(17);
    expect(r.outcomes[0].result).toBe('win');
  });
  it('double pays on doubled stake', () => {
    const r = round(['6', '6', '5', 'T', 'T']); r.deal(10); r.act('double');
    expect(r.hands[0].bet).toBe(20);
    expect(r.outcomes[0]).toMatchObject({ result: 'win', payout: 40 });
  });
  it('split aces get one card each', () => {
    const r = round(['A', '9', 'A', '8', 'K', '5']); r.deal(10); r.act('split');
    expect(r.hands).toHaveLength(2);
    expect(r.phase).toBe('settled');
    expect(r.outcomes[0].result).toBe('win'); // split 21 is not blackjack
    expect(r.outcomes[0].payout).toBe(20);
  });
  it('surrender returns half', () => {
    const r = round(['T', 'T', '6', '9']); r.deal(10); r.act('surrender');
    expect(r.outcomes[0]).toMatchObject({ result: 'surrender', payout: 5 });
  });
  it('insurance pays 2:1 when dealer has blackjack', () => {
    const r = round(['T', 'A', '9', 'K']); r.deal(10);
    expect(r.phase).toBe('insurance'); r.takeInsurance(5);
    expect(r.insurancePayout).toBe(15); expect(r.outcomes[0].result).toBe('lose');
  });
});

describe('basic strategy', () => {
  const all = ['hit', 'stand', 'double', 'split', 'surrender'] as const;
  const bs = (p: Rank[], u: Rank) => basicStrategy(p.map(c), c(u), [...all]).action;
  it('matches the chart', () => {
    expect(bs(['8', '8'], '6')).toBe('split');
    expect(bs(['T', 'T'], '6')).toBe('stand');
    expect(bs(['T', '6'], 'T')).toBe('surrender');
    expect(bs(['T', '6'], '7')).toBe('hit');
    expect(bs(['T', '2'], '4')).toBe('stand');
    expect(bs(['T', '2'], '3')).toBe('hit');
    expect(bs(['6', '5'], 'T')).toBe('double');
    expect(bs(['6', '5'], 'A')).toBe('hit');
    expect(bs(['A', '7'], '9')).toBe('hit');
    expect(bs(['A', '7'], '7')).toBe('stand');
    expect(bs(['A', '7'], '4')).toBe('double');
    expect(bs(['9', '9'], '7')).toBe('stand');
  });
});

describe('bankroll', () => {
  it('checks funds locally and queues server ops', () => {
    globalThis.fetch = (async () => ({ ok: true, json: async () => ({ cash: 10100, results: [true, true] }) })) as unknown as typeof fetch;
    const b = new Bankroll({ id: 1, username: 'a', role: 'player', cash: 10000, markers: 0, invitesLeft: 3, prefs: {} });
    expect(b.bet('bj', 100)).toBe(true); b.pay('bj', 200);
    expect(b.cash).toBe(10100);
    expect(b.bet('bj', 1e9)).toBe(false);
  });
});
