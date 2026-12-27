import * as THREE from 'three';
import { M, feltMaterial, canvas, canvasTex } from './assets';
import { chipMesh, CHIP_R, CHIP_T } from './chips';

export const TOP = 0; // felt height in stage coords
const INK = '#ecd394';

function feltBase(g: CanvasRenderingContext2D, w: number, h: number, c0: string, c1: string, cx = w / 2, cy = h / 2) {
  const gr = g.createRadialGradient(cx, cy, 50, cx, cy, Math.max(w, h) * 0.75); gr.addColorStop(0, c0); gr.addColorStop(1, c1);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}
function arcText(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, r: number, font: string, spacing = 1) {
  g.font = font;
  const total = (g.measureText(text).width * spacing) / r;
  let a = Math.PI / 2 + total / 2;
  for (const ch of text) { const w = (g.measureText(ch).width * spacing) / r; a -= w / 2; g.save(); g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.rotate(a - Math.PI / 2); g.fillText(ch, 0, 0); g.restore(); a -= w / 2; }
}

// ============ Blackjack ============
export const BJ_R = 1.25;
export const seatAngle = (i: number) => Math.PI * (0.78 - (i / 6) * 0.56); // 0 = player's right (first base)
export const seatPoint = (i: number, r: number) => new THREE.Vector3(Math.cos(seatAngle(i)) * r, TOP, Math.sin(seatAngle(i)) * r);

function blackjackLayout(spanish: boolean, highlightSeat = 3): THREE.Texture {
  const W = 4096, H = 2048, s = W / (2 * BJ_R);
  const [cv, g] = canvas(W, H);
  feltBase(g, W, H, spanish ? '#1a4a85' : '#11663a', spanish ? '#0a2448' : '#073a20', W / 2, H * 0.45);
  // fine fibers
  const img = g.getImageData(0, 0, g.canvas.width, g.canvas.height); for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 16; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; } g.putImageData(img, 0, 0);
  g.fillStyle = INK; g.strokeStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
  const cx = W / 2, cy = 0;
  arcText(g, spanish ? 'SPANISH 21  ·  BLACKJACK PAYS 3 TO 2' : 'BLACKJACK PAYS 3 TO 2', cx, cy, 0.42 * s, '700 118px Cinzel', 1.08);
  arcText(g, spanish ? 'Player 21 always wins  ·  Dealer hits soft 17' : 'Dealer must draw to 16 and stand on all 17s', cx, cy, 0.5 * s, 'italic 600 74px "EB Garamond"', 1.05);
  g.lineWidth = 7;
  g.beginPath(); g.arc(cx, cy, 0.565 * s, 0.17 * Math.PI, 0.83 * Math.PI); g.stroke();
  g.beginPath(); g.arc(cx, cy, 0.655 * s, 0.17 * Math.PI, 0.83 * Math.PI); g.stroke();
  arcText(g, 'INSURANCE PAYS 2 TO 1', cx, cy, 0.61 * s, '700 72px Cinzel', 1.25);
  // betting circles
  for (let i = 0; i < 7; i++) {
    const a = seatAngle(i), x = cx + Math.cos(a) * 1.0 * s, y = cy + Math.sin(a) * 1.0 * s;
    g.lineWidth = i === highlightSeat ? 12 : 8; g.beginPath(); g.arc(x, y, 0.085 * s, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.arc(x, y, 0.07 * s, 0, Math.PI * 2); g.stroke();
  }
  // brand

  return canvasTex(cv);
}

