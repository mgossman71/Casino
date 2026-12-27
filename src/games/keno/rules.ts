/** "Pays X for 1" (total returned per $1) keyed by spots picked, then hits. */
export const KENO_PAY: Record<number, Record<number, number>> = {
  1: { 1: 3 }, 2: { 2: 12 }, 3: { 2: 1, 3: 42 }, 4: { 2: 1, 3: 4, 4: 100 },
  5: { 3: 2, 4: 18, 5: 600 }, 6: { 3: 1, 4: 5, 5: 75, 6: 1500 }, 7: { 3: 1, 4: 2, 5: 15, 6: 250, 7: 5000 },
  8: { 4: 2, 5: 10, 6: 75, 7: 1000, 8: 15000 }, 9: { 4: 1, 5: 5, 6: 40, 7: 250, 8: 3000, 9: 25000 },
  10: { 0: 2, 5: 2, 6: 20, 7: 100, 8: 1000, 9: 5000, 10: 50000 },
};
function C(n: number, k: number) { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; }
/** Probability of exactly h hits when picking s spots (20 of 80 drawn). */
export const hitProb = (s: number, h: number) => (C(20, h) * C(60, s - h)) / C(80, s);
export const kenoRTP = (s: number) => Object.entries(KENO_PAY[s]).reduce((acc, [h, p]) => acc + hitProb(s, Number(h)) * p, 0);
