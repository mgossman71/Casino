import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { keepAwake, freeScene, isMobileDevice, liteMaterials } from './perf';
import * as THREE from 'three';
import { Stage } from './stage';
import { blackjackTable, rouletteTable, rouletteWheel, RL, rlRow, rlCol } from './tables';
import { halfRoundTable, ovalTable, mats } from '../assets/models';
import { genericFelt } from '../assets/textures';
import { EU_WHEEL, US_WHEEL, REDS, colorOf, numName } from '../games/roulette/rules';
import { withTextureLimit, canvas, canvasTex, pbr } from './assets';
import { GAMES, el } from './ui';

interface Spot { id: string; group: THREE.Group; label: THREE.Vector3 }

/** Overhead, clickable 3D map of the casino floor. */
export class FloorMap {
  stage: Stage;
  private spots: Spot[] = [];
  private hovered: Spot | null = null;
  private labelEls = new Map<string, HTMLElement>();
  private labelsHost: HTMLElement;
  private ring: THREE.Mesh;
  /** The map's own container: kept alive between visits and moved in/out of the page. */
  readonly host: HTMLElement;
  constructor(private onPick: (id: string) => void) {
    const host = (this.host = document.createElement('div')); host.className = 'floorhost';
    this.stage = new Stage(host);
    const st = this.stage;
    st.renderer.domElement.style.position = 'absolute'; st.renderer.domElement.style.inset = '0';
    this.labelsHost = el('div', 'labels', '', host);
    st.scene.add(new THREE.HemisphereLight('#ffe7c4', '#2a1208', 0.9));
    const sun = new THREE.DirectionalLight('#fff0d8', 1.4); sun.position.set(8, 30, 12); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 20, bottom: -20, near: 1, far: 80 }); sun.shadow.bias = -0.0004;
    st.scene.add(sun);
    // the floor never moves: draw its shadows once, and redraw slowly when nobody is interacting
    st.shadowLights.push(sun); st.staticShadows = true; st.renderer.shadowMap.autoUpdate = false;
    st.governor.idleFps = 6;
    (st as unknown as { applyTier(t: string): void }).applyTier(st.governor.tier);
    // seen from far above: 1024 px textures are plenty (the close-up tables use up to 4096)
    withTextureLimit(isMobileDevice() ? 768 : 1024, () => { this.buildFloor(); this.buildTables(); });
    if (isMobileDevice()) { liteMaterials(st.root); st.renderer.shadowMap.enabled = false; st.shadowLights.length = 0; sun.castShadow = false; }
    this.mergeStatic();
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.15, 64), new THREE.MeshBasicMaterial({ color: '#ffd77a', transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; st.root.add(this.ring);
    st.camera.far = 300; st.camera.fov = 38; st.camera.updateProjectionMatrix();
    st.frame(new THREE.Vector3(0, 0, 1.5), 1.05, 34);
    st.minDist = 4; st.maxDist = 46;
    st.panMode = true; st.bounds = { minX: -30, maxX: 30, minZ: -22, maxZ: 24 };
    st.onUpdate((_dt, t) => { this.renderLabels(); void t; });
    const cv = st.renderer.domElement;
    cv.addEventListener('pointermove', (e) => this.hover(e));
    cv.addEventListener('pointerup', (e) => { if (!st.isTap(e)) return; const s = this.pick(e); if (s) { if (e.pointerType === 'touch' && this.hovered !== s) { this.setHover(s); return; } this.onPick(s.id); } });
  }
  /** Put the map on the page and start drawing. */
  show(parent: HTMLElement, onPick: (id: string) => void) { this.onPick = onPick; parent.appendChild(this.host); this.stage.resize(); this.stage.resume(); }
  /** Take it off the page and stop drawing; everything stays built for next time. */
  hide() { this.stage.pause(); this.setHover(null); this.host.remove(); }
  /** Compile shaders ahead of time so the first frame after show() is immediate. */
  warm() { try { this.stage.renderer.compile(this.stage.scene, this.stage.camera); } catch { /* best effort */ } }
  dispose() { freeScene(this.stage.scene, this.stage.renderer); this.host.remove(); }

  private pick(e: PointerEvent): Spot | null {
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    this.stage.raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.stage.camera);
    const hit = this.stage.raycaster.intersectObjects(this.spots.map((s) => s.group), true)[0];
    if (!hit) return null;
    let o: THREE.Object3D | null = hit.object;
    while (o && !o.userData.spotId) o = o.parent;
    return o ? this.spots.find((s) => s.id === o!.userData.spotId) ?? null : null;
  }
  private hover(e: PointerEvent) { if (e.pointerType === 'touch') return; this.setHover(this.pick(e)); }
  private setHover(s: Spot | null) { if (s !== this.hovered) keepAwake(150);
    this.hovered = s;
    this.stage.renderer.domElement.style.cursor = s ? 'pointer' : 'grab';
    this.ring.visible = !!s;
    if (s) { const box = new THREE.Box3().setFromObject(s.group); const c = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3()); this.ring.position.set(c.x, 0.03, c.z); const k = Math.max(size.x, size.z) / 4; this.ring.scale.setScalar(Math.max(0.6, k)); }
    for (const [id, e] of this.labelEls) e.classList.toggle('active', !!s && s.id === id);
  }
  private renderLabels() {
    for (const s of this.spots) {
      let e = this.labelEls.get(s.id);
      if (!e) {
        const info = GAMES.find((g) => g.id === s.id);
        e = el('div', 'lab maplab', `${info?.name ?? s.id}${info?.tag ? ' <span class="live">LIVE</span>' : ''}`, this.labelsHost);
        e.addEventListener('click', () => this.onPick(s.id));
        e.addEventListener('mouseenter', () => this.setHover(s)); e.addEventListener('mouseleave', () => this.setHover(null));
        this.labelEls.set(s.id, e);
      }
      const p = this.stage.toScreen(s.label);
      e.style.left = `${p.x}px`; e.style.top = `${p.y}px`; e.style.display = p.behind ? 'none' : '';
    }
  }

  /**
   * The floor never changes, so combine its thousands of small meshes into one mesh per material.
   * This cuts draw calls from ~2,400 to a few dozen per frame. Each table keeps an invisible box for clicking.
   */
  private mergeStatic() {
    const root = this.stage.root;
    root.updateMatrixWorld(true);
    // invisible hit boxes so tables stay clickable after their meshes are merged
    for (const s of this.spots) {
      const box = new THREE.Box3().setFromObject(s.group);
      const inv = new THREE.Matrix4().copy(s.group.matrixWorld).invert();
      const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()).applyMatrix4(inv);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.copy(c); hit.rotation.y = -s.group.rotation.y; hit.userData.hit = true;
      s.group.add(hit);
    }
    root.updateMatrixWorld(true);
    const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; recv: boolean }>();
    const victims: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || m.userData.hit || m === this.ring || Array.isArray(m.material) || !m.visible) return;
      let g = m.geometry.clone();
      if (g.index) g = g.toNonIndexed();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {}; g.clearGroups();
      g.applyMatrix4(m.matrixWorld);
      const key = `${m.material.uuid}|${m.castShadow}|${m.receiveShadow}`;
      let b = buckets.get(key); if (!b) buckets.set(key, (b = { mat: m.material, geos: [], cast: m.castShadow, recv: m.receiveShadow }));
      b.geos.push(g); victims.push(m);
    });
    for (const m of victims) m.parent?.remove(m);
    for (const b of buckets.values()) {
      const merged = mergeGeometries(b.geos, false); b.geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, b.mat); mesh.castShadow = b.cast; mesh.receiveShadow = b.recv;
      mesh.matrixAutoUpdate = false; this.stage.scene.add(mesh);
    }
  }

  private add(id: string, g: THREE.Group, x: number, z: number, rotY = 0, labelDz = -1.6) {
    g.position.set(x, 0, z); g.rotation.y = rotY; g.userData.spotId = id;
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.stage.root.add(g);
    this.spots.push({ id, group: g, label: new THREE.Vector3(x, 1.4, z + labelDz) });
  }

  private buildFloor() {
    // patterned casino carpet (hi-res, repeating)
    const [cv, g] = canvas(1024, 1024);
    g.fillStyle = '#3d0c16'; g.fillRect(0, 0, 1024, 1024);
    const cols = ['#c9a43a', '#1b3d6e', '#7a1828', '#0f5a44', '#e0c070'];
    for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
      const x = gx * 256 + 128, y = gy * 256 + 128;
      for (let r = 110; r > 10; r -= 16) { g.fillStyle = cols[(r / 16 + gx + gy) % 5 | 0]; g.beginPath(); for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, rr = k % 2 ? r * 0.62 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); }
      g.strokeStyle = '#c9a43a'; g.lineWidth = 4; g.beginPath(); g.arc(gx * 256, gy * 256, 46, 0, 7); g.stroke();
    }
    const img = g.getImageData(0, 0, 1024, 1024); for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 30; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; } g.putImageData(img, 0, 0);
    const carpet = canvasTex(cv); carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping; carpet.repeat.set(14, 10);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(48, 36), new THREE.MeshStandardMaterial({ map: carpet, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.z = 1.5; floor.receiveShadow = true; this.stage.root.add(floor);
    // marble walkways
    const walk = pbr('marble_tiles', 6, { metalness: 0, roughness: 0.35 });
    for (const [w, d, x, z] of [[48, 1.6, 0, -1.2], [48, 1.6, 0, 5.8], [48, 1.6, 0, 12.4], [1.6, 36, 0, 1.5]] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), walk); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.005, z); m.receiveShadow = true; this.stage.root.add(m);
    }
    // low walls with wood paneling and brass rail around the room
    for (const [w, x, z, ry] of [[48, 0, -16.5, 0], [36, -24, 1.5, Math.PI / 2], [36, 24, 1.5, Math.PI / 2]] as const) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, 0.3), mats.wood); wall.position.set(x, 1.1, z); wall.rotation.y = ry; wall.castShadow = true; this.stage.root.add(wall);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.36), mats.brass); rail.position.set(x, 2.24, z); rail.rotation.y = ry; this.stage.root.add(rail);
    }
    // area signs printed into the walkway
    const sign = (text: string, x: number, z: number) => {
      const [c, gg] = canvas(1024, 128); gg.fillStyle = 'rgba(0,0,0,0)'; gg.clearRect(0, 0, 1024, 128); gg.fillStyle = '#f0d595'; gg.font = '700 78px Cinzel, Georgia'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.shadowColor = '#000'; gg.shadowBlur = 12; gg.fillText(text, 512, 66);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 1), new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z); this.stage.root.add(m);
    };
    sign('TABLE GAMES', -9, -1.2); sign('BACCARAT & ROULETTE', 9, -1.2); sign('DICE & WHEELS', -9, 5.8); sign('LIVE TABLES', 9, 5.8); sign('POKER ROOM', -9, 12.4); sign('KENO LOUNGE', 13, 12.4);
  }

  private buildTables() {
    const felt = (t: string, c: string) => genericFelt(t, c);
    const hr = (t: string, c: string) => { const g = new THREE.Group(); g.add(halfRoundTable(felt(t, c), 1.25)); return g; };
    const ov = (t: string, c: string, L: number, W: number, tub = false) => { const g = new THREE.Group(); g.add(ovalTable(felt(t, c), L, W, tub).group); return g; };
    const bj = (sp: boolean) => { const g = new THREE.Group(); const t = blackjackTable(sp); t.position.y = 0.78; g.add(t); return g; };
    const roul = (us: boolean) => {
      const g = new THREE.Group();
      const tb = rouletteTable((gg, px, s) => drawRouletteMini(gg, px, s, us)); tb.position.y = 0.78; g.add(tb);
      const w = rouletteWheel(us ? US_WHEEL : EU_WHEEL, (n) => (colorOf(n) === 'red' ? '#a3121c' : colorOf(n) === 'black' ? '#141414' : '#0d6b34'), numName);
      w.group.position.set(-1.0, 0.872, 0); g.add(w.group); return g;
    };
    // table games pit (row 1) and second row
    this.add('blackjack', bj(false), -18, -10); this.add('spanish21', bj(true), -12.5, -10);
    this.add('threecard', hr('THREE CARD POKER', '#5e1020'), -7, -10); this.add('uth', hr("ULTIMATE HOLD'EM", '#0d5a34'), -1.5, -10);
    this.add('letitride', hr('LET IT RIDE', '#123d72'), 4, -10); this.add('caribbean', hr('CARIBBEAN STUD', '#0d5a34'), 9.5, -10);
    this.add('paigow', hr('PAI GOW POKER', '#5e1020'), 15, -10); this.add('war', hr('CASINO WAR', '#123d72'), 20, -10);
    this.add('fortunepaigow', hr('FORTUNE PAI GOW', '#4a1a5e'), -4.5, -4.5);
    this.add('minibac', hr('MINI BACCARAT', '#0d5a34'), -18, -4.5);
    this.add('baccarat', ov('BACCARAT', '#5e1020', 3.2, 1.6), -11, -4.5, 0, -1.4);
    this.add('roulette', roul(false), 1.5, -4.5, 0, -1.2); this.add('roulette-us', roul(true), 10, -4.5, 0, -1.2);
    this.add('bigsix', bigSix(), 18.5, -4.5, 0, -2.6);
    // dice & wheels / live tables
    this.add('craps', ov('CRAPS', '#0d5a34', 3.6, 1.4, true), -15, 2.3, 0, -1.3); this.add('sicbo', ov('SIC BO', '#123d72', 2.4, 1.25), -7, 2.3, 0, -1.3);
    this.add('live-blackjack', bj(false), 4, 2.3); this.add('live-roulette', roul(false), 11.5, 2.3, 0, -1.2); this.add('live-baccarat', ov('LIVE BACCARAT', '#5e1020', 3.2, 1.6), 19, 2.3, 0, -1.4);
    this.add('live-craps', ov('LIVE CRAPS', '#0d5a34', 3.6, 1.4, true), 4, 8.8, 0, -1.3);
    // poker room
    this.add('holdem-5', ov("HOLD'EM $500", '#123d72', 2.6, 1.3), -18, 9, 0, -1.3); this.add('holdem-10', ov("HOLD'EM $1K", '#123d72', 2.6, 1.3), -12, 9, 0, -1.3); this.add('holdem-25', ov("HOLD'EM $2.5K", '#123d72', 2.6, 1.3), -6, 9, 0, -1.3);
    // machines along the back wall and the keno lounge
    const machines: [string, string, number][] = [['slots-0', '#c9142a', 0], ['slots-1', '#1a3db8', 0.62], ['slots-2', '#b8862a', 0.12], ['slots-3', '#0a8aa8', 0.5], ['vp-jacks', '#2a2ab8', 0.66], ['vp-deuces', '#1c8a3a', 0.33], ['vp-dbonus', '#8a1c8a', 0.85]];
    machines.forEach(([id, c, hue], i) => this.add(id, slotBank(c, hue), -15 + i * 5, -15.2, 0, 1.6));
    this.add('keno', kenoLounge(), 15, 9.5, 0, -1.9);
  }
}