export function blackjackTable(spanish = false): THREE.Group {
  const R = BJ_R, grp = new THREE.Group();
  const shape = new THREE.Shape(); shape.moveTo(-R, 0); shape.absarc(0, 0, R, Math.PI, Math.PI * 2, false); shape.lineTo(-R, 0);
  const fg = new THREE.ShapeGeometry(shape, 128);
  const p = fg.attributes.position, uv = fg.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + R) / (2 * R), 1 + p.getY(i) / R);
  const felt = new THREE.Mesh(fg, feltMaterial(blackjackLayout(spanish))); felt.rotation.x = -Math.PI / 2; felt.receiveShadow = true; grp.add(felt);
  // padded leather armrest
  const rail = new THREE.Mesh(new THREE.TorusGeometry(R + 0.085, 0.07, 32, 200, Math.PI), M.leather);
  rail.rotation.x = Math.PI / 2; rail.scale.set(1, 1, 0.62); rail.position.y = 0.02; rail.castShadow = true; rail.receiveShadow = true; grp.add(rail);
  // stitched seam (brass-ish thread line)
  const seam = new THREE.Mesh(new THREE.TorusGeometry(R + 0.085, 0.0025, 6, 200, Math.PI), new THREE.MeshStandardMaterial({ color: '#8a6a3a', roughness: 0.8 }));
  seam.rotation.x = Math.PI / 2; seam.position.y = 0.064; grp.add(seam);
  // lacquered cherry wood inner rail (chip rail)
  const wood = new THREE.Mesh(new THREE.TorusGeometry(R + 0.005, 0.016, 16, 200, Math.PI), M.cherry);
  wood.rotation.x = Math.PI / 2; wood.position.y = 0.004; wood.scale.set(1, 1, 0.7); grp.add(wood);
  // outer apron
  const ring = new THREE.Shape(); ring.moveTo(-(R + 0.17), 0); ring.absarc(0, 0, R + 0.17, Math.PI, Math.PI * 2, false); ring.lineTo(R - 0.02, 0); ring.absarc(0, 0, R - 0.02, Math.PI * 2, Math.PI, true);
  const apron = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3, curveSegments: 128 }), M.cherry);
  apron.rotation.x = Math.PI / 2; apron.position.y = -0.012; apron.castShadow = true; grp.add(apron);
  // dealer edge with brass inlay
  const edge = new THREE.Mesh(new THREE.BoxGeometry(2 * R + 0.34, 0.05, 0.12), M.cherry); edge.position.set(0, -0.015, -0.06); edge.castShadow = true; grp.add(edge);
  const inlay = new THREE.Mesh(new THREE.BoxGeometry(2 * R + 0.3, 0.004, 0.012), M.brass); inlay.position.set(0, 0.011, -0.03); grp.add(inlay);
  grp.add(chipTray(new THREE.Vector3(0, 0, 0.11)));
  return grp;
}

/** Dealer chip tray: walnut frame, rows of chips standing in slots. */
export function chipTray(at: THREE.Vector3): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.012, 0.13), M.walnut); base.position.y = 0.006; base.castShadow = true; g.add(base);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.03, 0.01), M.walnut); lip.position.set(0, 0.015, 0.065); g.add(lip);
  const lip2 = lip.clone(); lip2.position.z = -0.065; g.add(lip2);
  const vals = [1, 1, 5, 5, 25, 25, 100, 100, 500, 1000];
  vals.forEach((v, i) => {
    const x = -0.27 + i * 0.06;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.02, 0.12), M.walnut); slot.position.set(x + 0.03, 0.02, 0); g.add(slot);
    for (let k = 0; k < 22; k++) { const c = chipMesh(v); c.rotation.x = Math.PI / 2; c.position.set(x, 0.012 + CHIP_R, -0.055 + k * CHIP_T * 1.08); g.add(c); }
  });
  g.position.copy(at); return g;
}
export function cardShoe(at: THREE.Vector3, rotY = -0.45): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.2), M.acrylic); body.position.y = 0.045; body.rotation.x = -0.12; g.add(body);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.06, 0.16), new THREE.MeshStandardMaterial({ color: '#f3efe4', roughness: 0.7 })); deck.position.y = 0.045; deck.rotation.x = -0.12; g.add(deck);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.012, 0.03), M.brass); plate.position.set(0, 0.012, 0.1); g.add(plate);
  g.position.copy(at); g.rotation.y = rotY; return g;
}
export function discardHolder(at: THREE.Vector3): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.11), M.acrylic); body.position.y = 0.035; g.add(body);
  g.position.copy(at); g.rotation.y = 0.45; return g;
}

