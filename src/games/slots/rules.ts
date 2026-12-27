import { randInt } from '../../rng';
/** 5x3 video slot, 10 paylines, wild (W) substitutes, scatter (S) pays anywhere. */
export const SYMBOLS = ['W', 'S', 'A', 'B', 'C', 'D', 'E', 'F'] as const;
export type Sym = (typeof SYMBOLS)[number];
// pays for 3/4/5 of a kind on a line, as multiples of the line bet
export const PAYS: Record<Sym, [number, number, number]> = { W: [30, 120, 600], S: [0, 0, 0], A: [15, 60, 300], B: [10, 30, 120], C: [6, 18, 60], D: [4, 12, 40], E: [3, 8, 25], F: [2, 5, 15] };
export const SCATTER_PAY: Record<number, number> = { 3: 3, 4: 15, 5: 75 }; // multiples of total bet
const STRIP_COUNTS: Record<Sym, number> = { W: 1, S: 2, A: 2, B: 3, C: 5, D: 7, E: 9, F: 11 };
function makeStrip(seed: number): Sym[] {
  const s: Sym[] = [];
  for (const k of SYMBOLS) for (let i = 0; i < STRIP_COUNTS[k]; i++) s.push(k);
  // deterministic interleave
  for (let i = s.length - 1; i > 0; i--) { const j = (i * 7 + seed * 13) % (i + 1); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}
export const STRIPS: Sym[][] = [0, 1, 2, 3, 4].map(makeStrip);
export const LINES: number[][] = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1],
];
export function spin(stops?: number[]): { grid: Sym[][]; stops: number[] } {
  const st = stops ?? STRIPS.map((s) => randInt(s.length));
  const grid = STRIPS.map((s, r) => [0, 1, 2].map((row) => s[(st[r] + row) % s.length]));
  return { grid, stops: st };
}
export interface LineWin { line: number; sym: Sym; count: number; win: number }
/** grid[reel][row]. Returns wins in multiples of line bet. */
export function evaluate(grid: Sym[][], lineBet: number) {
  const wins: LineWin[] = [];
  LINES.forEach((ln, li) => {
    const syms = ln.map((row, reel) => grid[reel][row]);
    let base: Sym | null = null; let count = 0;
    for (const s of syms) {
      if (s === 'S') break;
      if (s === 'W') { count++; continue; }
      if (!base) { base = s; count++; continue; }
      if (s === base) count++; else break;
    }
    const sym = base ?? 'W';
    // pure wild line vs substituted: take the better
    let wildRun = 0; for (const s of syms) { if (s === 'W') wildRun++; else break; }
    const pay = count >= 3 ? PAYS[sym][count - 3] : 0;
    const wpay = wildRun >= 3 ? PAYS.W[wildRun - 3] : 0;
    if (Math.max(pay, wpay) > 0) wins.push(wpay > pay ? { line: li, sym: 'W', count: wildRun, win: wpay * lineBet } : { line: li, sym, count, win: pay * lineBet });
  });
  const scatters = grid.flat().filter((s) => s === 'S').length;
  const scatterWin = (SCATTER_PAY[Math.min(scatters, 5)] ?? 0) * lineBet * LINES.length;
  return { wins, scatters, scatterWin, total: wins.reduce((a, w) => a + w.win, 0) + scatterWin };
}
export const THEMES = [
  { name: 'Golden Dragon', colors: ['#c9142a', '#f2c14e'], icons: { W: '🐉', S: '🏮', A: '💰', B: '🧧', C: '🪙', D: 'A', E: 'K', F: 'Q' } },
  { name: 'Lucky Sevens', colors: ['#14286e', '#e8e8f0'], icons: { W: '⭐', S: '🔔', A: '7', B: '💎', C: '🍒', D: 'BAR', E: '🍋', F: '🍊' } },
  { name: 'Pharaoh\'s Gold', colors: ['#2a1a06', '#e0b040'], icons: { W: '👁', S: '🔺', A: '👑', B: '🐍', C: '🪲', D: 'A', E: 'K', F: 'J' } },
  { name: 'Ocean Treasure', colors: ['#063a5a', '#5ae0e0'], icons: { W: '🧜', S: '🐚', A: '💎', B: '🐬', C: '🐠', D: '⚓', E: '🦀', F: '🌊' } },
] as const;
