import * as THREE from 'three';
import { Card } from '../cards/deck';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}
function tex(c: HTMLCanvasElement, srgb = true, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function noise(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

/** Fine fiber noise used as felt bump map. */
export function feltBump(): THREE.Texture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 512, 512);
  noise(ctx, 512, 512, 90);
  return tex(c, false, [8, 8]);
}

/** Wood grain for rails and furniture. */
export function woodTexture(base = '#4a2310'): THREE.Texture {
  const [c, ctx] = canvas(1024, 256);
  ctx.fillStyle = base; ctx.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 140; i++) {
    const y = Math.random() * 256;
    ctx.strokeStyle = `rgba(${Math.random() < 0.5 ? '20,8,2' : '120,60,25'},${0.1 + Math.random() * 0.25})`;
    ctx.lineWidth = 0.5 + Math.random() * 2.5;
    ctx.beginPath(); ctx.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 32) ctx.lineTo(x, y + Math.sin(x / 90 + i) * 4 + (Math.random() - 0.5) * 2);
    ctx.stroke();
  }
  noise(ctx, 1024, 256, 18);
  return tex(c, true, [2, 1]);
}

/** Patterned casino carpet. */
export function carpetTexture(): THREE.Texture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#3b0a12'; ctx.fillRect(0, 0, 512, 512);
  const cols = ['#c9a43a', '#14365e', '#6e1424', '#0f4d3a'];
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
    const x = gx * 128 + 64, y = gy * 128 + 64;
    for (let r = 56; r > 6; r -= 10) {
      ctx.fillStyle = cols[(r / 10 + gx + gy) % 4 | 0];
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2, rr = k % 2 ? r * 0.55 : r;
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.fill();
    }
    ctx.strokeStyle = '#c9a43a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(gx * 128, gy * 128, 24, 0, Math.PI * 2); ctx.stroke();
  }
  noise(ctx, 512, 512, 40);
  return tex(c, true, [12, 12]);
}

/** Printed blackjack layout (top view), mapped onto the felt via planar UVs. */
export function blackjackLayout(feltColor = '#0d5a34', spanish = false): THREE.Texture {
  const W = 2048, H = 1024;
  const [c, ctx] = canvas(W, H);
  const g = ctx.createRadialGradient(W / 2, 0, 100, W / 2, 0, 1100);
  g.addColorStop(0, spanish ? '#1d5aa0' : '#13804a'); g.addColorStop(1, feltColor);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  noise(ctx, W, H, 14);
  ctx.strokeStyle = '#e9d9a0'; ctx.fillStyle = '#e9d9a0'; ctx.textAlign = 'center';
  const cx = W / 2, cy = 0;
  const arcText = (text: string, r: number, size: number, font = 'serif') => {
    ctx.font = `bold ${size}px ${font}`;
    const total = ctx.measureText(text).width / r;
    let a = Math.PI / 2 + total / 2;
    for (const ch of text) {
      const w = ctx.measureText(ch).width / r;
      a -= w / 2;
      ctx.save(); ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.rotate(a - Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore();
      a -= w / 2;
    }
  };
  arcText(spanish ? 'SPANISH 21 · BLACKJACK PAYS 3 TO 2' : 'BLACKJACK PAYS 3 TO 2', 470, spanish ? 54 : 64);
  arcText(spanish ? 'Player 21 always wins · Dealer hits soft 17' : 'Dealer must stand on all 17s', 545, 40, 'Georgia');
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, 610, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 680, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  arcText('INSURANCE PAYS 2 TO 1', 645, 42, 'Georgia');
  // betting circles
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.22 + (i / 6) * 0.56);
    const x = cx + Math.cos(a) * 820, y = cy + Math.sin(a) * 820;
    ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, 62, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 50, 0, Math.PI * 2); ctx.stroke();
  }
  return tex(c);
}

// Card faces/backs come from the high-resolution v2 card set.
export { faceTexture as cardFace, backTexture as cardBack } from '../v2/cards';