// ============ Roulette ============
export const RL = { L: 3.0, W: 1.25, cw: 0.11, ch: 0.125, x0: -0.28 };
export const rlRow = (r: number) => 0.13 - r * RL.ch; // r 0 nearest player
export const rlCol = (c: number) => RL.x0 + c * RL.cw;

export function rouletteTable(layoutDraw: (g: CanvasRenderingContext2D, px: (x: number, z: number) => [number, number], s: number) => void): THREE.Group {
  const { L, W } = RL, grp = new THREE.Group();
  const shape = new THREE.Shape(), r = W / 2;
  shape.moveTo(-L / 2 + r, -r); shape.lineTo(L / 2 - 0.15, -r); shape.quadraticCurveTo(L / 2, -r, L / 2, -r + 0.15); shape.lineTo(L / 2, r - 0.15); shape.quadraticCurveTo(L / 2, r, L / 2 - 0.15, r);
  shape.lineTo(-L / 2 + r, r); shape.absarc(-L / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  const CW = 4096, CH = Math.round((CW * W) / L), s = CW / L;
  const px = (x: number, z: number): [number, number] => [(x / L + 0.5) * CW, (0.5 + z / W) * CH];
  const [cv, g] = canvas(CW, CH);
  feltBase(g, CW, CH, '#11663a', '#073a20');
  const img = g.getImageData(0, 0, g.canvas.width, g.canvas.height); for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 16; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; } g.putImageData(img, 0, 0);
  layoutDraw(g, px, s);
  const fg = new THREE.ShapeGeometry(shape, 64);
  const p = fg.attributes.position, uv = fg.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / L + 0.5, p.getY(i) / W + 0.5);
  const felt = new THREE.Mesh(fg, feltMaterial(canvasTex(cv))); felt.rotation.x = -Math.PI / 2; felt.receiveShadow = true; grp.add(felt);
  const pts = shape.extractPoints(64).shape;
  const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q.x * (1 + 0.14 / L), 0.03, -q.y * (1 + 0.2 / W))), true);
  const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 400, 0.07, 32, true), M.leather); rail.scale.y = 0.62; rail.castShadow = true; grp.add(rail);
  const inner = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q.x * (1 + 0.02 / L), 0.004, -q.y * (1 + 0.03 / W))), true);
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(inner, 400, 0.014, 12, true), M.cherry));
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.13, bevelThickness: 0.012, bevelSegments: 3 }), M.cherry);
  body.rotation.x = Math.PI / 2; body.position.y = -0.025; grp.add(body);
  return grp;
}

