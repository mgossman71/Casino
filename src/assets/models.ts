import * as THREE from 'three';
import { Card } from '../cards/deck';
import { cardBack, cardFace, chipEdge, chipFace, feltBump, woodTexture, signTexture, CHIP_COLORS, dieFace } from './textures';

export const TABLE_H = 0.78;
const bump = feltBump();
const wood = woodTexture();

import { M as PBR, feltMaterial as pbrFelt } from '../v2/assets';
import { chipMesh as v2Chip, chipStack as v2Stack, CHIP_R as V2R, CHIP_T as V2T } from '../v2/chips';
import { faceTexture, backTexture } from '../v2/cards';
export const mats = {
  get wood() { return PBR.cherry; },
  get leather() { return PBR.leather; },
  get brass() { return PBR.brass; },
  get chrome() { return PBR.chrome; },
  black: new THREE.MeshStandardMaterial({ color: '#0c0c0c', roughness: 0.6 }),
};

export function feltMaterial(map: THREE.Texture) { return pbrFelt(map); }

// ---------- Cards ----------
// Jumbo-index faces from the v2 card set, slightly larger than life for readability, rounded corners via alpha.
export const CARD_W = 0.076, CARD_L = 0.106, CARD_T = 0.0005;
const cardGeo = new THREE.BoxGeometry(CARD_W, CARD_T, CARD_L);
let roundAlpha: THREE.Texture | null = null;
function cornerAlpha() {
  if (roundAlpha) return roundAlpha;
  const c = document.createElement('canvas'); c.width = 256; c.height = 358; const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 358); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, 256, 358, 14); g.fill();
  return (roundAlpha = new THREE.CanvasTexture(c));
}
const edgeMat = new THREE.MeshStandardMaterial({ color: '#f3f0e6', roughness: 0.5 });
const cardMat = (map: THREE.Texture) => new THREE.MeshPhysicalMaterial({ map, alphaMap: cornerAlpha(), alphaTest: 0.5, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.3 });
export function makeCard(card: Card | null): THREE.Mesh {
  const m = new THREE.Mesh(cardGeo, [edgeMat, edgeMat, cardMat(card ? faceTexture(card) : backTexture()), cardMat(backTexture()), edgeMat, edgeMat]);
  m.castShadow = true; m.receiveShadow = true;
  m.userData.card = card;
  return m;
}
export function revealCard(mesh: THREE.Mesh, card: Card) {
  (mesh.material as THREE.Material[])[2] = cardMat(faceTexture(card));
  mesh.userData.card = card;
}

// ---------- Chips ----------
export const CHIP_R = V2R, CHIP_H = V2T;
export const DENOMS = [500000, 100000, 25000, 10000, 5000, 1000, 500, 100, 25, 5, 1];
export function makeChip(v: number): THREE.Mesh { const m = v2Chip(DENOMS.includes(v) ? v : 1); m.rotation.y = (Math.random() - 0.5) * 0.5; return m; }
export function breakdown(amount: number): number[] {
  const out: number[] = [];
  for (const d of DENOMS) while (amount >= d && out.length < 60) { out.push(d); amount -= d; }
  return out;
}
export function makeStack(amount: number): THREE.Group { return v2Stack(amount); }
export { CHIP_COLORS };

// ---------- Tables ----------
/** Half-round table (blackjack style). Dealer stands at -z; players around +z. */
export function halfRoundTable(feltMap: THREE.Texture, R = 1.25): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-R, 0); shape.absarc(0, 0, R, Math.PI, Math.PI * 2, false); shape.lineTo(-R, 0);
  const feltGeo = new THREE.ShapeGeometry(shape, 64);
  const pos = feltGeo.attributes.position, uv = feltGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + R) / (2 * R), 1 + pos.getY(i) / R);
  const felt = new THREE.Mesh(feltGeo, feltMaterial(feltMap));
  felt.rotation.x = -Math.PI / 2; felt.position.y = TABLE_H; felt.receiveShadow = true;
  g.add(felt);

  // padded leather armrest + wood trim
  const rail = new THREE.Mesh(new THREE.TorusGeometry(R + 0.07, 0.07, 20, 96, Math.PI), mats.leather);
  rail.rotation.x = Math.PI / 2; rail.position.y = TABLE_H + 0.02; rail.scale.z = 0.7; rail.castShadow = true; rail.receiveShadow = true;
  g.add(rail);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.005, 0.018, 12, 96, Math.PI), mats.wood);
  trim.rotation.x = Math.PI / 2; trim.position.y = TABLE_H + 0.005; g.add(trim);
  // apron
  const apronShape = new THREE.Shape();
  apronShape.moveTo(-R - 0.1, 0); apronShape.absarc(0, 0, R + 0.1, Math.PI, Math.PI * 2, false); apronShape.lineTo(-R - 0.1, 0);
  const apron = new THREE.Mesh(new THREE.ExtrudeGeometry(apronShape, { depth: 0.12, bevelEnabled: false, curveSegments: 64 }), mats.wood);
  apron.rotation.x = Math.PI / 2; apron.position.y = TABLE_H - 0.005; apron.castShadow = true; g.add(apron);
  // dealer edge
  const edge = new THREE.Mesh(new THREE.BoxGeometry(2 * R + 0.3, 0.05, 0.08), mats.wood);
  edge.position.set(0, TABLE_H, -0.04); g.add(edge);
  // pedestal legs
  for (const x of [-R * 0.55, R * 0.55]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, TABLE_H - 0.12, 20), mats.black);
    leg.position.set(x, (TABLE_H - 0.12) / 2, R * 0.4); leg.castShadow = true; g.add(leg);
  }
  // brass foot rail
  const foot = new THREE.Mesh(new THREE.TorusGeometry(R * 0.85, 0.015, 8, 64, Math.PI), mats.brass);
  foot.rotation.x = Math.PI / 2; foot.position.y = 0.2; g.add(foot);
  return g;
}

