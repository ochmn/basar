import type { Vec2 } from '../types';

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, rate: number, dt: number): number => lerp(a, b, 1 - Math.exp(-rate * dt));

export const wrapAngle = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const approachAngle = (from: number, to: number, maxStep: number): number =>
  from + clamp(wrapAngle(to - from), -maxStep, maxStep);
export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);
export const distSq = (a: Vec2, b: Vec2): number => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export const limit = (v: Vec2, max: number): Vec2 => {
  const l = Math.hypot(v.x, v.z);
  if (l > max && l > 0) {
    v.x *= max / l;
    v.z *= max / l;
  }
  return v;
};
export const normalize = (v: Vec2): Vec2 => {
  const l = Math.hypot(v.x, v.z);
  if (l > 1e-6) {
    v.x /= l;
    v.z /= l;
  }
  return v;
};
export const centroid = (points: readonly { pos: Vec2 }[]): Vec2 => {
  const c = { x: 0, z: 0 };
  for (const p of points) {
    c.x += p.pos.x;
    c.z += p.pos.z;
  }
  const n = points.length || 1;
  c.x /= n;
  c.z /= n;
  return c;
};