export const CHIP_COLORS: Record<number, [string, string]> = {
  1: ['#f4f1ea', '#1d3f8f'], 5: ['#c4161c', '#f4f1ea'], 25: ['#1c7a35', '#f4f1ea'], 100: ['#151515', '#f4f1ea'],
  500: ['#5b2a86', '#f2d36b'], 1000: ['#e0a415', '#151515'], 5000: ['#9b4a1a', '#f4f1ea'],
  10000: ['#1d6f8c', '#f4f1ea'], 25000: ['#2f7d3a', '#f2d36b'], 100000: ['#a01848', '#f2d36b'], 500000: ['#e9e4d6', '#a01848'],
};
const chipCache = new Map<string, THREE.Texture>();
export function chipFace(value: number): THREE.Texture {
  const k = 'f' + value; if (chipCache.has(k)) return chipCache.get(k)!;
  const [base, spot] = CHIP_COLORS[value];
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = base; ctx.beginPath(); ctx.arc(128, 128, 128, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = spot;
  for (let i = 0; i < 6; i++) { ctx.save(); ctx.translate(128, 128); ctx.rotate((i / 6) * Math.PI * 2); ctx.fillRect(-14, -128, 28, 30); ctx.restore(); }
  ctx.strokeStyle = spot; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(128, 128, 84, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#f7f3e8'; ctx.beginPath(); ctx.arc(128, 128, 78, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#222'; ctx.font = 'bold 58px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(value >= 1000 ? value / 1000 + 'K' : String(value), 128, 124);
  ctx.font = 'bold 13px Georgia'; ctx.fillText('HOUSE OF GOLD', 128, 168);
  noise(ctx, 256, 256, 10);
  const t = tex(c); chipCache.set(k, t); return t;
}
export function chipEdge(value: number): THREE.Texture {
  const k = 'e' + value; if (chipCache.has(k)) return chipCache.get(k)!;
  const [base, spot] = CHIP_COLORS[value];
  const [c, ctx] = canvas(256, 16);
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 16);
  ctx.fillStyle = spot; for (let i = 0; i < 6; i++) ctx.fillRect(i * 42.6 + 10, 0, 22, 16);
  const t = tex(c); chipCache.set(k, t); return t;
}

/** Text label sprite (signs above tables). */
export function signTexture(text: string, sub = ''): THREE.Texture {
  const [c, ctx] = canvas(1024, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#2a0b0b'); g.addColorStop(1, '#120404');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#e8c15a'; ctx.lineWidth = 10; ctx.strokeRect(10, 10, 1004, 236);
  ctx.fillStyle = '#ffd77a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = '#ffb030'; ctx.shadowBlur = 24;
  ctx.font = 'bold 92px Georgia'; ctx.fillText(text, 512, sub ? 100 : 128);
  if (sub) { ctx.font = '44px Georgia'; ctx.shadowBlur = 8; ctx.fillStyle = '#f3e3b3'; ctx.fillText(sub, 512, 190); }
  return tex(c);
}

/** Generic printed felt with a centered title, for tables not yet playable. */
export function genericFelt(title: string, color: string): THREE.Texture {
  const [c, ctx] = canvas(1024, 512);
  ctx.fillStyle = color; ctx.fillRect(0, 0, 1024, 512); noise(ctx, 1024, 512, 14);
  ctx.strokeStyle = '#e9d9a0'; ctx.fillStyle = '#e9d9a0'; ctx.lineWidth = 4; ctx.strokeRect(60, 60, 904, 392);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 80px Georgia'; ctx.fillText(title, 512, 256);
  return tex(c);
}

export interface PaintSpot { x: number; z: number; w: number; h: number; shape?: 'rect' | 'circle'; label?: string; sub?: string; fill?: string; ink?: string; font?: number; rot?: number; noOutline?: boolean }
/** Paint a felt layout. toPx maps table-local (x,z) meters to canvas pixels; scale = pixels per meter. */
export function paintFelt(o: { W: number; H: number; color: string; toPx: (x: number, z: number) => [number, number]; scale: number; spots: PaintSpot[]; draw?: (ctx: CanvasRenderingContext2D) => void; under?: (ctx: CanvasRenderingContext2D) => void }): THREE.Texture {
  const [c, ctx] = canvas(o.W, o.H);
  const g = ctx.createRadialGradient(o.W / 2, o.H / 2, 50, o.W / 2, o.H / 2, Math.max(o.W, o.H) * 0.7);
  g.addColorStop(0, shade(o.color, 1.1)); g.addColorStop(1, shade(o.color, 0.62));
  ctx.fillStyle = g; ctx.fillRect(0, 0, o.W, o.H);
  noise(ctx, o.W, o.H, 16);
  o.under?.(ctx);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const s of o.spots) {
    const [px, py] = o.toPx(s.x, s.z); const w = s.w * o.scale, h = s.h * o.scale;
    ctx.save(); ctx.translate(px, py); if (s.rot) ctx.rotate(s.rot);
    ctx.beginPath();
    if (s.shape === 'circle') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    else { const r = Math.min(w, h) * 0.12; ctx.roundRect(-w / 2, -h / 2, w, h, r); }
    if (s.fill) { ctx.fillStyle = s.fill; ctx.fill(); }
    if (!s.noOutline) { ctx.strokeStyle = '#ecd394'; ctx.lineWidth = Math.max(3, o.scale * 0.006); ctx.stroke(); }
    ctx.fillStyle = s.ink ?? '#ecd394';
    if (s.label) {
      let size = s.font ? s.font * o.scale : Math.min(h * 0.42, (w * 1.6) / Math.max(3, s.label.length));
      ctx.font = `700 ${size}px Cinzel, Georgia`;
      while (ctx.measureText(s.label).width > w * 0.92 && size > 6) { size -= 1; ctx.font = `700 ${size}px Cinzel, Georgia`; }
      ctx.fillText(s.label, 0, s.sub ? -h * 0.14 : 0);
    }
    if (s.sub) { const size = Math.min(h * 0.22, (w * 1.6) / Math.max(4, s.sub.length)); ctx.font = `italic 600 ${size}px "EB Garamond", Georgia`; ctx.fillText(s.sub, 0, h * 0.24); }
    ctx.restore();
  }
  o.draw?.(ctx);
  return tex(c);
}
function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16); const r = Math.min(255, ((n >> 16) & 255) * k), g = Math.min(255, ((n >> 8) & 255) * k), b = Math.min(255, (n & 255) * k);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
/** Die face with pips (1..6). */
const dieCache = new Map<string, THREE.Texture>();
export function dieFace(n: number, body = '#c8102e', pip = '#ffffff'): THREE.Texture {
  const k = n + body; if (dieCache.has(k)) return dieCache.get(k)!;
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = body; ctx.fillRect(0, 0, 128, 128);
  const P: Record<number, [number, number][]> = { 1: [[64, 64]], 2: [[34, 34], [94, 94]], 3: [[30, 30], [64, 64], [98, 98]], 4: [[34, 34], [94, 34], [34, 94], [94, 94]], 5: [[32, 32], [96, 32], [64, 64], [32, 96], [96, 96]], 6: [[34, 28], [94, 28], [34, 64], [94, 64], [34, 100], [94, 100]] };
  ctx.fillStyle = pip;
  for (const [x, y] of P[n]) { ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill(); }
  const t = tex(c); dieCache.set(k, t); return t;
}
export { canvas as makeCanvas, tex as canvasTex };