/** Chip tray in front of the dealer, filled with rows of chips. */
export function chipTray(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.14), new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.45, metalness: 0.1 }));
  base.position.y = 0.015; g.add(base);
  const vals = [1, 5, 5, 25, 25, 100, 100, 500, 1000, 5000];
  vals.forEach((v, i) => {
    const row = new THREE.Group();
    for (let k = 0; k < 18; k++) { const c = makeChip(v); c.rotation.z = Math.PI / 2; c.position.set(0, 0, -0.06 + k * CHIP_H * 1.05); row.add(c); }
    row.position.set(-0.27 + i * 0.06, 0.03 + CHIP_R, 0); g.add(row);
  });
  return g;
}

/** Card shoe (dealing box). */
export function cardShoe(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.22), new THREE.MeshPhysicalMaterial({ color: '#3a0a0a', roughness: 0.15, transmission: 0.4, thickness: 0.05, clearcoat: 1 }));
  body.position.y = 0.045; body.rotation.x = -0.12; g.add(body);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, 0.07, 0.18), new THREE.MeshStandardMaterial({ color: '#f4f1e7' }));
  deck.position.y = 0.045; deck.rotation.x = -0.12; g.add(deck);
  return g;
}

export function sign(text: string, sub = '', w = 1.4): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshStandardMaterial({ map: signTexture(text, sub), emissive: '#ffffff', emissiveMap: signTexture(text, sub), emissiveIntensity: 0.55, roughness: 0.4 }));
  return m;
}

/** Simple stool / chair. */
export function stool(): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.1, 24), new THREE.MeshPhysicalMaterial({ color: '#5c0d14', roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color('#ff5060') }));
  seat.position.y = 0.72; seat.castShadow = true; g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.35, 0.06), seat.material);
  back.position.set(0, 0.95, 0.19); back.castShadow = true; g.add(back);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.67, 12), mats.chrome); post.position.y = 0.34; g.add(post);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 8, 24), mats.chrome); ring.rotation.x = Math.PI / 2; ring.position.y = 0.3; g.add(ring);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.03, 24), mats.chrome); foot.position.y = 0.015; g.add(foot);
  return g;
}

