import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { pbr, canvas, canvasTex } from './assets';
import { el } from './ui';

/**
 * Night-time entrance: an original Roman-style "Grand Felt Palace" with a choreographed
 * fountain show in a reflecting pool, synthesized water sound and an original orchestral loop.
 */
export class Entrance {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.5, 2000);
  private composer: EffectComposer;
  private overlay: HTMLElement;
  private fountains!: FountainShow;
  private music = new ShowMusic();
  private t0 = performance.now();
  private disposed = false;
  private ro: ResizeObserver;

  constructor(private host: HTMLElement, onEnter: () => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.25 : 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.domElement.className = 'entrance-canvas';
    host.appendChild(this.renderer.domElement);

    new RGBELoader().load('/textures/zwinger_night_1k.hdr', (hdr) => { hdr.mapping = THREE.EquirectangularReflectionMapping; this.scene.environment = hdr; this.scene.environmentIntensity = 0.5; });
    this.scene.add(this.sky());
    this.scene.fog = new THREE.FogExp2('#0a0d1c', 0.0032);
    this.buildPlaza();
    this.buildPalace();
    this.fountains = new FountainShow(this.scene);
    this.lights();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.5, 0.85));
    this.composer.addPass(new OutputPass());

    this.overlay = el('div', 'entrance-ui', `
      <div class="ent-title"><div class="ent-small">WELCOME TO</div><h1>GRAND FELT PALACE</h1><div class="ent-sub">Hotel · Casino · Fountains</div></div>
      <button class="ent-enter">Enter the Casino</button>
      <button class="ent-sound" title="Sound">♪ Sound on</button>
      <div class="ent-hint">The fountain show plays every few minutes, all night.</div>`, host);
    const soundBtn = this.overlay.querySelector('.ent-sound') as HTMLButtonElement;
    const setSoundLabel = () => (soundBtn.textContent = this.music.on ? '♪ Sound off' : '♪ Sound on');
    soundBtn.addEventListener('click', (e) => { e.stopPropagation(); this.music.toggle(); setSoundLabel(); });
    // browsers only allow audio after a user gesture: the first click anywhere starts the show sound
    const firstClick = () => { if (!this.music.started) { this.music.start(); setSoundLabel(); } };
    host.addEventListener('pointerdown', firstClick, { once: true });
    this.overlay.querySelector('.ent-enter')!.addEventListener('click', () => { this.music.fadeOut(); onEnter(); });

    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
    let last = performance.now();
    this.renderer.setAnimationLoop((now) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = (now - this.t0) / 1000;
      // slow cinematic drift
      this.camera.position.set(Math.sin(t * 0.05) * 12, 17 + Math.sin(t * 0.07) * 1.5, 66 + Math.cos(t * 0.04) * 5);
      this.camera.lookAt(0, 11, -34);
      const beat = this.music.beatTime(t);
      this.fountains.update(dt, beat);
      this.music.setIntensity(this.fountains.intensity);
      this.composer.render();
    });
  }
  dispose() {
    this.disposed = true; this.music.stop(); this.ro.disconnect();
    this.renderer.setAnimationLoop(null); this.renderer.dispose();
    this.renderer.domElement.parentElement?.removeChild(this.renderer.domElement);
    this.overlay.parentElement?.removeChild(this.overlay);
  }
  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.fov = w / h < 1 ? 62 : 42; this.camera.updateProjectionMatrix();
  }

  // ---------- environment ----------
  private sky() {
    const geo = new THREE.SphereGeometry(900, 48, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vp;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
        void main(){
          float y = clamp(vp.y, -0.2, 1.0);
          vec3 top = vec3(0.01,0.015,0.05), mid = vec3(0.05,0.05,0.14), glow = vec3(0.42,0.22,0.12);
          vec3 c = mix(mid, top, smoothstep(0.05, 0.6, y));
          c += glow * exp(-max(y,0.0) * 9.0) * 0.55;            // city glow on the horizon
          vec3 cell = floor(vp * 420.0);
          float s = step(0.9965, h(cell)) * smoothstep(0.08, 0.4, y);  // stars
          c += vec3(s) * (0.6 + 0.4 * h(cell + 1.0));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    return new THREE.Mesh(geo, mat);
  }
  private buildPlaza() {
    // reflecting pool (planar mirror) + marble plaza in front of it
    const pool = new Reflector(new THREE.PlaneGeometry(150, 52), { clipBias: 0.003, textureWidth: 1024, textureHeight: 512, color: 0x5a6a80 });
    pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.05, -14); this.scene.add(pool);
    // gentle ripples over the mirror
    const [cv, g] = canvas(512, 512);
    g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 900; i++) { const x = Math.random() * 512, y = Math.random() * 512, r = 4 + Math.random() * 18; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(150,150,255,0.6)'); gr.addColorStop(1, 'rgba(128,128,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    const rip = new THREE.CanvasTexture(cv); rip.wrapS = rip.wrapT = THREE.RepeatWrapping; rip.repeat.set(10, 4);
    const ripple = new THREE.Mesh(new THREE.PlaneGeometry(150, 52), new THREE.MeshPhysicalMaterial({ color: '#0a1424', transparent: true, opacity: 0.35, roughness: 0.08, metalness: 0.2, normalMap: rip, normalScale: new THREE.Vector2(0.4, 0.4), clearcoat: 1 }));
    ripple.rotation.x = -Math.PI / 2; ripple.position.set(0, 0.08, -14); this.scene.add(ripple);
    this.fountainsRipple = rip;
    // pool coping (marble edge)
    const coping = pbr('marble_01', 6, { metalness: 0, roughness: 0.35 });
    for (const [w, d, x, z] of [[152, 1.2, 0, 12.6], [152, 1.2, 0, -40.6], [1.2, 54, -75.6, -14], [1.2, 54, 75.6, -14]] as const) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), coping); m.position.set(x, 0.3, z); this.scene.add(m);
    }
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(400, 120), pbr('marble_tiles', 40, { metalness: 0, roughness: 0.4 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.0, 72); this.scene.add(plaza);
    // forecourt between pool and palace
    const fore = new THREE.Mesh(new THREE.PlaneGeometry(400, 60), pbr('marble_tiles', 30, { metalness: 0, roughness: 0.4 }));
    fore.rotation.x = -Math.PI / 2; fore.position.set(0, 0.0, -70); this.scene.add(fore);
    // classical urns and lamp posts along the pool
    const urnProfile = [[0, 0], [0.9, 0], [0.9, 0.3], [0.5, 0.5], [0.45, 1.2], [1.0, 1.9], [1.2, 2.6], [0.9, 2.9], [1.1, 3.05], [0, 3.1]].map(([x, y]) => new THREE.Vector2(x, y));
    const urnGeo = new THREE.LatheGeometry(urnProfile, 40); const urnMat = pbr('marble_01', 1, { metalness: 0, roughness: 0.3 });
    const lampGlobe = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd39a', emissiveIntensity: 1.1 });
    const brass = new THREE.MeshStandardMaterial({ color: '#c9a24a', metalness: 1, roughness: 0.3 });
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) < 5) continue; // keep the view of the pool open
      const x = i * 11.5;
      const ped = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 2.2), urnMat); ped.position.set(x, 1.1, 14.5); this.scene.add(ped);
      if (i % 2) { const u = new THREE.Mesh(urnGeo, urnMat); u.position.set(x, 2.2, 14.5); this.scene.add(u); }
      else {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 6, 12), brass); post.position.set(x, 5.2, 14.5); this.scene.add(post);
        for (const dx of [-0.8, 0.8]) { const gl = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), lampGlobe); gl.position.set(x + dx, 8.2, 14.5); this.scene.add(gl); }
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.1), brass); arm.position.set(x, 8, 14.5); this.scene.add(arm);
      }
    }
  }
  fountainsRipple?: THREE.Texture;

  private buildPalace() {
    const stone = pbr('white_sandstone_bricks', 1, { metalness: 0, roughness: 0.85, color: new THREE.Color('#f3e7cf') });
    (stone.map as THREE.Texture).repeat.set(14, 6); (stone.normalMap as THREE.Texture).repeat.set(14, 6); (stone.roughnessMap as THREE.Texture).repeat.set(14, 6);
    const marble = pbr('marble_01', 1, { metalness: 0, roughness: 0.28 });
    const gold = new THREE.MeshPhysicalMaterial({ color: '#d9b25a', metalness: 1, roughness: 0.25 });
    const Z = -88;
    // tower blocks behind with lit windows
    const win = windowTexture();
    const towerMat = new THREE.MeshStandardMaterial({ color: '#e9dcc2', roughness: 0.8, map: win, emissive: '#ffffff', emissiveMap: win, emissiveIntensity: 0.55 });
    for (const [x, w, h, z] of [[-62, 34, 92, -150], [0, 46, 120, -175], [62, 34, 92, -150]] as const) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, 24), towerMat); t.position.set(x, h / 2, z); this.scene.add(t);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(w + 3, 3, 27), stone); crown.position.set(x, h + 1.5, z); this.scene.add(crown);
      const crown2 = new THREE.Mesh(new THREE.BoxGeometry(w - 6, 6, 18), stone); crown2.position.set(x, h + 6, z); this.scene.add(crown2);
    }
    // main block + wings
    const main = new THREE.Mesh(new THREE.BoxGeometry(110, 34, 30), stone); main.position.set(0, 17, Z - 10); this.scene.add(main);
    for (const s of [-1, 1]) { const wing = new THREE.Mesh(new THREE.BoxGeometry(46, 24, 26), stone); wing.position.set(s * 76, 12, Z - 6); this.scene.add(wing); }
    // cornices
    for (const [w, y, z] of [[114, 34.8, Z + 5.5], [114, 13, Z + 5.4]] as const) { const c = new THREE.Mesh(new THREE.BoxGeometry(w, 1.6, 2.2), marble); c.position.set(0, y, z); this.scene.add(c); }
    // portico: podium, fluted Corinthian-style columns, entablature, pediment
    const podium = new THREE.Mesh(new THREE.BoxGeometry(64, 2.4, 14), marble); podium.position.set(0, 1.2, Z + 12); this.scene.add(podium);
    for (let i = 0; i < 7; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(48 - i * 0.1, 0.34, 1.0), marble); st.position.set(0, 0.17 + i * 0.34, Z + 19.5 - i * 0.6); this.scene.add(st); }
    const colGeo = flutedColumn(1.05, 22);
    for (let i = 0; i < 10; i++) {
      const x = -27 + i * 6;
      const c = new THREE.Mesh(colGeo, marble); c.position.set(x, 2.4, Z + 15); c.castShadow = true; this.scene.add(c);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.6, 1.1, 32), marble); base.position.set(x, 2.95, Z + 15); this.scene.add(base);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.1, 1.9, 32), marble); cap.position.set(x, 25.4, Z + 15); this.scene.add(cap);
      const abacus = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.7, 3.6), marble); abacus.position.set(x, 26.7, Z + 15); this.scene.add(abacus);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.12, 8, 32), gold); ring.rotation.x = Math.PI / 2; ring.position.set(x, 24.4, Z + 15); this.scene.add(ring);
    }
    const ent = new THREE.Mesh(new THREE.BoxGeometry(64, 4.2, 8), marble); ent.position.set(0, 29.1, Z + 14); this.scene.add(ent);
    const frieze = new THREE.Mesh(new THREE.PlaneGeometry(60, 2.2), new THREE.MeshStandardMaterial({ map: friezeTexture(), emissive: '#ffffff', emissiveMap: friezeTexture(), emissiveIntensity: 0.75, roughness: 0.4 }));
    frieze.position.set(0, 29.1, Z + 18.05); this.scene.add(frieze);
    const ped = new THREE.Shape(); ped.moveTo(-33, 0); ped.lineTo(33, 0); ped.lineTo(0, 9.5); ped.closePath();
    const pedG = new THREE.ExtrudeGeometry(ped, { depth: 7, bevelEnabled: false });
    const pediment = new THREE.Mesh(pedG, marble); pediment.position.set(0, 31.2, Z + 10.5); this.scene.add(pediment);
    const tymp = new THREE.Shape(); tymp.moveTo(-28, 0.8); tymp.lineTo(28, 0.8); tymp.lineTo(0, 8); tymp.closePath();
    const tympanum = new THREE.Mesh(new THREE.ShapeGeometry(tymp), new THREE.MeshStandardMaterial({ map: tympanumTexture(), emissive: '#ffffff', emissiveMap: tympanumTexture(), emissiveIntensity: 0.55, roughness: 0.5 }));
    fitUV(tympanum.geometry as THREE.ShapeGeometry, -28, 28, 0.8, 8);
    tympanum.position.set(0, 31.2, Z + 17.55); this.scene.add(tympanum);
    // gilded crest statue-like finials on the roofline
    for (const x of [-33, 0, 33]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 12), gold); f.position.set(x, x === 0 ? 42.4 : 32.8, Z + 14); this.scene.add(f); }
    // arched windows on the main block and wings (warm interior glow)
    const arch = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffbf6a', emissiveIntensity: 0.9 });
    for (let i = 0; i < 16; i++) for (const y of [8, 20]) {
      const x = -52 + i * 7; if (Math.abs(x) < 30) continue;
      const w = new THREE.Mesh(archGeo(), arch); w.position.set(x, y, Z + 5.1); this.scene.add(w);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const w = new THREE.Mesh(archGeo(), arch); w.position.set(s * (58 + i * 6.5), 9, Z + 7.1); this.scene.add(w); }
    // grand doors (glowing)
    const doors = new THREE.Mesh(new THREE.PlaneGeometry(14, 11), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffcf8a', emissiveIntensity: 1.1 })); doors.position.set(0, 7.9, Z + 5.15); this.scene.add(doors);
  }
  private lights() {
    this.scene.add(new THREE.HemisphereLight('#36406a', '#1a1208', 0.45));
    // gold uplights washing the portico columns
    for (let i = 0; i < 5; i++) {
      const x = -24 + i * 12;
      const s = new THREE.SpotLight('#ffcf8a', 90, 60, 0.35, 0.7, 1.6); s.position.set(x, 0.8, -60); s.target.position.set(x, 24, -73); this.scene.add(s, s.target);
    }
    const facade = new THREE.SpotLight('#ffd9a0', 700, 220, 0.55, 0.8, 1.6); facade.position.set(0, 30, 10); facade.target.position.set(0, 20, -90); this.scene.add(facade, facade.target);
    const towers = new THREE.SpotLight('#e8d8ff', 350, 320, 0.45, 0.9, 1.6); towers.position.set(0, 10, -40); towers.target.position.set(0, 90, -170); this.scene.add(towers, towers.target);
  }
}

