/** Small helpers shared by the mobile tables: card/chip images, the table frame, toasts, haptics. */
import type { Card } from '../cards/deck';
import type { Bankroll } from '../bank/bankroll';
import { cardCanvas, backCanvas } from '../art/cards';
import { chipCanvas } from '../art/chips';
import { el } from '../ui/dom';
import { fmt } from '../ui/fmt';
import { audio } from '../core/audio';

const urlCache = new Map<string, string>();
function shrink(src: HTMLCanvasElement, w: number, h: number, key: string) {
  const hit = urlCache.get(key); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d')!.drawImage(src, 0, 0, w, h);
  const u = c.toDataURL('image/png'); urlCache.set(key, u); return u;
}
export const cardUrl = (c: Card) => shrink(cardCanvas(c), 250, 350, `c${c.rank}${c.suit}`);
export const backUrl = () => shrink(backCanvas(), 250, 350, 'back');
export const chipUrl = (v: number) => shrink(chipCanvas(v), 160, 160, `chip${v}`);

/** A card element (face down if card is null). Flip it later with `reveal`. */
export function cardEl(c: Card | null, cls = ''): HTMLElement {
  const e = el('div', `mcard ${cls}`, `<div class="mc-in"><img class="mc-f" alt="" ${c ? `src="${cardUrl(c)}"` : ''}><img class="mc-b" alt="" src="${backUrl()}"></div>`);
  if (!c) e.classList.add('down');
  return e;
}
export function reveal(e: HTMLElement, c: Card) { (e.querySelector('.mc-f') as HTMLImageElement).src = cardUrl(c); e.classList.remove('down'); }

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const buzz = (ms: number | number[] = 12) => { try { navigator.vibrate?.(ms); } catch { /* not supported */ } };

export function mtoast(msg: string, kind: 'win' | 'lose' | '' = '', ms = 2200) {
  const t = el('div', `mtoast ${kind}`, msg, document.body);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => t.classList.remove('in'), ms); setTimeout(() => t.remove(), ms + 400);
}
/** Big result banner over the table. */
export function resultBanner(host: HTMLElement, net: number, label?: string) {
  const b = el('div', `mresult ${net > 0 ? 'win' : net < 0 ? 'lose' : 'push'}`, `<b>${label ?? (net > 0 ? 'YOU WIN' : net < 0 ? 'DEALER WINS' : 'PUSH')}</b>${net ? `<span>${net > 0 ? '+' : '−'}${fmt(Math.abs(net))}</span>` : ''}`, host);
  if (net > 0) { buzz([20, 40, 20]); audio.chip?.(6); }
  setTimeout(() => b.classList.add('out'), 1700); setTimeout(() => b.remove(), 2200);
}

export interface Action { id: string; label: string; gold?: boolean; rec?: boolean; disabled?: boolean; onClick: () => void }
/**
 * Mobile table frame: title bar, felt (game draws into `felt`), coach hint, bet line, chip tray and big action buttons.
 * Everything a thumb needs sits in the bottom third of the screen.
 */
