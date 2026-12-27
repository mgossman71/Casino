import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { pbr, canvas, canvasTex } from './assets';
import { el } from './ui';
import { startTier, dprFor, Tier, isMobileDevice, freeScene } from './perf';

/**
 * Night-time entrance: an original lakeside Italian-style resort ("House of Gold Lake Resort")
 * seen from a balustraded promenade, with a large choreographed fountain show on the lake,
 * synthesized water sound and an original orchestral loop.
 */
export class Entrance {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 1, 4000);
  private composer: EffectComposer;
  private overlay: HTMLElement;
  private fountains!: FountainShow;
  private music = new ShowMusic();
  private t0 = performance.now();
  private disposed = false;
  private ro: ResizeObserver;

  constructor(private host: HTMLElement, onEnter: () => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    // phones get a light version of the scene: no mirror reflection, glow or high-res stone textures
    this.tier = isMobileDevice() ? 'low' : startTier(this.renderer);
    this.lite = this.tier === 'low';
    this.renderer.setPixelRatio(this.lite && isMobileDevice() ? Math.min(devicePixelRatio, 2) : dprFor(this.tier, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.domElement.className = 'entrance-canvas';
    host.appendChild(this.renderer.domElement);

    if (!this.lite) new RGBELoader().load('/textures/zwinger_night_1k.hdr', (hdr) => { hdr.mapping = THREE.EquirectangularReflectionMapping; this.scene.environment = hdr; this.scene.environmentIntensity = 0.35; });
    this.scene.add(this.sky());
    this.scene.fog = new THREE.FogExp2('#0b0e1f', 0.0011);
    this.buildLake();
    this.buildPromenade();
    this.buildResort();
    this.buildSkyline();
    this.fountains = new FountainShow(this.scene, { high: 0.6, medium: 0.4, low: 0.22 }[this.tier]);
    this.lights();

    if (this.lite) this.scene.add(new THREE.HemisphereLight('#5a6490', '#20160c', 1.2));
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: this.lite ? THREE.UnsignedByteType : THREE.HalfFloatType, samples: this.tier === 'high' ? 4 : 0 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.5, 0.88);
    this.bloom.enabled = this.tier !== 'low';
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.overlay = el('div', 'entrance-ui', `
      <div class="ent-title"><div class="ent-small">WELCOME TO THE</div><h1>HOUSE OF GOLD</h1><div class="ent-sub">Lake Resort &amp; Casino · Fountains on the Lake</div></div>
      <button class="ent-enter">Enter the Casino</button>
      <button class="ent-sound" title="Sound">♪ Sound on</button>
      <div class="ent-hint">The fountains perform to music every few minutes, all night.</div>`, host);
    const soundBtn = this.overlay.querySelector('.ent-sound') as HTMLButtonElement;
    const setSoundLabel = () => (soundBtn.textContent = this.music.on ? '♪ Sound off' : '♪ Sound on');
    soundBtn.addEventListener('click', (e) => { e.stopPropagation(); this.music.toggle(); setSoundLabel(); });
    // the first click on the scene starts the sound, but not a click on Enter (we're leaving anyway)
    const kick = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('.ent-enter, .ent-sound')) return; host.removeEventListener('pointerdown', kick); if (!this.music.started) { this.music.start(); setSoundLabel(); } };
    host.addEventListener('pointerdown', kick);
    this.overlay.querySelector('.ent-enter')!.addEventListener('click', () => { this.music.fadeOut(); onEnter(); });

    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
    let last = performance.now(), slow = 0;
    this.renderer.setAnimationLoop((now) => {
      if (this.disposed) return;
      // water reads fine at 30-40 fps: don't redraw at the monitor's full refresh rate
      const fps = this.tier === 'high' ? 40 : this.tier === 'medium' ? 30 : 20;
      const gap = now - last;
      if (gap < 1000 / fps - 3) return;
      const dt = Math.min(0.05, gap / 1000); last = now;
      // keep falling behind: step quality down
      if (gap < 500) { slow = gap > 1600 / fps ? slow + 1 : Math.max(0, slow - 1); if (slow > 60 && this.tier !== 'low') { slow = 0; this.setTier(this.tier === 'high' ? 'medium' : 'low'); } }
      const t = (now - this.t0) / 1000;
      // standing at the promenade rail, slowly drifting along it
      this.camera.position.set(Math.sin(t * 0.03) * 30, 12 + Math.sin(t * 0.05) * 1.5, 128);
      this.camera.lookAt(Math.sin(t * 0.03) * 12, 52, -160);
      if (this.ripples) this.ripples.offset.set(t * 0.004, t * 0.006);
      this.fountains.update(dt, this.music.beatTime(t));
      this.music.setIntensity(this.fountains.intensity);
      if (this.lite) this.renderer.render(this.scene, this.camera); else this.composer.render();
    });
  }
  private ripples?: THREE.Texture;
  private tier: Tier;
  private lite = false;
  private bloom: UnrealBloomPass;
  private setTier(t: Tier) { this.tier = t; this.bloom.enabled = t !== 'low'; this.renderer.setPixelRatio(dprFor(t, 1.5)); this.resize(); this.fountains.setDensity(t === 'low' ? 0.5 : 1); }
  dispose() {
    this.disposed = true; this.music.stop(); this.ro.disconnect();
    freeScene(this.scene, this.renderer); this.composer.dispose();
    this.renderer.domElement.parentElement?.removeChild(this.renderer.domElement);
    this.overlay.parentElement?.removeChild(this.overlay);
  }
  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); if (!this.lite) this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.fov = w / h < 1 ? 64 : 40; this.camera.updateProjectionMatrix();
  }

  private sky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vp;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
        void main(){
          float y = clamp(vp.y, -0.2, 1.0);
          vec3 top = vec3(0.01,0.012,0.04), mid = vec3(0.05,0.045,0.12), glow = vec3(0.55,0.28,0.14);
          vec3 c = mix(mid, top, smoothstep(0.03, 0.55, y));
          c += glow * exp(-max(y,0.0) * 11.0) * 0.6;
          vec3 cell = floor(vp * 460.0);
          c += vec3(step(0.997, h(cell)) * smoothstep(0.1, 0.45, y)) * (0.5 + 0.5 * h(cell + 1.0));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    return new THREE.Mesh(new THREE.SphereGeometry(2500, 48, 24), mat);
  }

  private buildLake() {
    if (this.lite) {
      const water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 420), new THREE.MeshStandardMaterial({ color: '#0c1626', roughness: 0.35, metalness: 0.2, emissive: '#1a1206', emissiveIntensity: 0.6 }));
      water.rotation.x = -Math.PI / 2; water.position.set(0, 0, -100); this.scene.add(water);
      return;
    }
    const lake = new Reflector(new THREE.PlaneGeometry(1400, 420), { clipBias: 0.003, textureWidth: this.tier === 'high' ? 1024 : 512, textureHeight: this.tier === 'high' ? 512 : 256, color: 0x4a5870 });
    lake.rotation.x = -Math.PI / 2; lake.position.set(0, 0, -100); this.scene.add(lake);
    const [cv, g] = canvas(512, 512);
    g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1400; i++) { const x = Math.random() * 512, y = Math.random() * 512, rx = 6 + Math.random() * 30; g.save(); g.translate(x, y); g.scale(1, 0.35); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, 'rgba(150,140,255,0.55)'); gr.addColorStop(1, 'rgba(128,128,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore(); }
    const rip = new THREE.CanvasTexture(cv); rip.wrapS = rip.wrapT = THREE.RepeatWrapping; rip.repeat.set(30, 9); this.ripples = rip;
    const ripple = new THREE.Mesh(new THREE.PlaneGeometry(1400, 420), new THREE.MeshStandardMaterial({ color: '#081322', transparent: true, opacity: 0.35, roughness: 0.6, metalness: 0, normalMap: rip, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 0 }));
    ripple.rotation.x = -Math.PI / 2; ripple.position.set(0, 0.05, -100); this.scene.add(ripple);
  }

  /** Foreground: marble promenade, stone balustrade and classic lamp posts. */
  private buildPromenade() {
    const marble = this.lite ? new THREE.MeshStandardMaterial({ color: '#e8e0d2', roughness: 0.4 }) : pbr('marble_01', 1, { metalness: 0, roughness: 0.35 });
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(600, 60), this.lite ? new THREE.MeshStandardMaterial({ color: '#cfc5b4', roughness: 0.5 }) : pbr('marble_tiles', 60, { metalness: 0, roughness: 0.4 }));
    walk.rotation.x = -Math.PI / 2; walk.position.set(0, 2.4, 140); this.scene.add(walk);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(600, 2.6, 1.5), marble); wall.position.set(0, 1.2, 110.5); this.scene.add(wall);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(600, 0.35, 0.9), marble); rail.position.set(0, 4.15, 111); this.scene.add(rail);
    const base = new THREE.Mesh(new THREE.BoxGeometry(600, 0.3, 0.9), marble); base.position.set(0, 2.55, 111); this.scene.add(base);
    const prof = [[0, 0], [0.22, 0], [0.22, 0.1], [0.12, 0.25], [0.24, 0.6], [0.12, 1.0], [0.18, 1.1], [0.2, 1.3], [0, 1.32]].map(([x, y]) => new THREE.Vector2(x, y));
    const balGeo = new THREE.LatheGeometry(prof, 16);
    const bal = new THREE.InstancedMesh(balGeo, marble, 700);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 700; i++) { m.setPosition(-300 + i * 0.86, 2.68, 111); bal.setMatrixAt(i, m); }
    this.scene.add(bal);
    const brass = new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.8, roughness: 0.4 });
    const globe = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd9a8', emissiveIntensity: 0.7 });
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) < 2) continue; // keep lamps away from the camera's path
      const x = i * 34;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 8, 12), brass); post.position.set(x, 6.4, 112.5); this.scene.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.14), brass); arm.position.set(x, 10.2, 112.5); this.scene.add(arm);
      for (const dx of [-1.1, 1.1]) { const gl = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), globe); gl.position.set(x + dx, 10.9, 112.5); this.scene.add(gl); }
    }
  }

  /** Original Italianate resort across the lake: a tall concave tower with wings, lakeside villas and cypresses. */
  private buildResort() {
    const win = windowTexture();
    const cream = new THREE.Color('#efe1c6');
    // concave tower (inside face of a cylinder segment faces the lake), stepping down into wings
    const tiers: [number, number, number, number][] = [[260, 0.55, 165, 0], [270, 0.85, 120, 0.04], [282, 1.1, 82, 0.08]]; // radius, arc, height, z offset
    for (const [R, arc, h, dz] of tiers) {
      const t = win.clone(); t.needsUpdate = true; t.repeat.set(Math.max(2, Math.round(arc * R / 38)), Math.max(2, Math.round(h / 40)));
      const mat = new THREE.MeshStandardMaterial({ color: cream, map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.5, roughness: 0.85, side: THREE.BackSide });
      const g = new THREE.CylinderGeometry(R, R, h, 96, 1, true, Math.PI - arc / 2, arc);
      const m = new THREE.Mesh(g, mat); m.position.set(0, h / 2, -330 + R * (1 + dz)); this.scene.add(m);
      // terracotta-toned crown band and parapet
      const crownG = new THREE.CylinderGeometry(R - 0.5, R - 0.5, 4, 96, 1, true, Math.PI - arc / 2, arc);
      const crown = new THREE.Mesh(crownG, new THREE.MeshStandardMaterial({ color: '#b5633e', roughness: 0.7, side: THREE.BackSide, emissive: '#5a2a14', emissiveIntensity: 0.4 }));
      crown.position.set(0, h + 2, -330 + R * (1 + dz)); this.scene.add(crown);
    }
    // lakeside villas with arches and terracotta roofs
    const stucco = this.lite ? new THREE.MeshStandardMaterial({ color: '#f2dfbd', roughness: 0.9 }) : pbr('white_sandstone_bricks', 1, { metalness: 0, roughness: 0.9, color: new THREE.Color('#f2dfbd') });
    for (const k of ['map', 'normalMap', 'roughnessMap'] as const) { const tx = (stucco as THREE.MeshStandardMaterial)[k]; tx?.repeat.set(4, 1.5); }
    const roof = this.lite ? new THREE.MeshStandardMaterial({ color: '#b0583a', roughness: 0.8 }) : pbr('clay_roof_tiles_02', 6, { metalness: 0, roughness: 0.8 });
    const arch = archWindowTexture();
    const archMat = new THREE.MeshStandardMaterial({ map: arch, emissive: '#ffffff', emissiveMap: arch, emissiveIntensity: 0.45, transparent: true });
    const villas: [number, number, number, number][] = [[-170, 38, 22, -215], [-118, 30, 28, -222], [-66, 44, 18, -210], [66, 44, 18, -210], [118, 30, 28, -222], [170, 38, 22, -215], [-220, 34, 16, -228], [220, 34, 16, -228]];
    for (const [x, w, h, z] of villas) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, 18), stucco); body.position.set(x, h / 2, z); this.scene.add(body);
      const front = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, h - 3), archMat); front.position.set(x, h / 2 - 0.5, z + 9.05); this.scene.add(front);
      (front.material as THREE.MeshStandardMaterial).map!.repeat.set(Math.round(w / 6), Math.max(1, Math.round(h / 9)));
      const roofG = new THREE.CylinderGeometry(0.01, 12.5, 5, 4, 1); const r = new THREE.Mesh(roofG, roof);
      r.rotation.y = Math.PI / 4; r.scale.set(w / 17.6, 1, 18 / 17.6); r.position.set(x, h + 2.5, z); this.scene.add(r);
    }
    // central lakeside arcade under the tower
    const arcade = new THREE.Mesh(new THREE.BoxGeometry(90, 14, 14), stucco); arcade.position.set(0, 7, -204); this.scene.add(arcade);
    const arcFront = new THREE.Mesh(new THREE.PlaneGeometry(88, 12), new THREE.MeshStandardMaterial({ map: (() => { const t = archWindowTexture(); t.repeat.set(12, 1); return t; })(), emissive: '#ffffff', emissiveMap: (() => { const t = archWindowTexture(); t.repeat.set(12, 1); return t; })(), emissiveIntensity: 0.45 }));
    arcFront.position.set(0, 7, -196.9); this.scene.add(arcFront);
    // cypress trees
    const cyp = new THREE.MeshStandardMaterial({ color: '#0d1a10', roughness: 1 });
    for (let i = 0; i < 46; i++) {
      const x = -250 + i * 11 + Math.sin(i * 7.1) * 3; if (Math.abs(x) < 50) continue;
      const hgt = 14 + Math.abs(Math.sin(i * 3.3)) * 9;
      const tr = new THREE.Mesh(new THREE.ConeGeometry(2.2, hgt, 10), cyp); tr.position.set(x, hgt / 2, -196 + Math.sin(i * 2.1) * 4); this.scene.add(tr);
    }
    // shoreline wall with a row of warm lights
    const shore = new THREE.Mesh(new THREE.BoxGeometry(700, 3, 4), stucco); shore.position.set(0, 1.4, -190); this.scene.add(shore);
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd59a', emissiveIntensity: 1 }), 90);
    const mm = new THREE.Matrix4(); for (let i = 0; i < 90; i++) { mm.setPosition(-330 + i * 7.4, 3.6, -188); bulbs.setMatrixAt(i, mm); } this.scene.add(bulbs);
  }

  /** Distant city skyline glowing behind the resort. */
  private buildSkyline() {
    const win = windowTexture();
    for (let i = 0; i < 26; i++) {
      const x = -900 + i * 72 + Math.sin(i * 4.7) * 20; if (Math.abs(x) < 260) continue;
      const h = 80 + Math.abs(Math.sin(i * 2.3)) * 180, w = 30 + Math.abs(Math.cos(i * 1.9)) * 30;
      const t = win.clone(); t.needsUpdate = true; t.repeat.set(Math.max(1, Math.round(w / 40)), Math.max(1, Math.round(h / 40)));
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshStandardMaterial({ color: '#1a1a22', map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.35 }));
      b.position.set(x, h / 2, -620 - Math.abs(Math.sin(i)) * 120); this.scene.add(b);
    }
  }

  private lights() {
    this.scene.add(new THREE.HemisphereLight('#3a4470', '#140e08', 0.5));
    const wash = new THREE.SpotLight('#ffd7a0', 1800, 700, 0.5, 0.8, 1.6); wash.position.set(0, 20, -60); wash.target.position.set(0, 80, -330); this.scene.add(wash, wash.target);
  }
}