// ---------- fountain show ----------
interface Nozzle { x: number; z: number; kind: 'swayer' | 'shooter' | 'mist'; i: number; n: number }
class FountainShow {
  private nozzles: Nozzle[] = [];
  private pos: Float32Array; private vel: Float32Array; private life: Float32Array; private col: Float32Array;
  private points: THREE.Points;
  private perNozzle = 220;
  private lights: THREE.PointLight[] = [];
  intensity = 0;
  private lastBurst = -1;
  constructor(scene: THREE.Scene) {
    // front arc of swayers, a line of tall shooters, and mist bars
    for (let i = 0; i < 44; i++) { const a = (i / 43 - 0.5) * 2.2; this.nozzles.push({ x: Math.sin(a) * 60, z: -6 - Math.cos(a) * 16, kind: 'swayer', i, n: 44 }); }
    for (let i = 0; i < 14; i++) this.nozzles.push({ x: -52 + i * 8, z: -26, kind: 'shooter', i, n: 14 });
    for (let i = 0; i < 10; i++) this.nozzles.push({ x: -54 + i * 12, z: -14, kind: 'mist', i, n: 10 });
    const N = this.nozzles.length * this.perNozzle;
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.col = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) { this.pos[k * 3 + 1] = -100; this.life[k] = -Math.random() * 3; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const sprite = (() => { const [cv, g] = canvas(64, 64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(230,240,255,0.55)'); gr.addColorStop(1, 'rgba(200,220,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return canvasTex(cv); })();
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.85, map: sprite, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true, opacity: 0.42 }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight('#88bbff', 60, 40, 1.8); l.position.set(-50 + i * 20, 1.5, -14); scene.add(l); this.lights.push(l); }
  }
  /** Choreography: returns jet height (m/s launch speed), lateral angle, and active flag per nozzle. */
  private program(nz: Nozzle, b: number) {
    const bar = Math.floor(b / 4), phrase = Math.floor(bar / 8) % 6, inBar = b % 4, beatFrac = b % 1;
    const idle = { speed: 0, angle: 0, on: false };
    switch (phrase) {
      case 0: // quiet: gentle low arc
        if (nz.kind === 'swayer') return { speed: 9 + 2 * Math.sin(b * 0.8 + nz.i * 0.3), angle: 0, on: true };
        return idle;
      case 1: // travelling wave across the arc
        if (nz.kind === 'swayer') return { speed: 11 + 8 * Math.max(0, Math.sin(b * 1.6 - nz.i * 0.35)), angle: 0, on: true };
        if (nz.kind === 'mist') return { speed: 4, angle: 0, on: true };
        return idle;
      case 2: // swaying in unison
        if (nz.kind === 'swayer') return { speed: 17, angle: Math.sin(b * Math.PI / 2) * 0.55, on: true };
        if (nz.kind === 'shooter') return { speed: 14, angle: 0, on: nz.i % 2 === bar % 2 };
        return idle;
      case 3: // build: shooters fire on each beat, rolling left to right
        if (nz.kind === 'swayer') return { speed: 14 + 4 * Math.sin(b * Math.PI), angle: Math.sin(b * Math.PI / 4 + nz.i * 0.2) * 0.35, on: true };
        if (nz.kind === 'shooter') return { speed: 26, angle: 0, on: Math.floor(b) % nz.n === nz.i || beatFrac < 0.15 && nz.i % 3 === Math.floor(b) % 3 };
        if (nz.kind === 'mist') return { speed: 5, angle: 0, on: true };
        return idle;
      case 4: // criss-cross arcs
        if (nz.kind === 'swayer') return { speed: 19, angle: (nz.i % 2 ? 1 : -1) * (0.35 + 0.25 * Math.sin(b * Math.PI / 2)), on: true };
        if (nz.kind === 'shooter') return { speed: 20, angle: 0, on: inBar < 1 };
        return idle;
      default: // finale: everything, shooters on every downbeat, heavy mist
        if (nz.kind === 'swayer') return { speed: 22, angle: Math.sin(b * Math.PI + nz.i * 0.5) * 0.25, on: true };
        if (nz.kind === 'shooter') return { speed: beatFrac < 0.3 ? 34 : 24, angle: 0, on: true };
        return { speed: 7, angle: 0, on: true };
    }
  }
  update(dt: number, beat: number) {
    const g = -9.8, P = this.perNozzle;
    let total = 0;
    const phrase = Math.floor(beat / 32) % 6;
    const hue = [0.58, 0.55, 0.12, 0.85, 0.5, 0.1][phrase];
    const tint = new THREE.Color().setHSL(hue, 0.55, 0.78);
    this.nozzles.forEach((nz, ni) => {
      const pr = this.program(nz, beat);
      if (pr.on) total += pr.speed;
      const spawnRate = pr.on ? (nz.kind === 'mist' ? 55 : 95) : 0;
      let toSpawn = spawnRate * dt;
      for (let k = ni * P; k < (ni + 1) * P; k++) {
        const j = k * 3;
        if (this.life[k] > 0) {
          this.vel[j + 1] += g * dt * (nz.kind === 'mist' ? 0.25 : 1);
          if (nz.kind === 'mist') { this.vel[j] *= 0.99; this.vel[j + 2] *= 0.99; }
          this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
          this.life[k] -= dt;
          if (this.pos[j + 1] < 0.1 || this.life[k] <= 0) { this.life[k] = 0; this.pos[j + 1] = -100; }
        } else if (toSpawn >= 1 || Math.random() < toSpawn) {
          toSpawn -= 1;
          const spread = nz.kind === 'mist' ? 2.5 : 0.35;
          const sp = pr.speed * (0.94 + Math.random() * 0.08);
          this.pos[j] = nz.x + (Math.random() - 0.5) * 0.3; this.pos[j + 1] = 0.3; this.pos[j + 2] = nz.z + (Math.random() - 0.5) * 0.3;
          this.vel[j] = Math.sin(pr.angle) * sp + (Math.random() - 0.5) * spread;
          this.vel[j + 1] = Math.cos(pr.angle) * sp;
          this.vel[j + 2] = (Math.random() - 0.5) * spread;
          this.life[k] = nz.kind === 'mist' ? 3.5 : (2 * this.vel[j + 1]) / 9.8 + 0.4;
          const w = 0.75 + Math.random() * 0.25;
          this.col[j] = tint.r * w; this.col[j + 1] = tint.g * w; this.col[j + 2] = tint.b * w;
        }
      }
    });
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.intensity = Math.min(1, total / 1200);
    const lc = new THREE.Color().setHSL(hue, 0.7, 0.55);
    this.lights.forEach((l, i) => { l.color.copy(lc); l.intensity = 20 + 140 * this.intensity * (0.7 + 0.3 * Math.sin(beat * Math.PI + i)); });
    if (phrase >= 3 && Math.floor(beat) !== this.lastBurst) this.lastBurst = Math.floor(beat);
  }
}