/** Detailed roulette wheel. Returns group plus the rotor (spins) and pocket radius. */
export function rouletteWheel(order: number[], color: (n: number) => string, name: (n: number) => string) {
  const g = new THREE.Group();
  // bowl (lathe): outer rim -> ball track -> lower track
  const prof = [[0.43, -0.09], [0.445, 0.0], [0.44, 0.03], [0.425, 0.035], [0.39, 0.02], [0.35, -0.005], [0.315, -0.02], [0.31, -0.03]].map(([x, y]) => new THREE.Vector2(x, y));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, 160), M.cherry); bowl.castShadow = true; bowl.receiveShadow = true; g.add(bowl);
  const track = new THREE.Mesh(new THREE.LatheGeometry([[0.426, 0.034], [0.39, 0.019], [0.35, -0.006]].map(([x, y]) => new THREE.Vector2(x, y)), 160), new THREE.MeshPhysicalMaterial({ color: '#2a140b', roughness: 0.12, clearcoat: 1 }));
  track.position.y = 0.0005; g.add(track);
  // brass deflectors
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.012), M.brass); d.scale.set(1, 0.5, 2.2);
    d.position.set(Math.sin(a) * 0.37, 0.012, -Math.cos(a) * 0.37); d.rotation.y = -a; g.add(d);
  }
  const rotor = new THREE.Group();
  const n = order.length;
  const S = 4096; const [cv, x] = canvas(S, S); x.translate(S / 2, S / 2);
  const R1 = S / 2, R0 = S * 0.31, Rn0 = S * 0.43;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
    const num = order[i];
    x.fillStyle = color(num); x.beginPath(); x.arc(0, 0, R1, a0, a1); x.arc(0, 0, R0, a1, a0, true); x.fill();
    x.strokeStyle = '#d9b36a'; x.lineWidth = 6; x.beginPath(); x.moveTo(Math.cos(a0) * R0, Math.sin(a0) * R0); x.lineTo(Math.cos(a0) * R1, Math.sin(a0) * R1); x.stroke();
    x.save(); x.rotate((a0 + a1) / 2 + Math.PI / 2); x.fillStyle = '#fbf6e8'; x.font = '700 120px "EB Garamond", Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name(num), 0, -(Rn0 + R1) / 2 - 40); x.restore();
  }
  x.strokeStyle = '#d9b36a'; x.lineWidth = 10; x.beginPath(); x.arc(0, 0, Rn0, 0, Math.PI * 2); x.stroke();
  x.fillStyle = '#3b1a0c'; x.beginPath(); x.arc(0, 0, R0, 0, Math.PI * 2); x.fill();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.31, 180), new THREE.MeshPhysicalMaterial({ map: canvasTex(cv), roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.12 }));
  disc.rotation.x = -Math.PI / 2; disc.receiveShadow = true; rotor.add(disc);
  // pocket frets (chrome) between numbers
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const fret = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.014, 0.075), M.chrome);
    fret.position.set(Math.sin(a) * 0.235, 0.007, -Math.cos(a) * 0.235); fret.rotation.y = -a; fret.castShadow = true; rotor.add(fret);
  }
  const fretRing = new THREE.Mesh(new THREE.TorusGeometry(0.197, 0.004, 8, 160), M.chrome); fretRing.rotation.x = Math.PI / 2; fretRing.position.y = 0.01; rotor.add(fretRing);
  const cone = new THREE.Mesh(new THREE.LatheGeometry([[0.19, 0.0], [0.17, 0.018], [0.08, 0.05], [0.03, 0.06], [0, 0.062]].map(([a, b]) => new THREE.Vector2(a, b)), 128), M.cherry); cone.castShadow = true; rotor.add(cone);
  const turret = new THREE.Group();
  const post = new THREE.Mesh(new THREE.LatheGeometry([[0.02, 0], [0.016, 0.03], [0.01, 0.07], [0.014, 0.085], [0, 0.1]].map(([a, b]) => new THREE.Vector2(a, b)), 48), M.chrome); post.position.y = 0.055; turret.add(post);
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.11, 12), M.chrome); arm.rotation.z = Math.PI / 2; arm.rotation.y = (k * Math.PI) / 2; arm.position.y = 0.13; turret.add(arm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 16), M.chrome); knob.position.set(Math.cos((k * Math.PI) / 2) * 0.055, 0.13, Math.sin((k * Math.PI) / 2) * 0.055); turret.add(knob);
  }
  rotor.add(turret);
  rotor.position.y = -0.028; g.add(rotor);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 32, 24), new THREE.MeshPhysicalMaterial({ color: '#fbfaf4', roughness: 0.15, clearcoat: 1 }));
  ball.castShadow = true; g.add(ball);
  return { group: g, rotor, ball, pocketR: 0.255, trackR: 0.405 };
}
export { CHIP_T };
