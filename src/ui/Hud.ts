import type { ActionType } from '../ai/schema';
import type { World } from '../core/World';
import { t } from '../i18n';
import type { Vec2 } from '../types';
import { clamp } from '../utils/math';
import { h, icon, replay, setClass, setText, type IconName } from './dom';

export interface HudActions {
  submit(text: string): void;
  quick(type: ActionType): void;
  mic(): void;
  pause(): void;
  toggleSound(): void;
  skipTutorial(): void;
  callBasar(): void;
}

export interface Landmark {
  key: string;
  at: Vec2;
}

export const QUICK: readonly { key: 'gather' | 'home' | 'protect' | 'follow' | 'stop'; action: ActionType; icon: IconName }[] = [
  { key: 'gather', action: 'GATHER', icon: 'gather' },
  { key: 'home', action: 'DRIVE_TO_PEN', icon: 'home' },
  { key: 'protect', action: 'PROTECT', icon: 'protect' },
  { key: 'follow', action: 'FOLLOW', icon: 'follow' },
  { key: 'stop', action: 'STOP', icon: 'stop' },
];

type Project = (p: Vec2, height: number) => { x: number; y: number; visible: boolean };

/** Everything on screen while the player herds. */
export class Hud {
  readonly root = h('div', { id: 'hud', 'aria-live': 'off' });
  readonly input = h('input', { id: 'command', type: 'text', maxlength: 200, autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'false', enterkeyhint: 'send' });
  private levelName = h('p', { className: 'level-name' });
  private count = h('strong', { 'data-testid': 'saved' });
  private total = h('span', { className: 'total' });
  private lamb = h('p', { className: 'flag flag-lamb' });
  private flock = h('div', { className: 'flock', role: 'status' });
  private time = h('strong', { 'data-testid': 'time' });
  private timeLabel = h('span', { className: 'label' });
  private stormFill = h('i');
  private stormBar = h('div', { className: 'storm-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, this.stormFill);
  private clock = h('div', { className: 'clock' });
  private score = h('strong', { 'data-testid': 'score' });
  private scoreLabel = h('span', { className: 'label' });
  private sound = h('button', { className: 'round', type: 'button' });
  private pause = h('button', { className: 'round', type: 'button', 'data-testid': 'pause' }, icon('pause'));
  private state = h('strong', { 'data-testid': 'dog-state' });
  private line = h('span', { className: 'feedback', 'data-testid': 'feedback', role: 'status' });
  private badge = h('em', { className: 'badge', 'data-testid': 'source' });
  private hint = h('button', { className: 'hint', type: 'button', 'data-testid': 'hint' });
  private mic = h('button', { className: 'round mic', type: 'button', 'data-testid': 'mic' }, icon('mic'));
  private send = h('button', { className: 'round send', type: 'submit', 'data-testid': 'send' }, icon('send'));
  private quick: HTMLButtonElement[] = [];
  private subtitle = h('p', { className: 'subtitle', 'data-testid': 'subtitle' });
  private alarm = h('p', { className: 'alarm', role: 'alert' });
  private card = h('div', { className: 'title-card' });
  private lesson = h('div', { className: 'lesson', 'data-testid': 'lesson' });
  private wolf = h('div', { className: 'wolf-mark' }, icon('wolf'));
  private frost = h('div', { className: 'frost' });
  private places: { el: HTMLElement; at: Vec2; key: string }[] = [];
  private hintText = '';
  private shownScore = 0;
  private lastSaved = -1;
  private lastSecond = -1;
  private lineTimer = 0;
  private micOn = false;
  private thinking = false;
  private soundOn = true;

  constructor(private actions: HudActions, landmarks: readonly Landmark[]) {
    this.flock.append(this.levelName, h('p', { className: 'count' }, icon('sheep'), this.count, this.total), this.lamb);
    this.clock.append(this.time, this.timeLabel, this.stormBar);
    const right = h('div', { className: 'corner' }, h('div', { className: 'score' }, this.scoreLabel, this.score), this.sound, this.pause);
    this.sound.addEventListener('click', () => actions.toggleSound());
    this.pause.addEventListener('click', () => actions.pause());

    const form = h('form', { className: 'talk-form' }, this.mic, this.input, this.send);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value;
      this.input.value = '';
      // Hands go back to the walking keys straight after sending.
      this.input.blur();
      if (text.trim()) actions.submit(text);
    });
    this.mic.addEventListener('click', () => actions.mic());
    this.hint.addEventListener('click', () => this.hintText && actions.submit(this.hintText));
    const row = h('div', { className: 'quick' });
    QUICK.forEach((q, i) => {
      const b = h('button', { type: 'button', 'data-testid': `quick-${q.key}` }, icon(q.icon), h('span'), h('kbd', {}, String(i + 1)));
      b.addEventListener('click', () => actions.quick(q.action));
      this.quick.push(b);
      row.append(b);
    });
    const talk = h('div', { className: 'talk' }, h('p', { className: 'dog-line' }, this.state, this.line, this.badge), this.hint, form, row);

    const labels = h('div', { className: 'places', 'aria-hidden': 'true' });
    for (const l of landmarks) {
      const el = h('span');
      labels.append(el);
      this.places.push({ el, at: l.at, key: l.key });
    }
    this.root.append(this.frost, labels, this.wolf, this.flock, this.clock, right, this.card, this.alarm, this.subtitle, this.lesson, talk);
    // A clicked button gives the keyboard back, so Enter opens the command field instead of clicking again.
    this.root.addEventListener('click', (e) => {
      if (e.detail > 0) (e.target as HTMLElement).closest('button')?.blur();
    });
    this.relabel();
  }

