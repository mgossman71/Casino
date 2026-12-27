type Ease = (t: number) => number;
export const easeInOut: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut: Ease = (t) => 1 - Math.pow(1 - t, 3);

interface Tw { t0: number; dur: number; fn: (k: number) => void; ease: Ease; done: () => void }
const active: Tw[] = [];
let now = 0;
export let speed = 1;
export function setSpeed(s: number) { speed = s; }

/** Animate over `ms`; fn receives eased progress 0..1. */
export function tween(ms: number, fn: (k: number) => void, ease: Ease = easeInOut): Promise<void> {
  return new Promise((done) => active.push({ t0: now, dur: Math.max(1, ms / speed), fn, ease, done }));
}
export const wait = (ms: number) => tween(ms, () => {});

export function updateTweens(t: number) {
  now = t;
  for (let i = active.length - 1; i >= 0; i--) {
    const tw = active[i];
    const k = Math.min(1, (t - tw.t0) / tw.dur);
    tw.fn(tw.ease(k));
    if (k >= 1) { active.splice(i, 1); tw.done(); }
  }
}

/** True while any tween is running (used to keep the frame rate up during animations). */
export const tweensActive = () => active.length > 0;
