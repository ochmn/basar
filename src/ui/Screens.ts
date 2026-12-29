import { language, list, setLanguage, t } from '../i18n';
import { LEVEL_IDS } from '../levels';
import type { SaveSystem, Settings } from '../systems/SaveSystem';
import type { Lang, LevelId } from '../types';
import { h, icon } from './dom';

export type ScreenName = 'menu' | 'levels' | 'how' | 'settings' | 'heritage' | 'credits' | 'pause' | 'result';

export interface ResultData {
  level: LevelId;
  won: boolean;
  stars: number;
  score: number;
  saved: number;
  total: number;
  timeLeft: number;
  isBest: boolean;
}

export interface ScreenActions {
  play(level: LevelId): void;
  resume(): void;
  restart(): void;
  toMenu(): void;
  changeSettings(patch: Partial<Settings>): void;
  click(): void;
  star(index: number): void;
}

const button = (label: string, onclick: () => void, id: string, primary = false): HTMLButtonElement =>
  h('button', { type: 'button', className: primary ? 'main primary' : 'main', 'data-testid': id, onclick }, label);

/** Menus over the living scene. Each screen is rebuilt from data, so a language switch is just another draw. */
export class Screens {
  readonly root = h('div', { id: 'screens' });
  current: ScreenName | null = null;
  private from: ScreenName = 'menu';
  private outcome: ResultData | null = null;
  private entering = false;
  private counting = 0;

