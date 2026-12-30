import * as THREE from 'three';
import { env } from './materials';

const CAP = 700;

interface Particle {
  life: number;
  max: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  size: number;
  grow: number;
  alpha: number;
  wind: number;
}

const VERT = /* glsl */ `
attribute float aSize; attribute vec4 aColor; varying vec4 vColor; uniform float uScale;
void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.);
  gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`;
const FRAG = /* glsl */ `
varying vec4 vColor;
void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .35, d) * vColor.a;
  if (a < .01) discard; gl_FragColor = vec4(vColor.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** One pooled point cloud for dust, smoke and sparkles, plus GPU-animated snow. No allocation per frame. */
export class Effects {
  readonly group = new THREE.Group();
  private pool: Particle[] = Array.from({ length: CAP }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, gravity: 0, drag: 0, size: 0, grow: 0, alpha: 0, wind: 0 }));
  private next = 0;
  private pos = new Float32Array(CAP * 3);
  private color = new Float32Array(CAP * 4);
  private size = new Float32Array(CAP);
  private geo = new THREE.BufferGeometry();
  private scale = { value: 800 };
  private snowMat: THREE.ShaderMaterial;
  private snow: THREE.Points;
  private tint = new THREE.Color();
  private smokeIn = 0;

  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const points = new THREE.Points(this.geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: this.scale }, transparent: true, depthWrite: false }));
    points.frustumCulled = false;
    this.group.add(points);

    const n = 5200;
    const seed = new Float32Array(n * 3).map(() => Math.random());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    this.snowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: env.uTime, uWind: env.uWind, uScale: this.scale, uAmount: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uTravel: { value: new THREE.Vector2() } },
      vertexShader: /* glsl */ `
