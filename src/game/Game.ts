import { CommandCenter, type CommandOutcome } from '../ai/CommandCenter';
import { landmarkPosition } from '../ai/HerdSelection';
import type { Action, ActionType, Region } from '../ai/schema';
import { Ambience } from '../audio/Ambience';
import { AudioEngine } from '../audio/AudioEngine';
import { bout, type Mood } from '../audio/barks';
import { Music } from '../audio/Music';
import { Narrator } from '../audio/Narrator';
import { Sfx } from '../audio/Sfx';
import { VoiceInput } from '../audio/VoiceInput';
import { isFarBank, riverDistance } from '../core/MapLayout';
import { World } from '../core/World';
import { language, onLanguageChange, t, type VoiceLine } from '../i18n';
import { LEVELS } from '../levels';
import { CameraRig } from '../rendering/CameraRig';
import { walkHeight } from '../rendering/ground';
import { Stage } from '../rendering/Stage';
import type { OnlineServices } from '../services/OnlineServices';
import type { SaveSystem, Settings } from '../systems/SaveSystem';
import { starsFor } from '../systems/ScoreSystem';
import type { LevelId, Vec2 } from '../types';
import { Hud, QUICK } from '../ui/Hud';
import { Screens } from '../ui/Screens';
import { clamp, dist } from '../utils/math';
import { Cinematics, MENU_SHOT } from './Cinematics';
import { GameLoop } from './GameLoop';
import { InputManager } from './InputManager';
import { Tutorial } from './Tutorial';

export type Phase = 'menu' | 'opening' | 'playing' | 'paused' | 'over' | 'ending' | 'result';

const MAP_LABELS: readonly Region[] = ['GER', 'PEN', 'BRIDGE', 'TREES', 'ROCKS', 'HILL', 'FAR_BANK'];
const MENU_SEED = 7;

/** Connects the simulation to picture, sound, speech and menus, and decides what comes next. */
export class Game {
  phase: Phase = 'menu';
  world: World;
  readonly stage: Stage;
  readonly loop: GameLoop;
  readonly commands: CommandCenter;
  readonly narrator: Narrator;
  readonly hud: Hud;
  readonly screens: Screens;
  readonly cinematics: Cinematics;

