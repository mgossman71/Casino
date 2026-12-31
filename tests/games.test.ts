import { describe, it, expect } from 'vitest';
import { parse, eval5, category, C, best5, eval3, cat3, C3 } from '../src/cards/poker';
import { allBets, settle, houseEdge, EU_WHEEL, US_WHEEL } from '../src/games/roulette/rules';
import { CrapsTable } from '../src/games/craps/rules';
import { playCoup, settleBac, bacTotal } from '../src/games/baccarat/rules';
import { Shoe } from '../src/cards/deck';
import { settle3, shouldPlay } from '../src/games/threecard/rules';
import { settleUTH, preflopRaise } from '../src/games/uth/rules';
import { lirPay, ride3 } from '../src/games/letitride/rules';
import { settleCSP, qualifies } from '../src/games/caribbean/rules';
import { eval5j, houseWay, validSplit, JOKER, PGCard, fortune } from '../src/games/paigow/rules';
import { sicboBets, settleSB } from '../src/games/sicbo/rules';
import { WHEEL, edgeFor } from '../src/games/bigsix/rules';
import { kenoRTP } from '../src/games/keno/rules';
import { spin, evaluate } from '../src/games/slots/rules';
import { vpHand, bestHold } from '../src/games/videopoker/rules';
import { settleWar, settleWarRound } from '../src/games/war/rules';
import { BlackjackRound } from '../src/games/blackjack/rules';

