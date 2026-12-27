import { keepAwake } from '../../v2/perf';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makeDie, dieTop, dieRotationFor } from '../../assets/models';
import { tween } from '../../core/tween';

const K = 40; // physics units per meter (keeps tiny dice stable)

/** Physically simulated dice inside an axis-aligned box (table-local coords). */
export class DiceRoller {
  world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82 * K, 0) });
  dice: { mesh: THREE.Mesh; body: CANNON.Body }[] = [];
  private resolve?: (v: number[]) => void;
  private t = 0;
  private onHit?: () => void;
  constructor(parent: THREE.Object3D, private b: { minX: number; maxX: number; minZ: number; maxZ: number; floorY: number; wallH?: number }, count: number, private size = 0.019, color = '#c8102e', onHit?: () => void) {
    this.onHit = onHit;
    this.world.allowSleep = true;
    (this.world.solver as CANNON.GSSolver).iterations = 20;
    const dieMat = new CANNON.Material('die'), floorMat = new CANNON.Material('floor');
    this.world.addContactMaterial(new CANNON.ContactMaterial(dieMat, floorMat, { friction: 0.25, restitution: 0.45 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.2, restitution: 0.5 }));
    const plane = (pos: CANNON.Vec3, axis: CANNON.Vec3, angle: number) => {
      const body = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
      body.position.copy(pos); body.quaternion.setFromAxisAngle(axis, angle); this.world.addBody(body);
    };
    const s = (v: number) => v * K;
    plane(new CANNON.Vec3(0, s(b.floorY), 0), new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
    plane(new CANNON.Vec3(s(b.minX), 0, 0), new CANNON.Vec3(0, 1, 0), Math.PI / 2);
    plane(new CANNON.Vec3(s(b.maxX), 0, 0), new CANNON.Vec3(0, 1, 0), -Math.PI / 2);
    plane(new CANNON.Vec3(0, 0, s(b.minZ)), new CANNON.Vec3(0, 1, 0), 0);
    plane(new CANNON.Vec3(0, 0, s(b.maxZ)), new CANNON.Vec3(0, 1, 0), Math.PI);
    for (let i = 0; i < count; i++) {
      const mesh = makeDie(size, color);
      const body = new CANNON.Body({ mass: 1, material: dieMat, shape: new CANNON.Box(new CANNON.Vec3((size * K) / 2, (size * K) / 2, (size * K) / 2)), sleepSpeedLimit: 0.4, sleepTimeLimit: 0.4, linearDamping: 0.08, angularDamping: 0.08 });
      body.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => { if (Math.abs(e.contact.getImpactVelocityAlongNormal()) > K * 0.4) this.onHit?.(); });
      this.world.addBody(body);
      mesh.position.set((b.minX + b.maxX) / 2 + i * size * 2, b.floorY + size / 2, (b.minZ + b.maxZ) / 2);
      body.position.set(mesh.position.x * K, mesh.position.y * K, mesh.position.z * K);
      parent.add(mesh); this.dice.push({ mesh, body });
    }
  }
  get rolling() { return !!this.resolve; }
  /** Throw from `from` toward direction `dir` (table-local). */
  throw(from: THREE.Vector3, dir: THREE.Vector3, speed = 3.2): Promise<number[]> {
    this.t = 0;
    this.dice.forEach(({ body }, i) => {
      body.wakeUp();
      body.position.set((from.x + (i - 0.5) * this.size * 1.6) * K, from.y * K, (from.z + (Math.random() - 0.5) * this.size * 2) * K);
      const d = dir.clone().normalize().multiplyScalar(speed * (0.85 + Math.random() * 0.3) * K);
      body.velocity.set(d.x + (Math.random() - 0.5) * K * 0.4, d.y + K * (0.6 + Math.random() * 0.6), d.z + (Math.random() - 0.5) * K * 0.4);
      body.angularVelocity.set((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40);
      body.quaternion.setFromEuler(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    });
    return new Promise((r) => (this.resolve = r));
  }
  update(dt: number) {
    if (!this.resolve) return;
    keepAwake(300);
    this.world.step(1 / 120, dt, 8);
    this.t += dt;
    for (const { mesh, body } of this.dice) {
      mesh.position.set(body.position.x / K, body.position.y / K, body.position.z / K);
      mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    }
    const asleep = this.dice.every(({ body }) => body.sleepState === CANNON.Body.SLEEPING || (body.velocity.length() < 0.05 * K && body.angularVelocity.length() < 0.5));
    // cocked die (resting against a wall/other die) -> nudge it
    if ((asleep && this.t > 0.6) || this.t > 7) {
      const cocked = this.dice.find(({ mesh }) => { const up = new THREE.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion); return Math.max(Math.abs(up.x), Math.abs(up.y), Math.abs(up.z)) < 0.95; });
      if (cocked && this.t < 7) { cocked.body.wakeUp(); cocked.body.velocity.set(0, K * 0.5, 0); cocked.body.angularVelocity.set(8, 0, 8); return; }
      const r = this.resolve; this.resolve = undefined;
      r(this.dice.map(({ mesh }) => dieTop(mesh)));
    }
  }
  /** Scripted throw that lands on the given faces (used when the server decides the roll). */
  async animateTo(values: number[], from: THREE.Vector3, dir: THREE.Vector3, dist = 2.2) {
    const b = this.b, d = dir.clone().normalize();
    await Promise.all(this.dice.map(async ({ mesh }, i) => {
      const end = from.clone().addScaledVector(d, dist * (0.85 + Math.random() * 0.25));
      end.x = Math.max(b.minX + 0.05, Math.min(b.maxX - 0.05, end.x)); end.z = Math.max(b.minZ + 0.05, Math.min(b.maxZ - 0.05, end.z + (i - 0.5) * 0.08 + (Math.random() - 0.5) * 0.1));
      end.y = b.floorY + this.size / 2;
      const start = from.clone().add(new THREE.Vector3(0, 0, (i - 0.5) * 0.03));
      const qEnd = new THREE.Quaternion().setFromEuler(dieRotationFor(values[i])).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28));
      const spin = new THREE.Euler(Math.random() * 20 + 10, Math.random() * 10, Math.random() * 20 + 10);
      let lastBounce = 0;
      await tween(1500 + i * 120, (k) => {
        const e = 1 - Math.pow(1 - k, 2.2);
        mesh.position.lerpVectors(start, end, e);
        const h = Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) * 0.18; mesh.position.y = end.y + h;
        if (k < 0.85) mesh.rotation.set(spin.x * (1 - k) * k * 4, spin.y * k, spin.z * (1 - k) * k * 4); else mesh.quaternion.slerp(qEnd, (k - 0.85) / 0.15);
        if (h < 0.01 && k - lastBounce > 0.15) { lastBounce = k; this.onHit?.(); }
      }, (t) => t);
      mesh.quaternion.copy(qEnd);
    }));
  }
  /** Gather dice to a spot (e.g. in front of the stickman). */
  place(pos: THREE.Vector3) {
    this.dice.forEach(({ mesh, body }, i) => {
      mesh.position.set(pos.x + i * this.size * 1.4, pos.y + this.size / 2, pos.z);
      body.position.set(mesh.position.x * K, mesh.position.y * K, mesh.position.z * K);
      body.velocity.setZero(); body.angularVelocity.setZero();
    });
  }
}
