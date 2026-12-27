import * as THREE from 'three';
import { Stage } from './stage';
import { el, panel } from './ui';
import { Shell, Ctx } from '../games/shell';
import { Coach } from '../coach/coach';
import { Bankroll } from '../bank/bankroll';
import type { Realtime } from '../net/realtime';
import { fmt } from '../ui/hud';

/** Layout for games that bring their own controls: seat bars + 3D view on the left, game UI in the right column. */
export function legacyPage(root: HTMLElement, title: string, bank: Bankroll) {
  const page = el('div', 'tablepage legacy', '', root);
  const left = el('div', 'leftcol', '', page);
  panel(left, 'seatbar', `<span class="dot" style="background:#7a6a55"></span><span class="name">${title}</span><span class="right"></span>`);
  const wrap = el('div', 'stagewrap', '', left);
  const labels = el('div', 'labels', '', wrap);
  const viewBtn = el('button', 'btn2 viewbtn', '⟲ RECENTER', wrap);
  const bottom = panel(left, 'seatbar', `<span class="dot"></span><span class="name">${bank.me.username}</span><span class="right"></span>`);
  const upd = () => (bottom.querySelector('.right')!.textContent = fmt(bank.cash));
  bank.onChange(upd); upd();
  const right = el('div', 'rightcol', '', page);
  return { page, wrap, labels, viewBtn, right };
}

/** Run a Shell-based game inside the close-up stage. */
export function mountLegacy(stage: Stage, page: ReturnType<typeof legacyPage>, bank: Bankroll, rt: Realtime, make: (ctx: Ctx) => Shell, onLeave: () => void) {
  const coach = new Coach(page.right);
  const ctx: Ctx = { scene: stage.root, bank, coach, camera: stage.camera, rt, labelHost: page.labels };
  const sh = make(ctx);
  const s = sh.seatWorld();
  const d = s.pos.clone().sub(s.look);
  const dist = d.length();
  stage.frame(s.look, Math.asin(Math.min(0.99, d.y / dist)), dist * 0.92, Math.atan2(d.x, d.z));
  page.viewBtn.addEventListener('click', () => stage.recenter());
  stage.onUpdate((dt, t) => sh.update(dt, t));
  const cv = stage.renderer.domElement;
  const ray = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    stage.raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), stage.camera);
    return stage.raycaster;
  };
  cv.addEventListener('pointermove', (e) => sh.hover(ray(e)));
  cv.addEventListener('pointerleave', () => coach.explain(null));
  cv.addEventListener('pointerup', (e) => {
    if (!stage.isTap(e)) return;
    if (e.pointerType === 'touch') { sh.hover(ray(e)); setTimeout(() => coach.explain(null), 2600); }
    void sh.click(ray(e), e.button === 2 || stage.isLongPress(e));
  });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  sh.open(page.right, onLeave);
  return {
    shell: sh,
    /** Try to leave; returns false if the game refuses (round in progress). */
    leave(): boolean {
      if (!sh.active) return true;
      (page.right.querySelector('.g-leave') as HTMLButtonElement | null)?.click();
      return !sh.active;
    },
    dispose() {
      coach.explain(null);
      document.querySelectorAll('.tutorial, .tooltip').forEach((e) => e.parentElement?.removeChild(e));
    },
  };
}
