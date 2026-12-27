import { Card, Shoe } from '../../cards/deck';
export const bacValue = (c: Card) => (c.rank === 'A' ? 1 : 'TJQK'.includes(c.rank) ? 0 : Number(c.rank));
export const bacTotal = (cs: Card[]) => cs.reduce((s, c) => s + bacValue(c), 0) % 10;

/** Deals a full coup using standard third-card rules. Returns hands in deal order. */
export function playCoup(shoe: Shoe) {
  const p = [shoe.draw()], b = [shoe.draw()];
  p.push(shoe.draw()); b.push(shoe.draw());
  const order: ('P' | 'B')[] = ['P', 'B', 'P', 'B'];
  const pt = bacTotal(p), bt = bacTotal(b);
  if (pt < 8 && bt < 8) {
    let p3: Card | null = null;
    if (pt <= 5) { p3 = shoe.draw(); p.push(p3); order.push('P'); }
    const bt2 = bacTotal(b);
    let bankerDraws: boolean;
    if (!p3) bankerDraws = bt2 <= 5;
    else {
      const v = bacValue(p3);
      bankerDraws = bt2 <= 2 || (bt2 === 3 && v !== 8) || (bt2 === 4 && v >= 2 && v <= 7) || (bt2 === 5 && v >= 4 && v <= 7) || (bt2 === 6 && (v === 6 || v === 7));
    }
    if (bankerDraws) { b.push(shoe.draw()); order.push('B'); }
  }
  const P = bacTotal(p), Bt = bacTotal(b);
  return { player: p, banker: b, order, winner: P > Bt ? 'player' : Bt > P ? 'banker' : 'tie' as 'player' | 'banker' | 'tie' };
}

/** Total returned for each bet. */
export function settleBac(bet: string, stake: number, r: ReturnType<typeof playCoup>): number {
  const pair = (cs: Card[]) => cs[0].rank === cs[1].rank;
  switch (bet) {
    case 'player': return r.winner === 'player' ? stake * 2 : r.winner === 'tie' ? stake : 0;
    case 'banker': return r.winner === 'banker' ? stake * 1.95 : r.winner === 'tie' ? stake : 0;
    case 'tie': return r.winner === 'tie' ? stake * 9 : 0;
    case 'ppair': return pair(r.player) ? stake * 12 : 0;
    case 'bpair': return pair(r.banker) ? stake * 12 : 0;
  }
  return 0;
}