  /** Refreshes fixed text after a language change. */
  relabel(): void {
    setText(this.scoreLabel, t('hud.score'));
    this.stormBar.setAttribute('aria-label', t('hud.storm'));
    this.pause.setAttribute('aria-label', t('hud.pause'));
    this.input.placeholder = t('command.placeholder');
    this.input.setAttribute('aria-label', t('command.placeholder'));
    this.mic.setAttribute('aria-label', t('command.mic'));
    this.send.setAttribute('aria-label', t('command.send'));
    QUICK.forEach((q, i) => setText(this.quick[i]!.querySelector('span:not(.icon)') as HTMLElement, t(`quick.${q.key}`)));
    for (const p of this.places) setText(p.el, t(`label.${p.key}`));
    this.setSound(this.soundOn);
  }

  setSound(on: boolean): void {
    this.soundOn = on;
    this.sound.replaceChildren(icon(on ? 'sound' : 'muted'));
    this.sound.setAttribute('aria-label', t(on ? 'hud.sound' : 'hud.soundOff'));
    this.sound.setAttribute('aria-pressed', String(!on));
  }

  setMic(on: boolean): void {
    this.micOn = on;
    setClass(this.mic, 'live', on);
    this.input.placeholder = t(on ? 'command.listening' : 'command.placeholder');
  }

  setThinking(on: boolean): void {
    this.thinking = on;
  }

  /** One line about what just happened. The badge says who understood the command. */
  say(text: string, tone: 'ok' | 'no' | 'info' = 'info', source: { ai: string | null } | null = null): void {
    setText(this.line, text);
    this.line.dataset.tone = tone;
    replay(this.line, 'pop');
    this.lineTimer = 5.5;
    this.badge.hidden = !source;
    if (source) {
      setText(this.badge, source.ai ? `${t('command.ai')} · ${source.ai}` : t('command.local'));
      this.badge.title = source.ai ? t('command.aiTitle', { provider: source.ai }) : t('command.localTitle');
      this.badge.dataset.source = source.ai ? 'ai' : 'local';
    }
  }

  setHint(text: string | null): void {
    this.hintText = text ?? '';
    this.hint.hidden = !text;
    if (text) this.hint.replaceChildren(h('span', {}, t('command.try')), ` “${text}”`);
  }

  setSubtitle(text: string | null): void {
    setText(this.subtitle, text ?? '');
    setClass(this.subtitle, 'on', !!text);
  }

  showAlarm(text: string): void {
    this.card.classList.remove('show');
    setText(this.alarm, text);
    replay(this.alarm, 'ring');
  }

  showTitle(title: string, name: string, goal: string): void {
    this.card.replaceChildren(h('span', {}, title), h('h2', {}, name), h('p', {}, goal));
    replay(this.card, 'show');
  }

