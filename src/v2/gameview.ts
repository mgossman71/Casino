import * as THREE from 'three';
import { Stage } from './stage';
import { Page, buttons, chipPicker, confirm2, toast2, el } from './ui';
import { Bankroll } from '../bank/bankroll';
import { chipStack, CHIP_T } from './chips';
import { CardMesh } from './cards';
import { tween, wait } from '../core/tween';
import { audio } from '../core/audio';
import { fmt } from '../ui/hud';

export interface GuideStep { text: string; waitFor?: string }
type Mode = 'off' | 'on' | 'guide';

/** Shared plumbing for close-up table games. */
export abstract class GameView {
  abstract id: string;
  chip = 1000;
  mode: Mode;
  labels = new Map<string, { pos: THREE.Vector3; html: string; cls: string }>();
  private labelEls = new Map<string, HTMLElement>();
  protected stacks = new Map<string, THREE.Group>();
  protected cards: CardMesh[] = [];
  private guide: GuideStep[] = []; private guideIdx = -1;
  private hintCache = { title: '', body: '' };
  private tip: HTMLElement;
  protected hoverTargets: THREE.Object3D[] = [];
  constructor(protected stage: Stage, protected page: Page, protected bank: Bankroll) {
    this.mode = 'on';
    this.tip = el('div', 'tip2 hidden', '', document.body);
    stage.onUpdate(() => this.renderLabels());
    page.viewBtn.addEventListener('click', () => stage.recenter());
    const cv = stage.renderer.domElement;
    cv.addEventListener('pointermove', (e) => this.onHover(e));
    cv.addEventListener('pointerleave', () => this.tip.classList.add('hidden'));
    cv.addEventListener('pointerup', (e) => {
      if (!stage.isTap(e)) return;
      if (e.pointerType === 'touch') { this.onHover(e); setTimeout(() => this.tip.classList.add('hidden'), 2600); }
      void this.onClick(e, e.button === 2 || stage.isLongPress(e));
    });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    page.coachMode.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => this.setMode(b.dataset.m as Mode)));
  }
  protected init(chips = [100, 500, 1000, 5000, 25000, 100000]) {
    this.mode = this.bank.coachOn(this.id) ? (this.bank.tutorialDone(this.id) ? 'on' : 'guide') : 'off';
    this.syncModeButtons();
    chipPicker(this.page.chips, chips, this.chip, (v) => { this.chip = v; audio.chip(1); });
    if (this.mode === 'guide') this.startGuide();
  }
  dispose() { this.tip.remove(); }
  abstract guideSteps(): GuideStep[];
  protected abstract onClick(e: PointerEvent, right: boolean): void | Promise<void>;
  protected explainAt(_e: PointerEvent): string | null { return null; }

  // ---------- coach ----------
  get coachOn() { return this.mode !== 'off'; }
  private syncModeButtons() { this.page.coachMode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b as HTMLButtonElement).dataset.m === this.mode)); }
  setMode(m: Mode) {
    this.mode = m; this.syncModeButtons(); this.bank.setCoach(this.id, m !== 'off');
    if (m === 'guide') this.startGuide(); else { this.guideIdx = -1; this.renderCoach(); }
  }
  hint(title: string, body: string) { this.hintCache = { title, body }; this.renderCoach(); }
  private renderCoach() {
    const b = this.page.coachBody;
    if (this.mode === 'off') { b.innerHTML = '<i>The coach stays quiet. Switch to Hints for advice, or Guided for a step-by-step lesson.</i>'; return; }
    let html = this.hintCache.title ? `<div style="font-family:Cinzel;font-size:17px;margin-bottom:4px">${this.hintCache.title}</div>${this.hintCache.body}` : '';
    if (this.mode === 'guide' && this.guideIdx >= 0) {
      const s = this.guide[this.guideIdx];
      html = `<div class="sub" style="margin:0 0 4px">LESSON ${this.guideIdx + 1} / ${this.guide.length}</div><div>${s.text}</div>${s.waitFor ? '' : '<div class="row2" style="margin-top:8px"><button class="btn2 gold" data-g="next">Next</button></div>'}` + (this.hintCache.title ? `<hr style="border-color:var(--line);margin:10px 0">${html}` : '');
    }
    b.innerHTML = html;
    b.querySelector('[data-g=next]')?.addEventListener('click', () => this.nextGuide());
  }
  private startGuide() { this.guide = this.guideSteps(); this.guideIdx = 0; this.renderCoach(); }
  private nextGuide() { this.guideIdx++; if (this.guideIdx >= this.guide.length) { this.guideIdx = -1; this.bank.setTutorialDone(this.id); this.setMode('on'); return; } this.renderCoach(); }
  event(name: string) { if (this.mode === 'guide' && this.guideIdx >= 0 && this.guide[this.guideIdx].waitFor === name) this.nextGuide(); }
  async warn(title: string, body: string) { if (!this.coachOn) return true; return confirm2(`⚠ ${title}`, body); }

  // ---------- hover tooltips ----------
  private onHover(e: PointerEvent) {
    const html = this.coachOn ? this.explainAt(e) : null;
    if (!html) { this.tip.classList.add('hidden'); return; }
    this.tip.innerHTML = html; this.tip.classList.remove('hidden');
    this.tip.style.left = `${e.clientX + 16}px`; this.tip.style.top = `${e.clientY + 16}px`;
  }

  // ---------- labels ----------
  setLabel(key: string, pos: THREE.Vector3 | null, html = '', cls = '') { if (!pos) this.labels.delete(key); else this.labels.set(key, { pos: pos.clone(), html, cls }); }
  private renderLabels() {
    for (const [k, e] of this.labelEls) if (!this.labels.has(k)) { e.remove(); this.labelEls.delete(k); }
    for (const [k, l] of this.labels) {
      let e = this.labelEls.get(k);
      if (!e) { e = el('div', 'lab', '', this.page.labels); this.labelEls.set(k, e); }
      if (e.innerHTML !== l.html) e.innerHTML = l.html;
      e.className = `lab ${l.cls}`;
      const s = this.stage.toScreen(l.pos);
      e.style.left = `${s.x}px`; e.style.top = `${s.y}px`; e.style.display = s.behind ? 'none' : '';
    }
  }

  // ---------- chips ----------
  protected showStack(key: string, amount: number, at: THREE.Vector3, label = true) {
    const old = this.stacks.get(key); if (old) this.stage.root.remove(old);
    if (amount <= 0) { this.stacks.delete(key); this.setLabel(`chip:${key}`, null); return; }
    const st = chipStack(amount); st.position.copy(at); this.stage.root.add(st); this.stacks.set(key, st);
    if (label) this.setLabel(`chip:${key}`, at.clone().add(new THREE.Vector3(0, CHIP_T * st.children.length + 0.02, 0.045)), fmt(amount), 'chip');
  }
  protected async payStack(key: string, win: number, at: THREE.Vector3, from: THREE.Vector3) {
    const st = chipStack(win); st.position.copy(from); this.stage.root.add(st); audio.chip(4);
    const to = at.clone().add(new THREE.Vector3(0.048, 0, 0));
    await tween(450, (k) => { st.position.lerpVectors(from, to, k); st.position.y += Math.sin(k * Math.PI) * 0.06; });
    this.stacks.set(`${key}:win`, st);
    this.setLabel(`chip:${key}:win`, to.clone().add(new THREE.Vector3(0, CHIP_T * st.children.length + 0.02, 0.045)), `+${fmt(win)}`, 'chip win');
  }
  protected async sweepStack(key: string, to: THREE.Vector3) {
    const st = this.stacks.get(key); if (!st) return;
    const from = st.position.clone(); audio.chip(3); this.setLabel(`chip:${key}`, null);
    await tween(420, (k) => st.position.lerpVectors(from, to, k));
    this.stage.root.remove(st); this.stacks.delete(key);
  }
  protected clearStacks() { for (const [k, s] of this.stacks) { this.stage.root.remove(s); this.setLabel(`chip:${k}`, null); } this.stacks.clear(); }

  // ---------- cards ----------
  async dealCard(card: import('../cards/deck').Card | null, to: THREE.Vector3, from: THREE.Vector3, rotY = 0, faceUp = true) {
    const m = new CardMesh(faceUp ? card : null);
    if (!faceUp) m.userData.hidden = card;
    const start = from.clone().add(new THREE.Vector3(0, 0.07, 0));
    m.position.copy(start); m.rotation.set(0, -0.45, Math.PI);
    this.stage.root.add(m); this.cards.push(m); audio.card();
    await tween(380, (k) => { m.position.lerpVectors(start, to, k); m.position.y += Math.sin(k * Math.PI) * 0.05; m.rotation.y = -0.45 + (rotY + 0.45) * k; m.rotation.z = faceUp ? Math.PI * (1 - k) : Math.PI; });
    await wait(50);
    return m;
  }
  async reveal(m: CardMesh) { const c = m.userData.hidden; if (!c) return; m.userData.hidden = null; audio.flip(); await m.flip(c); }
  async clearCards(to: THREE.Vector3) {
    if (!this.cards.length) return;
    const all = this.cards.splice(0); const fr = all.map((c) => c.position.clone()), rz = all.map((c) => c.rotation.z);
    await tween(420, (k) => all.forEach((c, i) => { c.position.lerpVectors(fr[i], to.clone().add(new THREE.Vector3(0, 0.07, 0)), k); c.rotation.z = rz[i] + (Math.PI - rz[i]) * k; }));
    all.forEach((c) => this.stage.root.remove(c));
  }
  protected actions(list: Parameters<typeof buttons>[1]) { buttons(this.page.actions, list); }
  protected betButtons(list: Parameters<typeof buttons>[1]) { buttons(this.page.betBtns, list); }
  protected toast = toast2;
  protected pushHistory(html: string) { const h = this.page.history; h.insertAdjacentHTML('afterbegin', html); while (h.children.length > 24) h.lastElementChild!.remove(); }
}
