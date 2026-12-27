import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Governor, Tier, dprFor, startTier, keepAwake, isMobileDevice } from './perf';
import { updateTweens, tween } from '../core/tween';

/**
 * Close-up table stage: transparent canvas over a photographic backdrop, HDRI image-based
 * lighting, soft shadows and a fixed "hero" camera that can be nudged by dragging.
 */
export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
  composer: EffectComposer;
  root = new THREE.Group();
  private updaters = new Set<(dt: number, t: number) => void>();
  private target = new THREE.Vector3();
  private base = { yaw: 0, pitch: 0.95, dist: 2.6 };
  private offset = { yaw: 0, pitch: 0 };
  private drag?: { x: number; y: number; yaw: number; pitch: number; lx: number; ly: number; rotate: boolean };
  moved = 0;
  private downAt = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch?: { d: number; dist: number; mid: { x: number; y: number } };
  private pinchMid() { const [a, b] = [...this.pointers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  /** Map mode: drag pans across the floor, wheel/pinch zoom toward the cursor/fingers. */
  panMode = false;
  /** Area the camera target may move within (map mode). */
  bounds = { minX: -25, maxX: 25, minZ: -18, maxZ: 20 };
  /** Where a screen point hits the ground plane (target height). */
  private groundAt(cx: number, cy: number): THREE.Vector3 | null {
    this.updateCamera();
    const r = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.target.y), p) ? p : null;
  }
  private clampTarget() { const b = this.bounds; this.target.x = THREE.MathUtils.clamp(this.target.x, b.minX, b.maxX); this.target.z = THREE.MathUtils.clamp(this.target.z, b.minZ, b.maxZ); }
  /** Zoom by factor while keeping the ground point under (cx, cy) fixed on screen. */
  zoomAt(cx: number, cy: number, factor: number) {
    const before = this.groundAt(cx, cy);
    const nd = THREE.MathUtils.clamp(this.base.dist * factor, this.minDist, this.maxDist);
    this.base.dist = nd;
    const after = this.groundAt(cx, cy);
    if (before && after) { this.target.add(before.sub(after)); this.clampTarget(); }
  }
  /** Slide the map so the ground point under (x0,y0) moves to (x1,y1). */
  panBy(x0: number, y0: number, x1: number, y1: number) {
    const a = this.groundAt(x0, y0), b = this.groundAt(x1, y1);
    if (a && b) { this.target.add(a.sub(b)); this.clampTarget(); }
  }
  private pinchDist() { const [a, b] = [...this.pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
  /** True if the last press was a tap (not a drag or pinch). Touch allows a little finger movement. */
  isTap(e: PointerEvent) { return this.moved < (e.pointerType === 'touch' ? 14 : 6); }
  /** Long press (touch) acts like right-click: removes a chip. */
  isLongPress(e: PointerEvent) { return e.pointerType !== 'mouse' && performance.now() - this.downAt > 550; }
  constructor(public host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    host.appendChild(this.renderer.domElement);
    this.scene.add(this.root);
    new RGBELoader().load('/textures/ballroom_1k.hdr', (hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      this.scene.environment = hdr;
      this.scene.environmentIntensity = 0.55;
      this.scene.environmentRotation.y = 1.2;
    });
    // warm key light over the table (like a pendant lamp) + soft fill
    const key = new THREE.SpotLight('#fff1dc', 24, 9, 0.7, 0.75, 1.6);
    key.position.set(0.3, 3.4, 0.9); key.target.position.set(0, 0, 0.2);
    this.key = key;
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.camera.near = 1; key.shadow.camera.far = 6;
    this.scene.add(key, key.target);
    const rim = new THREE.DirectionalLight('#ffd7a8', 0.6); rim.position.set(-2, 2.5, -2); this.scene.add(rim);

    // one anti-aliasing method (MSAA on the render target); fewer samples on slower tiers
    const t0 = startTier(this.renderer);
    // phones: 8-bit buffer without multisampling (a fraction of the memory)
    this.mobile = isMobileDevice();
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: this.mobile ? THREE.UnsignedByteType : THREE.HalfFloatType, samples: this.mobile ? 0 : t0 === 'high' ? 4 : t0 === 'medium' ? 2 : 0 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new OutputPass());
    this.governor = new Governor(this.renderer, (tier) => this.applyTier(tier));

    const el = this.renderer.domElement;
    el.style.touchAction = 'none'; // the stage handles its own touch gestures
    el.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) { this.drag = undefined; this.pinch = { d: this.pinchDist(), dist: this.base.dist, mid: this.pinchMid() }; this.moved = 99; return; }
      this.drag = { x: e.clientX, y: e.clientY, yaw: this.offset.yaw, pitch: this.offset.pitch, lx: e.clientX, ly: e.clientY, rotate: !this.panMode || e.shiftKey || e.button === 2 }; this.moved = 0; this.downAt = performance.now();
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinch && this.pointers.size === 2) {
        const mid = this.pinchMid();
        if (this.panMode) {
          // zoom toward the point between the fingers, and pan as the fingers move
          const want = this.pinch.dist * (this.pinch.d / Math.max(20, this.pinchDist()));
          this.zoomAt(mid.x, mid.y, want / this.base.dist);
          this.panBy(this.pinch.mid.x, this.pinch.mid.y, mid.x, mid.y);
          this.pinch.mid = mid;
        } else this.base.dist = THREE.MathUtils.clamp(this.pinch.dist * (this.pinch.d / Math.max(20, this.pinchDist())), this.minDist, this.maxDist);
      }
    });
    const lift = (e: PointerEvent) => { this.pointers.delete(e.pointerId); if (this.pointers.size < 2) this.pinch = undefined; };
    el.addEventListener('pointerup', lift); el.addEventListener('pointercancel', lift);
    addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (!this.drag.rotate) { this.panBy(this.drag.lx, this.drag.ly, e.clientX, e.clientY); this.drag.lx = e.clientX; this.drag.ly = e.clientY; return; }
      this.offset.yaw = THREE.MathUtils.clamp(this.drag.yaw - (e.clientX - this.drag.x) * 0.004, -0.6, 0.6);
      this.offset.pitch = THREE.MathUtils.clamp(this.drag.pitch + (e.clientY - this.drag.y) * 0.003, -0.35, 0.3);
    });
    addEventListener('pointerup', () => { this.drag = undefined; });
    addEventListener('pointercancel', () => { this.drag = undefined; });
    el.addEventListener('dblclick', () => this.recenter());
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      const f = this.panMode ? Math.exp(THREE.MathUtils.clamp(dy, -150, 150) * 0.0025) : 1 + Math.sign(e.deltaY) * 0.06;
      if (this.panMode) this.zoomAt(e.clientX, e.clientY, f);
      else this.base.dist = THREE.MathUtils.clamp(this.base.dist * f, this.minDist, this.maxDist);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => { if (this.panMode) e.preventDefault(); });

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.loop = (t: number) => {
      // draw only as often as needed: up to 60 fps while something moves, a low rate when idle
      const dt = this.governor.shouldRender(t);
      if (!dt) return;
      updateTweens(t);
      for (const u of this.updaters) u(dt, t);
      this.updateCamera();
      this.composer.render();
      if (this.staticShadows) this.renderer.shadowMap.needsUpdate = false;
    };
    this.renderer.setAnimationLoop(this.loop);
  }
  private loop: (t: number) => void;
  /** Stop drawing (view hidden but kept in memory). */
  pause() { this.renderer.setAnimationLoop(null); }
  resume() { this.renderer.shadowMap.needsUpdate = true; keepAwake(300); this.renderer.setAnimationLoop(this.loop); }
  governor!: Governor;
  private key?: THREE.SpotLight;
  mobile = false;
  /** Scenes that never move (the floor map) can draw shadows once instead of every frame. */
  staticShadows = false;
  /** Extra shadow-casting lights (e.g. the floor map's sun), resized with the tier. */
  shadowLights: THREE.Light[] = [];
  private applyTier(tier: Tier) {
    this.renderer.setPixelRatio(dprFor(tier, this.mobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = tier !== 'low';
    this.renderer.shadowMap.type = tier === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    const size = this.mobile ? 512 : tier === 'high' ? 2048 : 1024;
    for (const l of [this.key, ...this.shadowLights]) {
      const sh = (l as THREE.SpotLight | undefined)?.shadow; if (!sh) continue;
      const s = l === this.key ? size : size * 2;
      if (sh.mapSize.x !== s) { sh.mapSize.set(s, s); sh.map?.dispose(); sh.map = null; }
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true)); });
    if (this.composer) this.resize();
  }
  /** Ask for a fresh frame soon (e.g. after changing the scene while idle). */
  invalidate() { this.renderer.shadowMap.needsUpdate = true; }
  minDist = 1.2; maxDist = 4;
  /** Set the hero framing: look at `target` from yaw/pitch (radians) and distance. */
  frame(target: THREE.Vector3, pitch: number, dist: number, yaw = 0) { this.target.copy(target); this.base = { yaw, pitch, dist }; this.minDist = dist * 0.45; this.maxDist = dist * 1.6; }
  recenter() { const from = { ...this.offset }; void tween(500, (k) => { this.offset.yaw = from.yaw * (1 - k); this.offset.pitch = from.pitch * (1 - k); }); }
  updateCamera() {
    const yaw = this.base.yaw + this.offset.yaw, pitch = THREE.MathUtils.clamp(this.base.pitch + this.offset.pitch, 0.25, 1.45);
    // narrow/portrait screens: pull back so the table's width still fits
    const d = this.base.dist * Math.pow(Math.max(1, 1.5 / Math.max(0.3, this.camera.aspect)), 0.75);
    this.camera.position.set(this.target.x + Math.sin(yaw) * Math.cos(pitch) * d, this.target.y + Math.sin(pitch) * d, this.target.z + Math.cos(yaw) * Math.cos(pitch) * d);
    this.camera.lookAt(this.target);
  }
  onUpdate(fn: (dt: number, t: number) => void) { this.updaters.add(fn); return () => this.updaters.delete(fn); }
  resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  clear() { while (this.root.children.length) this.root.remove(this.root.children[0]); this.updaters.clear(); this.offset = { yaw: 0, pitch: 0 }; }
  raycaster = new THREE.Raycaster();
  pick(e: MouseEvent | PointerEvent, objs: THREE.Object3D[]) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.intersectObjects(objs, false)[0];
  }
  /** Screen position (px, relative to host) of a world point. */
  toScreen(p: THREE.Vector3) { const v = p.clone().project(this.camera); return { x: (v.x * 0.5 + 0.5) * this.host.clientWidth, y: (-v.y * 0.5 + 0.5) * this.host.clientHeight, behind: v.z > 1 }; }
}
