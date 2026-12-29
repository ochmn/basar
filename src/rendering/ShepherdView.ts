import * as THREE from 'three';
import { clamp, damp } from '../utils/math';
import { worldMaterial } from './materials';
import { C } from './palette';
import { sculpt } from './sculpt';

export type Gesture = 'none' | 'whistle' | 'point' | 'call' | 'celebrate' | 'pet';

const DEEL = 0x2c5f8c;
const TRIM = 0xe7b84d;
const SKIN = 0xd9a077;

/** A young herder in a blue winter deel with an orange sash, felt boots and a red-tasselled hat. */
export class ShepherdView {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private arms: { shoulder: THREE.Group; elbow: THREE.Group; side: number }[] = [];
  private legs: THREE.Group[] = [];
  private phase = 0;
  private time = 0;
  private gesture: Gesture = 'none';
  private gestureT = 0;
  private blend = 0;

  constructor() {
    const mat = worldMaterial({ vertexColors: true }, { snow: 0.25, rim: 0.4 });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material = mat): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      return o;
    };
    // Robe: flared skirt, sash at the waist, broad shoulders, side-fastened front with golden trim
    const robe = sculpt()
      .cone([0, 0.42, 0], 0.72, 0.4, 0.27, DEEL, 0.1, 0.06)
      .ellipsoid([0, 1.27, 0], [0.31, 0.34, 0.23], DEEL, 0.14)
      .ellipsoid([0, 1.46, 0], [0.33, 0.14, 0.18], DEEL, 0.12)
      .paint((p, _n, c) => {
        const r = Math.hypot(p.x, p.z);
        if (p.y < 0.5) c.set(TRIM);
        else if (p.y > 1.0 && p.y < 1.15) c.set(0xe07a2c);
        else if (p.z > 0.05 && p.y >= 1.15) {
          // The flap crosses from the neck to the right shoulder, then runs down the side.
          const edge = 1.52 - (p.x + 0.02) * 0.95;
          if (Math.abs(p.y - edge) < 0.034 && p.x > -0.03) c.set(TRIM);
        } else if (p.z > 0 && p.y < 1.0 && Math.abs(p.x - 0.2 * (r / 0.3)) < 0.026) c.set(TRIM);
      })
      .build(0.026);
    this.body.add(mesh(robe));
    this.body.add(mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.13, 16).translate(0, 1.6, 0), worldMaterial({ color: TRIM }, { snow: 0 })));

    // Head
    this.head.position.set(0, 1.68, 0);
    const face = sculpt()
      .ellipsoid([0, 0.17, 0.01], [0.205, 0.225, 0.2], SKIN, 0.06)
      .ellipsoid([0, 0.13, 0.205], [0.032, 0.03, 0.03], 0xd1946b, 0.04)
      .ellipsoid([0.2, 0.15, 0], [0.035, 0.055, 0.035], SKIN, 0.03)
      .ellipsoid([-0.2, 0.15, 0], [0.035, 0.055, 0.035], SKIN, 0.03)
      .paint((p, _n, c) => {
        // Wind-burnt cheeks
        const cheek = Math.hypot(Math.abs(p.x) - 0.115, p.y - 0.105, (p.z - 0.17) * 0.6);
        if (cheek < 0.07) c.lerp(new THREE.Color(0xd0644e), 0.62 * (1 - cheek / 0.07));
        if (p.z > 0.12 && Math.hypot(p.x / 0.058, (p.y - 0.045 - Math.abs(p.x) * 0.25) / 0.011) < 1) c.set(0x8c3f33);
        if (p.z < 0.02 && p.y > 0.08) c.set(0x1f1815);
      })
      .build(0.024);
    this.head.add(mesh(face));
    const dark = new THREE.MeshLambertMaterial({ color: 0x17100d });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6).scale(1.35, 0.85, 0.6), dark);
      eye.position.set(s * 0.078, 0.172, 0.188);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.055, 3, 6).rotateZ(Math.PI / 2 - s * 0.12), dark);
      brow.position.set(s * 0.08, 0.225, 0.19);
      this.head.add(eye, brow);
    }
    // Hat: dark fur brim, blue silk crown rising to a point with a red knot
    const hat = sculpt()
      .cone([0, 0.29, 0], 0.13, 0.255, 0.25, 0x3a2a20, 0.05, 0.05)
      .cone([0, 0.38, 0], 0.27, 0.205, 0.025, 0x24507a, 0.05, 0.02)
      .ellipsoid([0, 0.67, 0], [0.042, 0.042, 0.042], C.red, 0.015)
      .rough(0.008, 16)
      .paint((p, _n, c) => { if (p.y > 0.42 && p.y < 0.45) c.set(TRIM); })
      .build(0.03);
    this.head.add(mesh(hat));
    const tassel = mesh(new THREE.ConeGeometry(0.035, 0.24, 6).translate(0, -0.12, 0), worldMaterial({ color: C.red }, { sway: 0.1, snow: 0 }));
    tassel.position.set(0, 0.66, -0.04);
    tassel.rotation.x = 0.75;
    this.head.add(tassel);
    this.body.add(this.head);

    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.31, 1.45, 0);
      shoulder.add(mesh(sculpt().limb([0, 0, 0], [0, -0.3, 0], 0.115, 0.1, DEEL, 0.04).build(0.042)));
      const elbow = new THREE.Group();
      elbow.position.y = -0.3;
      elbow.add(mesh(sculpt().limb([0, 0, 0], [0, -0.22, 0.02], 0.1, 0.105, DEEL, 0.03).limb([0, -0.26, 0.02], [0, -0.27, 0.02], 0.112, 0.112, TRIM, 0.015).ellipsoid([0, -0.36, 0.03], [0.062, 0.078, 0.062], SKIN, 0.02).build(0.034)));
      shoulder.add(elbow);
      this.body.add(shoulder);
      this.arms.push({ shoulder, elbow, side });

      const leg = new THREE.Group();
      leg.position.set(side * 0.135, 0.55, 0);
      // Gutal: tall boots with upturned toes
      leg.add(mesh(sculpt().limb([0, 0, 0], [0, -0.42, 0], 0.115, 0.1, 0x5b3324, 0.04).ellipsoid([0, -0.47, 0.07], [0.09, 0.075, 0.17], 0x6d3c29, 0.06).limb([0, -0.46, 0.2], [0, -0.38, 0.27], 0.05, 0.022, 0x6d3c29, 0.04)
        .paint((p, _n, c) => { if (Math.abs(p.y + 0.2) < 0.03) c.set(TRIM); }).build(0.036)));
      this.root.add(leg);
      this.legs.push(leg);
    }
    // Wooden staff in the right hand
    const staff = mesh(sculpt().limb([0, -0.85, 0], [0.02, 0.85, 0], 0.028, 0.024, C.wood, 0.02).limb([0.02, 0.85, 0], [0.13, 0.98, 0], 0.026, 0.02, C.wood, 0.03).build(0.024));
    staff.position.set(0, -0.36, 0.05);
    this.staff = staff;
    this.arms[1]!.elbow.add(staff);
    this.root.add(this.body);
    this.root.scale.setScalar(1.12);
  }

  private staff: THREE.Mesh;

  play(g: Gesture, seconds: number): void {
    this.gesture = g;
    this.gestureT = seconds;
  }

  update(dt: number, speed: number): void {
    this.time += dt;
    const t = this.time;
    this.gestureT -= dt;
    this.blend = damp(this.blend, this.gestureT > 0 ? 1 : 0, 9, dt);
    const g = this.gesture;
    const on = this.blend;
    const move = clamp(speed / 1.5, 0, 1);
    this.phase += dt * (3 + speed * 1.75) * move;
    const s = Math.sin(this.phase);
    this.legs[0]!.rotation.x = s * 0.72 * move;
    this.legs[1]!.rotation.x = -s * 0.72 * move;
    const jump = g === 'celebrate' ? Math.abs(Math.sin(t * 6)) * 0.16 * on : 0;
    this.root.children.forEach((c) => { if (c !== this.body) c.position.y = 0.55 + jump * 0.6; });
    this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.045 * move + Math.sin(t * 1.8) * 0.007 + jump;
    this.body.rotation.x = 0.13 * move + (g === 'pet' ? 0.08 * on : 0);
    this.body.rotation.z = g === 'pet' ? 0.13 * on : 0;
    this.body.rotation.y = s * 0.09 * move;
    this.head.rotation.set((g === 'pet' ? 0.12 : -0.05) * on, Math.sin(t * 0.55) * 0.28 * (1 - move) * (1 - on) - (g === 'pet' ? 0.75 * on : 0), 0);

    for (const a of this.arms) {
      const right = a.side > 0;
      let sx = (right ? -0.18 : s * 0.65) * move - (right ? 0.22 : 0);
      let sz = a.side * (right ? 0.2 : 0.13);
      let ex = right ? -0.42 : -0.22 - move * 0.4;
      const mix = (x: number, z: number, e: number): void => {
        sx += (x - sx) * on;
        sz += (z - sz) * on;
        ex += (e - ex) * on;
      };
      if (g === 'whistle' && !right) mix(-1.35, 0.35, -1.95);
      if (g === 'point' && !right) mix(-1.52, -0.12, -0.05);
      if (g === 'call' && !right) mix(-2.5 + Math.sin(t * 9) * 0.3, -0.35, -0.55 + Math.sin(t * 9) * 0.35);
      if (g === 'celebrate') mix(-2.75, a.side * 0.35 + Math.sin(t * 8) * 0.12, -0.2);
      if (g === 'pet' && !right) mix(-0.3 + Math.sin(t * 4) * 0.16, -1.32 + Math.sin(t * 4) * 0.07, -0.2);
      a.shoulder.rotation.set(sx, 0, sz);
      a.elbow.rotation.x = ex;
      if (right) this.staff.rotation.x = -(sx + ex) - this.body.rotation.x + (g === 'celebrate' ? on * 2.9 : 0);
    }
  }
}
