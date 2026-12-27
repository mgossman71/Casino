/** Roulette bets for European (single 0) and American (0 + 00). 00 is represented as 37. */
export type Variant = 'eu' | 'us';
export const EU_WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const US_WHEEL = [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, 37, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2];
export const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const numName = (n: number) => (n === 37 ? '00' : String(n));
export const colorOf = (n: number) => (n === 0 || n === 37 ? 'green' : REDS.has(n) ? 'red' : 'black');

export interface BetDef { id: string; name: string; nums: number[]; pays: number; kind: string }

/** Payout (to 1) for a bet covering n numbers. 5-number basket pays 6:1. */
export const paysFor = (n: number) => ({ 1: 35, 2: 17, 3: 11, 4: 8, 5: 6, 6: 5, 12: 2, 18: 1 } as Record<number, number>)[n];

/** Column c (0..2) is numbers with n % 3 === (c+1)%3; row r (0..11) is numbers 3r+1..3r+3. */
export function allBets(v: Variant): BetDef[] {
  const b: BetDef[] = [];
  const add = (id: string, name: string, nums: number[], kind: string) => b.push({ id, name, nums, pays: paysFor(nums.length), kind });
  for (let n = 1; n <= 36; n++) add(`s${n}`, `Straight up ${n}`, [n], 'straight');
  add('s0', 'Straight up 0', [0], 'straight');
  if (v === 'us') add('s37', 'Straight up 00', [37], 'straight');
  for (let r = 0; r < 12; r++) {
    const a = 3 * r + 1;
    add(`st${a}`, `Street ${a}-${a + 2}`, [a, a + 1, a + 2], 'street');
    add(`sp${a}-${a + 1}`, `Split ${a}/${a + 1}`, [a, a + 1], 'split');
    add(`sp${a + 1}-${a + 2}`, `Split ${a + 1}/${a + 2}`, [a + 1, a + 2], 'split');
    if (r < 11) {
      for (let k = 0; k < 3; k++) add(`sp${a + k}-${a + k + 3}`, `Split ${a + k}/${a + k + 3}`, [a + k, a + k + 3], 'split');
      add(`c${a}`, `Corner ${a}-${a + 4}`, [a, a + 1, a + 3, a + 4], 'corner');
      add(`c${a + 1}`, `Corner ${a + 1}-${a + 5}`, [a + 1, a + 2, a + 4, a + 5], 'corner');
      add(`six${a}`, `Six line ${a}-${a + 5}`, [a, a + 1, a + 2, a + 3, a + 4, a + 5], 'sixline');
    }
  }
  if (v === 'eu') { add('tr012', 'Trio 0-1-2', [0, 1, 2], 'street'); add('tr023', 'Trio 0-2-3', [0, 2, 3], 'street'); add('fb', 'First four 0-1-2-3', [0, 1, 2, 3], 'corner'); }
  else add('basket', 'Top line 0-00-1-2-3', [0, 37, 1, 2, 3], 'basket');
  const range = (a: number, z: number) => Array.from({ length: z - a + 1 }, (_, i) => a + i);
  add('d1', '1st Dozen (1-12)', range(1, 12), 'dozen'); add('d2', '2nd Dozen (13-24)', range(13, 24), 'dozen'); add('d3', '3rd Dozen (25-36)', range(25, 36), 'dozen');
  for (let c = 0; c < 3; c++) add(`col${c + 1}`, `Column ${c + 1}`, range(1, 36).filter((n) => n % 3 === (c + 1) % 3), 'column');
  add('red', 'Red', [...REDS], 'even'); add('black', 'Black', range(1, 36).filter((n) => !REDS.has(n)), 'even');
  add('odd', 'Odd', range(1, 36).filter((n) => n % 2), 'even'); add('even', 'Even', range(1, 36).filter((n) => n % 2 === 0), 'even');
  add('low', '1 to 18', range(1, 18), 'even'); add('high', '19 to 36', range(19, 36), 'even');
  return b;
}
export function houseEdge(v: Variant, bet: BetDef) {
  const slots = v === 'eu' ? 37 : 38;
  const p = bet.nums.length / slots;
  return 1 - p * (bet.pays + 1);
}
/** Total returned to the player (stake + win) for a stake on `bet` given `result`. */
export const settle = (bet: BetDef, stake: number, result: number) => (bet.nums.includes(result) ? stake * (bet.pays + 1) : 0);
