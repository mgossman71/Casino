/** Shared coach UI: hint panel, mistake warnings, bet explainer tooltip, guided tutorial. */
export interface TutorialStep { text: string; highlight?: string; waitFor?: string }

export class Coach {
  enabled = true;
  private panel: HTMLDivElement;
  private tip: HTMLDivElement;
  private tutBox: HTMLDivElement;
  private steps: TutorialStep[] = []; private stepIdx = -1; private onTutDone?: () => void;

  constructor(root: HTMLElement) {
    this.panel = el('div', 'coach-panel hidden', root);
    this.tip = el('div', 'tooltip hidden', root);
    this.tutBox = el('div', 'tutorial hidden', root);
    const place = (e: PointerEvent) => { const x = Math.min(e.clientX + 16, innerWidth - 310); this.tip.style.left = Math.max(8, x) + 'px'; this.tip.style.top = Math.min(e.clientY + 16, innerHeight - 140) + 'px'; };
    addEventListener('pointermove', place); addEventListener('pointerdown', place);
  }
  setEnabled(on: boolean) { this.enabled = on; if (!on) this.panel.classList.add('hidden'); }

  /** Show the recommended move with a reason. */
  hint(title: string, body: string) {
    if (!this.enabled) return;
    this.panel.innerHTML = `<div class="coach-head">🎓 Coach</div><div class="coach-title">${title}</div><div class="coach-body">${body}</div>`;
    this.panel.classList.remove('hidden');
  }
  clearHint() { this.panel.classList.add('hidden'); }

  /** Ask before a sub-optimal move. Resolves true if the player proceeds anyway. */
  warn(title: string, body: string): Promise<boolean> {
    if (!this.enabled) return Promise.resolve(true);
    return new Promise((res) => {
      const m = el('div', 'modal-back', document.body);
      m.innerHTML = `<div class="modal warn"><h3>⚠️ ${title}</h3><p>${body}</p><div class="row"><button class="btn gold" data-a="0">Let me reconsider</button><button class="btn" data-a="1">Do it anyway</button></div></div>`;
      m.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { m.remove(); res(b.dataset.a === '1'); }));
    });
  }

  /** Bet explainer tooltip (hover over layout spots). */
  explain(html: string | null) {
    if (!html || !this.enabled) { this.tip.classList.add('hidden'); return; }
    this.tip.innerHTML = html; this.tip.classList.remove('hidden');
  }

  // ---- guided tutorial ----
  get tutorialActive() { return this.stepIdx >= 0; }
  startTutorial(steps: TutorialStep[], onDone?: () => void) { this.steps = steps; this.stepIdx = 0; this.onTutDone = onDone; this.renderStep(); }
  /** Game reports events (e.g. 'bet', 'deal', 'hit'); advances a step that waits for it. */
  event(name: string) {
    if (this.stepIdx < 0) return;
    if (this.steps[this.stepIdx].waitFor === name) this.next();
  }
  private next() {
    document.querySelectorAll('.tut-glow').forEach((e) => e.classList.remove('tut-glow'));
    this.stepIdx++;
    if (this.stepIdx >= this.steps.length) { this.stepIdx = -1; this.tutBox.classList.add('hidden'); this.onTutDone?.(); return; }
    this.renderStep();
  }
  private renderStep() {
    const s = this.steps[this.stepIdx];
    this.tutBox.innerHTML = `<div class="tut-count">Tutorial ${this.stepIdx + 1}/${this.steps.length}</div><p>${s.text}</p><div class="row">${s.waitFor ? '<i>Do the highlighted action to continue</i>' : '<button class="btn gold" data-n>Next</button>'}<button class="btn small" data-x>Skip tutorial</button></div>`;
    this.tutBox.classList.remove('hidden');
    this.tutBox.querySelector('[data-n]')?.addEventListener('click', () => this.next());
    this.tutBox.querySelector('[data-x]')!.addEventListener('click', () => { this.stepIdx = this.steps.length; this.next(); });
    document.querySelectorAll('.tut-glow').forEach((e) => e.classList.remove('tut-glow'));
    if (s.highlight) document.querySelectorAll(s.highlight).forEach((e) => e.classList.add('tut-glow'));
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); e.className = cls; parent?.appendChild(e); return e;
}
