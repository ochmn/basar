type Props = Record<string, string | number | boolean | EventListener | undefined>;

/** Creates an element. Text is always set as text, never as HTML. */
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Node | string | null)[]): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c) => c !== null));
  return el;
};

const PATHS = {
  sheep: '<path d="M8.4 10.2a2.9 2.9 0 0 1-.7-5A3.4 3.4 0 0 1 12 3.3a3.4 3.4 0 0 1 4.3 1.9 2.9 2.9 0 0 1-.7 5"/><path d="M8.2 9.5 4 9c-.4 1.9.8 3.3 3.6 3.2M15.8 9.5 20 9c.4 1.9-.8 3.3-3.6 3.2"/><path d="M8.2 9.2c2.4 1 5.2 1 7.6 0l.2 5.3c0 3.7-1.8 6.2-4 6.2s-4-2.5-4-6.2l.2-5.3Z"/><path d="M10.3 13.2v.4M13.7 13.2v.4"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.7 7.7 0 0 1 0 11"/>',
  muted: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  send: '<path d="M4.5 12h14M13 6l6 6-6 6"/>',
  star: '<path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.2 6.1L12 16.9l-5.5 3 1.2-6.1-4.5-4.2 6.1-.8L12 3.2Z"/>',
  gather: '<circle cx="12" cy="12" r="2.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><path d="m10 4.8 2 2 2-2M10 19.2l2-2 2 2M4.8 10l2 2-2 2M19.2 10l-2 2 2 2"/>',
  home: '<path d="M3.5 12.5C6 7.5 9 5.5 12 5.5s6 2 8.5 7"/><path d="M5 11v8h14v-8M10 19v-5h4v5M12 5.5v-2"/>',
  protect: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.3 7 9 4.1-1.7 7-4.7 7-9V6l-7-2.5Z"/>',
  follow: '<circle cx="7" cy="8.5" r="1.8"/><circle cx="12" cy="6.3" r="1.8"/><circle cx="17" cy="8.5" r="1.8"/><path d="M12 11.5c-3 0-5.2 2.7-5.2 5 0 2 1.7 2.7 3 2.2 1.5-.6 2.9-.6 4.4 0 1.3.5 3-.2 3-2.2 0-2.3-2.2-5-5.2-5Z"/>',
  stop: '<path d="M8 3.5h8l4.5 4.5v8L16 20.5H8L3.5 16V8L8 3.5Z"/>',
  back: '<path d="M19 12H5.5M11 6l-6 6 6 6"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  wolf: '<path d="M4 4.5 7.5 8h9L20 4.5V12c0 4.5-4.5 6.5-8 8.5-3.5-2-8-4-8-8.5V4.5Z"/><path d="M8.5 12.5 10 13.5M15.5 12.5 14 13.5"/>',
} as const;
export type IconName = keyof typeof PATHS;

/** Icons are constants from this file, so parsing them as markup is safe. */
export const icon = (name: IconName): HTMLElement => {
  const el = h('span', { className: `icon icon-${name}`, 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
  return el;
};

/** Writes text only when it changed, so per-frame updates never touch the layout. */
export const setText = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text;
};

export const setClass = (el: HTMLElement, name: string, on: boolean): void => {
  if (el.classList.contains(name) !== on) el.classList.toggle(name, on);
};

export const replay = (el: HTMLElement, name: string): void => {
  el.classList.remove(name);
  void el.offsetWidth;
  el.classList.add(name);
};
