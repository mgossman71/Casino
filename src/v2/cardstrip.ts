import * as THREE from 'three';
import type { Card } from '../cards/deck';
import { faceTexture, backTexture } from './cards';
import { Stage } from './stage';
import { el } from './ui';

const SUIT: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const urlCache = new Map<string, string>();
/** Small, crisp image of a card face (downscaled from the high-res texture). */
let backUrl = '';
function backImage(): string {
  if (!backUrl) { const cv = document.createElement('canvas'); cv.width = 240; cv.height = 336; const g = cv.getContext('2d')!; g.beginPath(); g.roundRect(0, 0, 240, 336, 14); g.clip(); g.drawImage(backTexture().image as HTMLCanvasElement, 0, 0, 240, 336); backUrl = cv.toDataURL('image/png'); }
  return backUrl;
}
function cardImage(c: Card): string {
  const joker = (c as { joker?: boolean }).joker;
  const key = joker ? 'JK' : c.rank + c.suit;
  let u = urlCache.get(key);
  if (!u) {
    const src = faceTexture(c).image as HTMLCanvasElement;
    const cv = document.createElement('canvas'); cv.width = 240; cv.height = 336;
    const g = cv.getContext('2d')!; g.imageSmoothingQuality = 'high';
    g.beginPath(); g.roundRect(0, 0, 240, 336, 14); g.clip(); g.drawImage(src, 0, 0, 240, 336);
    u = cv.toDataURL('image/png'); urlCache.set(key, u);
  }
  return u;
}

interface Seen { card: Card | null; pos: THREE.Vector3 }
export interface CardZone { name: string; test: (x: number, z: number) => boolean }

/**
 * Readable "flat view" of the cards on the table: finds every face-up card in the scene,
 * clusters them into rows (dealer → board → you) and shows them large in an overlay.
 */
export class CardStrip {
  el: HTMLElement; top: HTMLElement; private size: HTMLElement; private btn: HTMLButtonElement; private timer: ReturnType<typeof setInterval>; private sig = '';
  visible = localStorage.getItem('gf.cardstrip') !== '0';
  constructor(private stage: Stage, host: HTMLElement) {
    this.el = el('div', 'cardstrip mine hidden', '', host);
    this.top = el('div', 'cardstrip others hidden', '', host);
    this.btn = el('button', 'btn2 stripbtn', '', host) as HTMLButtonElement;
    // card size slider (shared by every hand, remembered per browser)
    this.size = el('label', 'stripsize', `<span>Card size</span><input type="range" min="40" max="140" step="2">`, host);
    const range = this.size.querySelector('input') as HTMLInputElement;
    const saved = Number(localStorage.getItem('gf.cardsize')) || (matchMedia('(max-width: 860px)').matches ? 50 : 78);
    range.value = String(saved); host.style.setProperty('--card-w', `${saved}px`);
    range.addEventListener('input', () => { host.style.setProperty('--card-w', `${range.value}px`); localStorage.setItem('gf.cardsize', range.value); });
    this.btn.addEventListener('click', () => { this.visible = !this.visible; localStorage.setItem('gf.cardstrip', this.visible ? '1' : '0'); this.sig = ''; this.refresh(); });
    this.timer = setInterval(() => this.refresh(), 250);
    this.refresh();
  }
  dispose() { clearInterval(this.timer); this.el.parentElement?.removeChild(this.el); this.top.parentElement?.removeChild(this.top); this.size.parentElement?.removeChild(this.size); this.btn.parentElement?.removeChild(this.btn); }

