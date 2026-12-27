/** Craps table state & bet resolution. Payout amounts are winnings (excluding stake). */
export const POINTS = [4, 5, 6, 8, 9, 10];
export const TRUE_ODDS: Record<number, [number, number]> = { 4: [2, 1], 10: [2, 1], 5: [3, 2], 9: [3, 2], 6: [6, 5], 8: [6, 5] };
export const PLACE_PAY: Record<number, [number, number]> = { 4: [9, 5], 10: [9, 5], 5: [7, 5], 9: [7, 5], 6: [7, 6], 8: [7, 6] };
export const HARD_PAY: Record<number, number> = { 4: 7, 10: 7, 6: 9, 8: 9 };
export const MAX_ODDS: Record<number, number> = { 4: 3, 10: 3, 5: 4, 9: 4, 6: 5, 8: 5 };
export const PROPS: Record<string, { pays: number; wins: (a: number, b: number) => boolean; name: string }> = {
  any7: { pays: 4, wins: (a, b) => a + b === 7, name: 'Any Seven' },
  anycraps: { pays: 7, wins: (a, b) => [2, 3, 12].includes(a + b), name: 'Any Craps' },
  two: { pays: 30, wins: (a, b) => a + b === 2, name: 'Aces (2)' },
  three: { pays: 15, wins: (a, b) => a + b === 3, name: 'Ace-Deuce (3)' },
  yo: { pays: 15, wins: (a, b) => a + b === 11, name: 'Yo-leven (11)' },
  twelve: { pays: 30, wins: (a, b) => a + b === 12, name: 'Boxcars (12)' },
};

export interface Result { id: string; kind: 'win' | 'lose' | 'push'; stake: number; winnings: number; remove: boolean; note?: string }

const ratio = (amt: number, [n, d]: [number, number]) => Math.floor((amt * n) / d * 100) / 100;

export class CrapsTable {
  point: number | null = null;
  bets: Record<string, number> = {};

  /** Whether a new chip may be placed on this bet id now. */
  canBet(id: string): string | null {
    const on = this.point !== null;
    if ((id === 'pass' || id === 'dpass') && on) return 'Pass/Don\'t Pass bets are made on the come-out roll (when the puck is OFF).';
    if ((id === 'come' || id === 'dcome') && !on) return 'Come bets can only be made after a point is established. On the come-out, use the Pass Line.';
    if (id === 'odds_pass') { if (!on || !this.bets.pass) return 'Odds need a Pass Line bet and an established point.'; }
    if (id === 'odds_dpass') { if (!on || !this.bets.dpass) return 'Lay odds need a Don\'t Pass bet and an established point.'; }
    if (/^(come|dcome)\d+$/.test(id)) return 'Come bets are moved here by the dealer automatically.';
    return null;
  }
  maxOdds(id: 'odds_pass' | 'odds_dpass'): number {
    if (!this.point) return 0;
    const base = id === 'odds_pass' ? this.bets.pass : this.bets.dpass;
    if (!base) return 0;
    const m = MAX_ODDS[this.point];
    return id === 'odds_pass' ? base * m : Math.floor((base * m * TRUE_ODDS[this.point][0]) / TRUE_ODDS[this.point][1]);
  }

