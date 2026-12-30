import * as THREE from 'three';
import type { Bark } from '../audio/barks';
import { clamp, damp, wrapAngle } from '../utils/math';
import { furShells } from './fur';
import { worldMaterial } from './materials';
import { C } from './palette';
import { noise3, sculpt } from './sculpt';

export interface CanineLook {
  coat: number;
  under: number;
  leg: number;
  /** Basar's tan eyebrows, white chest and red collar. */
  bankhar: boolean;
  scale: number;
}

export const BASAR_LOOK: CanineLook = { coat: 0x1b1c20, under: 0x222123, leg: C.tan, bankhar: true, scale: 1.12 };
export const WOLF_LOOK: CanineLook = { coat: 0x82807a, under: 0xc7c0b0, leg: 0xb5ab98, bankhar: false, scale: 0.98 };

/** What the animation should express this frame. The rig blends towards it. */
export interface CaninePose {
  speed: number;
  sit: boolean;
  /** 0…1, tail wagging and a lifted head. */
  joy: number;
  /** Head down, stalking or sniffing. */
  low: number;
  alert: number;
  lookAt: THREE.Vector3 | null;
}

const material = (rim: number): THREE.MeshLambertMaterial => worldMaterial({ vertexColors: true }, { snow: 0.18, rim });

/** One jointed rig for the dog and the wolf. Only the sculpted parts differ. */
export class Canine {
  readonly root = new THREE.Group();
  private torso = new THREE.Group();
  private neck = new THREE.Group();
  private jaw = new THREE.Group();
  private ears: THREE.Group[] = [];
  private tail: THREE.Group[] = [];
  private legs: { hip: THREE.Group; knee: THREE.Group; front: boolean; side: number }[] = [];
  private phase = 0;
  private sit = 0;
  private low = 0;
  private joy = 0;
  /** Barks to come and just gone. `at` counts down and goes below zero. */
  private barks: (Bark & { tilt: number; done: boolean })[] = [];
  /** Strength of the bark that began in the last frame, otherwise 0. */
  barked = 0;
  private yaw = 0;
  private pitch = 0;
  private time = Math.random() * 10;
  private blinkIn = 2;
  private eyes: THREE.Mesh[] = [];

