import * as THREE from 'three';
import { MAP } from '../core/Config';
import type { World } from '../core/World';
import type { Sheep } from '../entities/Sheep';
import type { Vec2 } from '../types';
import { clamp, damp, lerp, lerpAngle } from '../utils/math';
import { CameraRig } from './CameraRig';
import { BASAR_LOOK, Canine, WOLF_LOOK } from './Canine';
import { Effects } from './Effects';
import { Environment } from './Environment';
import { FlockView } from './FlockView';
import { walkHeight } from './ground';
import { env } from './materials';
import { ShepherdView } from './ShepherdView';
import { Terrain } from './Terrain';

export type Quality = 'low' | 'medium' | 'high';

interface Mood {
  sun: THREE.Color;
  sunPower: number;
  ambient: THREE.Color;
  bounce: THREE.Color;
  ambientPower: number;
  zenith: THREE.Color;
  horizon: THREE.Color;
}

const mood = (sun: number, sunPower: number, ambient: number, bounce: number, ambientPower: number, zenith: number, horizon: number): Mood => ({
  sun: new THREE.Color(sun), sunPower, ambient: new THREE.Color(ambient), bounce: new THREE.Color(bounce), ambientPower, zenith: new THREE.Color(zenith), horizon: new THREE.Color(horizon),
});

const DAY = mood(0xffe6bd, 3.5, 0xbfdcec, 0x8a7a4a, 1.35, 0x5fa9cf, 0xf6e3bd);
const DUSK = mood(0xffb878, 3.3, 0xb9bfe0, 0x8a6548, 1.3, 0x5d7fae, 0xf7c596);
const STORM = mood(0xc6d3e2, 1.15, 0xa9bccd, 0x7f8a92, 1.75, 0x5f7284, 0xaab9c6);