// ---------- fountain show on the lake ----------
type Kind = 'oarsman' | 'shooter' | 'mist';
interface Nozzle { x: number; z: number; kind: Kind; i: number; n: number; start: number; count: number }
class FountainShow {
  private nozzles: Nozzle[] = [];
  private pos: Float32Array; private vel: Float32Array; private life: Float32Array; private col: Float32Array;
  private points: THREE.Points;
  private lights: THREE.PointLight[] = [];
  intensity = 0;
  private spawnScale = 1;
  /** Further thin the spray at runtime (0..1) if the machine can't keep up. */
  setDensity(k: number) { this.spawnScale = k; }
  constructor(scene: THREE.Scene, private density = 0.6) {
    let idx = 0;
    const add = (x: number, z: number, kind: Kind, i: number, n: number) => { const count = Math.round((kind === 'shooter' ? 900 : kind === 'mist' ? 120 : 300) * density); this.nozzles.push({ x, z, kind, i, n, start: idx, count }); idx += count; };
    // sweeping front arc of swaying "oarsmen", a long line of shooters behind, and mist along the arc
    for (let i = 0; i < 96; i++) { const u = i / 95 * 2 - 1; add(u * 190, -10 - u * u * 38, 'oarsman', i, 96); }
    for (let i = 0; i < 26; i++) { const u = i / 25 * 2 - 1; add(u * 170, -62 - u * u * 26, 'shooter', i, 26); }
    for (let i = 0; i < 24; i++) { const u = i / 23 * 2 - 1; add(u * 185, -26 - u * u * 34, 'mist', i, 24); }
    this.pos = new Float32Array(idx * 3); this.vel = new Float32Array(idx * 3); this.life = new Float32Array(idx); this.col = new Float32Array(idx * 3);
    for (let k = 0; k < idx; k++) this.pos[k * 3 + 1] = -1000;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const [cv, g] = canvas(64, 64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(235,242,255,0.55)'); gr.addColorStop(1, 'rgba(210,225,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 4.6 / Math.sqrt(density / 0.6), map: canvasTex(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true, opacity: 0.15 }));
    this.points.frustumCulled = false; scene.add(this.points);
    for (let i = 0; i < 7; i++) { const l = new THREE.PointLight('#e8f0ff', 40, 140, 1.8); l.position.set(-150 + i * 50, 3, -40); scene.add(l); this.lights.push(l); }
  }
  /** Choreography in 8-bar phrases. Returns launch speed (m/s), lateral tilt (rad), and whether the nozzle runs. */
  private program(nz: Nozzle, b: number) {
    const bar = Math.floor(b / 4), phrase = Math.floor(bar / 8) % 6, frac = b % 1;
    const off = { speed: 0, angle: 0, on: false };
    const u = nz.i / (nz.n - 1); // 0..1 along the line
    switch (phrase) {
      case 0: // overture: low graceful arc that breathes
        if (nz.kind === 'oarsman') return { speed: 14 + 4 * Math.sin(b * 0.7), angle: 0, on: true };
        return off;
      case 1: // a wave races along the arc, end to end
        if (nz.kind === 'oarsman') return { speed: 14 + 20 * Math.max(0, Math.sin(b * 1.4 - u * 12)), angle: 0, on: true };
        if (nz.kind === 'mist') return { speed: 6, angle: 0, on: true };
        return off;
      case 2: // the oarsmen sway together like rowers
        if (nz.kind === 'oarsman') return { speed: 26, angle: Math.sin(b * Math.PI / 2) * 0.5, on: true };
        if (nz.kind === 'shooter') return { speed: 30, angle: 0, on: (nz.i + bar) % 4 === 0 };
        return off;
      case 3: // build: shooters fire one after another from the centre outwards
        if (nz.kind === 'oarsman') return { speed: 22 + 6 * Math.sin(b * Math.PI), angle: Math.sin(b * Math.PI / 4 + u * 6) * 0.3, on: true };
        if (nz.kind === 'shooter') { const d = Math.abs(u - 0.5) * 2; return { speed: 42, angle: 0, on: Math.abs((b % 4) / 4 - d) < 0.12 }; }
        if (nz.kind === 'mist') return { speed: 8, angle: 0, on: true };
        return off;
      case 4: // criss-cross: alternate oarsmen lean opposite ways
        if (nz.kind === 'oarsman') return { speed: 30, angle: (nz.i % 2 ? 1 : -1) * (0.3 + 0.2 * Math.sin(b * Math.PI / 2)), on: true };
        if (nz.kind === 'shooter') return { speed: 36, angle: 0, on: b % 4 < 0.6 };
        return off;
      default: // finale: everything at full height, shooters on every beat, thick mist
        if (nz.kind === 'oarsman') return { speed: 34, angle: Math.sin(b * Math.PI + u * 8) * 0.18, on: true };
        if (nz.kind === 'shooter') return { speed: frac < 0.35 ? 46 : 38, angle: 0, on: true };
        return { speed: 10, angle: 0, on: true };
    }
  }
  update(dt: number, beat: number) {
    let total = 0;
    for (const nz of this.nozzles) {
      const pr = this.program(nz, beat);
      if (pr.on) total += pr.speed;
      let toSpawn = pr.on ? (nz.kind === 'shooter' ? 200 : nz.kind === 'mist' ? 55 : 165) * dt * this.density * this.spawnScale : 0;
      const grav = nz.kind === 'mist' ? -2.2 : -9.8;
      for (let k = nz.start; k < nz.start + nz.count; k++) {
        const j = k * 3;
        if (this.life[k] > 0) {
          this.vel[j + 1] += grav * dt;
          if (nz.kind === 'mist') { this.vel[j] += (Math.random() - 0.5) * 2 * dt; this.vel[j + 2] += (Math.random() - 0.5) * 2 * dt; }
          this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
          this.life[k] -= dt;
          if (this.pos[j + 1] < 0.2 || this.life[k] <= 0) { this.life[k] = 0; this.pos[j + 1] = -1000; }
        } else if (toSpawn >= 1 || Math.random() < toSpawn) {
          toSpawn -= 1;
          const sp = pr.speed * (0.95 + Math.random() * 0.07), spread = nz.kind === 'mist' ? 3 : 0.55;
          this.pos[j] = nz.x + (Math.random() - 0.5) * 0.6; this.pos[j + 1] = 0.5; this.pos[j + 2] = nz.z + (Math.random() - 0.5) * 0.6;
          this.vel[j] = Math.sin(pr.angle) * sp + (Math.random() - 0.5) * spread; this.vel[j + 1] = Math.cos(pr.angle) * sp; this.vel[j + 2] = (Math.random() - 0.5) * spread;
          this.life[k] = nz.kind === 'mist' ? 5 : (2 * this.vel[j + 1]) / 9.8 + 0.5;
          const w = 0.8 + Math.random() * 0.2;
          this.col[j] = 0.92 * w; this.col[j + 1] = 0.95 * w; this.col[j + 2] = 1.0 * w;
        }
      }
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.intensity = Math.min(1, total / 3200);
    this.lights.forEach((l, i) => (l.intensity = 15 + 160 * this.intensity * (0.8 + 0.2 * Math.sin(beat * Math.PI + i))));
  }
}

function archWindowTexture() {
  const [cv, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(0,0,0,0)';
  const gr = g.createLinearGradient(0, 40, 0, 230); gr.addColorStop(0, '#ffe0a8'); gr.addColorStop(1, '#f0a85a');
  g.fillStyle = gr; g.beginPath(); g.moveTo(70, 230); g.lineTo(70, 110); g.arc(128, 110, 58, Math.PI, 0); g.lineTo(186, 230); g.closePath(); g.fill();
  g.strokeStyle = '#7a5a3a'; g.lineWidth = 6; g.stroke();
  g.beginPath(); g.moveTo(128, 52); g.lineTo(128, 230); g.moveTo(70, 150); g.lineTo(186, 150); g.stroke();
  const t = canvasTex(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// ---------- original music + water sound (WebAudio, no recordings) ----------
class ShowMusic {
  ctx: AudioContext | null = null; started = false; on = false;
  private master!: GainNode; private water!: GainNode; private sources: AudioScheduledSourceNode[] = []; private bpm = 72; private startAt = 0; private timer?: ReturnType<typeof setInterval>; private nextBar = 0;
  /** Beat position (in beats) used by the fountain choreography; runs even before sound starts. */
  beatTime(t: number) { return this.ctx && this.started ? (this.ctx.currentTime - this.startAt) * this.bpm / 60 : t * this.bpm / 60; }
  start() {
    if (this.started) return;
    const ctx = (this.ctx = new AudioContext()); this.started = true; this.on = true;
    this.master = ctx.createGain(); this.master.gain.value = 0.0; this.master.connect(ctx.destination);
    this.master.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 2);
    // water: soft "brown" noise (deep rush of falling water) with a little gentle splash, no bright hiss
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const fade = Math.floor(ctx.sampleRate * 0.05); for (let i = 0; i < fade; i++) { const k = i / fade; d[i] *= k; d[len - 1 - i] *= k; } // seamless loop, no click
    this.water = ctx.createGain(); this.water.gain.value = 0.12; this.water.connect(this.master);
    for (const [type, f, gain] of [['lowpass', 700, 1], ['bandpass', 1800, 0.25]] as const) {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = type === 'lowpass' ? 1 : 1.7;
      const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = 0.7;
      const g = ctx.createGain(); g.gain.value = gain;
      s.connect(flt).connect(g).connect(this.water); s.start(); this.sources.push(s);
    }
    this.startAt = ctx.currentTime + 0.1; this.nextBar = 0;
    this.timer = setInterval(() => this.schedule(), 200);
  }
  toggle() { if (!this.started) { this.start(); return; } if (!this.ctx) return; this.on = !this.on; const g = this.master.gain, now = this.ctx.currentTime; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.setTargetAtTime(this.on ? 0.55 : 0, now, 0.2); }
  /** Fade everything out smoothly (cancels any fade-in still in progress). */
  fadeOut(sec = 0.35) {
    if (!this.ctx) return;
    const g = this.master.gain, now = this.ctx.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + sec);
  }
  stop() {
    clearInterval(this.timer);
    if (!this.ctx) return;
    this.fadeOut(0.25);
    const ctx = this.ctx; this.ctx = null;
    setTimeout(() => { for (const s of this.sources) try { s.stop(); } catch { /* already stopped */ } void ctx.close(); }, 300);
  }
  setIntensity(x: number) { if (this.water && this.ctx) this.water.gain.setTargetAtTime(0.07 + 0.25 * x, this.ctx.currentTime, 0.3); }
  private schedule() {
    const ctx = this.ctx; if (!ctx) return; const barLen = (60 / this.bpm) * 4;
    while (this.startAt + this.nextBar * barLen < ctx.currentTime + 1.2) { this.playBar(this.nextBar, this.startAt + this.nextBar * barLen, barLen); this.nextBar++; }
  }
  // D major progression: D – Bm – G – A, swelling with the show phrases
  private playBar(bar: number, t: number, len: number) {
    const ctx = this.ctx!;
    const chords = [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64]];
    const phrase = Math.floor(bar / 8) % 6, ch = chords[bar % 4];
    const loud = [0.35, 0.5, 0.6, 0.75, 0.8, 1][phrase];
    const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    // string pad
    for (const m of [...ch, ch[0] + 12]) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 + 1800 * loud;
        const gn = ctx.createGain(); gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(0.018 * loud, t + 0.6); gn.gain.linearRampToValueAtTime(0.014 * loud, t + len - 0.2); gn.gain.linearRampToValueAtTime(0, t + len + 0.4);
        o.connect(f).connect(gn).connect(this.master); o.start(t); o.stop(t + len + 0.5);
      }
    }
    // bass
    const b = ctx.createOscillator(); b.type = 'triangle'; b.frequency.value = hz(ch[0] - 24);
    const bg = ctx.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.18 * loud, t + 0.05); bg.gain.exponentialRampToValueAtTime(0.0001, t + len);
    b.connect(bg).connect(this.master); b.start(t); b.stop(t + len);
    // bell arpeggio
    const beat = len / 4;
    for (let i = 0; i < 8; i++) {
      const m = ch[i % 3] + 12 + (i >= 4 ? 12 : 0); const tt = t + i * beat / 2;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = hz(m);
      const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.0001, tt); g2.gain.exponentialRampToValueAtTime(0.05 * loud, tt + 0.01); g2.gain.exponentialRampToValueAtTime(0.0001, tt + 1.2);
      o.connect(g2).connect(this.master); o.start(tt); o.stop(tt + 1.3);
    }
    // timpani on strong phrases
    if (phrase >= 3) for (let i = 0; i < 4; i++) {
      const tt = t + i * beat; const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(hz(ch[0] - 24) * 2, tt); o.frequency.exponentialRampToValueAtTime(hz(ch[0] - 24), tt + 0.3);
      const g3 = ctx.createGain(); g3.gain.setValueAtTime(0.0001, tt); g3.gain.exponentialRampToValueAtTime(0.3 * loud, tt + 0.01); g3.gain.exponentialRampToValueAtTime(0.0001, tt + 0.6);
      o.connect(g3).connect(this.master); o.start(tt); o.stop(tt + 0.7);
    }
  }
}

