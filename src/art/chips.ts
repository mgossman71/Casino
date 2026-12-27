import { canvas } from './canvas';

export const COL: Record<number, { base: string; insert: string; ink: string; label: string }> = {
  1: { base: '#f1ede4', insert: '#1f4fa8', ink: '#1f4fa8', label: '1' },
  5: { base: '#b5121b', insert: '#f1ede4', ink: '#ffffff', label: '5' },
  25: { base: '#16703a', insert: '#f1ede4', ink: '#ffffff', label: '25' },
  100: { base: '#141414', insert: '#f1ede4', ink: '#ffffff', label: '100' },
  500: { base: '#5d2a8a', insert: '#f3d270', ink: '#f3d270', label: '500' },
  1000: { base: '#e3a816', insert: '#141414', ink: '#141414', label: '1K' },
  5000: { base: '#8c3d12', insert: '#f1ede4', ink: '#ffffff', label: '5K' },
  10000: { base: '#1d6f8c', insert: '#f1ede4', ink: '#ffffff', label: '10K' },
  25000: { base: '#2f7d3a', insert: '#f3d270', ink: '#f3d270', label: '25K' },
  100000: { base: '#a01848', insert: '#f3d270', ink: '#f3d270', label: '100K' },
  500000: { base: '#e9e4d6', insert: '#a01848', ink: '#a01848', label: '500K' },
};
const chipCanvasCache = new Map<number, HTMLCanvasElement>();
/** The chip face drawn on a plain canvas (also used for lobby tile art). */
export function chipCanvas(v: number): HTMLCanvasElement {
  const hit = chipCanvasCache.get(v); if (hit) return hit;
  const c = COL[v]; const S = 1024; const [cv, g] = canvas(S, S); const m = S / 2;
  g.fillStyle = c.base; g.beginPath(); g.arc(m, m, m, 0, Math.PI * 2); g.fill();
  // edge inserts visible on the face rim
  g.fillStyle = c.insert;
  for (let i = 0; i < 8; i++) { g.save(); g.translate(m, m); g.rotate((i / 8) * Math.PI * 2); g.fillRect(-46, -m, 92, 120); g.restore(); }
  // dashed inner ring
  g.strokeStyle = c.insert; g.lineWidth = 14; g.setLineDash([36, 26]); g.beginPath(); g.arc(m, m, m * 0.72, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  // inlay label
  const ig = g.createRadialGradient(m, m - 60, 40, m, m, m * 0.62); ig.addColorStop(0, '#fffdf6'); ig.addColorStop(1, '#ece5d2');
  g.fillStyle = ig; g.beginPath(); g.arc(m, m, m * 0.6, 0, Math.PI * 2); g.fill();
  g.strokeStyle = c.base; g.lineWidth = 10; g.beginPath(); g.arc(m, m, m * 0.56, 0, Math.PI * 2); g.stroke();
  g.fillStyle = v === 1 ? c.ink : c.base === '#141414' ? '#141414' : c.base; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${c.label.length > 2 ? 230 : 290}px "EB Garamond", Georgia, serif`; g.fillText(c.label, m, m - 8);
  g.font = '600 44px "Cinzel", Georgia, serif'; g.fillText('HOUSE OF GOLD', m, m + 175); g.fillText('CASINO', m, m - 180);
  // clay grain
  const img = g.getImageData(0, 0, S, S); for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 10; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; } g.putImageData(img, 0, 0);
  chipCanvasCache.set(v, cv); return cv;
}
