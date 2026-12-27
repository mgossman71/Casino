import * as THREE from 'three';
import { Card } from '../cards/deck';
import { canvas, canvasTex } from './assets';
import { tween } from '../core/tween';

export const CW = 0.09, CH = 0.126, CT = 0.0005;
const SUIT: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RED = '#c1121f', BLACK = '#121212';
const W = 1024, H = 1430;

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { g.beginPath(); g.roundRect(x, y, w, h, r); }

const faceCache = new Map<string, THREE.Texture>();
/** High-resolution "jumbo index" casino card face: large rank & suit in two corners, full pips or court panel. */
export function faceTexture(c: Card): THREE.Texture {
  const key = c.rank + c.suit; if (faceCache.has(key)) return faceCache.get(key)!;
  const t = canvasTex(cardCanvas(c)); faceCache.set(key, t); return t;
}
const canvasCache = new Map<string, HTMLCanvasElement>();
/** The card face drawn on a plain canvas (also used for lobby tile art). */
export function cardCanvas(c: Card): HTMLCanvasElement {
  const key = c.rank + c.suit; const hit = canvasCache.get(key); if (hit) return hit;
  const [cv, g] = canvas(W, H);
  g.fillStyle = '#fbf9f3'; g.fillRect(0, 0, W, H);
  const grad = g.createLinearGradient(0, 0, W, H); grad.addColorStop(0, 'rgba(255,255,255,0.25)'); grad.addColorStop(1, 'rgba(0,0,0,0.04)'); g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const col = c.suit === 'H' || c.suit === 'D' ? RED : BLACK;
  const r = c.rank === 'T' ? '10' : c.rank, s = SUIT[c.suit];
  g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  // jumbo index: big rank + suit in the top-left and bottom-right corners
  const corner = () => {
    g.font = `700 ${r === '10' ? 330 : 400}px "EB Garamond", Georgia, serif`;
    g.fillText(r, 205, 360);
    g.font = '260px "Segoe UI Symbol", "Apple Symbols", serif'; g.fillText(s, 205, 610);
  };
  corner(); g.save(); g.translate(W, H); g.rotate(Math.PI); corner(); g.restore();
  const cx = W / 2, cy = H / 2;
  if ('JQK'.includes(c.rank)) {
    // court panel
    g.strokeStyle = col; g.lineWidth = 8; roundRect(g, 400, 260, W - 800, H - 520, 30); g.stroke();
    const pg = g.createLinearGradient(0, 200, 0, H - 200); pg.addColorStop(0, '#f6e3a8'); pg.addColorStop(0.5, '#fff8e2'); pg.addColorStop(1, '#f6e3a8');
    g.fillStyle = pg; roundRect(g, 410, 270, W - 820, H - 540, 24); g.fill();
    g.fillStyle = col; g.strokeStyle = '#b8902f'; g.lineWidth = 6;
    // crown
    g.beginPath(); const y0 = 500; g.moveTo(cx - 80, y0); g.lineTo(cx - 95, y0 - 90); g.lineTo(cx - 45, y0 - 45); g.lineTo(cx, y0 - 110); g.lineTo(cx + 45, y0 - 45); g.lineTo(cx + 95, y0 - 90); g.lineTo(cx + 80, y0); g.closePath();
    g.fillStyle = '#d4a63c'; g.fill(); g.stroke();
    g.fillStyle = col; g.font = '700 300px "Cinzel", Georgia, serif'; g.textAlign = 'center'; g.fillText(c.rank, cx, cy + 130);
    g.font = '150px "Segoe UI Symbol", "Apple Symbols", serif'; g.fillText(s, cx, cy + 330);
  } else if (c.rank === 'A') {
    g.font = '480px "Segoe UI Symbol", "Apple Symbols", serif'; g.textBaseline = 'middle'; g.fillText(s, cx, cy + 20);
  } else {
    const n = Number(r);
    const layouts: Record<number, [number, number][]> = {
      2: [[0, -1], [0, 1]], 3: [[0, -1], [0, 0], [0, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
      6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]], 7: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [-1, 1], [1, 1]],
      8: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]], 9: [[-1, -1], [1, -1], [-1, -1 / 3], [1, -1 / 3], [0, 0], [-1, 1 / 3], [1, 1 / 3], [-1, 1], [1, 1]],
      10: [[-1, -1], [1, -1], [0, -2 / 3], [-1, -1 / 3], [1, -1 / 3], [-1, 1 / 3], [1, 1 / 3], [0, 2 / 3], [-1, 1], [1, 1]],
    };
    g.font = '160px "Segoe UI Symbol", "Apple Symbols", serif'; g.textBaseline = 'middle';
    for (const [x, y] of layouts[n]) { g.save(); g.translate(cx + 40 + x * 150, cy + y * 400); if (y > 0) g.rotate(Math.PI); g.fillText(s, 0, 0); g.restore(); }
  }
  canvasCache.set(key, cv); return cv;
}
let backTex: THREE.Texture | null = null;
export function backTexture(): THREE.Texture {
  if (backTex) return backTex;
  const [cv, g] = canvas(W, H);
  g.fillStyle = '#fbf9f3'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#7a0d16'; roundRect(g, 50, 50, W - 100, H - 100, 40); g.fill();
  g.save(); roundRect(g, 70, 70, W - 140, H - 140, 30); g.clip();
  g.strokeStyle = 'rgba(232,197,110,0.55)'; g.lineWidth = 3;
  for (let i = -H; i < W + H; i += 36) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + H, H); g.stroke(); g.beginPath(); g.moveTo(i + H, 0); g.lineTo(i, H); g.stroke(); }
  for (let r = 40; r < 700; r += 46) { g.beginPath(); g.ellipse(W / 2, H / 2, r * 0.75, r, 0, 0, Math.PI * 2); g.strokeStyle = `rgba(232,197,110,${0.25 + 0.1 * Math.sin(r)})`; g.stroke(); }
  g.restore();
  g.strokeStyle = '#e8c56e'; g.lineWidth = 10; roundRect(g, 90, 90, W - 180, H - 180, 26); g.stroke();
  g.fillStyle = '#7a0d16'; g.beginPath(); g.ellipse(W / 2, H / 2, 230, 230, 0, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#e8c56e'; g.lineWidth = 8; g.stroke();
  g.fillStyle = '#e8c56e'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 110px "Cinzel", Georgia, serif'; g.fillText('GF', W / 2, H / 2 - 20);
  g.font = '600 36px "Cinzel", Georgia, serif'; g.fillText('HOUSE OF GOLD', W / 2, H / 2 + 90);
  return (backTex = canvasTex(cv));
}

