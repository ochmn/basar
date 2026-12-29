import { BRIDGE, MAP, PEN, riverCenterX, RIVER } from '../core/Config';
import type { MapLayout } from '../core/MapLayout';
import type { Vec2 } from '../types';
import { clamp } from '../utils/math';

const W = MAP.halfX * 2 + 1;
const H = MAP.halfZ * 2 + 1;
const N = W * H;
const CLEARANCE = 0.72;
const DIRS: readonly (readonly [number, number, number])[] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

const segDist = (x: number, z: number, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
};

/** Binary heap over cell indices, ordered by an external key array. */
class CellHeap {
  private items: number[] = [];
  constructor(private key: Float32Array) {}
  get size(): number {
    return this.items.length;
  }
  clear(): void {
    this.items.length = 0;
  }
  push(cell: number): void {
    const a = this.items;
    let i = a.push(cell) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.key[a[p]!]! <= this.key[cell]!) break;
      a[i] = a[p]!;
      i = p;
    }
    a[i] = cell;
  }
  pop(): number {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && this.key[a[c + 1]!]! < this.key[a[c]!]!) c++;
        if (this.key[a[c]!]! >= this.key[last]!) break;
        a[i] = a[c]!;
        i = c;
      }
      a[i] = last;
    }
    return top;
  }
}

/**
 * One-metre navigation grid. A* serves the dog, the shepherd and the wolf. A Dijkstra field rooted inside
 * the pen gives the way home from any cell, over the bridge included.
 */
export class NavGrid {
  private walk = new Uint8Array(N);
  private nearWall = new Float32Array(N);
  private home = new Float32Array(N).fill(Infinity);
  private homeDir = new Float32Array(N * 2);
  private g = new Float32Array(N);
  private f = new Float32Array(N);
  private from = new Int32Array(N);
  private closed = new Uint8Array(N);
  private heap = new CellHeap(this.f);

