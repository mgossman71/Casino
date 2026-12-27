export interface Segment { id: string; label: string; pays: number; color: string }
const S = (id: string, label: string, pays: number, color: string): Segment => ({ id, label, pays, color });
export const SEG_TYPES = { s1: S('s1', '$1', 1, '#e8d8a8'), s2: S('s2', '$2', 2, '#2a6ac8'), s5: S('s5', '$5', 5, '#c4161c'), s10: S('s10', '$10', 10, '#1c7a35'), s20: S('s20', '$20', 20, '#5b2a86'), joker: S('joker', 'JOKER', 40, '#e0a415'), logo: S('logo', 'CASINO', 40, '#111111') };
/** 54 segments arranged to spread the symbols around the wheel. */
export const WHEEL: Segment[] = (() => {
  const counts: [keyof typeof SEG_TYPES, number][] = [['joker', 1], ['logo', 1], ['s20', 2], ['s10', 4], ['s5', 7], ['s2', 15], ['s1', 24]];
  const slots: (Segment | null)[] = new Array(54).fill(null);
  for (const [k, n] of counts) {
    for (let i = 0; i < n; i++) {
      let pos = Math.round((i * 54) / n + (k === 'logo' ? 27 : k === 's10' ? 3 : k === 's5' ? 5 : 1)) % 54;
      while (slots[pos]) pos = (pos + 1) % 54;
      slots[pos] = SEG_TYPES[k];
    }
  }
  return slots as Segment[];
})();
export const edgeFor = (id: string) => {
  const n = WHEEL.filter((s) => s.id === id).length, pays = SEG_TYPES[id as keyof typeof SEG_TYPES].pays;
  return 1 - (n / 54) * (pays + 1);
};