function drawRouletteMini(g: CanvasRenderingContext2D, px: (x: number, z: number) => [number, number], s: number, us: boolean) {
  const { cw, ch, x0 } = RL, INK = '#ecd394';
  for (let n = 1; n <= 36; n++) {
    const c = Math.floor((n - 1) / 3), r = (n - 1) % 3; const [a, b] = px(rlCol(c) - cw / 2, rlRow(r) - ch / 2);
    g.fillStyle = REDS.has(n) ? '#a3121c' : '#121212'; g.fillRect(a + 6, b + 6, cw * s - 12, ch * s - 12);
    g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(a, b, cw * s, ch * s);
  }
  const [za, zb] = px(x0 - cw * 1.5, rlRow(2) - ch / 2); g.fillStyle = '#0d6b34'; g.fillRect(za, zb, cw * s, ch * 3 * s); g.strokeStyle = INK; g.strokeRect(za, zb, cw * s, ch * 3 * s);
  g.fillStyle = INK; g.font = '700 70px Cinzel'; g.textAlign = 'center'; const [tx, ty] = px(0.55, -0.4); g.fillText(us ? 'AMERICAN ROULETTE' : 'EUROPEAN ROULETTE', tx, ty);
}
function slotBank(color: string, hue: number) {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.9, 0.7), new THREE.MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.3, clearcoat: 1 }));
    cab.position.set(-1.35 + i * 0.9, 0.95, 0); g.add(cab);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(hue, 0.8, 0.55) }));
    scr.position.set(-1.35 + i * 0.9, 1.35, 0.351); g.add(scr);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.25, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL((hue + 0.5) % 1, 0.9, 0.6) }));
    top.position.set(-1.35 + i * 0.9, 2.02, -0.1); g.add(top);
  }
  return g;
}
function bigSix() {
  const g = new THREE.Group();
  const [cv, x] = canvas(1024, 1024); x.translate(512, 512);
  const cols = ['#e8d8a8', '#2a6ac8', '#c4161c', '#1c7a35', '#5b2a86', '#e0a415'];
  for (let i = 0; i < 54; i++) { x.fillStyle = cols[i % 6]; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 500, (i / 54) * 6.283, ((i + 1) / 54) * 6.283); x.fill(); }
  x.fillStyle = '#3a1a0a'; x.beginPath(); x.arc(0, 0, 220, 0, 7); x.fill();
  const wheel = new THREE.Mesh(new THREE.CircleGeometry(1.2, 64), new THREE.MeshStandardMaterial({ map: canvasTex(cv) }));
  wheel.position.set(0, 2.5, 0); g.add(wheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.06, 12, 64), mats.brass); rim.position.set(0, 2.5, 0); g.add(rim);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.4, 0.2), mats.wood); post.position.set(0, 1.2, -0.1); g.add(post);
  const counter = ovalTable(genericFelt('BIG SIX', '#5e1020'), 2.1, 0.8).group; counter.position.z = 1.2; g.add(counter);
  return g;
}
function kenoLounge() {
  const g = new THREE.Group();
  const [cv, x] = canvas(1024, 512); x.fillStyle = '#05080f'; x.fillRect(0, 0, 1024, 512); x.font = 'bold 34px monospace'; x.textAlign = 'center';
  for (let i = 0; i < 80; i++) { x.fillStyle = Math.random() < 0.25 ? '#ffcc33' : '#2b3a5a'; x.fillText(String(i + 1), 70 + (i % 10) * 98, 70 + Math.floor(i / 10) * 52); }
  const board = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.5), new THREE.MeshBasicMaterial({ map: canvasTex(cv) }));
  board.position.set(0, 2.6, -0.8); g.add(board);
  for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 32), mats.wood); t.position.set(-1.5 + i * 1.5, 0.75, 0.8); g.add(t); const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.2, 0.75, 12), mats.brass); leg.position.set(-1.5 + i * 1.5, 0.37, 0.8); g.add(leg); }
  return g;
}
