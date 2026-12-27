import * as THREE from 'three';
import type { Card } from '../cards/deck';
import { faceTexture } from './cards';
import { Stage } from './stage';
import { el } from './ui';

const SUIT: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const urlCache = new Map<string, string>();
/** Small, crisp image of a card face (downscaled from the high-res texture). */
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

interface Seen { card: Card; pos: THREE.Vector3 }
export interface CardZone { name: string; test: (x: number, z: number) => boolean }

/**
 * Readable "flat view" of the cards on the table: finds every face-up card in the scene,
 * clusters them into rows (dealer → board → you) and shows them large in an overlay.
 */
export class CardStrip {
  el: HTMLElement; private btn: HTMLButtonElement; private timer: ReturnType<typeof setInterval>; private sig = '';
  visible = localStorage.getItem('gf.cardstrip') !== '0';
  constructor(private stage: Stage, host: HTMLElement) {
    this.el = el('div', 'cardstrip hidden', '', host);
    this.btn = el('button', 'btn2 stripbtn', '', host) as HTMLButtonElement;
    this.btn.addEventListener('click', () => { this.visible = !this.visible; localStorage.setItem('gf.cardstrip', this.visible ? '1' : '0'); this.sig = ''; this.refresh(); });
    this.timer = setInterval(() => this.refresh(), 250);
    this.refresh();
  }
  dispose() { clearInterval(this.timer); this.el.parentElement?.removeChild(this.el); this.btn.parentElement?.removeChild(this.btn); }

  private collect(): Seen[] {
    const out: Seen[] = [];
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    this.stage.root.traverseVisible((o) => {
      const card = (o as unknown as { card?: Card | null }).card ?? (o.userData.card as Card | null | undefined);
      if (!card || o.userData.hidden) return;
      if ((o as unknown as { front?: unknown }).front === undefined && !(o as THREE.Mesh).isMesh) return;
      // face up = the card's local +Y points up in the world
      o.getWorldQuaternion(q);
      if (up.clone().applyQuaternion(q).y < 0.5) return;
      out.push({ card, pos: o.getWorldPosition(new THREE.Vector3()) });
    });
    return out;
  }
  private refresh() {
    this.btn.textContent = this.visible ? '▤ HIDE CARDS' : '▤ SHOW CARDS';
    const seen = this.collect();
    this.btn.classList.toggle('hidden', !seen.length);
    if (!this.visible || !seen.length) { this.el.classList.add('hidden'); this.sig = ''; return; }
    let rows: Seen[][] = [], names: string[] = [];
    // a table may declare named zones (in its own local coordinates)
    let zoneHost: THREE.Object3D | null = null;
    this.stage.root.traverse((o) => { if (!zoneHost && o.userData.cardZones) zoneHost = o; });
    if (zoneHost) {
      const host = zoneHost as THREE.Object3D; const zones = host.userData.cardZones as CardZone[];
      const by = new Map<string, Seen[]>();
      for (const s of seen) { const p = host.worldToLocal(s.pos.clone()); const z = zones.find((zz) => zz.test(p.x, p.z)); if (!z) continue; if (!by.has(z.name)) by.set(z.name, []); by.get(z.name)!.push(s); }
      for (const z of zones) { const r = by.get(z.name); if (r?.length) { r.sort((a, b) => a.pos.x - b.pos.x); rows.push(r); names.push(z.name); } }
      if (!rows.length) { this.el.classList.add('hidden'); this.sig = ''; return; }
    } else {
      // cluster by depth (z): rows farther from the player first
      seen.sort((a, b) => a.pos.z - b.pos.z);
      for (const s of seen) { const r = rows[rows.length - 1]; if (r && Math.abs(s.pos.z - r[r.length - 1].pos.z) < 0.09) r.push(s); else rows.push([s]); }
      for (const r of rows) r.sort((a, b) => a.pos.x - b.pos.x);
      names = rows.length === 1 ? ['On the table'] : rows.length === 2 ? ['Dealer', 'You'] : rows.map((_, i) => (i === 0 ? 'Dealer' : i === rows.length - 1 ? 'You' : 'Board'));
    }
    const sig = names.join('/') + rows.map((r) => r.map((s) => s.card.rank + s.card.suit).join(',')).join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    this.el.innerHTML = rows.map((r, i) => `<div class="cs-row"><div class="cs-name">${names[i]}</div><div class="cs-cards">${r.map((s) => `<img src="${cardImage(s.card)}" alt="${s.card.rank === 'T' ? '10' : s.card.rank}${SUIT[s.card.suit] ?? ''}" title="${s.card.rank === 'T' ? '10' : s.card.rank}${SUIT[s.card.suit] ?? ''}">`).join('')}</div></div>`).join('');
    this.el.classList.remove('hidden');
  }
}
