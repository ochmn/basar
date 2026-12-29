import * as THREE from 'three';
import { MAP } from '../core/Config';
import type { Vec2 } from '../types';
import { clamp, damp, lerp } from '../utils/math';

export interface Shot {
  eye: THREE.Vector3;
  look: THREE.Vector3;
}

/** Turned a little off axis for the isometric look, little enough that left stays left. */
const YAW = 0.36;
const PITCH = 0.84;

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(28, 1, 1, 420);
  /** What the rig looks at right now. The shadow frustum follows it. */
  readonly look = new THREE.Vector3(-6, 0, 2);
  distance = 41;
  /** Zoom speed multiplier from the settings. */
  sensitivity = 1;
  private zoom = 41;
  private eye = new THREE.Vector3(0, 30, 40);
  private shot: Shot | null = null;
  private focus = { x: -8, z: 2 };
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    // Portrait screens need a wider lens to show the same steppe.
    this.camera.fov = w / h < 0.8 ? 42 : 28;
    this.camera.updateProjectionMatrix();
  }

  zoomBy(delta: number): void {
    this.zoom = clamp(this.zoom * Math.exp(delta * 0.0011 * this.sensitivity), 24, 78);
  }

  /** A fixed composition for menus and cinematics. Null hands control back to gameplay. */
  setShot(shot: Shot | null, cut = false): void {
    this.shot = shot;
    if (shot && cut) {
      this.eye.copy(shot.eye);
      this.look.copy(shot.look);
    }
  }

  /** Frames the shepherd and the dog, leaning towards whoever is further out. */
  follow(a: Vec2, b: Vec2): void {
    this.focus.x = lerp(a.x, b.x, 0.42);
    this.focus.z = lerp(a.z, b.z, 0.42);
  }

  update(dt: number): void {
    this.distance = damp(this.distance, this.zoom, 7, dt);
    if (this.shot) {
      const k = 1 - Math.exp(-2.4 * dt);
      this.eye.lerp(this.shot.eye, k);
      this.look.lerp(this.shot.look, k);
    } else {
      const loose = clamp((78 - this.distance) / 50, 0, 1);
      const x = clamp(this.focus.x, -MAP.halfX, MAP.halfX) * loose;
      const z = clamp(this.focus.z, -MAP.halfZ, MAP.halfZ) * loose + 2.8;
      const k = 1 - Math.exp(-2.6 * dt);
      this.look.lerp(new THREE.Vector3(x, 0.5, z), k);
      const flat = Math.cos(PITCH) * this.distance;
      this.eye.lerp(new THREE.Vector3(this.look.x + Math.sin(YAW) * flat, this.look.y + Math.sin(PITCH) * this.distance, this.look.z + Math.cos(YAW) * flat), 1 - Math.exp(-6 * dt));
    }
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.look);
  }

  /** Screen point (−1…1) to the ground plane. */
  pick(nx: number, ny: number): Vec2 | null {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const p = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    return p ? { x: p.x, z: p.z } : null;
  }

  /** Keyboard axes to world axes, so "up" is always up on screen. */
  static toWorld(x: number, y: number): Vec2 {
    const c = Math.cos(YAW);
    const s = Math.sin(YAW);
    return { x: x * c + y * s, z: -x * s + y * c };
  }
}