let cardShape: THREE.ShapeGeometry | null = null;
function shapeGeo() {
  if (cardShape) return cardShape;
  const s = new THREE.Shape(), w = CW, h = CH, r = 0.0046;
  s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const g = new THREE.ShapeGeometry(s, 6);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return (cardShape = g);
}
const backMat = () => new THREE.MeshPhysicalMaterial({ map: backTexture(), roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.3 });

/** A playing card lying on the table (face up when rotation.z = 0). `card` null = unknown (back only). */
export class CardMesh extends THREE.Group {
  front: THREE.Mesh; back: THREE.Mesh; card: Card | null;
  constructor(card: Card | null) {
    super();
    this.card = card;
    this.front = new THREE.Mesh(shapeGeo(), new THREE.MeshPhysicalMaterial({ map: card ? faceTexture(card) : backTexture(), roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.3 }));
    this.front.rotation.x = -Math.PI / 2; this.front.position.y = CT / 2;
    this.back = new THREE.Mesh(shapeGeo(), backMat());
    this.back.rotation.x = Math.PI / 2; this.back.position.y = -CT / 2;
    for (const m of [this.front, this.back]) { m.castShadow = true; m.receiveShadow = true; }
    this.add(this.front, this.back);
  }
  reveal(c: Card) { this.card = c; (this.front.material as THREE.MeshPhysicalMaterial).map = faceTexture(c); (this.front.material as THREE.MeshPhysicalMaterial).needsUpdate = true; }
  /** Animate a flip in place. */
  async flip(c?: Card) { if (c) this.reveal(c); const y0 = this.position.y, z0 = this.rotation.z; await tween(420, (k) => { this.rotation.z = z0 + (0 - z0) * k; this.position.y = y0 + Math.sin(k * Math.PI) * 0.03; }); }
}
