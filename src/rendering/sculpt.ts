import * as THREE from 'three';

/**
 * A tiny modelling kit. Shapes are blended as signed distance fields and meshed with surface nets, so
 * characters come out as one soft, continuous form instead of a stack of primitives. Everything in the
 * game is modelled in code this way, there are no imported meshes.
 */
type P3 = readonly [number, number, number];

interface Prim {
  sdf: (x: number, y: number, z: number) => number;
  color: THREE.Color;
  /** Blend radius with everything added before. */
  k: number;
  subtract: boolean;
}

const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

const hash = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Trilinear value noise in -1…1. */
export const noise3 = (x: number, y: number, z: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const f = (t: number): number => t * t * (3 - 2 * t);
  const u = f(x - i);
  const v = f(y - j);
  const w = f(z - k);
  let r = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1;
    const b = (c >> 1) & 1;
    const d = c >> 2;
    r += hash(i + a, j + b, k + d) * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
  }
  return r * 2 - 1;
};

export class Sculpt {
  private prims: Prim[] = [];
  private min = new THREE.Vector3(Infinity, Infinity, Infinity);
  private max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  private bump: { amp: number; freq: number } | null = null;
  private paintFn: ((p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => void) | null = null;

  private grow(x: number, y: number, z: number, r: number): void {
    this.min.min(new THREE.Vector3(x - r, y - r, z - r));
    this.max.max(new THREE.Vector3(x + r, y + r, z + r));
  }

  ellipsoid(c: P3, r: P3, color: number, k = 0.08, rotX = 0): this {
    const cs = Math.cos(rotX);
    const sn = Math.sin(rotX);
    this.prims.push({
      sdf: (x, y, z) => {
        const px = x - c[0];
        const y0 = y - c[1];
        const z0 = z - c[2];
        const py = y0 * cs + z0 * sn;
        const pz = -y0 * sn + z0 * cs;
        const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
        const k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
        return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
      },
      color: new THREE.Color(color), k, subtract: false,
    });
    this.grow(...c, Math.max(...r));
    return this;
  }

  /** Tapered capsule from a to b. */
  limb(a: P3, b: P3, ra: number, rb: number, color: number, k = 0.06): this {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const l2 = dx * dx + dy * dy + dz * dz || 1e-6;
    this.prims.push({
      sdf: (x, y, z) => {
        const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l2));
        return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (ra + (rb - ra) * t);
      },
      color: new THREE.Color(color), k, subtract: false,
    });
    this.grow(...a, ra);
    this.grow(...b, rb);
    return this;
  }

  /** Vertical cone frustum with rounded edges, used for robes, hats and trunks. */
  cone(c: P3, h: number, r0: number, r1: number, color: number, k = 0.05, round = 0.04): this {
    this.prims.push({
      sdf: (x, y, z) => {
        const t = Math.min(1, Math.max(0, (y - c[1]) / h));
        const r = r0 + (r1 - r0) * t;
        const q = Math.hypot(x - c[0], z - c[2]) - r + round;
        const v = Math.abs(y - c[1] - h / 2) - h / 2 + round;
        return Math.hypot(Math.max(q, 0), Math.max(v, 0)) + Math.min(Math.max(q, v), 0) - round;
      },
      color: new THREE.Color(color), k, subtract: false,
    });
    const r = Math.max(r0, r1);
    this.grow(c[0], c[1] + r, c[2], r);
    this.grow(c[0], c[1] + h - r, c[2], r);
    this.min.y = Math.min(this.min.y, c[1]);
    this.max.y = Math.max(this.max.y, c[1] + h);
    return this;
  }

  /** Lumpy surface for wool, fur and stone. */
  rough(amp: number, freq: number): this {
    this.bump = { amp, freq };
    return this;
  }

  /** Final say over vertex colours: eye patches, socks, trims. */
  paint(fn: (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => void): this {
    this.paintFn = fn;
    return this;
  }

  private field(x: number, y: number, z: number): number {
    let d = 1e3;
    for (const p of this.prims) d = d === 1e3 ? p.sdf(x, y, z) : smin(d, p.sdf(x, y, z), p.k);
    if (this.bump) d += noise3(x * this.bump.freq + 9, y * this.bump.freq, z * this.bump.freq) * this.bump.amp;
    return d;
  }

  /** `cell` is the voxel size: smaller is smoother and heavier. `facet` gives the hard low-poly look. */
  build(cell: number, facet = false): THREE.BufferGeometry {
    const pad = cell * 2 + (this.bump?.amp ?? 0);
    const lo = this.min.clone().subScalar(pad);
    const size = this.max.clone().addScalar(pad).sub(lo);
    const nx = Math.ceil(size.x / cell) + 1;
    const ny = Math.ceil(size.y / cell) + 1;
    const nz = Math.ceil(size.z / cell) + 1;
    const at = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
    const f = new Float32Array(nx * ny * nz);
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) f[at(i, j, k)] = this.field(lo.x + i * cell, lo.y + j * cell, lo.z + k * cell);

    // Surface nets: one vertex per cell the surface crosses, at the mean of its edge crossings.
    const vert = new Int32Array(f.length).fill(-1);
    const pos: number[] = [];
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          let n = 0;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          for (let axis = 0; axis < 3; axis++)
            for (let c = 0; c < 4; c++) {
              const o1 = c & 1;
              const o2 = c >> 1;
              const [a, b, d] = axis === 0 ? [0, o1, o2] : axis === 1 ? [o1, 0, o2] : [o1, o2, 0];
              const v0 = f[at(i + a, j + b, k + d)]!;
              const v1 = f[at(i + a + (axis === 0 ? 1 : 0), j + b + (axis === 1 ? 1 : 0), k + d + (axis === 2 ? 1 : 0))]!;
              if (v0 < 0 === v1 < 0) continue;
              const t = v0 / (v0 - v1);
              sx += a + (axis === 0 ? t : 0);
              sy += b + (axis === 1 ? t : 0);
              sz += d + (axis === 2 ? t : 0);
              n++;
            }
          if (!n) continue;
          vert[at(i, j, k)] = pos.length / 3;
          pos.push(lo.x + (i + sx / n) * cell, lo.y + (j + sy / n) * cell, lo.z + (k + sz / n) * cell);
        }
    const idx: number[] = [];
    const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    };
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const v = f[at(i, j, k)]! < 0;
          if (v !== f[at(i + 1, j, k)]! < 0) quad(vert[at(i, j - 1, k - 1)]!, vert[at(i, j, k - 1)]!, vert[at(i, j, k)]!, vert[at(i, j - 1, k)]!, !v);
          if (v !== f[at(i, j + 1, k)]! < 0) quad(vert[at(i - 1, j, k - 1)]!, vert[at(i - 1, j, k)]!, vert[at(i, j, k)]!, vert[at(i, j, k - 1)]!, !v);
          if (v !== f[at(i, j, k + 1)]! < 0) quad(vert[at(i - 1, j - 1, k)]!, vert[at(i, j - 1, k)]!, vert[at(i, j, k)]!, vert[at(i - 1, j, k)]!, !v);
        }

    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const normals = geo.getAttribute('normal');
    const col = new Float32Array(pos.length);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    for (let v = 0; v < pos.length / 3; v++) {
      p.fromArray(pos, v * 3);
      n.fromBufferAttribute(normals, v);
      let wsum = 0;
      c.setRGB(0, 0, 0);
      for (const pr of this.prims) {
        const w = Math.exp(-Math.max(0, pr.sdf(p.x, p.y, p.z)) * (6 / Math.max(pr.k, 0.02)));
        wsum += w;
        c.r += pr.color.r * w;
        c.g += pr.color.g * w;
        c.b += pr.color.b * w;
      }
      c.multiplyScalar(1 / (wsum || 1));
      this.paintFn?.(p, n, c);
      c.toArray(col, v * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (facet) {
      geo = geo.toNonIndexed();
      geo.computeVertexNormals();
    }
    return geo;
  }
}

export const sculpt = (): Sculpt => new Sculpt();
