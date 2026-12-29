import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BRIDGE, CAMPFIRE, GER, PEN, PEN_WINGS, riverCenterX } from '../core/Config';
import { ROCKS, TREES, type Circle } from '../core/MapLayout';
import type { Vec2 } from '../types';
import { Rng } from '../utils/Rng';
import { damp } from '../utils/math';
import { deckHeight, groundHeight } from './ground';
import { worldMaterial } from './materials';
import { C } from './palette';
import { noise3, sculpt } from './sculpt';

const paintGeometry = (g: THREE.BufferGeometry, color: number, vary = 0): THREE.BufferGeometry => {
  const out = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const n = out.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const f = 1 + (vary ? noise3(Math.floor(i / 3) * 1.7, 2, 5) * vary : 0);
    a[i * 3] = c.r * f;
    a[i * 3 + 1] = c.g * f;
    a[i * 3 + 2] = c.b * f;
  }
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  out.deleteAttribute('uv');
  return out;
};

/** Key-fret ("alkhan khee") border and a knot motif, drawn from scratch for the ger and its door. */
const fretTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b94432';
  g.fillRect(0, 0, 64, 32);
  g.strokeStyle = '#f1c868';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 26);
  for (const [x, y] of [[8, 26], [8, 6], [30, 6], [30, 20], [18, 20], [18, 13], [24, 13]] as const) g.lineTo(x, y);
  g.moveTo(8, 26);
  g.lineTo(40, 26);
  g.lineTo(40, 6);
  g.lineTo(62, 6);
  g.lineTo(62, 26);
  g.lineTo(64, 26);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
};

const doorTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 176;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8f3a24';
  g.fillRect(0, 0, 128, 176);
  g.strokeStyle = '#e2a94b';
  g.lineWidth = 5;
  g.strokeRect(9, 9, 110, 158);
  g.lineWidth = 2;
  g.strokeRect(17, 17, 94, 142);
  // Endless knot
  g.lineWidth = 6;
  g.strokeStyle = '#f0c566';
  g.save();
  g.translate(64, 74);
  g.rotate(Math.PI / 4);
  for (const o of [-14, 0, 14]) {
    g.strokeRect(-24, o - 5, 48, 10);
    g.strokeRect(o - 5, -24, 10, 48);
  }
  g.restore();
  g.fillStyle = '#5a8fa8';
  g.fillRect(26, 126, 76, 5);
  g.fillRect(26, 138, 76, 5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** Everything that stands on the steppe. Static parts are merged or instanced to keep draw calls low. */
export class Environment {
  readonly group = new THREE.Group();
  /** World positions the effects system emits from. */
  readonly chimneyTop = new THREE.Vector3();
  readonly fire = new THREE.Vector3(CAMPFIRE.x, groundHeight(CAMPFIRE.x, CAMPFIRE.z) + 0.2, CAMPFIRE.z);
  readonly fireLight = new THREE.PointLight(0xff9a45, 14, 11, 1.8);
  private leaves: THREE.Group[] = [];
  private gateOpen = 0;
  private boulders: THREE.InstancedMesh;
  private flames: THREE.Mesh;
  private wood = worldMaterial({ vertexColors: true }, { snow: 0.8 });

  constructor() {
    this.group.add(this.ger(), this.pen(), this.bridge(), this.trees(), this.mountains());
    this.boulders = this.rocks();
    this.flames = this.campfire();
    this.group.add(this.boulders);
    this.fireLight.position.copy(this.fire).y += 0.9;
    this.group.add(this.fireLight);
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  private ger(): THREE.Group {
    const g = new THREE.Group();
    const base = groundHeight(GER.x, GER.z) - 0.05;
    g.position.set(GER.x, base, GER.z);
    const R = GER.r - 0.15;
    const wall = 1.75;

    // Felt cover: a lathe profile with a soft shoulder, then shallow folds pressed into it.
    const profile = [[R - 0.02, 0], [R + 0.03, 0.5], [R + 0.02, 1.2], [R - 0.04, wall], [R - 0.35, wall + 0.24], [R * 0.62, wall + 0.86], [R * 0.34, wall + 1.3], [0.78, wall + 1.52]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    const felt = new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(30), 72);
    const p = felt.getAttribute('position');
    const colors = new Float32Array(p.count * 3);
    const col = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(x, z);
      const r = Math.hypot(x, z);
      const fold = Math.sin(a * 18) * 0.022 + noise3(a * 4, y * 1.2, 1) * 0.035;
      p.setXYZ(i, x * (1 + fold / r), y + noise3(a * 3, y, 7) * 0.03, z * (1 + fold / r));
      col.set(C.felt).multiplyScalar(0.94 + fold * 2.2 + (y > wall + 0.1 ? 0.05 : 0) - Math.max(0, 0.35 - y) * 0.45);
      col.toArray(colors, i * 3);
    }
    felt.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    felt.computeVertexNormals();
    g.add(this.mesh(felt, worldMaterial({ vertexColors: true, side: THREE.DoubleSide }, { snow: 0.85, rim: 0.12 })));

    // Woven belts and the decorated band under the eaves
    const rope = worldMaterial({ color: 0xa98352 }, { snow: 0.3 });
    for (const y of [0.45, 0.95]) {
      const t = this.mesh(new THREE.TorusGeometry(R + 0.05, 0.035, 6, 72).rotateX(Math.PI / 2).translate(0, y, 0), rope);
      g.add(t);
    }
    const fret = fretTexture();
    fret.repeat.set(34, 1);
    g.add(this.mesh(new THREE.CylinderGeometry(R + 0.02, R + 0.05, 0.27, 72, 1, true).translate(0, wall - 0.2, 0), worldMaterial({ map: fret }, { snow: 0 })));

    // Roof ropes running from crown to wall
    const ropes: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.22;
      const curve = new THREE.CatmullRomCurve3([[0.8, wall + 1.54], [R * 0.62, wall + 0.92], [R - 0.3, wall + 0.27], [R + 0.05, wall - 0.4]].map(([r, y]) => new THREE.Vector3(Math.sin(a) * r!, y, Math.cos(a) * r!)));
      ropes.push(new THREE.TubeGeometry(curve, 10, 0.018, 4));
    }
    g.add(this.mesh(mergeGeometries(ropes)!, rope));

    // Toono, the crown ring with its spokes
    const crown: THREE.BufferGeometry[] = [paintGeometry(new THREE.TorusGeometry(0.76, 0.085, 6, 28).rotateX(Math.PI / 2).translate(0, wall + 1.56, 0), 0xa8482c)];
    for (let i = 0; i < 4; i++) {
      const arc = new THREE.TorusGeometry(0.74, 0.03, 5, 14, Math.PI).scale(1, 0.32, 1).rotateY((i * Math.PI) / 4).translate(0, wall + 1.58, 0);
      crown.push(paintGeometry(arc, 0xc97a3a));
    }
    crown.push(paintGeometry(new THREE.CylinderGeometry(0.7, 0.7, 0.02, 28).translate(0, wall + 1.5, 0), 0x3a2a22));
    // Stove pipe
    crown.push(paintGeometry(new THREE.CylinderGeometry(0.1, 0.1, 1.25, 10).translate(0.24, wall + 2.1, -0.1), 0x4d5154));
    crown.push(paintGeometry(new THREE.ConeGeometry(0.2, 0.15, 10).translate(0.24, wall + 2.82, -0.1), 0x3c4043));
    g.add(this.mesh(mergeGeometries(crown)!, this.wood));
    this.chimneyTop.set(GER.x + 0.24, base + wall + 2.95, GER.z - 0.1);

    // The door faces south, as it should
    const frame = mergeGeometries([
      paintGeometry(new THREE.BoxGeometry(1.42, 0.14, 0.3).translate(0, 1.62, 0), 0xa8482c),
      paintGeometry(new THREE.BoxGeometry(0.14, 1.65, 0.3).translate(-0.64, 0.8, 0), 0xa8482c),
      paintGeometry(new THREE.BoxGeometry(0.14, 1.65, 0.3).translate(0.64, 0.8, 0), 0xa8482c),
      paintGeometry(new THREE.BoxGeometry(1.5, 0.12, 0.55).translate(0, 0.05, 0.1), C.woodDark),
    ])!;
    const door = new THREE.Group();
    door.position.set(0, 0, R + 0.02);
    door.add(this.mesh(frame, this.wood));
    door.add(this.mesh(new THREE.BoxGeometry(1.14, 1.5, 0.1).translate(0, 0.82, 0.03), worldMaterial({ map: doorTexture() }, { snow: 0 })));
    g.add(door);
    g.rotation.y = 0.24;
    return g;
  }

  /** Weathered log along +x, one metre long, scaled per instance. */
  private logGeometry(r: number): THREE.BufferGeometry {
    return sculpt().limb([0, 0, 0], [1, 0, 0], r, r * 0.85, C.wood, 0.02).rough(r * 0.25, 5)
      .paint((p, _n, c) => { c.multiplyScalar(0.85 + 0.3 * noise3(p.x * 3, p.y * 20, p.z * 20)); }).build(r * 0.75, true);
  }

  private pen(): THREE.Group {
    const g = new THREE.Group();
    const rng = new Rng(3);
    const posts: THREE.Matrix4[] = [];
    const rails: THREE.Matrix4[] = [];
    const up = new THREE.Vector3(1, 0, 0);
    const put = (a: THREE.Vector3, b: THREE.Vector3, thick: number, to: THREE.Matrix4[]): void => {
      const d = b.clone().sub(a);
      const l = d.length();
      to.push(new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(up, d.normalize()), new THREE.Vector3(l, thick, thick)));
    };
    const wall = (a: Vec2, b: Vec2, height: number): void => {
      const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 1.9));
      const at = (i: number, y: number, j = 0.05): THREE.Vector3 => {
        const x = a.x + ((b.x - a.x) * i) / n;
        const z = a.z + ((b.z - a.z) * i) / n;
        return new THREE.Vector3(x + rng.range(-j, j), groundHeight(x, z) + y, z + rng.range(-j, j));
      };
      for (let i = 0; i <= n; i++) put(at(i, -0.2), at(i, height + rng.range(-0.05, 0.16)), rng.range(1.25, 1.6), posts);
      for (let i = 0; i < n; i++) for (const y of [0.32, 0.66, 0.98]) put(at(i - 0.06, y * height * 0.95 + rng.range(-0.04, 0.04)), at(i + 1.06, y * height * 0.95 + rng.range(-0.04, 0.04)), rng.range(0.8, 1.1), rails);
    };
    const { minX, maxX, minZ, maxZ, gateZ, gateHalf } = PEN;
    wall({ x: minX, z: minZ }, { x: maxX, z: minZ }, 1.15);
    wall({ x: minX, z: maxZ }, { x: maxX, z: maxZ }, 1.15);
    wall({ x: minX, z: minZ }, { x: minX, z: maxZ }, 1.15);
    wall({ x: maxX, z: minZ }, { x: maxX, z: gateZ - gateHalf }, 1.15);
    wall({ x: maxX, z: gateZ + gateHalf }, { x: maxX, z: maxZ }, 1.15);
    for (const [a, b] of PEN_WINGS) wall(a, b, 0.95);
    for (const s of [-1, 1]) {
      const z = gateZ + s * gateHalf;
      const y = groundHeight(maxX, z);
      put(new THREE.Vector3(maxX, y - 0.2, z), new THREE.Vector3(maxX, y + 2.1, z), 2.1, posts);
      // Blue khadag scarves mark the gate from across the steppe.
      const cloth = new THREE.PlaneGeometry(0.16, 0.95, 1, 6).translate(0, 0.475, 0);
      for (let k = 0; k < 3; k++) {
        const flag = this.mesh(cloth, this.khadag);
        flag.position.set(maxX, y + 1.95 - k * 0.05, z);
        flag.rotation.set(Math.PI * 0.93, k * 1.9 + s, 0);
        g.add(flag);
      }
    }
    const log = this.logGeometry(0.075);
    for (const list of [posts, rails]) {
      const mesh = new THREE.InstancedMesh(log, this.wood, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }

    // Two gate leaves, hinged on the tall posts and opening inwards
    for (const s of [-1, 1]) {
      const leaf = new THREE.Group();
      leaf.position.set(maxX, groundHeight(maxX, gateZ), gateZ + s * gateHalf);
      const len = gateHalf - 0.12;
      const parts: THREE.BufferGeometry[] = [0.28, 0.62, 0.96].map((y) => paintGeometry(new THREE.BoxGeometry(0.07, 0.13, len).translate(0, y, (-s * len) / 2), 0xa5744c, 0.15));
      parts.push(paintGeometry(new THREE.BoxGeometry(0.08, 0.95, 0.1).translate(0.03, 0.62, -s * (len - 0.06)), C.wood));
      parts.push(paintGeometry(new THREE.BoxGeometry(0.05, 0.1, Math.hypot(len, 0.7)).rotateX(s * Math.atan2(0.7, len)).translate(0.05, 0.62, (-s * len) / 2), C.wood));
      leaf.add(this.mesh(mergeGeometries(parts)!, this.wood));
      leaf.userData.side = s;
      this.leaves.push(leaf);
      g.add(leaf);
    }
    return g;
  }

  private khadag = worldMaterial({ color: 0x4d9fd1, side: THREE.DoubleSide }, { sway: 0.35, snow: 0 });

  private bridge(): THREE.Group {
    const g = new THREE.Group();
    const cx = riverCenterX(BRIDGE.z);
    const rng = new Rng(9);
    const planks: THREE.BufferGeometry[] = [];
    for (let x = cx - 3.7; x < cx + 3.7; x += 0.36) {
      const y = deckHeight(x);
      const slope = Math.atan2(deckHeight(x + 0.18) - deckHeight(x - 0.18), 0.36);
      planks.push(paintGeometry(new THREE.BoxGeometry(0.32, 0.12, BRIDGE.halfWidth * 2 + rng.range(0.25, 0.5)).rotateZ(slope).translate(x, y - 0.08, BRIDGE.z), new THREE.Color(C.wood).multiplyScalar(rng.range(0.85, 1.2)).getHex()));
    }
    for (const s of [-1, 1]) {
      const z = BRIDGE.z + s * (BRIDGE.halfWidth + 0.12);
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= 4; i++) {
        const x = cx - 3.5 + i * 1.75;
        const y = deckHeight(x);
        planks.push(paintGeometry(new THREE.CylinderGeometry(0.08, 0.1, 1.5, 7).translate(x, y + 0.2, z), C.woodDark));
        const top = new THREE.Vector3(x, y + 0.82, z);
        if (prev) planks.push(paintGeometry(new THREE.TubeGeometry(new THREE.LineCurve3(prev, top), 1, 0.06, 6), 0x9c6d49));
        prev = top;
      }
    }
    g.add(this.mesh(mergeGeometries(planks)!, this.wood));
    return g;
  }

  private trees(): THREE.Group {
    const g = new THREE.Group();
    const trunk = sculpt().limb([0, -0.2, 0], [0.08, 1.7, 0], 0.2, 0.13, C.woodDark, 0.05).rough(0.03, 6).build(0.11, true);
    // Siberian larch turning gold: ragged tiers, each one a squashed noisy cone.
    const larchParts = [trunk];
    for (let i = 0; i < 5; i++) {
      const y = 1.15 + i * 0.72;
      const r = 1.3 - i * 0.235;
      const tier = sculpt().cone([0.03 * i, y, 0.02 * i], 1.15 - i * 0.08, r, 0.07, i % 2 ? 0xe0b548 : 0xcfa63f, 0.1, 0.05).rough(0.17, 2.6)
        .paint((p, n, c) => { c.lerp(new THREE.Color(0x7f9a45), 0.6 * (1 - Math.min(1, (p.y - 1) / 3.6))); c.multiplyScalar(n.y < -0.2 ? 0.55 : 0.92 + p.y * 0.035); }).build(0.21, true);
      larchParts.push(tier);
    }
    const larch = mergeGeometries(larchParts)!;
    const white = sculpt().limb([0, -0.2, 0], [0.18, 2.5, 0.05], 0.14, 0.08, 0xeae6da, 0.04).limb([0.1, 1.6, 0], [0.65, 2.6, 0.2], 0.07, 0.04, 0xeae6da, 0.08)
      .paint((p, _n, c) => { if (noise3(p.x * 2, p.y * 9, p.z * 2) > 0.38) c.set(0x3a3630); }).build(0.09, true);
    const crown = sculpt().ellipsoid([0.1, 3.1, 0], [0.95, 0.85, 0.9], 0xd8b24a, 0.4).ellipsoid([0.75, 2.75, 0.3], [0.7, 0.55, 0.65], 0xc7a645, 0.4)
      .ellipsoid([-0.55, 2.7, -0.2], [0.7, 0.6, 0.7], 0xaea146, 0.4).ellipsoid([0.15, 3.8, -0.1], [0.6, 0.55, 0.6], 0xe6c45e, 0.4).rough(0.2, 2.2)
      .paint((_p, n, c) => { c.multiplyScalar(0.82 + 0.25 * n.y); }).build(0.24, true);
    const birch = mergeGeometries([white, crown])!;
    const mat = worldMaterial({ vertexColors: true }, { sway: 0.028, snow: 0.8 });
    const rng = new Rng(13);
    // A few more outside the playable steppe frame the view.
    const extra = Array.from({ length: 46 }, () => ({ x: rng.range(-48, 48), z: rng.range(-46, -23), kind: rng.next() < 0.8 ? 'larch' as const : 'birch' as const, scale: rng.range(0.9, 1.5) }))
      .filter((t) => Math.abs(t.x - riverCenterX(t.z)) > 4);
    for (const [kind, geo] of [['larch', larch], ['birch', birch]] as const) {
      const list = [...TREES, ...extra].filter((t) => t.kind === kind);
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      const m = new THREE.Matrix4();
      list.forEach((t, i) => {
        m.makeRotationY(rng.range(0, 6.28)).scale(new THREE.Vector3(t.scale, t.scale * rng.range(0.95, 1.12), t.scale)).setPosition(t.x, groundHeight(t.x, t.z), t.z);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, new THREE.Color().setScalar(rng.range(0.85, 1.1)));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      g.add(mesh);
    }
    return g;
  }

  private rocks(): THREE.InstancedMesh {
    const geo = sculpt().ellipsoid([0, 0.35, 0], [0.95, 0.75, 0.85], C.rock, 0.2).ellipsoid([0.35, 0.2, 0.35], [0.6, 0.5, 0.6], 0x9b9c90, 0.15).ellipsoid([-0.4, 0.65, -0.15], [0.5, 0.5, 0.5], 0x7f857f, 0.15)
      .rough(0.22, 1.9).paint((p, n, c) => { if (n.y > 0.55 && noise3(p.x * 3, 1, p.z * 3) > 0.05) c.lerp(new THREE.Color(0x7d8f56), 0.5); c.multiplyScalar(0.85 + 0.2 * p.y); }).build(0.2, true);
    const mesh = new THREE.InstancedMesh(geo, worldMaterial({ vertexColors: true }), 64);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.boulders = mesh;
    this.setExtraRocks([]);
    return mesh;
  }

  /** Boulders that change with the seed. */
  setExtraRocks(extra: readonly Circle[]): void {
    const rng = new Rng(17);
    const small = Array.from({ length: 34 }, () => ({ x: rng.range(-32, 32), z: rng.range(-24, 22), r: rng.range(0.12, 0.3) })).filter((r) => Math.abs(r.x - riverCenterX(r.z)) < 3.6 && Math.abs(r.z) > 3);
    const all = [...ROCKS, ...extra, ...small];
    const m = new THREE.Matrix4();
    all.forEach((r, i) => {
      m.makeRotationY(rng.range(0, 6.28)).scale(new THREE.Vector3(r.r * 1.06, r.r * rng.range(0.85, 1.25), r.r * 1.06)).setPosition(r.x, groundHeight(r.x, r.z) - 0.05, r.z);
      this.boulders.setMatrixAt(i, m);
    });
    this.boulders.count = all.length;
    this.boulders.instanceMatrix.needsUpdate = true;
  }

  private campfire(): THREE.Mesh {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      parts.push(paintGeometry(new THREE.IcosahedronGeometry(0.17, 0).scale(1, 0.75, 1).translate(Math.sin(a) * 0.62, 0.06, Math.cos(a) * 0.62), 0x7b7d78, 0.2));
    }
    for (let i = 0; i < 5; i++) parts.push(paintGeometry(new THREE.CylinderGeometry(0.06, 0.07, 0.85, 6).rotateZ(1.05).translate(0.2, 0.2, 0).rotateY(i * 1.26), 0x4a3325));
    const base = this.mesh(mergeGeometries(parts)!, this.wood);
    base.position.copy(this.fire).y -= 0.2;
    this.group.add(base);
    const flames = new THREE.Mesh(
      mergeGeometries([0, 1, 2].map((i) => paintGeometry(new THREE.ConeGeometry(0.2 - i * 0.035, 0.85 - i * 0.2, 6).translate(Math.sin(i * 2.1) * 0.12, 0.45 - i * 0.05, Math.cos(i * 2.1) * 0.12), [0xff8a2a, 0xffb63d, 0xffe08a][i]!)))!,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    );
    flames.position.copy(base.position);
    this.group.add(flames);
    return flames;
  }

  /** Three ranges of faceted peaks, paler with distance. Seen in the menu and the cinematics. */
  private mountains(): THREE.Group {
    const g = new THREE.Group();
    const tone = [0x7f9a8a, 0x8fabae, 0xa9c0c8];
    for (let layer = 0; layer < 3; layer++) {
      const geo = new THREE.PlaneGeometry(420, 40, 110, 9).toNonIndexed();
      const p = geo.getAttribute('position');
      const h = 13 + layer * 9;
      const jig = (x: number, y: number, s: number): number => noise3(x * s, y * s, layer * 9 + 2);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const t = (p.getY(i) + 20) / 40;
        const ridge = (1 - Math.abs(jig(x, 0, 0.022))) ** 2 * 0.75 + (0.5 + 0.5 * jig(x, 5, 0.06)) * 0.35;
        p.setXYZ(i, x + jig(x, t * 90, 0.2) * 2, t * h * ridge - 2, -Math.sin(t * 1.4) * 16 + jig(x, t * 70, 0.16) * 2.6);
      }
      geo.computeVertexNormals();
      paintGeometry(geo, tone[layer]!, 0.05);
      const c = geo.getAttribute('color');
      for (let i = 0; i < p.count; i++) if (p.getY(i) > h * 0.62 + jig(p.getX(i), 1, 0.3) * 2.5) c.setXYZ(i, 0.86, 0.9, 0.93);
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, fog: true }));
      mesh.position.set(layer * 14 - 10, 0, -98 - layer * 24);
      g.add(mesh);
    }
    return g;
  }

  update(dt: number, time: number, wantOpen: boolean): void {
    this.gateOpen = damp(this.gateOpen, wantOpen ? 1 : 0, 3.2, dt);
    for (const leaf of this.leaves) leaf.rotation.y = -leaf.userData.side * this.gateOpen * 1.75;
    const f = 0.85 + Math.sin(time * 11) * 0.1 + Math.sin(time * 17.3) * 0.09;
    this.flames.scale.set(1, f, 1);
    this.flames.rotation.y = time * 1.7;
    this.fireLight.intensity = 14 * f;
  }
}
