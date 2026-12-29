import * as THREE from 'three';
import type { World } from '../core/World';
import { t } from '../i18n';
import type { Shot } from '../rendering/CameraRig';
import type { Stage } from '../rendering/Stage';
import type { Vec2 } from '../types';
import { h, replay } from '../ui/dom';

interface Cue {
  at: number;
  run: () => void;
}

const shot = (ex: number, ey: number, ez: number, lx: number, ly: number, lz: number): Shot => ({ eye: new THREE.Vector3(ex, ey, ez), look: new THREE.Vector3(lx, ly, lz) });

/** Low angle on the camp for the main menu: herder, dog, ger and mountains. */
export const MENU_SHOT = shot(-2.6, 2.5, 9.6, -10.6, 2.1, -3);

/** Timed camera moves and captions, played with the game's own actors. */
export class Cinematics {
  readonly root = h('div', { id: 'cinema' });
  private caption = h('p', { className: 'caption', 'data-testid': 'caption' });
  private title = h('div', { className: 'cinema-title' });
  private skipButton = h('button', { type: 'button', className: 'plain skip', 'data-testid': 'skip' });
  private cues: Cue[] = [];
  private time = 0;
  private drift: { eye: THREE.Vector3; live: Shot } | null = null;
  private finish: (() => void) | null = null;

  constructor(private stage: Stage) {
    this.root.append(this.caption, this.title, this.skipButton);
    this.skipButton.addEventListener('click', () => this.skip());
  }

  get playing(): boolean {
    return this.finish !== null;
  }

  private say(key: string | null): void {
    this.caption.textContent = key ? t(key) : '';
    if (key) replay(this.caption, 'show');
  }

  /** Cuts to a shot that keeps gliding by `dx, dy, dz` metres per second. */
  private cut(s: Shot, dx = 0, dy = 0, dz = 0): void {
    const live = { eye: s.eye.clone(), look: s.look.clone() };
    this.drift = { eye: new THREE.Vector3(dx, dy, dz).multiplyScalar(this.stage.reducedMotion ? 0 : 1), live };
    this.stage.rig.setShot(live, true);
  }

  private start(cues: Cue[], done: () => void): void {
    this.cues = cues.sort((a, b) => a.at - b.at);
    this.time = 0;
    this.finish = done;
    this.title.classList.remove('show');
    this.title.replaceChildren(h('h1', {}, t('title.name')), h('p', {}, t('title.sub')));
    this.skipButton.textContent = t('cinema.skip');
    this.root.className = 'on';
    this.update(0);
  }

  skip(): void {
    const done = this.finish;
    if (!done) return;
    this.finish = null;
    this.cues = [];
    this.drift = null;
    this.say(null);
    this.root.className = '';
    this.stage.moodOverride = null;
    done();
  }

  update(dt: number): void {
    if (!this.finish) return;
    this.time += dt;
    if (this.drift) this.drift.live.eye.addScaledVector(this.drift.eye, dt);
    while (this.cues.length && this.cues[0]!.at <= this.time) this.cues.shift()!.run();
  }

  private place(actor: { pos: Vec2; prev: Vec2; heading: number; prevHeading: number }, x: number, z: number, heading: number): void {
    Object.assign(actor.pos, { x, z });
    Object.assign(actor.prev, { x, z });
    actor.heading = actor.prevHeading = heading;
  }

  /** Herder and dog side by side in front of the ger, facing the camera. */
  camp(world: World): void {
    world.shepherd.heading = world.shepherd.prevHeading = 0.5;
    world.dog.gaze = { x: MENU_SHOT.eye.x, z: MENU_SHOT.eye.z };
    world.dog.heading = world.dog.prevHeading = 0.62;
  }

  /** Fifteen seconds: sunrise, the flock, the storm, the dog, the title. */
  opening(world: World, bark: () => void, done: () => void): void {
    const { stage } = this;
    const { dog, shepherd } = world;
    stage.moodOverride = { storm: 0.02, daylight: 0.95 };
    this.camp(world);
    const flock = world.sheep[0]!.pos;
    this.start([
      { at: 0, run: () => { this.cut(shot(-5, 3, 11, -15.5, 3.3, -8), -0.35, 0.12, 0); this.say('cinema.intro1'); } },
      { at: 3.4, run: () => { this.cut(shot(flock.x + 7, 1.7, flock.z + 7.5, flock.x - 1.5, 1, flock.z), -0.5, 0, 0); stage.moodOverride = { storm: 0.1, daylight: 0.7 }; this.say('cinema.intro2'); } },
      { at: 6.2, run: () => this.cut(shot(dog.pos.x + 3.4, 1.6, dog.pos.z + 6, (dog.pos.x + shepherd.pos.x) / 2, 1.3, dog.pos.z), -0.25, 0, -0.1) },
      { at: 8.6, run: () => { this.cut(shot(2, 5, 17, 4, 7.5, -12), 0, 0.3, -0.6); stage.moodOverride = { storm: 0.62, daylight: 0.9 }; this.say('cinema.intro3'); } },
      { at: 11, run: () => { this.cut(shot(dog.pos.x + 2.7, 1.3, dog.pos.z + 4.3, dog.pos.x + 0.15, 1.3, dog.pos.z), 0, 0.05, 0); dog.attention = 1.5; this.say('cinema.intro4'); } },
      { at: 11.9, run: () => { world.dog.command([{ type: 'FOLLOW' }], false, world); stage.dog.bark(); bark(); } },
      { at: 13.2, run: () => { this.cut(shot(4, 13, 30, -3, 6, -8), 0, -0.4, -0.8); stage.moodOverride = { storm: 0.35, daylight: 0.85 }; this.say(null); replay(this.title, 'show'); } },
      { at: 16, run: () => this.skip() },
    ], done);
  }

  /** After the last storm: calm light, a full pen, and a hand on his head. */
  ending(world: World, bark: () => void, done: () => void): void {
    const { stage } = this;
    const { dog, shepherd } = world;
    stage.moodOverride = { storm: 0.75, daylight: 0.6 };
    this.start([
      { at: 0, run: () => { this.cut(shot(-8, 8, 24, -18, 1.5, 8), -0.2, -0.15, -0.5); this.say('cinema.end1'); } },
      { at: 0.4, run: () => { stage.moodOverride = { storm: 0.02, daylight: 0.9 }; } },
      { at: 4.6, run: () => {
        this.place(dog, -9.1, 3.6, 0.5);
        this.place(shepherd, -7.75, 3.45, 0.35);
        dog.gaze = { x: -6.6, z: 8.4 };
        shepherd.target = null;
        shepherd.input = { x: 0, z: 0 };
        dog.command([{ type: 'SIT' }], false, world);
        this.cut(shot(-6.6, 1.9, 10.2, -8.6, 1.3, 3.5), -0.16, 0, -0.12);
      } },
      { at: 5.4, run: () => { stage.shepherd.play('pet', 9); stage.dogJoy = 3; this.say('cinema.end2'); } },
      { at: 8.8, run: () => { stage.dogJoy = 3; bark(); stage.dog.bark(); this.say('cinema.end3'); } },
      { at: 12.6, run: () => { this.cut(shot(-1, 6, 22, -11, 4, -4), 0.3, 0.7, 0.9); this.say(null); replay(this.title, 'show'); } },
      { at: 16.5, run: () => this.skip() },
    ], done);
  }
}