describe('poker eval', () => {
  it('ranks hands', () => {
    expect(category(eval5(parse('AS KS QS JS TS')))).toBe(C.Royal);
    expect(category(eval5(parse('AS 2D 3C 4H 5S')))).toBe(C.Straight);
    expect(eval5(parse('6S 2D 3C 4H 5S'))).toBeGreaterThan(eval5(parse('AS 2D 3C 4H 5S')));
    expect(category(eval5(parse('KS KD KC 4H 4S')))).toBe(C.FullHouse);
    expect(eval5(parse('AS AD 9C 4H 3S'))).toBeGreaterThan(eval5(parse('KS KD QC JH 9S')));
    expect(category(best5(parse('2S 3S 9S TS AH JS KD')).score)).toBe(C.Flush);
    expect(cat3(eval3(parse('AS 2S 3S')))).toBe(C3.StraightFlush);
    expect(cat3(eval3(parse('9S 9D 2S')))).toBe(C3.Pair);
  });
});
describe('roulette', () => {
  it('wheels and payouts', () => {
    expect(new Set(EU_WHEEL).size).toBe(37); expect(new Set(US_WHEEL).size).toBe(38);
    const eu = allBets('eu'), us = allBets('us');
    const red = eu.find((b) => b.id === 'red')!;
    expect(settle(red, 10, 1)).toBe(20); expect(settle(red, 10, 0)).toBe(0);
    const s17 = eu.find((b) => b.id === 's17')!; expect(settle(s17, 10, 17)).toBe(360);
    for (const b of eu) expect(houseEdge('eu', b)).toBeCloseTo(1 / 37, 5);
    for (const b of us.filter((b) => b.id !== 'basket')) expect(houseEdge('us', b)).toBeCloseTo(2 / 38, 5);
    expect(houseEdge('us', us.find((b) => b.id === 'basket')!)).toBeCloseTo(0.0789, 3);
  });
});
describe('craps', () => {
  it('pass line and odds', () => {
    const t = new CrapsTable(); t.bets.pass = 10;
    t.roll(2, 2); expect(t.point).toBe(4);
    t.bets.odds_pass = 20; t.bets.place6 = 12; t.bets.come = 5;
    let r = t.roll(3, 3); // 6: place6 wins 14, come moves to 6
    expect(r.find((x) => x.id === 'place6')!.winnings).toBe(14);
    expect(t.bets.come6).toBe(5);
    r = t.roll(1, 3); // point 4 hit
    expect(r.find((x) => x.id === 'pass')!.winnings).toBe(10);
    expect(r.find((x) => x.id === 'odds_pass')!.winnings).toBe(40);
    expect(t.point).toBeNull();
  });
  it('seven out and field', () => {
    const t = new CrapsTable(); t.bets.pass = 10; t.roll(3, 2); t.bets.field = 5; t.bets.hard8 = 5;
    const r = t.roll(3, 4);
    expect(r.find((x) => x.id === 'pass')!.kind).toBe('lose');
    expect(r.find((x) => x.id === 'field')!.kind).toBe('lose');
    expect(r.find((x) => x.id === 'hard8')!.kind).toBe('lose');
    const t2 = new CrapsTable(); t2.bets.field = 5; expect(t2.roll(6, 6)[0].winnings).toBe(15);
  });
  it('dont pass bars 12', () => {
    const t = new CrapsTable(); t.bets.dpass = 10; expect(t.roll(6, 6)[0].kind).toBe('push');
  });
});
describe('baccarat', () => {
  it('third card rules produce legal hands over many coups', () => {
    const shoe = new Shoe(8);
    for (let i = 0; i < 2000; i++) {
      if (shoe.needsShuffle) shoe.reshuffle();
      const r = playCoup(shoe);
      const p2 = bacTotal(r.player.slice(0, 2)), b2 = bacTotal(r.banker.slice(0, 2));
      if (p2 >= 8 || b2 >= 8) { expect(r.player.length).toBe(2); expect(r.banker.length).toBe(2); }
      if (p2 <= 5 && b2 < 8) expect(r.player.length).toBe(3);
      if (p2 >= 6 && p2 <= 7 && b2 < 8) expect(r.player.length).toBe(2);
      expect(settleBac('banker', 100, r)).toBe(r.winner === 'banker' ? 195 : r.winner === 'tie' ? 100 : 0);
    }
  });
});
describe('poker table games', () => {
  it('three card poker', () => {
    expect(shouldPlay(parse('QS 6D 4C')).play).toBe(true);
    expect(shouldPlay(parse('QS 6D 3C')).play).toBe(false);
    const r = settle3(parse('AS KS QS'), parse('2D 7C 9H'), 10, 5, true); // dealer no qualify
    expect(r.main).toBe(30 + 50); // ante*2 + play + bonus 5x
    expect(r.pairPlus).toBe(5 * 41);
  });
  it('ultimate texas holdem', () => {
    expect(preflopRaise(parse('AS 2D')).raise).toBe(true);
    expect(preflopRaise(parse('9S 4D')).raise).toBe(false);
    const r = settleUTH(parse('AS AD'), parse('2C 7H'), parse('AH KS 9D 4C 3S'), 10, 40, 0);
    expect(r.returned).toBe(80 + 10 + 10); // play 1:1, dealer doesn't qualify -> ante push, trips not in blind table -> push
  });
  it('let it ride', () => {
    expect(lirPay(parse('TS TD 2C 5H 7S'))).toBe(1);
    expect(lirPay(parse('9S 9D 2C 5H 7S'))).toBe(0);
    expect(ride3(parse('JS JD 4C')).ride).toBe(true);
    expect(ride3(parse('2S 7D 9C')).ride).toBe(false);
  });
  it('fortune pai gow side bet', () => {
    const h = (s: string, j = false) => [...parse(s), ...(j ? [JOKER] : [])] as PGCard[];
    expect(fortune(h('2S 3S 4S 5S 6S 7S 8S'), 10).pays).toBe(8000);
    expect(fortune(h('2S 3S 4S 6S 7S 8S', true), 10).pays).toBe(1000);
    expect(fortune(h('AS AD AC AH 2S 7D', true), 10).pays).toBe(400);
    expect(fortune(h('AS KS QS JS TS KD QD'), 10).pays).toBe(2000);
    expect(fortune(h('AS KS QS JS TS 2D 3D'), 10).pays).toBe(150);
    expect(fortune(h('KS QS JS TS 2D 3D', true), 10).pays).toBe(50);
    expect(fortune(h('9S 9D 9C 4H 4S 2D 7C'), 10).returned).toBe(60);
    expect(fortune(h('9S 9D 2C 4H 5S JD KC'), 10).returned).toBe(0);
    expect(fortune(h('9S 8D 7C 6H 2S JD KC', true), 10).pays).toBe(2);
  });
  it('caribbean stud', () => {
    expect(qualifies(parse('AS KD 4C 5H 7S'))).toBe(true);
    expect(qualifies(parse('AS QD 4C 5H 7S'))).toBe(false);
    expect(settleCSP(parse('9S 9D 2C 5H 7S'), parse('AS KD 4C 3H 8S'), 10, true).returned).toBe(20 + 40);
  });
  it('pai gow joker and house way never fouls', () => {
    expect(category(eval5j([...parse('2S 3S 4S 5S'), JOKER] as PGCard[]))).toBe(C.StraightFlush);
    for (let i = 0; i < 200; i++) {
      const deck = [...parse('AS KD QC JH TS 9D 8C 7H 6S 5D 4C 3H 2S AD KC'), JOKER] as PGCard[];
      deck.sort(() => Math.random() - 0.5);
      expect(validSplit(houseWay(deck.slice(0, 7)))).toBe(true);
    }
  });
  it('war', () => {
    expect(settleWar(parse('AS')[0], parse('KS')[0], 10, 0).ante).toBe(20);
    expect(settleWarRound(parse('5S')[0], parse('3S')[0], 10).returned).toBe(30);
  });
});
describe('dice, wheels and machines', () => {
  it('sic bo', () => {
    const bets = sicboBets();
    const small = bets.find((b) => b.id === 'small')!;
    expect(settleSB(small, 10, [1, 2, 3])).toBe(20);
    expect(settleSB(small, 10, [2, 2, 2])).toBe(0);
    expect(settleSB(bets.find((b) => b.id === 'single4')!, 10, [4, 4, 1])).toBe(30);
  });
  it('big six has 54 segments with standard distribution', () => {
    expect(WHEEL).toHaveLength(54);
    const n = (id: string) => WHEEL.filter((s) => s.id === id).length;
    expect([n('s1'), n('s2'), n('s5'), n('s10'), n('s20'), n('joker'), n('logo')]).toEqual([24, 15, 7, 4, 2, 1, 1]);
    expect(edgeFor('s1')).toBeCloseTo(0.111, 2);
  });
  it('keno RTP between 65% and 95%', () => {
    for (let s = 1; s <= 10; s++) { const r = kenoRTP(s); expect(r).toBeGreaterThan(0.65); expect(r).toBeLessThan(0.95); }
  });
  it('slots RTP is reasonable (simulated)', () => {
    let total = 0; const N = 200000;
    for (let i = 0; i < N; i++) total += evaluate(spin().grid, 1).total;
    const rtp = total / (N * 10);
    expect(rtp).toBeGreaterThan(0.88); expect(rtp).toBeLessThan(0.98);
  });
  it('video poker hands and holds', () => {
    expect(vpHand(parse('JS JD 4C 5H 7S'), 'jacks')).toBe('Jacks or Better');
    expect(vpHand(parse('TS TD 4C 5H 7S'), 'jacks')).toBeNull();
    expect(vpHand(parse('2S 2D 2C 2H 7S'), 'deuces')).toBe('Four Deuces');
    expect(vpHand(parse('2S 9S TS JS QS'), 'deuces')).toBe('Straight Flush');
    expect(vpHand(parse('AS AD AC AH 7S'), 'dbonus')).toBe('Four Aces');
    const h = parse('AS KS QS JS 3D');
    expect(bestHold(h, 'jacks').mask).toBe(0b01111);
  });
});
describe('spanish 21', () => {
  it('player 21 with 5 cards pays 3:2', () => {
    const s = new Shoe(1, 0.75, (c) => c.rank !== 'T');
    s.stack(parse('2S 9D 3S 8C 4D 3C 9H'));
    const r = new BlackjackRound(s, true); r.deal(10);
    r.act('hit'); r.act('hit'); r.act('hit');
    expect(r.outcomes[0].payout).toBe(25);
  });
});