  constructor(private save: SaveSystem, private actions: ScreenActions) {
    this.root.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) actions.click();
    });
  }

  show(name: ScreenName, result?: ResultData): void {
    if (name !== 'settings' && name !== 'how' && name !== 'levels' && name !== 'heritage' && name !== 'credits') this.from = name;
    if (result) this.outcome = result;
    this.current = name;
    this.draw(true);
    this.root.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
  }

  hide(): void {
    cancelAnimationFrame(this.counting);
    this.current = null;
    this.root.replaceChildren();
    this.root.className = '';
  }

  /** Esc on a sub-screen goes back to where it was opened from. True when it did. */
  back(): boolean {
    if (!this.current || this.current === this.from) return false;
    this.show(this.from);
    return true;
  }

  draw(entering = false): void {
    if (!this.current) return;
    cancelAnimationFrame(this.counting);
    this.entering = entering;
    this.root.className = `on ${this.current}${entering ? ' enter' : ''}`;
    this.root.replaceChildren(...this[this.current]());
  }

  private languageSwitch(): HTMLElement {
    const one = (lang: Lang, label: string): HTMLElement =>
      h('button', { type: 'button', 'aria-pressed': String(language() === lang), 'data-testid': `lang-${lang}`, lang, onclick: () => setLanguage(lang) }, label);
    return h('div', { className: 'languages', role: 'group', 'aria-label': t('menu.language') }, one('en', 'English'), one('mn', 'Монгол'));
  }

  private panel(title: string, ...body: (Node | null)[]): HTMLElement[] {
    const back = h('button', { type: 'button', className: 'plain back', 'data-testid': 'back', 'data-focus': true, onclick: () => this.back() }, icon('back'), t('menu.back'));
    return [h('section', { className: 'panel' }, back, h('h2', {}, title), ...body)];
  }

  private menu(): HTMLElement[] {
    const { unlocked, best } = this.save.data;
    const started = Object.keys(best).length > 0;
    const primary = started
      ? button(`${t('menu.continue')}`, () => this.actions.play(unlocked as LevelId), 'continue', true)
      : button(t('menu.play'), () => this.actions.play(1), 'play', true);
    primary.dataset.focus = '';
    return [
      h('header', { className: 'logo' }, h('h1', {}, t('title.name')), h('p', { className: 'sub' }, t('title.sub')), h('p', { className: 'tagline' }, t('title.tagline'))),
      h('nav', {},
        primary,
        started ? button(t('menu.play'), () => this.show('levels'), 'play') : null,
        button(t('menu.how'), () => this.show('how'), 'how'),
        button(t('menu.settings'), () => this.show('settings'), 'settings'),
        button(t('menu.heritage'), () => this.show('heritage'), 'heritage'),
        button(t('menu.credits'), () => this.show('credits'), 'credits')),
      this.languageSwitch(),
    ];
  }

  private stars(n: number): HTMLElement {
    const el = h('span', { className: 'stars', role: 'img', 'aria-label': `${n} / 3` });
    for (let i = 0; i < 3; i++) {
      const s = icon('star');
      if (i < n) s.classList.add('won');
      el.append(s);
    }
    return el;
  }

  private levels(): HTMLElement[] {
    const rows = LEVEL_IDS.map((id) => {
      const open = id <= this.save.data.unlocked;
      const best = this.save.best(id);
      return h('li', {},
        h('button', { type: 'button', disabled: !open, 'data-testid': `level-${id}`, onclick: () => this.actions.play(id) },
          h('b', {}, String(id)),
          h('span', { className: 'what' }, h('strong', {}, t(`level.${id}.name`)), h('small', {}, open ? t(`level.${id}.brief`) : t('level.locked'))),
          open ? h('span', { className: 'record' }, this.stars(best?.stars ?? 0), best ? h('small', {}, t('level.best', { score: best.score })) : null) : icon('lock')));
    });
    return this.panel(t('menu.levels'), h('ol', { className: 'level-list' }, ...rows));
  }

  private how(): HTMLElement[] {
    const keys: [string, string][] = [
      [`W A S D · ${t('how.keys.click')}`, 'move'], ['E', 'call'], ['Enter', 'type'], ['V', 'voice'], ['1 – 5', 'quick'], ['Space', 'whistle'], ['Scroll', 'zoom'], ['Esc', 'pause'],
    ];
    return this.panel(t('menu.how'),
      h('p', { className: 'lead' }, t('how.intro')),
      h('ul', { className: 'points' }, ...list('how.points').map((p) => h('li', {}, p))),
      h('dl', { className: 'keys' }, ...keys.map(([k, name]) => h('div', {}, h('dt', {}, h('kbd', {}, k)), h('dd', {}, t(`how.keys.${name}`))))));
  }

  private settings(): HTMLElement[] {
    const s = this.save.data.settings;
    const slider = (key: 'music' | 'sfx' | 'voice' | 'camera', label: string, max = 1, min = 0): HTMLElement => {
      const input = h('input', { type: 'range', min, max, step: 0.05, value: s[key], 'data-testid': `set-${key}` });
      input.addEventListener('input', () => this.actions.changeSettings({ [key]: Number(input.value) }));
      return h('label', {}, h('span', {}, label), input);
    };
    const toggle = (key: 'subtitles' | 'reducedMotion', label: string): HTMLElement => {
      const b = h('button', { type: 'button', role: 'switch', 'aria-checked': String(s[key]), 'aria-label': label, 'data-testid': `set-${key}` }, t(s[key] ? 'settings.on' : 'settings.off'));
      b.addEventListener('click', () => {
        this.actions.changeSettings({ [key]: !s[key] });
        b.setAttribute('aria-checked', String(s[key]));
        b.textContent = t(s[key] ? 'settings.on' : 'settings.off');
      });
      return h('div', { className: 'row' }, h('span', {}, label), b);
    };
    const quality = h('div', { className: 'row' }, h('span', {}, t('settings.quality')),
      h('div', { className: 'choice', role: 'group' }, ...(['low', 'medium', 'high'] as const).map((q) =>
        h('button', { type: 'button', 'aria-pressed': String(s.quality === q), 'data-testid': `quality-${q}`, onclick: () => { this.actions.changeSettings({ quality: q }); this.draw(); } }, t(`settings.${q}`)))));
    let armed = false;
    const reset = h('button', { type: 'button', className: 'plain danger', 'data-testid': 'reset' }, t('settings.reset'));
    reset.addEventListener('click', () => {
      if (!armed) {
        armed = true;
        reset.textContent = t('settings.resetConfirm');
        return;
      }
      this.save.resetProgress();
      armed = false;
      reset.textContent = t('settings.reset');
    });
    return this.panel(t('menu.settings'),
      h('div', { className: 'options' },
        h('div', { className: 'row' }, h('span', {}, t('menu.language')), this.languageSwitch()),
        slider('music', t('settings.music')), slider('sfx', t('settings.sfx')), slider('voice', t('settings.voice')),
        toggle('subtitles', t('settings.subtitles')), quality, slider('camera', t('settings.camera'), 2, 0.3), toggle('reducedMotion', t('settings.motion')),
        this.from === 'menu' ? reset : null));
  }

  /** What the music is, and the customs it belongs to. */
  private heritage(): HTMLElement[] {
    const part = (key: 'khoomii' | 'khuur' | 'herd'): HTMLElement =>
      h('section', {}, h('h3', {}, t(`heritage.${key}.title`)), h('p', {}, t(`heritage.${key}.text`)));
    return this.panel(t('menu.heritage'),
      h('div', { className: 'customs' }, part('khoomii'), part('khuur'), part('herd')),
      h('p', { className: 'thanks' }, t('heritage.note')));
  }

  private credits(): HTMLElement[] {
    return this.panel(t('menu.credits'),
      h('p', { className: 'lead' }, t('credits.made')),
      ...list('credits.lines').map((l) => h('p', {}, l)),
      h('p', { className: 'thanks' }, t('credits.thanks')));
  }

  private pause(): HTMLElement[] {
    const resume = button(t('pause.resume'), () => this.actions.resume(), 'resume', true);
    resume.dataset.focus = '';
    return [
      h('h2', {}, t('pause.title')),
      h('nav', {}, resume,
        button(t('pause.restart'), () => this.actions.restart(), 'restart'),
        button(t('menu.how'), () => this.show('how'), 'how'),
        button(t('menu.settings'), () => this.show('settings'), 'settings'),
        button(t('result.menu'), () => this.actions.toMenu(), 'to-menu')),
      h('p', { className: 'fact', 'data-testid': 'fact' }, t('heritage.fact')),
    ];
  }

  private result(): HTMLElement[] {
    const r = this.outcome;
    if (!r) return [];
    const animate = this.entering;
    const stars = h('div', { className: 'big-stars', role: 'img', 'aria-label': `${r.stars} / 3`, 'data-testid': 'stars', 'data-stars': r.stars });
    for (let i = 0; i < 3; i++) {
      const s = icon('star');
      if (i < r.stars) {
        s.classList.add('won');
        s.style.setProperty('--d', animate ? `${0.45 + i * 0.4}s` : '-2s');
        if (animate) setTimeout(() => this.current === 'result' && this.actions.star(i), 450 + i * 400);
      }
      stars.append(s);
    }
    const score = h('strong', { 'data-testid': 'final-score' }, String(animate ? 0 : r.score));
    if (animate) {
      const start = performance.now();
      const tick = (now: number): void => {
        const k = Math.min(1, Math.max(0, (now - start - 350) / 1300));
        score.textContent = String(Math.round(r.score * (1 - (1 - k) ** 3)));
        if (k < 1) this.counting = requestAnimationFrame(tick);
      };
      this.counting = requestAnimationFrame(tick);
    }
    const secs = Math.floor(r.timeLeft);
    const stat = (label: string, value: string | HTMLElement): HTMLElement => h('div', {}, h('dt', {}, label), h('dd', {}, value));
    const next = r.won && r.level < 5;
    const first = next ? button(t('result.next'), () => this.actions.play((r.level + 1) as LevelId), 'next', true) : button(t(r.won ? 'result.restart' : 'result.retry'), () => this.actions.restart(), 'retry', true);
    first.dataset.focus = '';
    return [
      h('p', { className: 'over' }, `${t('level.label', { n: r.level })} · ${t(`level.${r.level}.name`)}`),
      h('h2', { 'data-testid': 'result-title' }, t(r.won ? 'result.victory' : 'result.defeat')),
      r.won ? stars : h('p', { className: 'lead' }, t('result.missing', { n: r.total - r.saved })),
      h('dl', { className: 'tally' }, stat(t('result.saved'), `${r.saved} / ${r.total}`), stat(t('result.time'), `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`), stat(t('result.score'), score)),
      r.isBest && r.won ? h('p', { className: 'new-best' }, t('result.newBest')) : null,
      this.save.available ? null : h('p', {}, t('reject.SAVE_FAILED')),
      h('nav', {}, first, next ? button(t('result.restart'), () => this.actions.restart(), 'retry') : null, button(t('result.menu'), () => this.actions.toMenu(), 'to-menu')),
    ].filter((e) => e !== null);
  }
}
