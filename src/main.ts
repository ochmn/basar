import '@fontsource/alegreya/cyrillic-500.css';
import '@fontsource/alegreya/cyrillic-800.css';
import '@fontsource/alegreya/cyrillic-ext-500.css';
import '@fontsource/alegreya/cyrillic-ext-800.css';
import '@fontsource/alegreya/latin-500.css';
import '@fontsource/alegreya/latin-800.css';
import '@fontsource/alegreya-sans/cyrillic-500.css';
import '@fontsource/alegreya-sans/cyrillic-700.css';
import '@fontsource/alegreya-sans/cyrillic-ext-500.css';
import '@fontsource/alegreya-sans/cyrillic-ext-700.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './styles.css';
import { Game } from './game/Game';
import { onLanguageChange, setLanguage, t } from './i18n';
import { OnlineServices } from './services/OnlineServices';
import { SaveSystem } from './systems/SaveSystem';

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const boot = async (): Promise<void> => {
  const query = new URLSearchParams(location.search);
  const save = new SaveSystem(storage());
  if (!save.data.introSeen && matchMedia('(prefers-reduced-motion: reduce)').matches) save.data.settings.reducedMotion = true;
  const name = (): void => {
    document.title = `${t('title.name')} — ${t('title.sub')}`;
    document.getElementById('game')!.setAttribute('aria-label', document.title);
  };
  onLanguageChange(name);
  setLanguage(save.data.lang);
  document.querySelector('#loading strong')!.textContent = t('title.name');
  document.querySelector('.loading-sub')!.textContent = t('title.sub');

  const services = new OnlineServices();
  void services.probe();
  // One painted frame of the loading screen before the models are built.
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));

  const seed = Number.parseInt(query.get('seed') ?? '', 10);
  const game = new Game(document.getElementById('game') as HTMLCanvasElement, document.getElementById('ui')!, save, services, Number.isNaN(seed) ? null : seed);
  document.body.classList.add('ready');
  document.body.dataset.loadMs = String(Math.round(performance.now()));
  setTimeout(() => document.getElementById('loading')?.remove(), 900);

  if (query.has('debug')) (await import('./game/debug')).attachDebug(game, services);
};

boot().catch((error: unknown) => {
  console.error(error);
  document.body.classList.add('failed');
});
