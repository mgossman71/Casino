import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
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
  private drag?: { x: number; y: number; yaw: number; pitch: number };
  moved = 0;
  constructor(public host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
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
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.camera.near = 1; key.shadow.camera.far = 6;
    this.scene.add(key, key.target);
    const rim = new THREE.DirectionalLight('#ffd7a8', 0.6); rim.position.set(-2, 2.5, -2); this.scene.add(rim);

    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new SMAAPass());
    this.composer.addPass(new OutputPass());

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, y: e.clientY, yaw: this.offset.yaw, pitch: this.offset.pitch }; this.moved = 0; });
    addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      this.offset.yaw = THREE.MathUtils.clamp(this.drag.yaw - (e.clientX - this.drag.x) * 0.004, -0.6, 0.6);
      this.offset.pitch = THREE.MathUtils.clamp(this.drag.pitch + (e.clientY - this.drag.y) * 0.003, -0.35, 0.3);
    });
    addEventListener('pointerup', () => { this.drag = undefined; });
    el.addEventListener('dblclick', () => this.recenter());
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.base.dist = THREE.MathUtils.clamp(this.base.dist * (1 + Math.sign(e.deltaY) * 0.06), this.minDist, this.maxDist); }, { passive: false });

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    let last = performance.now();
    this.renderer.setAnimationLoop((t) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      updateTweens(t);
      for (const u of this.updaters) u(dt, t);
      this.updateCamera();
      this.composer.render();
    });
  }
  minDist = 1.2; maxDist = 4;
  /** Set the hero framing: look at `target` from yaw/pitch (radians) and distance. */
  frame(target: THREE.Vector3, pitch: number, dist: number, yaw = 0) { this.target.copy(target); this.base = { yaw, pitch, dist }; this.minDist = dist * 0.55; this.maxDist = dist * 1.4; }
  recenter() { const from = { ...this.offset }; void tween(500, (k) => { this.offset.yaw = from.yaw * (1 - k); this.offset.pitch = from.pitch * (1 - k); }); }
  private updateCamera() {
    const yaw = this.base.yaw + this.offset.yaw, pitch = THREE.MathUtils.clamp(this.base.pitch + this.offset.pitch, 0.25, 1.45);
    const d = this.base.dist;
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
