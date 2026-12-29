import * as THREE from 'three';
import { BRIDGE, CAMPFIRE, GER, MAP, PEN, riverCenterX } from '../core/Config';
import { insidePen, riverDistance } from '../core/MapLayout';
import { Rng } from '../utils/Rng';
import { clamp } from '../utils/math';
import { groundHeight, onDeck, WATER_LEVEL } from './ground';
import { env, worldMaterial } from './materials';
import { C } from './palette';
import { noise3 } from './sculpt';

const MASK = { x: 36, z: 26, px: 14 } as const;

/** Paints trails and trampled earth. R = bare earth, G = lush, B = dry gold. */
const paintMask = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = MASK.x * 2 * MASK.px;
  c.height = MASK.z * 2 * MASK.px;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'lighter';
  g.scale(MASK.px, MASK.px);
  g.translate(MASK.x, MASK.z);
  const rng = new Rng(11);
  const blot = (x: number, z: number, r: number, color: string, a: number): void => {
    const gr = g.createRadialGradient(x, z, 0, x, z, r);
    gr.addColorStop(0, `rgba(${color},${a})`);
    gr.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, z - r, r * 2, r * 2);
  };
  for (let i = 0; i < 120; i++) blot(rng.range(-36, 36), rng.range(-26, 26), rng.range(2, 6), rng.next() < 0.5 ? '0,255,0' : '0,0,255', 0.35);
  const trail = (pts: [number, number][], w: number, a: number): void => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    for (const p of curve.getSpacedPoints(Math.ceil(curve.getLength() * 3))) {
      blot(p.x + rng.range(-0.15, 0.15), p.z + rng.range(-0.15, 0.15), w * rng.range(0.8, 1.2), '255,0,0', a);
    }
  };
  trail([[-18.3, -1.6], [-15, 1.2], [-9.5, 4], [-3, 3.2], [3, 0.8], [8, 0], [14, 0], [20, 1.6], [28, -1], [36, -3]], 1.05, 0.26);
  trail([[-14, 9], [-10.5, 8.6], [-7, 6.4], [-4.5, 3.6]], 1.2, 0.26);
  trail([[-18.3, -1.6], [-24, 0], [-30, 1.4], [-36, 0]], 0.9, 0.22);
  for (let i = 0; i < 60; i++) blot(rng.range(PEN.minX, PEN.maxX), rng.range(PEN.minZ, PEN.maxZ), rng.range(0.8, 2.4), '255,0,0', 0.2);
  blot(GER.x, GER.z, 5.6, '255,0,0', 0.75);
  blot(CAMPFIRE.x, CAMPFIRE.z, 2.4, '255,0,0', 0.9);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  return t;
};

/** The same blend the ground shader uses, so grass blades match the soil under them. */
export class Terrain {
  readonly group = new THREE.Group();
  readonly ice = { value: 0 };
  private grass: THREE.InstancedMesh;
  private maxGrass: number;
  private mask = paintMask();
  private maskData: ImageData;

  constructor(maxGrass: number) {
    this.maxGrass = maxGrass;
    const canvas = this.mask.image as HTMLCanvasElement;
    this.maskData = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    this.group.add(this.buildGround(), this.buildWater());
    this.grass = this.buildGrass();
    this.group.add(this.grass, this.buildFlowers());
  }

  setGrassDensity(f: number): void {
    this.grass.count = Math.floor(this.maxGrass * f);
  }

  private maskAt(x: number, z: number, channel: number): number {
    const { width, height, data } = this.maskData;
    const i = Math.floor(((x + MASK.x) / (MASK.x * 2)) * width);
    const j = Math.floor(((z + MASK.z) / (MASK.z * 2)) * height);
    if (i < 0 || j < 0 || i >= width || j >= height) return 0;
    return data[(j * width + i) * 4 + channel]! / 255;
  }