// ---------- procedural detail textures ----------
function flutedColumn(r: number, h: number) {
  const g = new THREE.CylinderGeometry(r * 0.9, r, h, 96, 24, true);
  const p = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x); const k = 1 - 0.045 * Math.max(0, Math.cos(a * 24)); p.setXYZ(i, v.x * k, v.y + h / 2, v.z * k); }
  g.computeVertexNormals(); return g;
}
function archGeo() { const s = new THREE.Shape(); s.moveTo(-1.4, -3); s.lineTo(1.4, -3); s.lineTo(1.4, 1); s.absarc(0, 1, 1.4, 0, Math.PI, false); s.lineTo(-1.4, -3); return new THREE.ShapeGeometry(s, 16); }
function fitUV(g: THREE.ShapeGeometry, x0: number, x1: number, y0: number, y1: number) { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x0) / (x1 - x0), (p.getY(i) - y0) / (y1 - y0)); }
function windowTexture() {
  const [cv, g] = canvas(512, 1024);
  g.fillStyle = '#2a2420'; g.fillRect(0, 0, 512, 1024);
  for (let y = 20; y < 1010; y += 26) for (let x = 14; x < 500; x += 24) { const lit = Math.random() < 0.55; g.fillStyle = lit ? `hsl(${35 + Math.random() * 10},80%,${55 + Math.random() * 25}%)` : '#1a1614'; g.fillRect(x, y, 14, 16); }
  const t = canvasTex(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function friezeTexture() {
  const [cv, g] = canvas(2048, 80);
  g.fillStyle = '#ece0c4'; g.fillRect(0, 0, 2048, 80);
  g.fillStyle = '#b8902f'; g.font = '700 58px Cinzel, Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GRAND  FELT  PALACE', 1024, 42);
  g.strokeStyle = '#c9a24a'; g.lineWidth = 3; g.strokeRect(6, 6, 2036, 68);
  for (let x = 20; x < 2048; x += 40) { if (x > 560 && x < 1490) continue; g.fillRect(x, 30, 18, 20); }
  return canvasTex(cv);
}
function tympanumTexture() {
  const [cv, g] = canvas(1024, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#e9dcc0'); gr.addColorStop(1, '#d8c7a2'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 256);
  g.fillStyle = '#c9a24a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 70px Cinzel, Georgia'; g.fillText('♠ GF ♠', 512, 150);
  g.strokeStyle = '#c9a24a'; g.lineWidth = 4; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(512, 300, 110 + i * 46, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
  return canvasTex(cv);
}