uniform float uTime, uWind, uScale, uAmount; uniform vec3 uCenter; uniform vec2 uTravel; varying float vA;
void main(){
  vec3 box = vec3(74., 30., 62.);
  vec3 p = position * box;
  float s = .6 + fract(position.x * 91.7) * .8;
  p.y -= uTime * (2.6 + s * 1.6);
  p.x += uTravel.x * s + sin(uTime * 1.3 + position.z * 40.) * .5;
  p.z += uTravel.y * s + cos(uTime * 1.1 + position.x * 40.) * .5;
  vec3 lo = uCenter - vec3(box.x * .5, 1., box.z * .5);
  p = mod(p - lo, box) + lo;
  vA = step(fract(position.z * 57.3), uAmount) * (.45 + s * .4);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_PointSize = (.10 + s * .10) * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .2, d) * vA; if (a < .01) discard; gl_FragColor = vec4(1., 1., 1., a); }`,
    });
    this.snow = new THREE.Points(g, this.snowMat);
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    this.group.add(this.snow);
  }

  resize(height: number, fov: number): void {
    this.scale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
  }

  private emit(x: number, y: number, z: number, p: Omit<Particle, 'max'>, color: THREE.ColorRepresentation): void {
    const i = this.next;
    this.next = (i + 1) % CAP;
    Object.assign(this.pool[i]!, p, { max: p.life });
    this.pos.set([x, y, z], i * 3);
    this.tint.set(color);
    this.color.set([this.tint.r, this.tint.g, this.tint.b, 0], i * 4);
  }

  dust(x: number, y: number, z: number, strength: number, snowy: number): void {
    const r = Math.random;
    this.emit(x + (r() - 0.5) * 0.4, y + 0.08, z + (r() - 0.5) * 0.4,
      { life: 0.55 + r() * 0.4, vx: (r() - 0.5) * 0.9, vy: 0.5 + r() * 0.5, vz: (r() - 0.5) * 0.9, gravity: 0.5, drag: 2.4, size: 0.3 + r() * 0.3, grow: 1, alpha: 0.34 * strength, wind: 0.6 },
      snowy > 0.4 ? 0xeaf1f5 : 0xcdb188);
  }

  /** Warm air out of his mouth with a bark. Clear in the cold, a hint otherwise. */
  breath(x: number, y: number, z: number, heading: number, power: number, snowy: number): void {
    const r = Math.random;
    for (let i = 0; i < 5; i++) {
      const v = (1 + r() * 1.6) * power;
      const a = heading + (r() - 0.5) * 0.5;
      this.emit(x, y, z, { life: 0.5 + r() * 0.4, vx: Math.sin(a) * v, vy: 0.25 + r() * 0.3, vz: Math.cos(a) * v, gravity: -0.1, drag: 2.6, size: 0.1 + r() * 0.08, grow: 0.5, alpha: 0.14 + 0.3 * snowy, wind: 0.5 }, 0xf2f5f7);
    }
  }

  /** Golden burst when a sheep gets home. */
  reward(x: number, y: number, z: number): void {
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 1 + Math.random() * 1.8;
      this.emit(x, y + 0.7, z, { life: 0.8 + Math.random() * 0.6, vx: Math.cos(a) * v, vy: 2.4 + Math.random() * 2.4, vz: Math.sin(a) * v, gravity: 5.2, drag: 0.9, size: 0.14 + Math.random() * 0.14, grow: -0.08, alpha: 1, wind: 0.1 }, Math.random() < 0.3 ? 0xffffff : 0xffcf5c);
    }
  }

  /** Expanding ring of soft puffs around the whistling shepherd. */
  wave(x: number, y: number, z: number, color: number, power: number): void {
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.emit(x + Math.cos(a) * 0.3, y, z + Math.sin(a) * 0.3, { life: 0.65, vx: Math.cos(a) * power, vy: 0, vz: Math.sin(a) * power, gravity: 0, drag: 1.4, size: 0.17, grow: 0.2, alpha: 0.65, wind: 0 }, color);
    }
  }

  hearts(x: number, y: number, z: number): void {
    for (let i = 0; i < 7; i++) this.emit(x + (Math.random() - 0.5) * 0.7, y, z + (Math.random() - 0.5) * 0.7, { life: 1.1, vx: (Math.random() - 0.5) * 0.4, vy: 0.9 + Math.random() * 0.6, vz: 0, gravity: -0.2, drag: 0.5, size: 0.16, grow: 0, alpha: 0.9, wind: 0.1 }, 0xff8f7a);
  }

  smoke(dt: number, at: THREE.Vector3, fire: THREE.Vector3): void {
    this.smokeIn -= dt;
    if (this.smokeIn > 0) return;
    this.smokeIn = 0.13;
    const r = Math.random;
    this.emit(at.x, at.y, at.z, { life: 3.6, vx: (r() - 0.5) * 0.15, vy: 0.95, vz: (r() - 0.5) * 0.15, gravity: -0.03, drag: 0.22, size: 0.28, grow: 0.42, alpha: 0.42, wind: 1 }, 0xe8e6e1);
    if (r() < 0.55) this.emit(fire.x + (r() - 0.5) * 0.3, fire.y + 0.5, fire.z, { life: 0.9, vx: (r() - 0.5) * 0.4, vy: 1.5 + r(), vz: 0, gravity: -0.3, drag: 0.3, size: 0.065, grow: 0, alpha: 1, wind: 0.6 }, 0xffb04a);
  }

  update(dt: number, center: THREE.Vector3, snow: number): void {
    const wind = env.uWind.value;
    for (let i = 0; i < CAP; i++) {
      const p = this.pool[i]!;
      if (p.life <= 0) continue;
      p.life -= dt;
      const k = Math.exp(-p.drag * dt);
      p.vx = p.vx * k + wind * p.wind * 2.6 * dt;
      p.vz = p.vz * k + wind * p.wind * 0.9 * dt;
      p.vy = p.vy * k - p.gravity * dt;
      this.pos[i * 3]! += p.vx * dt;
      this.pos[i * 3 + 1] = Math.max(0.03, this.pos[i * 3 + 1]! + p.vy * dt);
      this.pos[i * 3 + 2]! += p.vz * dt;
      p.size = Math.max(0, p.size + p.grow * dt);
      const t = p.life / p.max;
      this.size[i] = p.life > 0 ? p.size : 0;
      this.color[i * 4 + 3] = p.alpha * Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 8);
    }
    for (const n of ['position', 'aColor', 'aSize']) this.geo.getAttribute(n).needsUpdate = true;
    const u = this.snowMat.uniforms;
    this.snow.visible = snow > 0.01;
    u.uAmount!.value = snow;
    (u.uCenter!.value as THREE.Vector3).copy(center);
    const travel = u.uTravel!.value as THREE.Vector2;
    travel.x += dt * (1 + wind * 11);
    travel.y += dt * wind * 3.4;
  }
}