  private buildGround(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(190, 160, 260, 220).rotateX(-Math.PI / 2).translate(0, 0, -28);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    const mat = worldMaterial({ color: 0xffffff }, {
      uniforms: { uMask: { value: this.mask } },
      fragment: /* glsl */ `
{
  vec2 uv = (vWPos.xz + vec2(${MASK.x}., ${MASK.z}.)) / vec2(${MASK.x * 2}., ${MASK.z * 2}.);
  vec3 k = all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.))) ? texture2D(uMask, uv).rgb : vec3(0.);
  float edge = smoothstep(0., .06, min(min(uv.x, 1.-uv.x), min(uv.y, 1.-uv.y)));
  k *= edge;
  float n = fbm(vWPos.xz * .22), fine = vnoise(vWPos.xz * 3.1);
  vec3 grass = vec3(.226,.396,.106), dark = vec3(.083,.196,.054), gold = vec3(.60,.42,.11), dirt = vec3(.42,.285,.145);
  vec3 col = mix(grass, dark, smoothstep(.45, .8, n) * .55 + k.g * .45);
  col = mix(col, gold, clamp(smoothstep(.55, .85, fbm(vWPos.xz * .11 + 20.)) * .55 + k.b * .35, 0., .8));
  col *= .9 + fine * .2;
  float bare = smoothstep(.28, .62, k.r + (n - .5) * .35 + (fine - .5) * .16);
  col = mix(col, dirt * (.88 + fine * .24), bare);
  float shore = smoothstep(-.02, -.3, vWPos.y);
  col = mix(col, vec3(.45,.36,.23) * (.85 + fine * .3), shore);
  // Distant slopes cool off into the haze.
  col = mix(col, vec3(.20,.31,.17), smoothstep(34., 60., length(vWPos.xz * vec2(.8, 1.))) * .7);
  diffuseColor.rgb = col;
}` });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildWater(): THREE.Mesh {
    const rows = 160;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const z = -90 + (j / rows) * 135;
      pos.push(riverCenterX(z) - 3, WATER_LEVEL, z, riverCenterX(z) + 3, WATER_LEVEL, z);
      if (j < rows) idx.push(j * 2, j * 2 + 2, j * 2 + 1, j * 2 + 1, j * 2 + 2, j * 2 + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = worldMaterial({ color: 0xffffff }, {
      snow: 0.0,
      uniforms: { uIce: this.ice },
      fragment: /* glsl */ `
{
  float off = vWPos.x - (11. + 1.9 * sin(vWPos.z * .17));
  float d = abs(off);
  vec2 f = vec2(off * 1.5, vWPos.z * .42 - uTime * .85);
  float w = fbm(f + fbm(f * 1.7) * .6);
  vec3 water = mix(vec3(.045,.20,.27), vec3(.17,.46,.55), smoothstep(.25, .75, w));
  water += vec3(.6,.8,.86) * smoothstep(.76, .84, vnoise(f * vec2(2.6, 1.7))) * .22;
  float foam = smoothstep(1.95, 2.35, d + (vnoise(vec2(vWPos.z * 1.6 - uTime * .7, off)) - .5) * .7);
  water = mix(water, vec3(.82,.92,.93), foam * .6);
  // Thin ice: pale sheets split by dark cracks.
  vec2 g = vec2(off, vWPos.z) * .75; float c1 = abs(vnoise(g) - .5), c2 = abs(vnoise(g * 2.3 + 9.) - .5);
  float crack = 1. - smoothstep(.0, .035, min(c1, c2 * 1.6));
  vec3 ice = mix(vec3(.50,.71,.80), vec3(.78,.90,.94), fbm(g * 1.9));
  ice = mix(ice, vec3(.13,.33,.43), crack * .75);
  ice = mix(ice, vec3(.92,.96,.98), smoothstep(.55, .8, fbm(vWPos.xz * .5)) * .6);
  diffuseColor.rgb = mix(water, ice, uIce);
}` });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private open(x: number, z: number): boolean {
    return (
      riverDistance({ x, z }) > 0.75 &&
      Math.hypot(x - GER.x, z - GER.z) > GER.r + 0.35 &&
      Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) > 1.5 &&
      !(onDeck(x, z) || (Math.abs(z - BRIDGE.z) < 2.6 && riverDistance({ x, z }) < 1.8))
    );
  }

  private buildGrass(): THREE.InstancedMesh {
    // Five leaning blades make one tuft.
    const pos: number[] = [];
    const shade: number[] = [];
    const r = new Rng(5);
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * Math.PI * 2 + r.range(-0.4, 0.4);
      const h = r.range(0.6, 1);
      const w = 0.075;
      const ox = Math.sin(a) * 0.09;
      const oz = Math.cos(a) * 0.09;
      const tx = Math.sin(a) * 0.3 * h;
      const tz = Math.cos(a) * 0.3 * h;
      const px = Math.cos(a) * w;
      const pz = -Math.sin(a) * w;
      pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, ox + tx, h, oz + tz);
      shade.push(0.62, 0.62, 0.62, 0.62, 0.62, 0.62, 1.28, 1.28, 1.2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    geo.computeVertexNormals();
    const mat = worldMaterial({ vertexColors: true, side: THREE.DoubleSide }, { sway: 0.42, snow: 0.75, groundNormal: true });
    const mesh = new THREE.InstancedMesh(geo, mat, this.maxGrass);
    const rng = new Rng(7);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    const green = new THREE.Color(C.grass);
    const dark = new THREE.Color(C.grassDark);
    const gold = new THREE.Color(C.gold);
    let i = 0;
    for (let tries = 0; i < this.maxGrass && tries < this.maxGrass * 6; tries++) {
      const x = rng.range(-MAP.halfX - 10, MAP.halfX + 10);
      const z = rng.range(-MAP.halfZ - 12, MAP.halfZ + 7);
      if (!this.open(x, z)) continue;
      const bare = this.maskAt(x, z, 0);
      if (rng.next() < bare * 2.1) continue;
      const clump = 0.5 + 0.5 * noise3(x * 0.35, 4, z * 0.35);
      if (rng.next() > 0.3 + clump * 0.9) continue;
      const trampled = insidePen({ x, z }) ? 0.55 : 1;
      const s = rng.range(0.24, 0.42) * (0.75 + clump * 0.65) * trampled;
      q.setFromEuler(e.set(0, rng.range(0, Math.PI * 2), 0));
      m.compose(new THREE.Vector3(x, groundHeight(x, z) - 0.02, z), q, new THREE.Vector3(s * 1.15, s, s * 1.15));
      mesh.setMatrixAt(i, m);
      const dry = clamp(0.5 + noise3(x * 0.11, 20, z * 0.11) * 0.9 + this.maskAt(x, z, 2) * 0.6, 0, 1) ** 2;
      c.copy(green).lerp(dark, this.maskAt(x, z, 1) * 0.6 + rng.range(0, 0.3)).lerp(gold, dry * 0.62).multiplyScalar(rng.range(0.88, 1.12));
      mesh.setColorAt(i, c);
      i++;
    }
    mesh.count = this.maxGrass = i;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  private buildFlowers(): THREE.InstancedMesh {
    const geo = new THREE.BufferGeometry();
    const pos: number[] = [];
    const col: number[] = [];
    for (let b = 0; b < 5; b++) {
      const a0 = (b / 5) * Math.PI * 2;
      const a1 = a0 + 0.95;
      const mid = (a0 + a1) / 2;
      pos.push(0, 0.96, 0, Math.sin(a0) * 0.2, 1.02, Math.cos(a0) * 0.2, Math.sin(mid) * 0.32, 1.05, Math.cos(mid) * 0.32);
      pos.push(0, 0.96, 0, Math.sin(mid) * 0.32, 1.05, Math.cos(mid) * 0.32, Math.sin(a1) * 0.2, 1.02, Math.cos(a1) * 0.2);
      for (let k = 0; k < 2; k++) col.push(0.95, 0.8, 0.35, 1, 1, 1, 1, 1, 1);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const n = 420;
    const mesh = new THREE.InstancedMesh(geo, worldMaterial({ vertexColors: true, side: THREE.DoubleSide }, { sway: 0.2, snow: 0.8, groundNormal: true }), n);
    const rng = new Rng(21);
    const tints = [0xffffff, 0xf0c04a, 0x8f7fd0, 0xe98aa0].map((h) => new THREE.Color(h));
    const m = new THREE.Matrix4();
    let i = 0;
    while (i < n) {
      // Flowers grow in drifts of one colour.
      const cx = rng.range(-MAP.halfX - 4, MAP.halfX + 4);
      const cz = rng.range(-MAP.halfZ - 5, MAP.halfZ + 2);
      const tint = rng.pick(tints);
      for (let k = rng.int(5, 14); k > 0 && i < n; k--) {
        const x = cx + rng.range(-1.8, 1.8);
        const z = cz + rng.range(-1.8, 1.8);
        if (!this.open(x, z) || insidePen({ x, z }, -0.5) || this.maskAt(x, z, 0) > 0.3) continue;
        const s = rng.range(0.32, 0.5);
        m.makeRotationY(rng.range(0, 6)).scale(new THREE.Vector3(s, s * 0.8, s)).setPosition(x, groundHeight(x, z), z);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, tint);
        i++;
      }
    }
    mesh.frustumCulled = false;
    return mesh;
  }
}

export { env };
