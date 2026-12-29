import * as THREE from 'three';
import type { Sheep } from '../entities/Sheep';
import type { SheepColor } from '../types';
import { clamp, damp, lerp, lerpAngle } from '../utils/math';
import { walkHeight } from './ground';
import { worldMaterial } from './materials';
import { noise3, sculpt } from './sculpt';

const MAX = 32;
const BODY: Record<SheepColor, number> = { WHITE: 0xf6f0e2, BLACK_HEAD: 0xf3ecdc, BROWN: 0x86644c, SPOTTED: 0xf4eddd };
const FACE: Record<SheepColor, number> = { WHITE: 0xf1e6d0, BLACK_HEAD: 0x2e2a29, BROWN: 0x5f4636, SPOTTED: 0x6e4a35 };

interface Anim {
  phase: number;
  graze: number;
  rest: number;
  look: number;
  hop: number;
  seed: number;
}

/** Up to 32 sheep in six draw calls: every body part is one instanced mesh. */
export class FlockView {
  readonly group = new THREE.Group();
  private plain: THREE.InstancedMesh;
  private spotted: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private ears: THREE.InstancedMesh;
  private legs: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private ringAlpha = new Float32Array(MAX);
  private anim: Anim[] = [];
  private time = 0;

  constructor() {
    // Mongolian sheep: a deep woolly barrel on thin legs with a broad fat tail.
    const wool = (spots: boolean): THREE.BufferGeometry =>
      sculpt()
        .ellipsoid([0, 0.8, 0.02], [0.44, 0.4, 0.62], 0xffffff, 0.12)
        .ellipsoid([0, 0.86, 0.4], [0.36, 0.36, 0.3], 0xffffff, 0.12)
        .ellipsoid([0, 0.84, -0.36], [0.4, 0.38, 0.34], 0xffffff, 0.12)
        .ellipsoid([0, 0.74, -0.68], [0.2, 0.22, 0.13], 0xffffff, 0.1)
        .ellipsoid([0, 1.06, 0.55], [0.22, 0.24, 0.22], 0xffffff, 0.12)
        .rough(0.085, 5.2)
        .paint((p, n, c) => {
          c.setScalar(0.8 + 0.2 * clamp(n.y * 0.7 + 0.5, 0, 1) + noise3(p.x * 7, p.y * 7, p.z * 7) * 0.06);
          if (spots && noise3(p.x * 2.1 + 4, p.y * 2.1, p.z * 2.1) > 0.12) c.multiply(new THREE.Color(0x7a5238));
        })
        .build(0.08);
    const head = sculpt()
      .ellipsoid([0, 0, 0.12], [0.135, 0.145, 0.2], 0xffffff, 0.08)
      .ellipsoid([0, -0.06, 0.28], [0.095, 0.095, 0.12], 0xffffff, 0.08)
      .paint((p, _n, c) => {
        if (Math.hypot(Math.abs(p.x) - 0.118, p.y - 0.045, p.z - 0.2) < 0.038) c.set(0x0c0a09);
        else if (Math.hypot(Math.abs(p.x) - 0.04, p.y + 0.035, p.z - 0.395) < 0.024) c.set(0x3a2a26);
        else if (p.y > 0.09 && p.z < 0.12) c.setScalar(1);
      })
      .build(0.028);
    const ear = sculpt().ellipsoid([0.1, -0.02, 0], [0.12, 0.035, 0.06], 0xe9d9cc, 0.03).build(0.028);
    const leg = sculpt().limb([0, 0, 0], [0, -0.42, 0], 0.075, 0.05, 0xffffff, 0.03).ellipsoid([0, -0.47, 0.015], [0.058, 0.05, 0.07], 0x3b322c, 0.02).build(0.042);
    const mat = worldMaterial({ vertexColors: true }, { snow: 0.25, rim: 0.4 });
    const make = (g: THREE.BufferGeometry, n: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(g, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
      return m;
    };
    this.plain = make(wool(false), MAX);
    this.spotted = make(wool(true), MAX);
    this.heads = make(head, MAX);
    this.ears = make(ear, MAX * 2);
    this.legs = make(leg, MAX * 4);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.85, depthWrite: false });
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.72, 0.82, 32).rotateX(-Math.PI / 2), ringMat, MAX);
    this.rings.frustumCulled = false;
    this.rings.count = 0;
    this.group.add(this.rings);
  }

  setFlock(sheep: readonly Sheep[]): void {
    this.anim = sheep.map((s) => ({ phase: s.id * 1.7, graze: 0, rest: 0, look: 0, hop: 0, seed: s.id * 2.39 }));
    this.ringAlpha.fill(0);
    const c = new THREE.Color();
    let a = 0;
    let b = 0;
    for (const s of sheep) {
      const shade = 0.94 + (s.id % 5) * 0.025;
      c.set(BODY[s.color]).multiplyScalar(shade);
      if (s.color === 'SPOTTED') this.spotted.setColorAt(b++, c);
      else this.plain.setColorAt(a++, c);
      c.set(FACE[s.color]).multiplyScalar(shade);
      this.heads.setColorAt(s.id, c);
      for (let k = 0; k < 2; k++) this.ears.setColorAt(s.id * 2 + k, c);
      for (let k = 0; k < 4; k++) this.legs.setColorAt(s.id * 4 + k, c);
    }
    this.plain.count = a;
    this.spotted.count = b;
    this.heads.count = sheep.length;
    this.ears.count = sheep.length * 2;
    this.legs.count = sheep.length * 4;
    this.rings.count = sheep.length;
    for (const m of [this.plain, this.spotted, this.heads, this.ears, this.legs]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /** Little jump of joy when one gets home. */
  hop(id: number): void {
    const a = this.anim[id];
    if (a) a.hop = 1;
  }

  private root = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private out = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  private part(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rx: number, ry = 0, rz = 0, sx = 1): void {
    this.local.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(sx, 1, 1));
    mesh.setMatrixAt(i, this.out.multiplyMatrices(this.root, this.local));
  }

  update(dt: number, alpha: number, sheep: readonly Sheep[], marked: ReadonlySet<Sheep>): void {
    this.time += dt;
    let a = 0;
    let b = 0;
    for (const s of sheep) {
      const an = this.anim[s.id]!;
      const x = lerp(s.prev.x, s.pos.x, alpha);
      const z = lerp(s.prev.z, s.pos.z, alpha);
      const heading = lerpAngle(s.prevHeading, s.heading, alpha);
      const v = s.speed;
      const move = clamp(v / 0.8, 0, 1);
      const run = clamp((v - 2) / 2, 0, 1);
      an.phase += dt * (4 + v * 4.2) * move;
      const t = this.time + an.seed;
      const calm = move < 0.2 && s.fear < 0.15;
      const nibble = Math.sin(t * 0.33 + an.seed) > -0.25;
      an.graze = damp(an.graze, calm && nibble && s.state !== 'RESTING' ? 1 : 0, 3, dt);
      an.rest = damp(an.rest, s.state === 'RESTING' || (s.safe && calm && Math.sin(t * 0.11 + an.seed * 3) > 0.25) ? 1 : 0, 2.5, dt);
      an.look = damp(an.look, calm ? Math.sin(t * 0.6) * 0.5 : 0, 3, dt);
      an.hop = Math.max(0, an.hop - dt * 1.7);
      const hop = Math.sin(an.hop * Math.PI) * 0.55;
      const bounce = Math.abs(Math.sin(an.phase)) * (0.035 + run * 0.13) * move;
      const y = walkHeight(x, z) + (hop + bounce - an.rest * 0.32) * s.scale;
      const pitch = Math.sin(an.phase * 2) * 0.05 * move * (0.5 + run) - hop * 0.3;
      this.q.setFromEuler(this.e.set(pitch, heading, Math.sin(an.phase) * 0.045 * move, 'YXZ'));
      this.root.compose(this.p.set(x, y, z), this.q, this.s.setScalar(s.scale));

      const squash = 1 + Math.sin(t * 2.1) * 0.012;
      if (s.color === 'SPOTTED') this.part(this.spotted, b++, 0, 0, 0, 0, 0, 0, squash);
      else this.part(this.plain, a++, 0, 0, 0, 0, 0, 0, squash);

      // Lowering the head is a hinge at the shoulder, so it also travels forward and down.
      const g = an.graze * (1 - an.rest);
      const chew = Math.sin(t * 7) * 0.04 * g;
      const hx = Math.sin(an.look * (1 - g)) * 0.12;
      const hy = lerp(1.13, 0.4, g) + s.fear * 0.08 + Math.sin(an.phase * 2 + 0.5) * 0.03 * move;
      const hz = lerp(0.74, 0.86, g);
      const hrx = lerp(0.12, 0.95, g) + chew - s.fear * 0.2;
      const hry = an.look * (1 - g * 0.6);
      this.part(this.heads, s.id, hx, hy, hz, hrx, hry);
      const flick = Math.max(0, Math.sin(t * 2.3) - 0.9) * 5;
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        const c = Math.cos(hry);
        const sn = Math.sin(hry);
        const droop = 0.35 - s.fear * 0.5 + flick * k * 0.6;
        this.part(this.ears, s.id * 2 + k, hx + side * 0.115 * c, hy + 0.07, hz - side * 0.115 * sn + 0.03, 0, hry + (k ? 0 : Math.PI), -droop);
      }
      for (let k = 0; k < 4; k++) {
        const front = k < 2;
        const side = k % 2 ? 1 : -1;
        const swing = Math.sin(an.phase + (front === side > 0 ? 0 : Math.PI)) * (0.42 + run * 0.4) * move;
        const fold = an.rest * (front ? -1.35 : 1.35);
        this.part(this.legs, s.id * 4 + k, side * 0.2, 0.53, front ? 0.38 : -0.34, swing + fold);
      }

      const want = marked.has(s) ? 1 : 0;
      const ra = (this.ringAlpha[s.id] = damp(this.ringAlpha[s.id]!, want, 7, dt));
      const pulse = 1 + Math.sin(this.time * 4 + s.id) * 0.04;
      this.out.makeScale(ra * pulse * s.scale, 1, ra * pulse * s.scale).setPosition(x, walkHeight(x, z) + 0.07, z);
      this.rings.setMatrixAt(s.id, this.out);
    }
    for (const m of [this.plain, this.spotted, this.heads, this.ears, this.legs, this.rings]) m.instanceMatrix.needsUpdate = true;
  }
}