  roll(a: number, b: number): Result[] {
    const s = a + b, hard = a === b;
    const out: Result[] = [];
    const B = this.bets;
    const res = (id: string, kind: Result['kind'], winnings = 0, remove = true, note?: string) => {
      out.push({ id, kind, stake: B[id], winnings, remove, note });
      if (remove) delete B[id];
    };
    const comeOut = this.point === null;

    // one-roll bets
    for (const id of Object.keys(PROPS)) if (B[id]) PROPS[id].wins(a, b) ? res(id, 'win', B[id] * PROPS[id].pays, false) : res(id, 'lose');
    if (B.field) {
      if ([3, 4, 9, 10, 11].includes(s)) res('field', 'win', B.field, false);
      else if (s === 2) res('field', 'win', B.field * 2, false, 'double');
      else if (s === 12) res('field', 'win', B.field * 3, false, 'triple');
      else res('field', 'lose');
    }
    // hardways (off on come-out)
    for (const n of [4, 6, 8, 10]) {
      const id = `hard${n}`; if (!B[id] || comeOut) continue;
      if (s === n && hard) res(id, 'win', B[id] * HARD_PAY[n], false);
      else if (s === n || s === 7) res(id, 'lose');
    }
    // big 6/8 (always working)
    for (const n of [6, 8]) { const id = `big${n}`; if (!B[id]) continue; if (s === n) res(id, 'win', B[id], false); else if (s === 7) res(id, 'lose'); }
    // place bets (off on come-out)
    for (const n of POINTS) {
      const id = `place${n}`; if (!B[id] || comeOut) continue;
      if (s === n) res(id, 'win', ratio(B[id], PLACE_PAY[n]), false); else if (s === 7) res(id, 'lose');
    }
    // come points (odds off on come-out)
    for (const n of POINTS) {
      const id = `come${n}`, oid = `comeodds${n}`;
      if (B[id]) { if (s === n) res(id, 'win', B[id]); else if (s === 7) res(id, 'lose'); }
      if (B[oid]) {
        if (s === n) res(oid, 'win', ratio(B[oid], TRUE_ODDS[n]));
        else if (s === 7) comeOut ? res(oid, 'push', 0, true, 'odds off on come-out') : res(oid, 'lose');
      }
      const did = `dcome${n}`, doid = `dcomeodds${n}`;
      if (B[did]) { if (s === 7) res(did, 'win', B[did]); else if (s === n) res(did, 'lose'); }
      if (B[doid]) { if (s === 7) res(doid, 'win', ratio(B[doid], [TRUE_ODDS[n][1], TRUE_ODDS[n][0]])); else if (s === n) res(doid, 'lose'); }
    }
    // new come / don't come bets
    if (!comeOut) {
      if (B.come) {
        if (s === 7 || s === 11) res('come', 'win', B.come);
        else if ([2, 3, 12].includes(s)) res('come', 'lose');
        else { B[`come${s}`] = (B[`come${s}`] ?? 0) + B.come; out.push({ id: 'come', kind: 'push', stake: B.come, winnings: 0, remove: true, note: `moved to ${s}` }); delete B.come; }
      }
      if (B.dcome) {
        if (s === 2 || s === 3) res('dcome', 'win', B.dcome);
        else if (s === 7 || s === 11) res('dcome', 'lose');
        else if (s === 12) res('dcome', 'push', 0, false, 'bar 12');
        else { B[`dcome${s}`] = (B[`dcome${s}`] ?? 0) + B.dcome; out.push({ id: 'dcome', kind: 'push', stake: B.dcome, winnings: 0, remove: true, note: `moved to ${s}` }); delete B.dcome; }
      }
    }
    // line bets
    if (comeOut) {
      if (B.pass) { if (s === 7 || s === 11) res('pass', 'win', B.pass, false); else if ([2, 3, 12].includes(s)) res('pass', 'lose'); }
      if (B.dpass) { if (s === 2 || s === 3) res('dpass', 'win', B.dpass, false); else if (s === 7 || s === 11) res('dpass', 'lose'); else if (s === 12) res('dpass', 'push', 0, false, 'bar 12'); }
      if (POINTS.includes(s)) this.point = s;
    } else {
      const p = this.point!;
      if (s === p) {
        if (B.pass) res('pass', 'win', B.pass);
        if (B.odds_pass) res('odds_pass', 'win', ratio(B.odds_pass, TRUE_ODDS[p]));
        if (B.dpass) res('dpass', 'lose');
        if (B.odds_dpass) res('odds_dpass', 'lose');
        this.point = null;
      } else if (s === 7) {
        if (B.pass) res('pass', 'lose');
        if (B.odds_pass) res('odds_pass', 'lose');
        if (B.dpass) res('dpass', 'win', B.dpass);
        if (B.odds_dpass) res('odds_dpass', 'win', ratio(B.odds_dpass, [TRUE_ODDS[p][1], TRUE_ODDS[p][0]]));
        this.point = null;
      }
    }
    return out;
  }
}

export const CRAPS_EDGE: Record<string, string> = {
  pass: '1.41%', dpass: '1.36%', come: '1.41%', dcome: '1.36%', odds: '0% (the only bet in the casino with no house edge)',
  field: '2.78%', place6: '1.52%', place8: '1.52%', place5: '4.00%', place9: '4.00%', place4: '6.67%', place10: '6.67%',
  big6: '9.09%', big8: '9.09%', hard6: '9.09%', hard8: '9.09%', hard4: '11.1%', hard10: '11.1%',
  any7: '16.7%', anycraps: '11.1%', two: '13.9%', twelve: '13.9%', three: '11.1%', yo: '11.1%',
};