  private collect(): Seen[] {
    const out: Seen[] = [];
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    this.stage.root.traverseVisible((o) => {
      // a card is either a v2 CardMesh (has .front) or a mesh tagged with userData.card (null = face down)
      const isV2 = (o as unknown as { front?: unknown }).front !== undefined;
      if (!isV2 && !('card' in o.userData)) return;
      if (o.userData.folded) return;
      if (isV2 && o.parent && (o.parent as unknown as { front?: unknown }).front !== undefined) return;
      const card = isV2 ? (o as unknown as { card: Card | null }).card : (o.userData.card as Card | null);
      o.getWorldQuaternion(q);
      const faceUp = up.clone().applyQuaternion(q).y > 0.5;
      out.push({ card: faceUp && card && !o.userData.hidden ? card : null, pos: o.getWorldPosition(new THREE.Vector3()) });
    });
    return out;
  }
  private refresh() {
    this.btn.textContent = this.visible ? '▤ HIDE CARDS' : '▤ SHOW CARDS';
    const seen = this.collect();
    const anyUp = seen.some((s) => s.card);
    this.btn.classList.toggle('hidden', !anyUp);
    this.size.classList.toggle('hidden', !anyUp || !this.visible);
    if (!this.visible || !anyUp) { this.el.classList.add('hidden'); this.top.classList.add('hidden'); this.sig = ''; return; }
    let rows: Seen[][] = [], names: string[] = [];
    // a table may declare named zones (in its own local coordinates)
    let zoneHost: THREE.Object3D | null = null;
    this.stage.root.traverse((o) => { if (!zoneHost && o.userData.cardZones) zoneHost = o; });
    if (zoneHost) {
      const host = zoneHost as THREE.Object3D; const zones = host.userData.cardZones as CardZone[];
      const by = new Map<string, Seen[]>();
      for (const s of seen) { const p = host.worldToLocal(s.pos.clone()); const z = zones.find((zz) => zz.test(p.x, p.z)); if (!z) continue; if (!by.has(z.name)) by.set(z.name, []); by.get(z.name)!.push(s); }
      for (const z of zones) { const r = by.get(z.name); if (r?.length) { r.sort((a, b) => a.pos.x - b.pos.x); rows.push(r); names.push(z.name); } }
      if (!rows.length) { this.el.classList.add('hidden'); this.top.classList.add('hidden'); this.sig = ''; return; }
    } else {
      // cluster by depth (z): rows farther from the player first
      seen.sort((a, b) => a.pos.z - b.pos.z);
      for (const s of seen) { const r = rows[rows.length - 1]; if (r && Math.abs(s.pos.z - r[r.length - 1].pos.z) < 0.09) r.push(s); else rows.push([s]); }
      for (const r of rows) r.sort((a, b) => a.pos.x - b.pos.x);
      names = rows.length === 1 ? ['On the table'] : rows.length === 2 ? ['Dealer', 'You'] : rows.map((_, i) => (i === 0 ? 'Dealer' : i === rows.length - 1 ? 'You' : 'Board'));
    }
    const key = (s: Seen) => (s.card ? s.card.rank + s.card.suit : 'X');
    const sig = names.join('/') + rows.map((r) => r.map(key).join(',')).join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    const img = (c: Card | null) => (c ? `<img src="${cardImage(c)}" alt="${c.rank === 'T' ? '10' : c.rank}${SUIT[c.suit] ?? ''}" title="${c.rank === 'T' ? '10' : c.rank}${SUIT[c.suit] ?? ''}">` : `<img class="back" src="${backImage()}" alt="face-down card" title="Face down">`);
    const row = (name: string, r: Seen[], cls = '') => `<div class="cs-row ${cls}"><div class="cs-name">${name}</div><div class="cs-cards">${r.map((x) => img(x.card)).join('')}</div></div>`;
    const kind = (n: string) => (n === 'You' ? 'mine' : n === 'Board' || n === 'Community' ? 'board' : 'other');
    // top: dealer and other players · bottom: shared board + YOUR hand (clearly separated)
    const others = rows.map((r, i) => ({ r, n: names[i] })).filter((x) => kind(x.n) === 'other');
    const board = rows.map((r, i) => ({ r, n: names[i] })).filter((x) => kind(x.n) === 'board');
    const mine = rows.map((r, i) => ({ r, n: names[i] })).filter((x) => kind(x.n) === 'mine');
    this.top.innerHTML = others.map((x) => row(x.n === 'Dealer' ? 'Dealer' : x.n, x.r)).join('');
    this.top.classList.toggle('hidden', !others.length);
    this.el.innerHTML = board.map((x) => row(`${x.n} · shared`, x.r, 'board')).join('') + mine.map((x) => row('Your hand', x.r, 'you')).join('');
    this.el.classList.toggle('hidden', !board.length && !mine.length);
  }
}
