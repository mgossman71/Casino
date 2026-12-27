import * as THREE from 'three';
import { tweensActive } from '../core/tween';

/**
 * Performance helpers shared by every 3D view:
 *  - a frame governor: full frame rate (capped at 60) only while something moves, a low idle rate otherwise
 *  - automatic quality: graphics tier from the GPU, stepped down if frames stay slow
 *  - software-rendering detection (remote desktops / VMs / disabled hardware acceleration)
 */
export type Tier = 'high' | 'medium' | 'low';

let awakeUntil = 0;
/** Ask for full frame rate for the next `ms` milliseconds (physics, spinning wheels, etc.). */
export function keepAwake(ms = 250) { awakeUntil = Math.max(awakeUntil, performance.now() + ms); }

let lastInput = 0;
// dragging, zooming and typing need full frame rate; a mouse just passing over the page does not
for (const ev of ['pointerdown', 'wheel', 'keydown', 'touchmove'] as const) addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true });
addEventListener('pointermove', (e) => { if (e.buttons) lastInput = performance.now(); }, { passive: true });

let softwareChecked: boolean | null = null;
/** True when WebGL is running on the CPU (SwiftShader, llvmpipe, Microsoft Basic Render...). */
export function isSoftwareRenderer(r: THREE.WebGLRenderer) {
  if (softwareChecked !== null) return softwareChecked;
  try {
    const gl = r.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
    softwareChecked = /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/.test(name);
  } catch { softwareChecked = false; }
  if (softwareChecked) warnSoftware();
  return softwareChecked;
}
function warnSoftware() {
  if (sessionStorage.getItem('gf.swwarn')) return;
  sessionStorage.setItem('gf.swwarn', '1');
  const b = document.createElement('div');
  b.className = 'perf-warn';
  b.innerHTML = 'Your browser is drawing 3D graphics without the graphics card, which is slow and uses a lot of CPU. Graphics are set to low. For smooth play, turn on <b>hardware acceleration</b> in your browser settings (or play on a computer with a graphics card). <button>OK</button>';
  b.querySelector('button')!.addEventListener('click', () => b.remove());
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 20000);
}

/** User override from the header (auto/high/low), stored per browser. */
export function qualitySetting(): 'auto' | 'high' | 'low' { const q = localStorage.getItem('gf.quality'); return q === 'high' || q === 'low' ? q : 'auto'; }

export function startTier(r: THREE.WebGLRenderer): Tier {
  const q = qualitySetting();
  if (q === 'low' || isSoftwareRenderer(r)) return 'low';
  if (q === 'auto' && isMobileDevice()) return 'medium';
  if (q === 'high') return 'high';
  // phones/tablets and very large screens start one step down; the governor adapts from there
  if (matchMedia('(pointer: coarse)').matches || screen.width * devicePixelRatio > 3800) return 'medium';
  return 'high';
}

/**
 * Decides when to draw a frame and adapts quality. Call `shouldRender(t)` from the animation loop;
 * it returns the dt to use, or 0 to skip this frame.
 */
export class Governor {
  tier: Tier;
  private lastFrame = 0;
  private slow = 0; private fast = 0;
  constructor(private renderer: THREE.WebGLRenderer, private apply: (tier: Tier) => void, public idleFps = 20, public busyFps = 60) {
    this.tier = startTier(renderer);
    apply(this.tier);
  }
  isBusy(now: number) { return tweensActive() || now < awakeUntil || now - lastInput < 1200; }
  shouldRender(now: number): number {
    const busy = this.isBusy(now);
    const fps = this.tier === 'low' ? Math.min(this.busyFps, busy ? 30 : this.idleFps) : busy ? this.busyFps : this.idleFps;
    const gap = now - this.lastFrame;
    if (gap < 1000 / fps - 3) return 0;
    this.lastFrame = now;
    if (busy && gap < 500) this.adapt(gap, fps);
    return Math.min(0.05, gap / 1000);
  }
  /** Step quality down when frames stay well below target; never steps up past the starting tier automatically. */
  private adapt(gap: number, fps: number) {
    if (qualitySetting() !== 'auto') return;
    const target = 1000 / fps;
    if (gap > target * 1.6) { this.slow++; this.fast = 0; } else { this.fast++; this.slow = Math.max(0, this.slow - 1); }
    if (this.slow > 45 && this.tier !== 'low') {
      this.tier = this.tier === 'high' ? 'medium' : 'low';
      this.slow = 0; this.apply(this.tier);
    }
  }
  dispose() { /* nothing to release yet */ void this.renderer; }
}

