import * as THREE from 'three';
import { Shell, Ctx } from '../shell';
import { mats, stool } from '../../assets/models';
import { makeCanvas } from '../../assets/textures';

/** Base for screen-based machines (slots, video poker, video keno). */
export abstract class Machine extends Shell {
  protected useChips = false;
  screenW = 800; screenH = 600;
  cv: HTMLCanvasElement; g: CanvasRenderingContext2D; screenTex: THREE.CanvasTexture; screen: THREE.Mesh;
  protected credits = 0; // money loaded into the machine
  constructor(ctx: Ctx, at: THREE.Vector3, rotY: number, hue: number, topperText: string) {
    super(ctx, at, rotY);
    [this.cv, this.g] = makeCanvas(this.screenW, this.screenH);
    this.screenTex = new THREE.CanvasTexture(this.cv); this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const body = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setHSL(hue, 0.55, 0.22), metalness: 0.7, roughness: 0.28, clearcoat: 1 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.15, 0.62), body); cab.position.set(0, 0.575, 0); cab.castShadow = true; this.group.add(cab);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.75, 0.5), body); head.position.set(0, 1.5, -0.06); head.castShadow = true; this.group.add(head);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.56, 0.02), mats.chrome); bezel.position.set(0, 1.45, 0.195); this.group.add(bezel);
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.495), new THREE.MeshBasicMaterial({ map: this.screenTex, color: '#d8d8d8' }));
    this.screen.position.set(0, 1.45, 0.212); this.group.add(this.screen);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.32), mats.black); deck.position.set(0, 1.1, 0.4); deck.rotation.x = 0.25; this.group.add(deck);
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 16), new THREE.MeshStandardMaterial({ color: '#222', emissive: i === 5 ? '#33ff66' : i === 0 ? '#ff3333' : '#ffcc33', emissiveIntensity: 0.9 }));
      b.position.set(-0.3 + i * 0.12, 1.13, 0.43); b.rotation.x = 0.25; this.group.add(b);
    }
    // topper with glowing title
    const [tc, tx] = makeCanvas(512, 128);
    const grd = tx.createLinearGradient(0, 0, 512, 0); grd.addColorStop(0, `hsl(${hue * 360},80%,30%)`); grd.addColorStop(0.5, `hsl(${hue * 360},90%,55%)`); grd.addColorStop(1, `hsl(${hue * 360},80%,30%)`);
    tx.fillStyle = grd; tx.fillRect(0, 0, 512, 128); tx.fillStyle = '#fff6d0'; tx.font = 'bold 54px Georgia'; tx.textAlign = 'center'; tx.textBaseline = 'middle'; tx.shadowColor = '#fff'; tx.shadowBlur = 16; tx.fillText(topperText, 256, 66);
    const tt = new THREE.CanvasTexture(tc); tt.colorSpace = THREE.SRGBColorSpace;
    const topper = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 0.3), [mats.black, mats.black, mats.black, mats.black, new THREE.MeshBasicMaterial({ map: tt }), mats.black]);
    topper.position.set(0, 1.99, -0.04); this.group.add(topper);
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.12), mats.chrome); tray.position.set(0, 0.55, 0.33); this.group.add(tray);
    const st = stool(); st.position.set(0, 0, 0.95); this.group.add(st);
    this.top = 1.1;
    this.updaters.push((dt, t) => this.tick(dt, t));
  }
  seat() { return { pos: new THREE.Vector3(0, 1.62, 1.45), look: new THREE.Vector3(0, 1.42, 0.2) }; }
  /** Draw the attract/idle screen. */
  protected abstract attract(t: number): void;
  protected abstract render(t: number): void;
  protected tick(_dt: number, t: number) {
    if (this.active) { this.render(t); this.screenTex.needsUpdate = true; }
    else if (Math.floor(t / 1000) !== this.lastAttract) { this.lastAttract = Math.floor(t / 1000); this.attract(t); this.screenTex.needsUpdate = true; }
  }
  private lastAttract = -1;
  async click(ray: THREE.Raycaster) {
    const hit = ray.intersectObject(this.screen)[0];
    if (hit?.uv) this.screenClick(hit.uv.x * this.screenW, (1 - hit.uv.y) * this.screenH);
  }
  hover(_ray: THREE.Raycaster) { this.coach.explain(null); }
  protected screenClick(_x: number, _y: number) {}
  protected hasLiveBets() { return false; }
  /** Draw a rounded "button" on screen. */
  protected sbtn(x: number, y: number, w: number, h: number, label: string, color = '#c9a043', on = true) {
    const g = this.g; g.save(); g.globalAlpha = on ? 1 : 0.35;
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, color); gr.addColorStop(1, '#00000080');
    g.fillStyle = gr; g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill(); g.strokeStyle = '#fff8'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#fff'; g.font = `bold ${Math.min(26, h * 0.5)}px Georgia`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, x + w / 2, y + h / 2 + 1); g.restore();
  }
}
