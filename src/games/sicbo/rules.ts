export interface SBBet { id: string; name: string; pays: number | 'single'; wins: (d: number[]) => boolean; edge: string }
const sum = (d: number[]) => d[0] + d[1] + d[2];
const triple = (d: number[]) => d[0] === d[1] && d[1] === d[2];
const cnt = (d: number[], n: number) => d.filter((x) => x === n).length;
export const TOTAL_PAY: Record<number, number> = { 4: 60, 17: 60, 5: 30, 16: 30, 6: 17, 15: 17, 7: 12, 14: 12, 8: 8, 13: 8, 9: 6, 12: 6, 10: 6, 11: 6 };
export function sicboBets(): SBBet[] {
  const b: SBBet[] = [
    { id: 'small', name: 'Small (4-10)', pays: 1, wins: (d) => sum(d) <= 10 && !triple(d), edge: '2.78%' },
    { id: 'big', name: 'Big (11-17)', pays: 1, wins: (d) => sum(d) >= 11 && !triple(d), edge: '2.78%' },
    { id: 'odd', name: 'Odd', pays: 1, wins: (d) => sum(d) % 2 === 1 && !triple(d), edge: '2.78%' },
    { id: 'even', name: 'Even', pays: 1, wins: (d) => sum(d) % 2 === 0 && !triple(d), edge: '2.78%' },
    { id: 'anytriple', name: 'Any Triple', pays: 30, wins: triple, edge: '13.9%' },
  ];
  for (let n = 1; n <= 6; n++) {
    b.push({ id: `triple${n}`, name: `Triple ${n}s`, pays: 180, wins: (d) => triple(d) && d[0] === n, edge: '16.2%' });
    b.push({ id: `double${n}`, name: `Double ${n}s`, pays: 10, wins: (d) => cnt(d, n) >= 2, edge: '18.5%' });
    b.push({ id: `single${n}`, name: `Single ${n}`, pays: 'single', wins: (d) => cnt(d, n) >= 1, edge: '7.87%' });
  }
  for (let t = 4; t <= 17; t++) b.push({ id: `total${t}`, name: `Total ${t}`, pays: TOTAL_PAY[t], wins: (d) => sum(d) === t, edge: 'varies, 9–18%' });
  for (let a = 1; a <= 6; a++) for (let c = a + 1; c <= 6; c++) b.push({ id: `combo${a}${c}`, name: `Combination ${a}-${c}`, pays: 5, wins: (d) => d.includes(a) && d.includes(c), edge: '16.7%' });
  return b;
}
export function settleSB(bet: SBBet, stake: number, d: number[]) {
  if (!bet.wins(d)) return 0;
  if (bet.pays === 'single') { const n = Number(bet.id.slice(6)); return stake * (1 + cnt(d, n)); }
  return stake * (bet.pays + 1);
}