  private audio = new AudioEngine();
  private sfx = new Sfx(this.audio);
  private ambience = new Ambience(this.audio);
  readonly music = new Music(this.audio);
  private voice: VoiceInput;
  private input: InputManager;
  private tutorial: Tutorial;
  private overIn = 0;
  private stride = 0;
  private nextBleat = 2;
  private nextAmbient = 1;
  private hintIn = 0;
  private atGate = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, private save: SaveSystem, services: OnlineServices, private forcedSeed: number | null) {
    const { settings } = save.data;
    this.stage = new Stage(canvas, settings.quality);
    this.commands = new CommandCenter(services);
    this.narrator = new Narrator(this.audio, services);
    this.voice = new VoiceInput(services);
    this.world = new World(LEVELS[1], MENU_SEED);

    this.hud = new Hud(
      {
        submit: (text) => void this.submit(text),
        quick: (type) => this.quick(type),
        mic: () => this.toggleMic(),
        pause: () => this.pause(),
        toggleSound: () => this.changeSettings({ muted: !save.data.settings.muted }),
        skipTutorial: () => this.tutorial.skip(),
        callBasar: () => this.call(),
      },
      MAP_LABELS.map((key) => ({ key, at: landmarkPosition(key, this.world) })),
    );
    this.tutorial = new Tutorial(this.hud, () => {
      save.data.tutorialDone = true;
      save.write();
    });
    this.screens = new Screens(save, {
      play: (level) => this.play(level),
      resume: () => this.resume(),
      restart: () => this.startLevel(this.world.level.id),
      toMenu: () => this.toMenu(),
      changeSettings: (patch) => this.changeSettings(patch),
      click: () => this.sfx.click(),
      star: (i) => this.sfx.star(i),
    });
    this.cinematics = new Cinematics(this.stage);
    ui.append(this.hud.root, this.cinematics.root, this.screens.root);

    this.input = new InputManager(canvas, {
      playing: () => this.phase === 'playing',
      move: (x, y) => {
        const v = CameraRig.toWorld(x, y);
        this.world.shepherd.input = this.phase === 'playing' ? v : { x: 0, z: 0 };
      },
      tap: (nx, ny) => this.walkTo(nx, ny),
      zoom: (d) => this.stage.rig.zoomBy(d),
      call: () => this.call(),
      whistle: () => this.world.whistle(),
      voice: () => this.toggleMic(),
      focusCommand: () => this.hud.input.focus(),
      quick: (i) => this.quick(QUICK[i]!.action),
      escape: () => this.escape(),
    });

    this.voice.onState = (on) => {
      this.hud.setMic(on);
      this.audio.duck(on);
    };
    this.voice.onText = (text) => {
      this.hud.input.value = '';
      void this.submit(text);
    };
    this.voice.onProblem = (p) => this.refuse(t(`reject.${p}`));
    this.narrator.onSubtitle = (text) => this.hud.setSubtitle(save.data.settings.subtitles ? text : null);
    this.narrator.volume = () => (save.data.settings.muted ? 0 : save.data.settings.voice);

    onLanguageChange(() => {
      save.setLanguage(language());
      this.hud.relabel();
      this.screens.draw();
      if (this.tutorial.active) this.tutorial.show();
      this.hintIn = 0;
    });
    const unlock = (): void => {
      this.audio.unlock();
      this.music.start();
      this.sfx.load();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    window.addEventListener('resize', () => this.stage.resize());
    document.addEventListener('visibilitychange', () => {
      this.audio.pause(document.hidden);
      if (document.hidden) {
        if (this.phase === 'playing') this.pause();
        this.loop.stop();
      } else this.loop.start();
    });

    this.applySettings();
    this.loop = new GameLoop((dt) => this.step(dt), (dt, alpha) => this.frame(dt, alpha));
    this.toMenu();
    this.loop.start();
  }

  // ---- Flow ----

  private enter(world: World): void {
    this.commands.cancel();
    this.voice.cancel();
    this.narrator.clear();
    this.tutorial.end();
    this.world.events.clear();
    this.world = world;
    this.stage.load(world);
    this.listen(world);
    this.hud.reset(world);
    this.overIn = 0;
    this.atGate = 0;
    this.input.release();
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    document.body.dataset.phase = phase;
    if (phase !== 'playing') this.hud.input.blur();
  }

  toMenu(): void {
    this.cinematics.skip();
    const world = new World(LEVELS[1], MENU_SEED);
    world.clockHeld = true;
    this.enter(world);
    this.cinematics.camp(world);
    this.stage.moodOverride = { storm: 0.06, daylight: 0.82 };
    this.stage.rig.setShot(MENU_SHOT, true);
    this.setPhase('menu');
    this.screens.show('menu');
  }

  private play(level: LevelId): void {
    this.audio.unlock();
    this.music.start();
    this.sfx.load();
    if (level === 1 && !this.save.data.introSeen) this.opening();
    else this.startLevel(level);
  }

  private opening(): void {
    const world = new World(LEVELS[1], MENU_SEED);
    world.clockHeld = true;
    this.enter(world);
    this.screens.hide();
    this.setPhase('opening');
    this.narrator.say('intro', { subtitle: false, priority: 3 });
    this.cinematics.opening(world, () => this.bark({ gain: 0.8, pan: 0 }, 'loud'), () => {
      this.save.data.introSeen = true;
      this.save.write();
      this.startLevel(1);
    });
  }

  startLevel(id: LevelId): void {
    const seed = this.forcedSeed ?? Math.floor(Math.random() * 100_000);
    this.enter(new World(LEVELS[id], seed));
    this.screens.hide();
    this.stage.moodOverride = null;
    this.stage.rig.setShot(null);
    this.setPhase('playing');
    this.music.start();
    this.hud.showTitle(t('level.label', { n: id }), t(`level.${id}.name`), t(`level.${id}.goal`));
    this.narrator.say(`start${id}` as VoiceLine);
    if (LEVELS[id].tutorial && !this.save.data.tutorialDone) this.tutorial.begin(this.world);
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.voice.cancel();
    this.input.release();
    this.setPhase('paused');
    this.screens.show('pause');
  }

  private resume(): void {
    this.screens.hide();
    this.setPhase('playing');
  }

  private escape(): void {
    if (this.cinematics.playing) this.cinematics.skip();
    else if (this.phase === 'playing') this.pause();
    else if (!this.screens.back() && this.phase === 'paused') this.resume();
  }

  private finishLevel(): void {
    const { world } = this;
    const won = world.outcome === 'WON';
    if (won && world.level.id === 5 && this.phase !== 'ending') {
      this.setPhase('ending');
      this.narrator.clear();
      this.narrator.say('ending', { subtitle: false, priority: 3 });
      this.cinematics.ending(world, () => this.bark({ gain: 0.7, pan: 0 }, 'joy'), () => this.showResult());
      return;
    }
    this.showResult();
  }

  private showResult(): void {
    const { world } = this;
    const won = world.outcome === 'WON';
    const score = world.score.total;
    const stars = starsFor(won, world.timeLeft, world.level.seconds);
    const isBest = this.save.record(world.level.id, won ? score : 0, stars);
    this.setPhase('result');
    this.screens.show('result', { level: world.level.id, won, stars, score, saved: world.savedCount, total: world.sheep.length, timeLeft: world.timeLeft, isBest });
  }

  // ---- Commands ----

  /** Every sentence, typed or spoken, passes through here. */
  async submit(text: string): Promise<void> {
    if (this.phase !== 'playing') return;
    const { world } = this;
    const waiting = this.commands.interpret(text, world);
    this.hud.setThinking(this.commands.thinking);
    const outcome = await waiting;
    if (!outcome || this.world !== world || this.phase !== 'playing') return;
    this.hud.setThinking(false);
    this.obey(outcome);
  }

  private obey(o: CommandOutcome): void {
    const source = { ai: o.source === 'ai' ? (o.provider ?? 'AI') : null };
    if (!o.understood) {
      this.sfx.rejected();
      this.world.dog.attention = 1.5;
      this.hud.say(t('reject.NOT_UNDERSTOOD'), 'no', source);
      return;
    }
    let refused = false;
    const off = this.world.events.on('actionRejected', () => (refused = true));
    this.world.issue(o.actions, o.append);
    off();
    if (refused) return;
    this.sfx.accepted();
    // Models garble Mongolian words now and then, so in Mongolian the game always uses its own sentences.
    const wording = language() === 'en' && o.language === 'en' ? o.feedback : null;
    this.hud.say(o.append ? t('feedback.append') : (wording ?? this.describe(o.actions)), 'ok', source);
    this.gesture(o.actions[0]!);
  }

  private quick(type: ActionType): void {
    if (this.phase !== 'playing') return;
    this.commands.cancel();
    this.hud.setThinking(false);
    // Buttons carry the action itself. No sentence is interpreted, so there is no badge.
    let refused = false;
    const off = this.world.events.on('actionRejected', () => (refused = true));
    this.world.issue([{ type }]);
    off();
    if (refused) return;
    this.sfx.accepted();
    this.hud.say(this.describe([{ type }]), 'ok');
    this.gesture({ type });
  }

  private call(): void {
    this.quick('CALL');
  }

  private describe(actions: readonly Action[]): string {
    return actions
      .slice(0, 2)
      .map(({ type, region }) => t(region && ['GATHER', 'DRIVE_TO_PEN'].includes(type) ? `feedback.${type}_AT` : `feedback.${type}`, { place: region ? t(`place.${region}`) : '' }))
      .join(' ');
  }

  private gesture(a: Action): void {
    const { shepherd } = this.stage;
    if (a.type === 'CALL' || a.type === 'RETURN') shepherd.play('call', 1.3);
    else if (a.type === 'PRAISE') shepherd.play(dist(this.world.dog.pos, this.world.shepherd.pos) < 2.6 ? 'pet' : 'call', 1.8);
    else shepherd.play('point', 1.3);
  }

  private refuse(text: string): void {
    this.sfx.rejected();
    this.hud.say(text, 'no');
  }

  private toggleMic(): void {
    if (this.phase === 'playing') this.voice.toggle(language());
  }

  private walkTo(nx: number, ny: number): void {
    const p = this.stage.rig.pick(nx, ny);
    if (!p) return;
    this.world.shepherd.target = p;
    this.stage.showMarker(p);
  }

  // ---- Settings ----

  private changeSettings(patch: Partial<Settings>): void {
    this.save.updateSettings(patch);
    if (patch.quality) this.stage.setQuality(patch.quality);
    if (patch.subtitles === false) this.hud.setSubtitle(null);
    this.applySettings();
  }

  private applySettings(): void {
    const s = this.save.data.settings;
    this.audio.apply(s);
    this.stage.reducedMotion = s.reducedMotion;
    this.stage.rig.sensitivity = s.camera;
    document.documentElement.classList.toggle('still', s.reducedMotion);
    this.hud.setSound(!s.muted);
  }

  // ---- What the world tells us ----

  private spot(p: Vec2, reach = 34): { gain: number; pan: number } {
    const { look } = this.stage.rig;
    const d = Math.hypot(p.x - look.x, p.z - look.z);
    return { gain: clamp(1 - d / reach, 0.05, 1), pan: clamp((p.x - look.x) / 20, -0.85, 0.85) };
  }

  /** One bout, heard and seen. He finishes it before he starts another. */
  private bark(from: { gain: number; pan: number }, mood: Mood): void {
    if (this.stage.dog.barking) return;
    const barks = bout(mood);
    this.stage.dog.bark(barks);
    this.sfx.bark(from, mood, barks);
  }

  private listen(world: World): void {
    const { events } = world;
    const { stage, sfx, narrator } = this;
    const at = (p: Vec2): [number, number, number] => [p.x, walkHeight(p.x, p.z), p.z];

    events.on('dogBark', ({ pos, loud }) => {
      const { dog } = world;
      const wolf = world.activeWolf();
      const threat = loud && wolf && Math.hypot(wolf.pos.x - pos.x, wolf.pos.z - pos.z) < 16;
      this.bark(this.spot(pos, loud ? 70 : 34), threat ? 'wolf' : loud ? 'loud' : dog.attention > 0 || dog.state === 'CELEBRATE' ? 'joy' : 'work');
    });
    events.on('dogPraised', () => {
      stage.dogJoy = 2;
      const [x, y, z] = at(world.dog.pos);
      stage.effects.hearts(x, y + 1.4, z);
    });
    events.on('dogCalled', () => (stage.dogJoy = Math.max(stage.dogJoy, 0.8)));
    events.on('whistle', ({ pos }) => {
      sfx.whistle();
      stage.shepherd.play('whistle', 1);
      stage.effects.wave(pos.x, walkHeight(pos.x, pos.z) + 1.4, pos.z, 0xe8f6ff, 9);
    });
    events.on('actionRejected', ({ reason }) => this.refuse(t(`reject.${reason}`)));
    events.on('actionDone', ({ type, remaining }) => {
      if (type === 'GATHER' && !remaining) this.hud.say(t('feedback.gathered'), 'info');
      this.hintIn = 0;
    });
    events.on('sheepSaved', ({ id, pos, saved, total }) => {
      const [x, y, z] = at(pos);
      stage.effects.reward(x, y, z);
      stage.flock.hop(id);
      sfx.sheepHome(saved - 1);
      if (saved === Math.ceil(total / 2) && total >= 15) narrator.say('half');
    });
    events.on('lambFound', () => narrator.say('lamb', { priority: 2 }));
    events.on('lambSaved', () => sfx.bleat({ gain: 0.7 }, true));
    events.on('wolfAppeared', ({ pos }) => {
      sfx.howl({ ...this.spot(pos, 60), gain: 0.7 });
      this.hud.showAlarm(t('hud.wolf'));
      narrator.say('wolf', { priority: 2 });
      this.hintIn = 0;
    });
    events.on('wolfNearHerd', () => {
      const wolf = world.activeWolf();
      if (wolf) sfx.growl(this.spot(wolf.pos));
    });
    events.on('wolfChased', () => {
      narrator.say('wolfGone');
      stage.dogJoy = 1.5;
    });
    events.on('timeWarning', ({ seconds }) => {
      if (seconds === 30) {
        this.hud.showAlarm(t('voice.seconds30'));
        narrator.say('seconds30', { priority: 2, subtitle: false });
      } else if (seconds === 12) {
        narrator.say('missing', { n: world.sheep.length - world.savedCount, priority: 2 });
        sfx.thunder(0.8);
      } else {
        sfx.thunder(1);
        this.hud.showAlarm(t('hud.storm'));
      }
    });
    events.on('levelWon', () => {
      this.music.triumph();
      this.tutorial.end();
      if (world.level.tutorial) this.save.data.tutorialDone = true;
      stage.shepherd.play('celebrate', 3);
      world.dog.command([{ type: 'PRAISE' }], false, world);
      narrator.say(world.level.id === 5 ? 'winLast' : 'win', { priority: 3 });
      this.overIn = 2.6;
      this.setPhase('over');
    });
    events.on('levelLost', () => {
      sfx.defeat();
      sfx.thunder(1);
      narrator.say('lose', { priority: 3 });
      this.overIn = 2.4;
      this.setPhase('over');
    });
  }

  /** The sentence that would help most right now, shown as a tappable example. */
  private suggestion(): string | null {
    if (this.tutorial.active) return this.tutorial.hint;
    const { world } = this;
    const { dog } = world;
    const wolf = world.activeWolf();
    if (wolf && dog.state !== 'CHASE_WOLF') return t('hint.wolf');
    if (dog.busy) return null;
    if (dog.selected.length) return t('hint.home');
    const loose = world.unsafeSheep().filter((s) => !s.lost);
    if (!loose.length) return world.lamb && !world.lamb.safe ? t('hint.lamb') : null;
    const mine = isFarBank(dog.pos);
    return loose.some((s) => isFarBank(s.pos) === mine) ? t(world.level.id === 1 ? 'hint.gather' : 'hint.both') : mine ? t('hint.both') : t('hint.far');
  }

  // ---- Every step and every frame ----

  private step(dt: number): void {
    if (this.phase === 'paused' || this.phase === 'result') return;
    this.world.step(dt);
    if (this.phase === 'playing') this.tutorial.update(dt);
    if (this.overIn > 0) {
      this.overIn -= dt;
      if (this.overIn <= 0) this.finishLevel();
    }
  }

  private frame(dt: number, alpha: number): void {
    const { world, stage } = this;
    const frozen = this.phase === 'paused';
    this.cinematics.update(dt);
    if (this.commands.thinking) world.dog.attention = Math.max(world.dog.attention, 0.3);
    if (this.phase === 'playing' || this.phase === 'over') stage.rig.follow(world.shepherd.pos, world.dog.pos);
    if (!frozen) stage.update(dt, alpha, world);
    stage.render(dt);

    if (this.phase === 'playing' || this.phase === 'over') {
      this.hud.update(dt, world, (p, height) => stage.project(p, height));
      this.hintIn -= dt;
      if (this.hintIn <= 0) {
        this.hintIn = 0.5;
        this.hud.setHint(this.phase === 'playing' && !this.hud.input.value ? this.suggestion() : null);
      }
    }
    if (!frozen) this.sound(dt);
  }

  private sound(dt: number): void {
    const { world, stage, sfx } = this;
    const storm = stage.moodOverride?.storm ?? world.weather.storm;
    const { look } = stage.rig;
    const river = world.level.frozenRiver ? 0 : clamp(1 - Math.max(0, riverDistance({ x: look.x, z: look.z })) / 16, 0, 1);
    this.ambience.update(dt, storm, river);
    this.music.intensity = storm;
    this.music.urgency = this.phase === 'playing' && world.timeLeft < 30 ? 1 : 0;
    this.music.update();

    const man = world.shepherd;
    this.stride += man.speed * dt;
    if (this.stride > 1.25) {
      this.stride = 0;
      sfx.step({ ...this.spot(man.pos), gain: 0.32 }, world.level.frozenRiver || storm > 0.75);
    }
    this.nextBleat -= dt;
    if (this.nextBleat <= 0) {
      const s = world.sheep[Math.floor(Math.random() * world.sheep.length)]!;
      const scared = world.sheep.some((o) => o.state === 'SCARED');
      const v = this.spot(s.pos);
      if (v.gain > 0.12) sfx.bleat({ ...v, gain: v.gain * 0.42 }, s.isLamb);
      this.nextBleat = (scared ? 0.7 : 3) + Math.random() * (scared ? 1 : 5);
    }
    this.nextAmbient -= dt;
    if (this.nextAmbient <= 0) {
      this.nextAmbient = 0.4 + Math.random() * 1.6;
      if (storm < 0.4 && Math.random() < 0.35) sfx.bird({ gain: 0.28, pan: Math.random() * 1.6 - 0.8 });
      else if (storm > 0.85 && Math.random() < 0.06) sfx.thunder(0.5);
      const fire = this.spot({ x: -13.4, z: -3.2 }, 14);
      if (fire.gain > 0.06) sfx.crackle({ ...fire, gain: fire.gain * 0.5 });
    }
    // The gate creaks when the first sheep of a group reaches it.
    const atGate = world.sheep.filter((s) => !s.safe && s.pos.x < -10.5 && Math.abs(s.pos.z - 9) < 4).length;
    if (atGate && !this.atGate) sfx.gate({ ...this.spot({ x: -14, z: 9 }), gain: 0.4 });
    this.atGate = atGate;
    if (this.phase === 'playing' && !world.clockHeld && world.timeLeft <= 12) {
      const s = Math.ceil(world.timeLeft);
      if (s !== this.lastTick) sfx.tick(s <= 5);
      this.lastTick = s;
    }
  }
  private lastTick = 0;
}
