import * as THREE from 'three';
import { canvas, canvasTex } from './assets';
import { COL, chipCanvas } from '../art/chips';
export { chipCanvas };

export const CHIP_R = 0.027, CHIP_T = 0.0046;
export const DENOMS = [500000, 100000, 25000, 10000, 5000, 1000, 500, 100, 25, 5, 1];
const faceCache = new Map<number, THREE.Texture>(), edgeCache = new Map<number, THREE.Texture>();
function face(v: number) {
  if (faceCache.has(v)) return faceCache.get(v)!;
  const t = canvasTex(chipCanvas(v)); faceCache.set(v, t); return t;
}
function edge(v: number) {
  if (edgeCache.has(v)) return edgeCache.get(v)!;
  const c = COL[v]; const [cv, g] = canvas(1024, 64);
  g.fillStyle = c.base; g.fillRect(0, 0, 1024, 64);
  g.fillStyle = c.insert; for (let i = 0; i < 8; i++) { const x = i * 128 + 18; g.fillRect(x, 0, 36, 64); g.fillRect(x + 56, 0, 36, 64); }
  const t = canvasTex(cv); t.wrapS = THREE.RepeatWrapping; edgeCache.set(v, t); return t;
}
let side: THREE.CylinderGeometry | null = null, cap: THREE.CircleGeometry | null = null;
const matCache = new Map<number, [THREE.Material, THREE.Material]>();
/** A clay chip: edge band + two face discs (CircleGeometry UVs keep the print upright when seen from the player's side). */
export function chipMesh(v: number): THREE.Mesh {
  side ??= new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_T, 64, 1, true);
  cap ??= new THREE.CircleGeometry(CHIP_R, 64);
  if (!matCache.has(v)) matCache.set(v, [new THREE.MeshPhysicalMaterial({ map: edge(v), roughness: 0.6 }), new THREE.MeshPhysicalMaterial({ map: face(v), roughness: 0.55, clearcoat: 0.15, clearcoatRoughness: 0.5 })]);
  const [em, fm] = matCache.get(v)!;
  const m = new THREE.Mesh(side, em); m.castShadow = true; m.receiveShadow = true;
  const top = new THREE.Mesh(cap, fm); top.rotation.x = -Math.PI / 2; top.position.y = CHIP_T / 2; top.receiveShadow = true;
  const bot = new THREE.Mesh(cap, fm); bot.rotation.x = Math.PI / 2; bot.position.y = -CHIP_T / 2;
  m.add(top, bot);
  return m;
}
export function breakdown(amount: number): number[] {
  const out: number[] = []; let a = Math.round(amount);
  for (const d of DENOMS) while (a >= d && out.length < 40) { out.push(d); a -= d; }
  return out;
}
/** Neat casino-style stack: denominations grouped, largest at the bottom, tiny jitter. */
export function chipStack(amount: number): THREE.Group {
  const g = new THREE.Group();
  breakdown(amount).forEach((v, i) => { const c = chipMesh(v); c.position.set((Math.random() - 0.5) * 0.0008, CHIP_T / 2 + i * CHIP_T, (Math.random() - 0.5) * 0.0008); c.rotation.y = (Math.random() - 0.5) * 0.5; g.add(c); });
  g.userData.amount = amount;
  return g;
}
export const chipColor = (v: number) => COL[v];
