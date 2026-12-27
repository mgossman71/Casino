import * as THREE from 'three';
import { Card } from '../cards/deck';
import { canvasTex } from './assets';
import { cardCanvas, backCanvas } from '../art/cards';
export { cardCanvas, backCanvas };
import { tween } from '../core/tween';

export const CW = 0.09, CH = 0.126, CT = 0.0005;
const W = 1024, H = 1430;
const faceCache = new Map<string, THREE.Texture>();
/** High-resolution "jumbo index" casino card face: large rank & suit in two corners, full pips or court panel. */
export function faceTexture(c: Card): THREE.Texture {
  const key = c.rank + c.suit; if (faceCache.has(key)) return faceCache.get(key)!;
  const t = canvasTex(cardCanvas(c)); faceCache.set(key, t); return t;
}
let backTex: THREE.Texture | null = null;
export function backTexture(): THREE.Texture {
  if (backTex) return backTex;
  return (backTex = canvasTex(backCanvas()));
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