/** Pixel ratio per tier. */
export const dprFor = (tier: Tier, max = 2) => {
  // phones have small, very dense screens: render at 2x (cheap: a few MB) so it stays sharp
  if (isMobileDevice() && tier !== 'low') return Math.min(devicePixelRatio, 2);
  return Math.min(devicePixelRatio, tier === 'high' ? max : tier === 'medium' ? Math.min(max, 1.25) : 1);
};

/** Phones and tablets: far less graphics memory than a computer (iOS kills pages that use too much). */
export function isMobileDevice() {
  const f = localStorage.getItem('gf.mobile'); if (f === '1') return true; if (f === '0') return false; // test override
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900);
}

/** Free everything a 3D view used (geometry, materials, textures, render targets) and release the WebGL context. */
export function freeScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const seen = new Set<unknown>();
  const freeMat = (m: THREE.Material) => {
    if (seen.has(m)) return; seen.add(m);
    for (const v of Object.values(m)) if (v && (v as THREE.Texture).isTexture && !seen.has(v)) { seen.add(v); (v as THREE.Texture).dispose(); }
    m.dispose();
  };
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat) (Array.isArray(mat) ? mat : [mat]).forEach(freeMat);
    const rt = (o as unknown as { getRenderTarget?: () => THREE.WebGLRenderTarget }).getRenderTarget?.();
    rt?.dispose();
  });
  if (scene.environment) scene.environment.dispose();
  if (scene.background && (scene.background as THREE.Texture).isTexture) (scene.background as THREE.Texture).dispose();
  renderer.setAnimationLoop(null);
  renderer.dispose();
  renderer.forceContextLoss();
}

/**
 * Phone version of a scene's materials: keep each surface's colour texture but drop the bump,
 * shine and occlusion textures (two thirds of the texture memory) and the costly clearcoat shading.
 */
export function liteMaterials(root: THREE.Object3D) {
  const swap = new Map<THREE.Material, THREE.Material>();
  const drop = new Set<THREE.Texture>();
  const lite = (m: THREE.Material): THREE.Material => {
    let r = swap.get(m); if (r) return r;
    const s = m as THREE.MeshPhysicalMaterial;
    if (!(s.isMeshStandardMaterial)) { swap.set(m, m); return m; }
    const hadMetalMap = !!s.metalnessMap;
    for (const t of [s.normalMap, s.aoMap, s.roughnessMap, s.metalnessMap, s.clearcoatNormalMap, s.bumpMap]) if (t && t !== s.map) drop.add(t);
    r = new THREE.MeshStandardMaterial({
      color: s.color, map: s.map, emissive: s.emissive, emissiveMap: s.emissiveMap, emissiveIntensity: s.emissiveIntensity,
      roughness: hadMetalMap ? 0.55 : s.roughness, metalness: hadMetalMap ? 0 : s.metalness,
      transparent: s.transparent, opacity: s.opacity, side: s.side, alphaTest: s.alphaTest, depthWrite: s.depthWrite, envMapIntensity: s.envMapIntensity,
    });
    r.name = s.name; swap.set(m, r); return r;
  };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.material) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(lite) : lite(mesh.material);
  });
  for (const t of drop) t.dispose();
}