  constructor(private look: CanineLook) {
    const b = look.bankhar;
    const mat = material(b ? 0.2 : 0.25);
    const { coat, under } = look;
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material = mat): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = true;
      o.receiveShadow = true;
      return o;
    };
    // Local space of the torso: origin at the hips, +z forward.
    const w = b ? 1 : 0.78;
    const body = sculpt()
      .ellipsoid([0, 0, 0], [0.33 * w, 0.35 * w, 0.42], coat, 0.2)
      .ellipsoid([0, 0.02, 0.42], [0.33 * w, 0.35 * w, 0.5], coat, 0.25)
      .ellipsoid([0, 0.04, 0.92], [0.4 * w, 0.45 * w, 0.44], coat, 0.25)
      .ellipsoid([0, 0.24, 1.18], [0.33 * w, 0.36 * w, 0.3], coat, 0.22)
      .rough(b ? 0.032 : 0.022, 4.2)
      .paint((p, _n, c) => {
        if (b && p.z > 0.9) {
          const chest = Math.hypot(p.x / 0.16, (p.y + 0.02) / 0.27) + noise3(p.x * 8, p.y * 8, 3) * 0.12;
          c.lerp(new THREE.Color(0xe9dfcc), clamp((1.05 - chest) * 5, 0, 1));
        }
        if (!b && p.y < -0.12) c.lerp(new THREE.Color(under), clamp((-0.12 - p.y) * 7, 0, 1));
        if (!b && p.y > 0.2) c.multiplyScalar(0.72);
        // Fur catches light in long streaks
        c.multiplyScalar(1 + 0.45 * Math.max(0, noise3(p.x * 16, p.y * 16, p.z * 4)));
      })
      .build(0.046);
    this.torso.add(mesh(body), furShells(body, b ? 16 : 9, b ? 0.088 : 0.06));
    this.root.add(this.torso);

    // Head
    this.neck.position.set(0, 0.4, 1.24);
    const skull = sculpt()
      .ellipsoid([0, 0.1, 0.1], [b ? 0.29 : 0.23, b ? 0.26 : 0.2, 0.28], coat, 0.1)
      .ellipsoid([0, 0.0, 0.37], [b ? 0.155 : 0.11, b ? 0.135 : 0.1, 0.22], b ? C.tan : under, 0.12)
      .ellipsoid([0.13, -0.03, 0.2], [0.12, 0.12, 0.14], b ? C.tan : under, 0.1)
      .ellipsoid([-0.13, -0.03, 0.2], [0.12, 0.12, 0.14], b ? C.tan : under, 0.1)
      .rough(0.012, 9)
      .paint((p, _n, c) => {
        if (b) {
          // The two tan dots above the eyes that Mongolians call "four-eyed".
          if (Math.hypot(Math.abs(p.x) - 0.105, p.y - 0.265, (p.z - 0.27) * 0.8) < 0.062) c.set(0xd99a52);
          if (p.y > 0.07 && Math.abs(p.x) < 0.075 && p.z > 0.2) c.set(coat);
        } else if (p.y > 0.08) c.multiplyScalar(0.8);
      })
      .build(0.036);
    this.neck.add(mesh(skull), furShells(skull, 5, 0.022, 70, 0.1));
    const gloss = new THREE.MeshLambertMaterial({ color: 0x0b0b0d, emissive: 0x15110c });
    const nose = mesh(new THREE.SphereGeometry(b ? 0.058 : 0.042, 10, 8).scale(1.15, 0.85, 0.9), gloss);
    nose.position.set(0, b ? 0.07 : 0.055, b ? 0.58 : 0.57);
    this.neck.add(nose);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(b ? 0.05 : 0.032, 14, 10), b ? new THREE.MeshLambertMaterial({ color: 0x9a5420, emissive: 0x4a240a }) : new THREE.MeshBasicMaterial({ color: 0xe8c14a }));
      eye.position.set(s * (b ? 0.125 : 0.1), b ? 0.15 : 0.13, b ? 0.335 : 0.3);
      if (b) {
        // Warm amber iris, dark pupil and a small light from the sky.
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 8), new THREE.MeshBasicMaterial({ color: 0x0c0705 }));
        pupil.position.set(s * 0.004, 0, 0.024);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff4e0 }));
        glint.position.set(-0.012, 0.016, 0.052);
        eye.add(pupil, glint);
      }
      this.eyes.push(eye);
      this.neck.add(eye);

      const ear = new THREE.Group();
      ear.position.set(s * (b ? 0.22 : 0.14), b ? 0.24 : 0.25, 0.03);
      const g = b
        ? sculpt().ellipsoid([s * 0.05, -0.12, 0.02], [0.05, 0.17, 0.105], coat, 0.05).ellipsoid([0, 0, 0], [0.07, 0.06, 0.09], coat, 0.08).build(0.036)
        : sculpt().cone([0, -0.02, 0], 0.24, 0.085, 0.015, coat, 0.04, 0.012).build(0.032);
      ear.add(mesh(g));
      this.ears.push(ear);
      this.neck.add(ear);
    }
    // Lower jaw with the tongue
    this.jaw.position.set(0, -0.06, 0.22);
    this.jaw.add(mesh(sculpt().ellipsoid([0, -0.03, 0.12], [b ? 0.1 : 0.075, 0.045, 0.17], b ? 0xb07a42 : under, 0.05).build(0.034)));
    if (b) {
      const tongue = mesh(sculpt().ellipsoid([0, 0.015, 0.2], [0.05, 0.02, 0.12], 0xe0787a, 0.03).build(0.024), new THREE.MeshLambertMaterial({ vertexColors: true }));
      tongue.castShadow = false;
      this.jaw.add(tongue);
    }
    this.neck.add(this.jaw);
    this.torso.add(this.neck);

    if (b) {
      const collar = mesh(new THREE.TorusGeometry(0.37, 0.055, 8, 28), new THREE.MeshLambertMaterial({ color: 0xc23a28, emissive: 0x2c0803 }));
      collar.position.set(0, 0.3, 1.24);
      collar.rotation.x = 0.5;
      const bell = mesh(new THREE.SphereGeometry(0.072, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe9b93f, metalness: 0.75, roughness: 0.3, emissive: 0x3d2a05 }));
      bell.position.set(0, -0.37, 0.07);
      collar.add(bell);
      this.torso.add(collar);
    }

    // Tail: Basar carries a plume curled over his back, the wolf's hangs low.
    let parent: THREE.Object3D = this.torso;
    for (let i = 0; i < 3; i++) {
      const joint = new THREE.Group();
      joint.position.set(0, i ? 0 : 0.16, i ? -0.27 : -0.36);
      const r = b ? [0.1, 0.15, 0.13][i]! : [0.08, 0.1, 0.055][i]!;
      const r2 = b ? [0.15, 0.14, 0.05][i]! : [0.1, 0.08, 0.02][i]!;
      const plume = sculpt().limb([0, 0, 0], [0, 0, -0.27], r, r2, coat, 0.05).build(0.045);
      joint.add(mesh(plume), furShells(plume, b ? 13 : 8, b ? 0.09 : 0.055, 30, 0.3));
      parent.add(joint);
      parent = joint;
      this.tail.push(joint);
    }

    const thick = b ? 1 : 0.72;
    for (const front of [true, false]) {
      for (const side of [-1, 1]) {
        const hip = new THREE.Group();
        hip.position.set(side * (front ? 0.21 : 0.19) * w, front ? -0.1 : -0.04, front ? 0.98 : -0.04);
        const sock = (p: THREE.Vector3, _n: THREE.Vector3, c: THREE.Color): void => {
          c.set(coat).lerp(new THREE.Color(look.leg), clamp((-0.22 - p.y) * 9, 0, 1));
        };
        const upper = sculpt().limb([0, 0, 0], [0, -0.42, front ? 0.02 : -0.06], (front ? 0.145 : 0.17) * thick, 0.092 * thick, coat, 0.08).rough(0.015, 8);
        if (b) upper.paint(sock);
        hip.add(mesh(upper.build(0.045)));
        const knee = new THREE.Group();
        knee.position.set(0, -0.42, front ? 0.02 : -0.06);
        const lower = sculpt().limb([0, 0, 0], [0, -0.36, 0.02], 0.09 * thick, 0.078 * thick, look.leg, 0.05)
          .ellipsoid([0, -0.4, 0.07], [0.105 * thick, 0.068, 0.14 * thick], b ? 0xd09a5c : look.leg, 0.06);
        knee.add(mesh(lower.build(0.04)));
        hip.add(knee);
        this.torso.add(hip);
        this.legs.push({ hip, knee, front, side });
      }
    }
    this.root.scale.setScalar(look.scale);
  }

  /** Share of fur layers to draw, 0…1. Length stays the same. */
  setFur(share: number): void {
    this.root.traverse((o) => (o.userData.setDetail as ((s: number) => void) | undefined)?.(share));
  }

  /** Where his mouth is in the world. */
  muzzle(): THREE.Vector3 {
    return this.neck.localToWorld(new THREE.Vector3(0, -0.05, 0.62));
  }

  get barking(): boolean {
    return this.barks.length > 0;
  }

  bark(bout: readonly Bark[]): void {
    this.barks = bout.map((b) => ({ ...b, tilt: (Math.random() - 0.5) * 0.22, done: false }));
  }

  update(dt: number, pose: CaninePose, heading: number): void {
    this.time += dt;
    const t = this.time;
    const v = pose.speed / this.look.scale;
    this.sit = damp(this.sit, pose.sit && v < 0.4 ? 1 : 0, 6, dt);
    this.low = damp(this.low, pose.low, 5, dt);
    this.joy = damp(this.joy, pose.joy, 6, dt);
    // Each bark: draw back for a breath, snap the jaw open and throw the chest forward, then settle.
    let draw = 0;
    let open = 0;
    let heave = 0;
    let tilt = 0;
    this.barked = 0;
    for (const b of this.barks) {
      b.at -= dt;
      const s = -b.at;
      if (s < 0) draw = Math.max(draw, clamp(1 + s / 0.11, 0, 1) * b.power);
      else {
        if (!b.done) this.barked = b.power;
        b.done = true;
        const o = clamp(s / 0.03, 0, 1) * Math.exp(-Math.max(0, s - 0.09) / 0.045) * b.power;
        const h = clamp(s / 0.045, 0, 1) * Math.exp(-Math.max(0, s - 0.06) / 0.085) * b.power;
        open = Math.max(open, o);
        if (h > heave) [heave, tilt] = [h, b.tilt * h];
      }
    }
    if (this.barks.length) this.barks = this.barks.filter((b) => b.at > -0.45);
    const move = clamp(v / 1.2, 0, 1);
    const run = clamp((v - 3) / 2.8, 0, 1);
    this.phase += dt * (3.4 + v * (1.95 - run * 0.55)) * move;
    const ph = this.phase;

    // Trot pairs diagonals, a gallop pairs front and hind.
    const amp = (0.34 + run * 0.52) * move;
    for (const l of this.legs) {
      const trot = l.front === l.side > 0 ? 0 : Math.PI;
      const gallop = (l.front ? 0 : Math.PI * 0.85) + l.side * 0.28;
      const a = ph + trot * (1 - run) + gallop * run;
      const swing = Math.sin(a) * amp;
      const lift = Math.max(0, Math.cos(a)) * (0.65 + run * 0.6) * move;
      const crouch = this.low * 0.32;
      const s = this.sit;
      if (l.front) {
        l.hip.rotation.x = -swing + s * 0.62 - crouch;
        l.knee.rotation.x = lift * 0.9 + crouch * 1.8;
      } else {
        l.hip.rotation.x = -swing * 1.05 - s * 0.72 - crouch;
        l.knee.rotation.x = lift * 1.05 + s * 1.62 + crouch * 1.7;
      }
      l.hip.rotation.z = -l.side * s * (l.front ? 0.02 : 0.24);
    }
    const still = 1 - move;
    const breathe = Math.sin(t * (2 + run * 6)) * 0.012;
    const bob = Math.abs(Math.sin(ph)) * 0.05 * move * (1 - run) + (Math.sin(ph + 0.6) * 0.09 + 0.06) * run;
    const stand = 0.93;
    this.torso.position.set(0, stand + bob + breathe - this.sit * 0.47 - this.low * 0.13 + heave * 0.03 - draw * 0.02, -0.5 - this.sit * 0.12 + (heave * 0.09 - draw * 0.06) * (0.4 + 0.6 * still));
    this.neck.position.z = 1.24 + heave * 0.07 - draw * 0.04;
    this.torso.rotation.x = -this.sit * 0.62 + Math.sin(ph + 1.2) * 0.13 * run + this.low * 0.03 - heave * 0.1 + draw * 0.04;
    this.torso.rotation.z = Math.sin(ph) * 0.03 * move + Math.sin(t * 13) * 0.045 * this.joy;

    // Head follows interest within what a neck allows
    let yaw = Math.sin(t * 0.42) * 0.22 * (1 - move);
    let pitch = 0;
    if (pose.lookAt) {
      const dx = pose.lookAt.x - this.root.position.x;
      const dz = pose.lookAt.z - this.root.position.z;
      yaw = clamp(wrapAngle(Math.atan2(dx, dz) - heading), -1.15, 1.15);
      pitch = -0.12;
    }
    this.yaw = damp(this.yaw, yaw, 7, dt);
    this.pitch = damp(this.pitch, pitch, 6, dt);
    this.neck.rotation.set(
      this.pitch + this.sit * 0.56 + this.low * 0.55 - run * 0.08 - heave * 0.4 + draw * 0.2 - this.joy * 0.12 - Math.sin(ph * 2) * 0.05 * move,
      this.yaw,
      Math.sin(t * 0.7) * 0.05 + this.joy * Math.sin(t * 5) * 0.12 + tilt,
    );
    const pant = run * 0.5 + this.joy * 0.55;
    this.jaw.rotation.x = Math.max(open * 0.95, pant * (0.3 + 0.13 * Math.sin(t * 13)) * (1 - draw));

    const b = this.look.bankhar;
    const flick = Math.max(0, Math.sin(t * 1.9) - 0.94) * 9;
    this.ears.forEach((e, i) => {
      const s = i ? 1 : -1;
      if (b) e.rotation.set(-run * 0.5 + Math.sin(ph * 2) * 0.16 * move, 0, s * (0.12 + pose.alert * 0.55 + run * 0.4 + flick * 0.3 * i + heave * 0.5 - draw * 0.1));
      else e.rotation.set(-0.2 - run * 0.65, 0, -s * (0.12 + this.low * 0.3));
    });

    const wag = Math.sin(t * (b ? 12 : 3)) * (b ? 0.12 + this.joy * 0.62 : 0.08) + Math.sin(ph) * 0.12 * move;
    const curl = b ? 0.92 - run * 0.42 - this.sit * 0.35 : -0.72 + run * 0.6;
    this.tail.forEach((j, i) => {
      j.rotation.x = curl * (i ? (b ? 0.95 : 0.12) : 1) + heave * 0.14;
      j.rotation.y = wag * (i ? 0.55 : 1);
    });

    this.blinkIn -= dt;
    if (this.blinkIn < -0.11) this.blinkIn = 1.6 + Math.random() * 3.5;
    for (const e of this.eyes) e.scale.y = this.blinkIn < 0 ? 0.12 : 1 - open * 0.35;
  }
}