// ---------- original music + water sound (WebAudio, no recordings) ----------
class ShowMusic {
  ctx: AudioContext | null = null; started = false; on = false;
  private master!: GainNode; private water!: GainNode; private bpm = 72; private startAt = 0; private timer?: ReturnType<typeof setInterval>; private nextBar = 0;
  /** Beat position (in beats) used by the fountain choreography; runs even before sound starts. */
  beatTime(t: number) { return this.ctx && this.started ? (this.ctx.currentTime - this.startAt) * this.bpm / 60 : t * this.bpm / 60; }
  start() {
    if (this.started) return;
    const ctx = (this.ctx = new AudioContext()); this.started = true; this.on = true;
    this.master = ctx.createGain(); this.master.gain.value = 0.0; this.master.connect(ctx.destination);
    this.master.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 2);
    // water: two filtered noise layers
    const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.water = ctx.createGain(); this.water.gain.value = 0.15; this.water.connect(this.master);
    for (const [f, q] of [[900, 0.5], [3200, 0.8]] as const) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; s.connect(bp).connect(this.water); s.start(); }
    this.startAt = ctx.currentTime + 0.1; this.nextBar = 0;
    this.timer = setInterval(() => this.schedule(), 200);
  }
  toggle() { if (!this.started) { this.start(); return; } this.on = !this.on; this.master.gain.setTargetAtTime(this.on ? 0.55 : 0, this.ctx!.currentTime, 0.2); }
  fadeOut() { if (this.ctx) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4); }
  stop() { clearInterval(this.timer); setTimeout(() => void this.ctx?.close(), 1500); }
  setIntensity(x: number) { if (this.water && this.ctx) this.water.gain.setTargetAtTime(0.08 + 0.35 * x, this.ctx.currentTime, 0.3); }
  private schedule() {
    const ctx = this.ctx!; const barLen = (60 / this.bpm) * 4;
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