  setLesson(lesson: { title: string; how: string; call?: boolean; skip: boolean } | null): void {
    setClass(this.lesson, 'on', !!lesson);
    if (!lesson) return;
    this.card.classList.remove('show');
    const how = lesson.call
      ? h('button', { type: 'button', className: 'lesson-do', 'data-testid': 'lesson-call', onclick: () => this.actions.callBasar() }, lesson.how)
      : h('span', {}, lesson.how);
    this.lesson.replaceChildren(h('strong', {}, lesson.title), how);
    if (lesson.skip) this.lesson.append(h('button', { type: 'button', className: 'plain', 'data-testid': 'skip-tutorial', onclick: () => this.actions.skipTutorial() }, t('tutorial.skip')));
    replay(this.lesson, 'pop');
  }

  reset(world: World): void {
    this.lastSaved = -1;
    this.lastSecond = -1;
    this.shownScore = 0;
    this.input.value = '';
    this.lineTimer = 0;
    setText(this.line, '');
    this.badge.hidden = true;
    this.setHint(null);
    this.setSubtitle(null);
    this.setLesson(null);
    this.card.classList.remove('show');
    this.alarm.classList.remove('ring');
    setText(this.total, ` / ${world.sheep.length}`);
  }

  update(dt: number, world: World, project: Project): void {
    const saved = world.savedCount;
    if (saved !== this.lastSaved) {
      setText(this.count, String(saved));
      if (this.lastSaved >= 0) replay(this.flock, 'bump');
      this.lastSaved = saved;
      this.flock.setAttribute('aria-label', `${t('hud.sheep')}: ${saved} / ${world.sheep.length}`);
    }
    setText(this.levelName, `${t('level.label', { n: world.level.id })} · ${t(`level.${world.level.id}.name`)}`);
    const lost = world.lamb?.lost ?? false;
    this.lamb.hidden = !lost;
    if (lost) setText(this.lamb, t('hud.lamb'));

    const s = Math.ceil(world.timeLeft);
    if (s !== this.lastSecond) {
      setText(this.time, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
      const p = Math.round((world.elapsed / world.level.seconds) * 100);
      this.stormFill.style.transform = `scaleX(${p / 100})`;
      this.stormBar.setAttribute('aria-valuenow', String(p));
      setClass(this.clock, 'late', s <= 30);
      if (s <= 12 && s < this.lastSecond) replay(this.clock, 'beat');
      this.lastSecond = s;
    }

    setText(this.timeLabel, `${t('hud.timeLeft')} · ${t(`weather.${world.weather.kind}`)}`);

    const target = world.score.total;
    if (this.shownScore !== target) {
      this.shownScore = Math.min(target, this.shownScore + Math.max(1, Math.ceil((target - this.shownScore) * Math.min(1, dt * 6))));
      setText(this.score, String(this.shownScore));
    } else if (!this.score.textContent) setText(this.score, '0');

    const { dog } = world;
    const holding = dog.state === 'IDLE' && dog.selected.length > 0;
    setText(this.state, this.micOn ? t('command.listening') : this.thinking ? t('command.thinking') : holding ? t('dog.holding', { n: dog.selected.length }) : t(`dog.${dog.state}`, { n: dog.targets.length }));
    this.lineTimer -= dt;
    setClass(this.line, 'gone', this.lineTimer <= 0);
    if (this.lineTimer <= 0) this.badge.hidden = true;

    // Frost creeps in from the edges and never reaches the middle of the view.
    this.frost.style.opacity = String(clamp((world.weather.storm - 0.55) * 1.7, 0, 0.75));

    const wolf = world.activeWolf();
    setClass(this.wolf, 'on', !!wolf);
    if (wolf) {
      const at = project(wolf.pos, 2.2);
      const m = 46;
      const x = clamp(at.x, m, window.innerWidth - m);
      const y = clamp(at.y, 110, window.innerHeight - 200);
      this.wolf.style.transform = `translate(${x}px, ${y}px)`;
      setClass(this.wolf, 'edge', x !== at.x || y !== at.y);
    }

    const naming = document.activeElement === this.input;
    setClass(this.root, 'naming', naming);
    if (naming) {
      for (const p of this.places) {
        const at = project(p.at, 2.6);
        p.el.style.opacity = at.visible ? '1' : '0';
        p.el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
      }
    }
  }
}