/** Stylized dealer figure with animatable right/left arms. */
export class Dealer {
  group = new THREE.Group();
  rightArm = new THREE.Group();
  leftArm = new THREE.Group();
  head = new THREE.Group();
  constructor(skin = '#c8936e', hair = '#2a1a10') {
    const shirt = new THREE.MeshStandardMaterial({ color: '#9a9a9a', roughness: 0.9 });
    const vest = new THREE.MeshPhysicalMaterial({ color: '#141414', roughness: 0.5, sheen: 0.4 });
    const skinM = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.6 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.42, 8, 20), vest);
    torso.scale.set(1, 1, 0.65); torso.position.y = 1.25; torso.castShadow = true; this.group.add(torso);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.08, 16), shirt); collar.position.y = 1.58; this.group.add(collar);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: '#7d0f1a' })); tie.position.set(0, 1.55, 0.09); this.group.add(tie);
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.9, 16), mats.black); legs.position.y = 0.55; this.group.add(legs);
    const headM = new THREE.Mesh(new THREE.SphereGeometry(0.11, 32, 24), skinM); headM.scale.set(0.9, 1.1, 1); this.head.add(headM);
    const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.115, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: hair, roughness: 0.9 }));
    hairM.position.y = 0.02; hairM.scale.set(0.92, 1.05, 1.02); this.head.add(hairM);
    for (const x of [-0.035, 0.035]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), mats.black); e.position.set(x, 0.02, 0.1); this.head.add(e); }
    this.head.position.y = 1.72; this.head.castShadow = true; this.group.add(this.head);
    for (const [arm, side] of [[this.rightArm, -1], [this.leftArm, 1]] as const) {
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.26, 6, 12), shirt); upper.position.y = -0.15; arm.add(upper);
      const elbow = new THREE.Group(); elbow.position.y = -0.3; arm.add(elbow);
      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.24, 6, 12), shirt); fore.position.y = -0.13; elbow.add(fore);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), skinM); hand.scale.set(0.8, 1.1, 0.5); hand.position.y = -0.3; elbow.add(hand);
      elbow.rotation.x = -1.2;
      arm.userData.elbow = elbow;
      arm.position.set(side * 0.24, 1.48, 0); arm.rotation.x = -0.35;
      this.group.add(arm);
    }
  }
  /** Reach toward a local-space direction amount 0..1 (0 = rest). */
  pose(arm: 'right' | 'left', reach: number, sideways = 0) {
    const a = arm === 'right' ? this.rightArm : this.leftArm;
    a.rotation.x = -0.35 - reach * 0.9;
    a.rotation.z = sideways * 0.6;
    (a.userData.elbow as THREE.Group).rotation.x = -1.2 + reach * 0.8;
  }
  idle(t: number) {
    this.head.rotation.y = Math.sin(t / 2300) * 0.15;
    this.group.position.y = Math.sin(t / 900) * 0.004;
  }
}

/** Rounded-oval table. Felt UV: u = x/L + .5, v = .5 - z/W (canvas top = -z = dealer side). Returns group + felt height. */
export function ovalTable(feltMap: THREE.Texture, L: number, W: number, tub = false): { group: THREE.Group; h: number } {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  const r = W / 2; shape.moveTo(-L / 2 + r, -r); shape.lineTo(L / 2 - r, -r); shape.absarc(L / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-L / 2 + r, r); shape.absarc(-L / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  const geo = new THREE.ShapeGeometry(shape, 32);
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / L + 0.5, pos.getY(i) / W + 0.5);
  const h = tub ? TABLE_H - 0.12 : TABLE_H;
  const felt = new THREE.Mesh(geo, feltMaterial(feltMap)); felt.rotation.x = -Math.PI / 2; felt.position.y = h; felt.receiveShadow = true; g.add(felt);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: h - 0.1, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.04, bevelSegments: 4 }), mats.wood);
  body.rotation.x = Math.PI / 2; body.position.y = h - 0.042; body.castShadow = true; g.add(body);
  const pts = shape.extractPoints(48).shape;
  const railY = tub ? TABLE_H + 0.08 : TABLE_H + 0.03;
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x * (1 + 0.12 / L), railY, -p.y * (1 + 0.16 / W))), true);
  const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 200, tub ? 0.1 : 0.065, 16, true), mats.leather); rail.castShadow = true; g.add(rail);
  if (tub) {
    const innerCurve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x * (1 + 0.04 / L), h + 0.1, -p.y * (1 + 0.05 / W))), true);
    const wall = new THREE.Mesh(new THREE.TubeGeometry(innerCurve, 200, 0.1, 4, true), mats.wood); wall.scale.y = 1; g.add(wall);
    const chipRail = new THREE.Mesh(new THREE.TubeGeometry(curve, 200, 0.025, 8, true), mats.brass); chipRail.position.y = 0.09; g.add(chipRail);
  }
  return { group: g, h };
}

/** A die (cube with rounded look) of edge size s. */
export function makeDie(s = 0.019, body = '#c8102e'): THREE.Mesh {
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z. Opposite faces sum to 7.
  const faces = [3, 4, 1, 6, 2, 5];
  const matsArr = faces.map((n) => new THREE.MeshPhysicalMaterial({ map: dieFace(n, body), roughness: 0.15, clearcoat: 1, transmission: 0.15, thickness: 0.01 }));
  const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s, 2, 2, 2), matsArr);
  m.castShadow = true; m.userData.faces = faces;
  return m;
}
/** Which face is up for a die mesh (uses world quaternion). */
export function dieTop(m: THREE.Object3D): number {
  const faces = m.userData.faces as number[];
  const normals = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
  const q = m.getWorldQuaternion(new THREE.Quaternion());
  let best = 0, bestY = -2;
  normals.forEach((n, i) => { const y = n.clone().applyQuaternion(q).y; if (y > bestY) { bestY = y; best = i; } });
  return faces[best];
}
/** Rotation that puts face n on top. */
export function dieRotationFor(n: number): THREE.Euler {
  const map: Record<number, [number, number, number]> = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0] };
  return new THREE.Euler(...map[n]);
}