export class MTable {
  root: HTMLElement; felt: HTMLElement; hintEl: HTMLElement; betEl: HTMLElement; tray: HTMLElement; actionsEl: HTMLElement;
  chip: number;
  constructor(host: HTMLElement, public bank: Bankroll, opts: { title: string; sub: string; chips: number[]; chip: number; onRules?: () => void; onBack: () => void }) {
    this.chip = opts.chip;
    this.root = el('div', 'mtable', `
      <div class="mt-head"><button class="mt-back" aria-label="Back to lobby">‹</button><div class="mt-title"><b>${opts.title}</b><small>${opts.sub}</small></div>${opts.onRules ? '<button class="mt-info" aria-label="Rules">i</button>' : '<span></span>'}</div>
      <div class="mt-felt"></div>
      <div class="mt-hint"></div>
      <div class="mt-bottom"><div class="mt-bet"></div><div class="mt-tray"></div><div class="mt-actions"></div></div>`, host);
    this.felt = this.root.querySelector('.mt-felt')!; this.hintEl = this.root.querySelector('.mt-hint')!;
    this.betEl = this.root.querySelector('.mt-bet')!; this.tray = this.root.querySelector('.mt-tray')!; this.actionsEl = this.root.querySelector('.mt-actions')!;
    this.root.querySelector('.mt-back')!.addEventListener('click', opts.onBack);
    this.root.querySelector('.mt-info')?.addEventListener('click', () => opts.onRules?.());
    this.hintEl.addEventListener('click', () => this.hintEl.classList.toggle('open'));
    this.setChips(opts.chips);
  }
  setChips(values: number[]) {
    this.tray.innerHTML = '';
    for (const v of values) {
      const b = el('button', `mchip ${v === this.chip ? 'sel' : ''}`, `<img alt="" src="${chipUrl(v)}"><span>${v >= 1000 ? `${v / 1000}K` : v}</span>`, this.tray);
      b.setAttribute('aria-label', `${fmt(v)} chip`);
      b.addEventListener('click', () => { this.chip = v; buzz(); audio.chip?.(1); this.tray.querySelectorAll('.mchip').forEach((x) => x.classList.toggle('sel', x === b)); });
    }
  }
  showTray(on: boolean) { this.tray.classList.toggle('hide', !on); }
  bet(text: string) { this.betEl.innerHTML = text; }
  hint(title: string, body = '') { this.hintEl.innerHTML = title ? `<b>💡 ${title}</b>${body ? `<span>${body}</span>` : ''}` : ''; this.hintEl.classList.toggle('empty', !title); }
  actions(list: Action[]) {
    this.actionsEl.innerHTML = '';
    for (const a of list) {
      const b = el('button', `mbtn ${a.gold ? 'gold' : ''} ${a.rec ? 'rec' : ''}`, a.label, this.actionsEl) as HTMLButtonElement;
      b.disabled = !!a.disabled; b.addEventListener('click', () => { buzz(); a.onClick(); });
    }
    this.actionsEl.dataset.n = String(list.length);
  }
  dispose() { this.root.remove(); }
}

/** Simple bottom-sheet dialog (rules, more bets…). */
export function sheet(title: string, html: string) {
  const back = el('div', 'msheet-back', `<div class="msheet"><div class="ms-grab"></div><h3>${title}</h3><div class="ms-body">${html}</div><button class="mbtn ms-close">Close</button></div>`, document.body);
  const close = () => { back.classList.remove('in'); setTimeout(() => back.remove(), 250); };
  requestAnimationFrame(() => back.classList.add('in'));
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  back.querySelector('.ms-close')!.addEventListener('click', close);
  return { el: back.querySelector('.ms-body') as HTMLElement, close };
}

export interface GameCtx { bank: Bankroll; host: HTMLElement; back: () => void }
export interface MGame { dispose(): void }

/** Show a chip with the amount on a bet spot (or clear it). */
export function spotChip(spot: HTMLElement, amount: number) {
  let c = spot.querySelector(':scope > .mspot') as HTMLElement | null;
  if (!amount) { c?.remove(); spot.classList.remove('bet'); return; }
  if (!c) c = el('span', 'mspot', '', spot);
  const v = [100000, 25000, 10000, 5000, 1000, 500, 100, 25, 5, 1].find((d) => amount >= d) ?? 1;
  c.style.backgroundImage = `url(${chipUrl(v)})`;
  c.textContent = amount >= 1e6 ? `${+(amount / 1e6).toFixed(1)}M` : amount >= 1000 ? `${+(amount / 1000).toFixed(1)}K` : String(amount);
  spot.classList.add('bet');
}
/** Tap to add, long-press (or right-click) to remove. */
export function onSpot(spot: HTMLElement, add: () => void, remove: () => void) {
  let timer = 0, long = false;
  spot.addEventListener('pointerdown', () => { long = false; timer = window.setTimeout(() => { long = true; buzz(30); remove(); }, 480); });
  const cancel = () => clearTimeout(timer);
  spot.addEventListener('pointerup', cancel); spot.addEventListener('pointerleave', cancel); spot.addEventListener('pointercancel', cancel);
  spot.addEventListener('click', (e) => { e.preventDefault(); if (long) return; buzz(); add(); });
  spot.addEventListener('contextmenu', (e) => { e.preventDefault(); remove(); });
}
