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
export const dprFor = (tier: Tier, max = 2) => Math.min(devicePixelRatio, tier === 'high' ? max : tier === 'medium' ? Math.min(max, 1.25) : 1);