  constructor(layout: MapLayout) {
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const x = i - MAP.halfX;
        const z = j - MAP.halfZ;
        let clear = Math.min(MAP.halfX - Math.abs(x) + 0.3, MAP.halfZ - Math.abs(z) + 0.3);
        for (const c of layout.circles) clear = Math.min(clear, Math.hypot(x - c.x, z - c.z) - c.r);
        for (const s of layout.segments) clear = Math.min(clear, segDist(x, z, s.a, s.b));
        const river = Math.abs(x - riverCenterX(z)) - RIVER.halfWidth;
        clear = Math.min(clear, Math.abs(z - BRIDGE.z) < BRIDGE.halfWidth ? Math.max(river, BRIDGE.halfWidth - Math.abs(z - BRIDGE.z)) : river);
        const k = j * W + i;
        this.walk[k] = clear > CLEARANCE ? 1 : 0;
        this.nearWall[k] = clear < 2 ? (2 - clear) * 0.7 : 0;
      }
    }
    this.buildHomeField();
  }

  private cell(p: Vec2): number {
    const i = clamp(Math.round(p.x) + MAP.halfX, 0, W - 1);
    const j = clamp(Math.round(p.z) + MAP.halfZ, 0, H - 1);
    return j * W + i;
  }

  private center(k: number): Vec2 {
    return { x: (k % W) - MAP.halfX, z: Math.floor(k / W) - MAP.halfZ };
  }

  isWalkable(p: Vec2): boolean {
    return this.walk[this.cell(p)] === 1;
  }

  /** Path length to the pen, or Infinity when no way home exists. */
  homeDistance(p: Vec2): number {
    return this.home[this.nearestWalkable(this.cell(p))]!;
  }

  /** Smoothed unit direction that leads home from `p`. */
  homeDirection(p: Vec2): Vec2 {
    const fx = clamp(p.x + MAP.halfX, 0, W - 1.001);
    const fz = clamp(p.z + MAP.halfZ, 0, H - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    let x = 0;
    let z = 0;
    for (let b = 0; b < 2; b++) {
      for (let a = 0; a < 2; a++) {
        const k = (j + b) * W + i + a;
        const w = (a ? tx : 1 - tx) * (b ? tz : 1 - tz);
        x += this.homeDir[k * 2]! * w;
        z += this.homeDir[k * 2 + 1]! * w;
      }
    }
    let l = Math.hypot(x, z);
    if (l < 0.05) {
      const k = this.nearestWalkable(this.cell(p));
      const c = this.center(k);
      x = c.x - p.x;
      z = c.z - p.z;
      l = Math.hypot(x, z) || 1;
    }
    return { x: x / l, z: z / l };
  }

  nearest(p: Vec2): Vec2 {
    return this.isWalkable(p) ? { x: p.x, z: p.z } : this.center(this.nearestWalkable(this.cell(p)));
  }

  private nearestWalkable(k: number): number {
    if (this.walk[k]) return k;
    const ci = k % W;
    const cj = Math.floor(k / W);
    let best = -1;
    let bestD = Infinity;
    for (let r = 1; r < 8 && best < 0; r++) {
      for (let j = Math.max(0, cj - r); j <= Math.min(H - 1, cj + r); j++) {
        for (let i = Math.max(0, ci - r); i <= Math.min(W - 1, ci + r); i++) {
          const n = j * W + i;
          const d = (i - ci) ** 2 + (j - cj) ** 2;
          if (this.walk[n] && d < bestD) {
            best = n;
            bestD = d;
          }
        }
      }
    }
    return best < 0 ? k : best;
  }

  /** True when the straight line a→b stays on walkable cells. */
  lineClear(a: Vec2, b: Vec2): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(d / 0.4);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (!this.isWalkable({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false;
    }
    return true;
  }

  private canStep(k: number, di: number, dj: number): number {
    const i = (k % W) + di;
    const j = Math.floor(k / W) + dj;
    if (i < 0 || j < 0 || i >= W || j >= H) return -1;
    const n = j * W + i;
    if (!this.walk[n]) return -1;
    // No squeezing diagonally past a corner.
    if (di && dj && (!this.walk[k + di] || !this.walk[k + dj * W])) return -1;
    return n;
  }

  private buildHomeField(): void {
    const heap = new CellHeap(this.home);
    const root = this.cell({ x: (PEN.minX + PEN.maxX) / 2, z: PEN.gateZ });
    this.home[root] = 0;
    const next = new Int32Array(N).fill(-1);
    heap.push(root);
    const done = new Uint8Array(N);
    while (heap.size) {
      const k = heap.pop();
      if (done[k]) continue;
      done[k] = 1;
      for (const [di, dj, c] of DIRS) {
        const n = this.canStep(k, di, dj);
        if (n < 0) continue;
        const d = this.home[k]! + c + this.nearWall[n]!;
        if (d < this.home[n]!) {
          this.home[n] = d;
          next[n] = k;
          heap.push(n);
        }
      }
    }
    for (let k = 0; k < N; k++) {
      if (!this.walk[k] || next[k]! < 0) continue;
      const c = this.center(k);
      let t = next[k]!;
      // Look a few cells ahead so directions are smooth, but never across a corner.
      for (let s = 0; s < 5; s++) {
        const n = next[t]!;
        if (n < 0 || !this.lineClear(c, this.center(n))) break;
        t = n;
      }
      const p = this.center(t);
      const l = Math.hypot(p.x - c.x, p.z - c.z) || 1;
      this.homeDir[k * 2] = (p.x - c.x) / l;
      this.homeDir[k * 2 + 1] = (p.z - c.z) / l;
    }
  }

  /**
   * A* from a to b. `avoid` adds soft cost around points, which is how Basar circles the flock instead of
   * running through it. Returns string-pulled waypoints, or null when b cannot be reached.
   */
  findPath(a: Vec2, b: Vec2, avoid: readonly Vec2[] = [], avoidRadius = 0): Vec2[] | null {
    const start = this.nearestWalkable(this.cell(a));
    const goal = this.nearestWalkable(this.cell(b));
    if (!Number.isFinite(this.home[start]!) || !Number.isFinite(this.home[goal]!)) return null;
    const target = this.isWalkable(b) ? b : this.center(goal);
    const extra = (k: number): number => {
      if (!avoid.length) return 0;
      const c = this.center(k);
      let e = 0;
      for (const p of avoid) {
        const d = Math.hypot(p.x - c.x, p.z - c.z);
        if (d < avoidRadius) e += (1 - d / avoidRadius) * 9;
      }
      return e;
    };
    const { g, f, from, closed, heap } = this;
    g.fill(Infinity);
    closed.fill(0);
    heap.clear();
    const gi = goal % W;
    const gj = Math.floor(goal / W);
    const h = (k: number): number => {
      const dx = Math.abs((k % W) - gi);
      const dz = Math.abs(Math.floor(k / W) - gj);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    g[start] = 0;
    f[start] = h(start);
    from[start] = -1;
    heap.push(start);
    while (heap.size) {
      const k = heap.pop();
      if (closed[k]) continue;
      if (k === goal) break;
      closed[k] = 1;
      for (const [di, dj, c] of DIRS) {
        const n = this.canStep(k, di, dj);
        if (n < 0 || closed[n]) continue;
        const d = g[k]! + c + this.nearWall[n]! * 0.4 + extra(n);
        if (d < g[n]!) {
          g[n] = d;
          f[n] = d + h(n);
          from[n] = k;
          heap.push(n);
        }
      }
    }
    if (!Number.isFinite(g[goal]!)) return null;
    const cells: Vec2[] = [];
    for (let k = goal; k >= 0; k = from[k]!) cells.push(this.center(k));
    cells.reverse();
    cells[cells.length - 1] = { x: target.x, z: target.z };
    if (avoid.length) return cells.length > 1 ? cells.slice(1) : cells;
    const out: Vec2[] = [];
    let i = 0;
    while (i < cells.length - 1) {
      let j = cells.length - 1;
      while (j > i + 1 && !this.lineClear(cells[i]!, cells[j]!)) j--;
      out.push(cells[j]!);
      i = j;
    }
    return out.length ? out : [target];
  }
}