/** Owns the renderer and draws whatever the simulation says. It never writes back to the world. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  readonly effects = new Effects();
  readonly dog = new Canine(BASAR_LOOK);
  readonly shepherd = new ShepherdView();
  readonly flock = new FlockView();
  readonly environment = new Environment();
  readonly terrain: Terrain;
  /** Overrides for menus and cinematics: storm level and daylight. */
  moodOverride: { storm: number; daylight: number } | null = null;
  dogJoy = 0;
  reducedMotion = false;

  private wolves = [new Canine(WOLF_LOOK), new Canine(WOLF_LOOK)];
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  private sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private clouds: THREE.InstancedMesh;
  private marker: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private markerT = 0;
  private storm = 0;
  private daylight = 0.2;
  private time = 0;
  private dustIn = 0;
  private stepped = { dog: 0 };
  private marked = new Set<Sheep>();
  private pixelRatio = 1;
  private maxRatio = 1.5;
  private frameAvg = 1 / 60;
  private adaptIn = 3;
  private oddFrame = false;
  private density = 1;
  private relief = 1;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.terrain = new Terrain(quality === 'low' ? 14000 : 40000);
    this.scene.fog = new THREE.Fog(0xffffff, 60, 200);

    this.sun.castShadow = true;
    const s = this.sun.shadow.camera;
    s.near = 10;
    s.far = 130;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(330, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Color() } },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: /* glsl */ `varying vec3 vDir; uniform vec3 uZenith, uHorizon, uSun, uGlow;
void main(){ vec3 d = normalize(vDir); vec3 c = mix(uHorizon, uZenith, pow(clamp(d.y * 1.9, 0., 1.), .62));
  float s = max(dot(d, normalize(uSun)), 0.); c += uGlow * (pow(s, 9.) * .35 + pow(s, 90.) * .5 + smoothstep(.9988, .9993, s) * 2.);
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.sky.frustumCulled = false;
    this.clouds = this.buildClouds();
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, depthWrite: false }));
    this.marker.visible = false;

    this.scene.add(this.sky, this.clouds, this.terrain.group, this.environment.group, this.flock.group, this.dog.root, this.shepherd.root, this.effects.group, this.marker);
    for (const w of this.wolves) {
      w.root.visible = false;
      this.scene.add(w.root);
    }
    this.setQuality(quality);
    this.resize();
  }

  setQuality(q: Quality): void {
    this.maxRatio = q === 'high' ? 2 : q === 'medium' ? 1.5 : 1;
    this.pixelRatio = Math.min(window.devicePixelRatio, this.maxRatio);
    this.density = q === 'high' ? 1 : q === 'medium' ? 0.62 : 0.3;
    this.relief = 1;
    this.terrain.setGrassDensity(this.density);
    const size = q === 'high' ? 2048 : q === 'medium' ? 1536 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    // Low quality halves the fur layers and refreshes shadows every other frame.
    this.renderer.shadowMap.autoUpdate = q !== 'low';
    this.dog.setFur(q === 'low' ? 0.5 : 1);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
    this.effects.resize(h * this.pixelRatio, this.rig.camera.fov);
  }

  /** Dresses the set for a new level. */
  load(world: World): void {
    this.flock.setFlock(world.sheep);
    this.environment.setExtraRocks(world.layout.extraRocks);
    this.terrain.ice.value = world.level.frozenRiver ? 1 : 0;
    this.marker.visible = false;
    this.marked.clear();
    this.dogJoy = 0;
    this.storm = world.weather.storm;
    this.daylight = world.level.daylight;
  }

  showMarker(p: Vec2): void {
    this.marker.position.set(p.x, walkHeight(p.x, p.z) + 0.06, p.z);
    this.markerT = 1;
  }

  private buildClouds(): THREE.InstancedMesh {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8d99a3, emissiveIntensity: 0.55, fog: false }), 150);
    const m = new THREE.Matrix4();
    let i = 0;
    for (let c = 0; c < 15; c++) {
      const cx = -190 + c * 27 + Math.sin(c * 5.1) * 12;
      const cy = 40 + Math.abs(Math.sin(c * 2.7)) * 30;
      for (let k = 0; k < 10; k++) {
        const t = (k - 4.5) / 4.5;
        const r = (1 - t * t * 0.75) * (4.6 + Math.sin(c * 3 + k * 2.2) * 1.7);
        m.makeScale(r * 1.5, r * 0.72, r).setPosition(cx + t * 13, cy + Math.sin(k * 1.9 + c) * 1.3, -175 - (c % 4) * 14 + Math.cos(k * 2.1) * 3);
        mesh.setMatrixAt(i++, m);
      }
    }
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Blends light, sky and fog between a golden day, a warm dusk and the storm. */
  private light(dt: number): void {
    const storm = (this.storm = damp(this.storm, this.moodOverride?.storm ?? this.storm, 1.2, dt));
    const day = (this.daylight = damp(this.daylight, this.moodOverride?.daylight ?? this.daylight, 1.2, dt));
    const grey = clamp(storm * 1.05, 0, 1) ** 1.25;
    const mix = (a: THREE.Color, b: THREE.Color, c: THREE.Color, out: THREE.Color): THREE.Color => out.copy(a).lerp(b, day).lerp(c, grey);
    mix(DAY.sun, DUSK.sun, STORM.sun, this.sun.color);
    this.sun.intensity = lerp(lerp(DAY.sunPower, DUSK.sunPower, day), STORM.sunPower, grey);
    mix(DAY.ambient, DUSK.ambient, STORM.ambient, this.hemi.color);
    mix(DAY.bounce, DUSK.bounce, STORM.bounce, this.hemi.groundColor);
    this.hemi.intensity = lerp(lerp(DAY.ambientPower, DUSK.ambientPower, day), STORM.ambientPower, grey);
    const u = this.sky.material.uniforms;
    mix(DAY.zenith, DUSK.zenith, STORM.zenith, u.uZenith!.value as THREE.Color);
    const horizon = mix(DAY.horizon, DUSK.horizon, STORM.horizon, u.uHorizon!.value as THREE.Color);
    (u.uGlow!.value as THREE.Color).copy(this.sun.color).multiplyScalar(1 - grey * 0.95);
    const dir = new THREE.Vector3(-0.62, lerp(0.86, 0.6, day), 0.34);
    (u.uSun!.value as THREE.Vector3).set(-0.42, lerp(0.3, 0.13, day), -1);
    env.uRim.value.copy(this.sun.color).multiplyScalar(lerp(1, 0.55, grey));

    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(horizon);
    const d = this.rig.camera.position.distanceTo(this.rig.look);
    // Fog thickens with the storm but the flock around the player always stays readable.
    fog.near = lerp(d + 45, d * 0.62, storm ** 2.2);
    fog.far = lerp(d + 190, d * 2.1, storm ** 1.4);

    const look = this.rig.look;
    this.sun.target.position.set(look.x, 0, look.z);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir.normalize(), 62);
    const half = clamp(d * 0.62, 20, 46);
    const cam = this.sun.shadow.camera;
    if (Math.abs(cam.right - half) > 2) {
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.updateProjectionMatrix();
    }
    (this.clouds.material as THREE.MeshLambertMaterial).color.setScalar(1 - grey * 0.42);
    env.uWind.value = damp(env.uWind.value, this.reducedMotion ? 0.05 : 0.12 + storm * 0.85, 1.5, dt);
    env.uCloud.value = 0.35 + 0.65 * Math.min(1, storm * 2.2) * (1 - grey * 0.7);
  }

  update(dt: number, alpha: number, world: World): void {
    this.time += dt;
    env.uTime.value += dt;
    if (!this.moodOverride) {
      this.storm = world.weather.storm;
      this.daylight = world.level.daylight;
    }
    const snowing = this.moodOverride ? clamp((this.storm - 0.5) * 2, 0, 1) : world.weather.snow;
    // Snow settles slowly and stays. The frozen level starts dusted.
    const lying = this.moodOverride ? snowing * 0.6 : (world.level.frozenRiver ? 0.42 : 0) + clamp((this.storm - 0.5) * 1.1, 0, 0.55);
    env.uSnow.value = damp(env.uSnow.value, lying, 0.9, dt);

    const { dog, shepherd } = world;
    const dx = lerp(dog.prev.x, dog.pos.x, alpha);
    const dz = lerp(dog.prev.z, dog.pos.z, alpha);
    const dh = lerpAngle(dog.prevHeading, dog.heading, alpha);
    const sx = lerp(shepherd.prev.x, shepherd.pos.x, alpha);
    const sz = lerp(shepherd.prev.z, shepherd.pos.z, alpha);
    this.dog.root.position.set(dx, walkHeight(dx, dz), dz);
    this.dog.root.rotation.y = dh;
    this.shepherd.root.position.set(sx, walkHeight(sx, sz), sz);
    this.shepherd.root.rotation.y = lerpAngle(shepherd.prevHeading, shepherd.heading, alpha);

    this.dogJoy = Math.max(0, this.dogJoy - dt * 0.4);
    const working = dog.collecting || dog.pushing;
    const joy = dog.state === 'CELEBRATE' || dog.attention > 0 ? 1 : Math.min(1, this.dogJoy);
    const sit = dog.state === 'SIT' || dog.state === 'LISTENING' || dog.state === 'STOP' || (dog.state === 'IDLE' && dog.speed < 0.1);
    this.dog.update(dt, {
      speed: dog.speed, sit, joy, low: working ? 0.75 : dog.state === 'FIND_LAMB' && dog.speed < 0.5 ? 0.9 : 0, alert: working || world.activeWolf() ? 1 : dog.attention > 0 ? 0.8 : 0,
      lookAt: dog.gaze ? null : dog.attention > 0 || (sit && !dog.selected.length) ? this.shepherd.root.position : null,
    }, dh);
    this.shepherd.update(dt, shepherd.speed);

    this.wolves.forEach((view, i) => {
      const w = world.wolves[i];
      view.root.visible = !!w?.visible;
      if (!w?.visible) return;
      const x = lerp(w.prev.x, w.pos.x, alpha);
      const z = lerp(w.prev.z, w.pos.z, alpha);
      const h = lerpAngle(w.prevHeading, w.heading, alpha);
      view.root.position.set(x, walkHeight(x, z), z);
      view.root.rotation.y = h;
      view.update(dt, { speed: w.speed, sit: false, joy: 0, low: w.state === 'STALKING' ? 0.8 : 0.25, alert: 0, lookAt: null }, h);
      if (w.speed > 4 && Math.random() < dt * 20) this.effects.dust(x, walkHeight(x, z), z, 0.8, env.uSnow.value);
    });

    this.marked.clear();
    for (const s of dog.busy ? dog.targets : dog.selected) this.marked.add(s);
    this.flock.update(dt, alpha, world.sheep, this.marked);

    if (this.dog.barked) {
      const m = this.dog.muzzle();
      this.effects.breath(m.x, m.y, m.z, dh, this.dog.barked, env.uSnow.value);
    }

    // Dust under fast paws and hooves
    this.dustIn -= dt;
    if (this.dustIn <= 0) {
      this.dustIn = 0.045;
      this.stepped.dog++;
      if (dog.speed > 4) this.effects.dust(dx, walkHeight(dx, dz), dz, clamp((dog.speed - 3) / 4, 0, 1), env.uSnow.value);
      if (shepherd.speed > 4 && this.stepped.dog % 3 === 0) this.effects.dust(sx, walkHeight(sx, sz), sz, 0.5, env.uSnow.value);
      const s = world.sheep[this.stepped.dog % world.sheep.length]!;
      if (s.speed > 1.6) this.effects.dust(s.pos.x, walkHeight(s.pos.x, s.pos.z), s.pos.z, 0.6, env.uSnow.value);
    }

    this.markerT = Math.max(0, this.markerT - dt * 1.4);
    this.marker.visible = this.markerT > 0;
    this.marker.scale.setScalar(1.5 - this.markerT * 0.6);
    this.marker.material.opacity = this.markerT;

    const nearGate = world.sheep.some((s) => !s.safe && s.pos.x < -7.5 && Math.abs(s.pos.z - 9) < 5) || (dog.pos.x < -9 && Math.abs(dog.pos.z - 9) < 4 && dog.busy);
    this.environment.update(dt, this.time, nearGate);
    this.environment.fireLight.visible = this.maxRatio > 1;
    this.effects.smoke(dt, this.environment.chimneyTop, this.environment.fire);
    this.rig.update(dt);
    this.light(dt);
    this.effects.update(dt, this.rig.look, snowing);
    this.clouds.position.x = ((this.time * 0.8) % 60) - 30;
    this.sky.position.copy(this.rig.camera.position);
  }

  render(dt: number): void {
    if (!this.renderer.shadowMap.autoUpdate) this.renderer.shadowMap.needsUpdate = this.oddFrame = !this.oddFrame;
    this.renderer.render(this.scene, this.rig.camera);
    this.adapt(dt);
  }

  /** Lowers the resolution when frames run long and restores it when there is headroom. */
  private adapt(dt: number): void {
    this.frameAvg = lerp(this.frameAvg, Math.min(dt, 0.1), 0.04);
    this.adaptIn -= dt;
    if (this.adaptIn > 0) return;
    this.adaptIn = 1.5;
    const cap = Math.min(window.devicePixelRatio, this.maxRatio);
    const fps = 1 / this.frameAvg;
    const next = fps < 42 ? this.pixelRatio * 0.85 : fps > 57 ? this.pixelRatio * 1.06 : this.pixelRatio;
    const floor = Math.min(0.7, cap);
    // Resolution alone was not enough: thin out the grass as well.
    if (fps < 38 && this.pixelRatio <= floor + 0.01 && this.relief > 0.3) {
      this.relief *= 0.6;
      this.terrain.setGrassDensity(this.density * this.relief);
    }
    const clamped = clamp(next, floor, cap);
    if (Math.abs(clamped - this.pixelRatio) > 0.02) {
      this.pixelRatio = clamped;
      this.resize();
    }
  }

  get stats(): { fps: number; calls: number; triangles: number; ratio: number } {
    return { fps: 1 / this.frameAvg, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, ratio: this.pixelRatio };
  }

  project(p: Vec2, height: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(p.x, walkHeight(p.x, p.z) + height, p.z).project(this.rig.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, visible: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 };
  }

  static readonly bounds = MAP;
}
