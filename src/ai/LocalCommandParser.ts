import { MAX_QUEUED_ACTIONS } from '../core/Config';
import type { Lang } from '../types';
import type { Action, ActionType, Region } from './schema';

/**
 * Offline understanding of Mongolian (Cyrillic and Latin) and English.
 *
 * Mongolian Cyrillic is transliterated and Latin spellings are folded to one canonical form, so
 * "хонио хураа", "xonio xuraa" and "Khonio huraa" all become "honio hura" and share a single lexicon.
 */
export interface ParsedCommand {
  understood: boolean;
  language: Lang;
  actions: Action[];
  /** True when the phrase began with "then" / "дараа нь": add to the plan instead of replacing it. */
  append: boolean;
  /** Share of meaningful words the lexicon recognised. Low values are worth a language model call. */
  confidence: number;
}

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

const clean = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.;!?\n]+/g, ' , ')
    .replace(/[^\p{L}\p{N}', ]+/gu, ' ')
    .replace(/,/g, ' , ')
    .replace(/\s+/g, ' ')
    .trim();

/** Canonical Latin form of a Mongolian phrase in either script. */
export const canonicalMongolian = (text: string): string =>
  [...clean(text)]
    .map((c) => CYRILLIC[c] ?? c)
    .join('')
    .replace(/[öô]/g, 'o')
    .replace(/[üû]/g, 'u')
    .replace(/kh|x/g, 'h')
    .replace(/zh|dj/g, 'j')
    .replace(/w/g, 'v')
    .replace(/y(?=\b|[^aeou])/g, 'i')
    .replace(/([a-z])\1+/g, '$1');

type Rule<T> = readonly [RegExp, T];

// --- English ---------------------------------------------------------------------------------------------

const EN_ACTIONS: readonly Rule<ActionType>[] = [
  [/\b(stop|halt|freeze|wait|hold on|stay)\b/, 'STOP'],
  [/\b(good (boy|dog|job|work)|well done|nice (work|job|one)|great (job|work|boy)|brave (boy|dog)|thank you|thanks|bravo|love you)\b/, 'PRAISE'],
  [/\b((find|search|look for|locate|rescue|save|fetch|get|bring|track)\b.*\blamb|lost lamb|missing lamb|lamb)\b/, 'FIND_LAMB'],
  [/\b((chase|scare|drive|attack|fight|run|get rid|stop|bark)\b.*\b(wolf|wolves)|(wolf|wolves)\b.*\b(away|off))\b/, 'CHASE_WOLF'],
  [/\b(protect|guard|defend|watch over|keep .*safe|look after|shield)\b/, 'PROTECT'],
  [/\b(wolf|wolves)\b/, 'CHASE_WOLF'],
  [/\b(follow|heel|with me|stay close|come along)\b/, 'FOLLOW'],
  [/\b((bring|take|drive|push|move|lead|herd|send|put|get|guide|return)\b.*\b(home|pen|corral|fold|inside|in|back|gate)|home|(bring|drive|return)\b.*\b(sheep|flock|herd|them|ones?))\b/, 'DRIVE_TO_PEN'],
  [/\b(gather|collect|round|group|herd|bunch|muster|regroup|get|fetch)\b/, 'GATHER'],
  [/\b(come|here|return|back to me|to me)\b/, 'RETURN'],
  [/\b(sit|lie down|rest)\b/, 'SIT'],
  [/\b(go|run|move|head|walk|check)\b/, 'MOVE_TO'],
];

const EN_REGIONS: readonly Rule<Region>[] = [
  [/\b(across|over|beyond|other side|far side|far bank|opposite)\b/, 'FAR_BANK'],
  [/\bbridge\b/, 'BRIDGE'],
  [/\b(river|water|stream)\b/, 'RIVER'],
  [/\b(trees?|forest|grove|woods?)\b/, 'TREES'],
  [/\b(rocks?|stones?|boulders?)\b/, 'ROCKS'],
  [/\bhills?\b/, 'HILL'],
  [/\b(ger|yurt|tent)\b/, 'GER'],
  [/\b(left)\b/, 'LEFT'],
  [/\b(right)\b/, 'RIGHT'],
  [/\b(north|northern|top|up)\b/, 'NORTH_FIELD'],
  [/\b(south|southern|bottom|down)\b/, 'SOUTH_FIELD'],
  [/\b(east|eastern)\b/, 'EAST_FIELD'],
  [/\b(west|western)\b/, 'WEST_FIELD'],
  [/\b(near me|around me|next to me|by me|close to me|nearest|closest)\b/, 'NEAR_PLAYER'],
];

const EN_COLORS: readonly Rule<NonNullable<Action['color']>>[] = [
  [/\bblack\b/, 'BLACK_HEAD'],
  [/\bbrown\b/, 'BROWN'],
  [/\b(spotted|spots|patchy|dotted)\b/, 'SPOTTED'],
  [/\bwhite\b/, 'WHITE'],
];

const EN_KNOWN =
  /^(basar|please|bring|take|drive|find|chase|the|a|an|to|of|at|on|in|by|my|me|all|now|and|sheep|flock|herd|ones?|them|it|that|those|these|side|near|from|field|boy|dog|good|first|quick|quickly|hurry|away|off|lost|missing|up|down|is|are|with|for|over|headed|heads?|into|you|let's|go|going|go|just|group|around|come|bank|safe|lamb|back|its?|our|there|here)$/;

// --- Mongolian, canonical Latin --------------------------------------------------------------------------

const MN_ACTIONS: readonly Rule<ActionType>[] = [
  [/\b(zogs\w*|boli|bolio|hule|huleg\w*|bai|baij bai)\b/, 'STOP'],
  [/\b(sain (baina|bain|nohoi|hu|shu|ajila\w*)|saihan|mundag|bravo|bayarla\w*|goy|yostoi|chadla\w*|jingene)\b/, 'PRAISE'],
  [/\b(hurga\w*|hurgi\w*)\b/, 'FIND_LAMB'],
  [/\b(hamgal\w*|mana(?!i)\w*|sahi\w*|harj bai)\b/, 'PROTECT'],
  [/\b(chono\w*|choni\w*|chon)\b/, 'CHASE_WOLF'],
  [/\b(daga\w*|hamt yav\w*)\b/, 'FOLLOW'],
  [/\b(orul\w*|avchir\w*|avchr\w*|avaad ir|avad ir|tu|tug\w*|tuv\w*|gert ny|ger ruu ho\w*|hashand|hashanda|hasha ru)\b/, 'DRIVE_TO_PEN'],
  [/\b(hura(?!h)\w*|hurah|tsuglul\w*|bognorul\w*|neg dor|tsuglu\w*)\b/, 'GATHER'],
  [/\b(nash|nashaa|ir|irere|irech|ireh|hureed ir|buts\w*|na daer|nad der|nad ru)\b/, 'RETURN'],
  [/\b(su|sug|suga|sugarai|hevt\w*)\b/, 'SIT'],
  [/\b(och|ochi\w*|ocho\w*|yav|yava\w*|gui|guig\w*|shalga\w*|har|haraad)\b/, 'MOVE_TO'],
];

const MN_REGIONS: readonly Rule<Region>[] = [
  [/\b(tsana\w*|tsad\w*|nogo (ereg|tal)\w*|gatal\w*)\b/, 'FAR_BANK'],
  [/\b(gur|gurni\w*|guren|guri\w*|gurnees)\b/, 'BRIDGE'],
  [/\b(gol|goli\w*|golo\w*|golruu|ereg|eregt|us|usni)\b/, 'RIVER'],
  [/\b(mod|modni|modo\w*|modn\w*|modd|oi)\b/, 'TREES'],
  [/\b(had|hadn\w*|hadni|chulu\w*)\b/, 'ROCKS'],
  [/\b(tolgod\w*|dov|dovo\w*|dovni|ul|uli\w*)\b/, 'HILL'],
  [/\b(ger|geri\w*|gert|gerte\w*)\b/, 'GER'],
  // Compass use ("баруун зүг", "зүүн зүг") differs from the everyday right / left.
  [/\bbarun (zug|hoshu)\w*/, 'WEST_FIELD'],
  [/\bzun (zug|hoshu)\w*/, 'EAST_FIELD'],
  [/\bbarun\w*/, 'RIGHT'],
  [/\bzun\w*/, 'LEFT'],
  [/\b(hoid|hoit\w*|umard|hoish\w*|ded|desh\w*)\b/, 'NORTH_FIELD'],
  [/\b(omno\w*|urd\w*|urag\w*|dod|dosh\w*)\b/, 'SOUTH_FIELD'],
  [/\b(nadad oir\w*|minii (der\w*|haj\w*)|haj\w*|hamgin oir\w*)\b/, 'NEAR_PLAYER'],
];

const MN_COLORS: readonly Rule<NonNullable<Action['color']>>[] = [
  [/\bhar\b(?= (tolgo|hon))|\bhar tolgo\w*/, 'BLACK_HEAD'],
  [/\bbor\b/, 'BROWN'],
  [/\b(tolbo\w*|alag\w*|erin\w*)\b/, 'SPOTTED'],
  [/\btsaga\w*/, 'WHITE'],
];

const MN_KNOWN =
  /^(basar\w*|hon\w*|sureg\w*|surg\w*|tal\w*|tish\w*|tiishe\w*|tash\w*|der\w*|dergede\w*|derged\w*|dergedeh|derh|oirolts\w*|oir\w*|erge\w*|ereg\w*|namaig|nad\w*|bugd\w*|buh|bur|hasha\w*|tolgo\w*|zug\w*|ehled\w*|dara\w*|n|ni|ny|ta|chi|minii|ho|hu|hog\w*|hug\w*|urge\w*|ol|olod|olo\w*|hai\w*|hurdan|hurdlarai|od|odo|tern\w*|ted\w*|ir|yum|shu|za|zug|yav\w*|ru|lu|sain|baina|bas|tege\w*|tegd|tegej|avchir\w*|alga|tersen|tortson|torso\w*|torson|zam|ba|bol\w*)$/;

const EN_VERB_HINT = /\b(sheep|wolf|lamb|flock|herd|come|gather|bring|stop|sit|follow|protect|good|go|the|find|home)\b/;

const detectLanguage = (cleaned: string, canonical: string): Lang => {
  if (/[а-яёөү]/.test(cleaned)) return 'mn';
  const mnHit = MN_ACTIONS.some(([r]) => r.test(canonical)) || /\b(hon\w+)\b/.test(canonical);
  return EN_VERB_HINT.test(cleaned) || !mnHit ? 'en' : 'mn';
};

const first = <T>(rules: readonly Rule<T>[], text: string): T | null => rules.find(([r]) => r.test(text))?.[1] ?? null;

const EN_SPLIT = /\s*(?:,|\band then\b|\bthen\b|\bafter that\b|\bafterwards\b|\bnext\b|\band\b)\s*/;
const MN_SPLIT = /\s*(?:,|\btege?e?d\b|\btegd\b|\bdarag?a? n[iy]?\b|\bdara n[iy]?\b|\bdaranь\b|\bbas\b|\bba\b)\s*/;
/** "хураагаад", "олоод", "хөөгөөд": a verb form that hands over to the next action. */
const MN_CONVERB = /\b((?:hura|tsuglul|orul|avchir|ol|ho|hu|hog|hug|hamgal|och|tu)\w*?(?:gad|god|ged|od|ad|ed))\b/g;

const SKIPPED = 'direction of travel only';

const parseClause = (clause: string, lang: Lang): Action | typeof SKIPPED | null => {
  const [actions, regions, colors] = lang === 'en' ? [EN_ACTIONS, EN_REGIONS, EN_COLORS] : [MN_ACTIONS, MN_REGIONS, MN_COLORS];
  const color = first(colors, clause);
  let region = first(regions, clause);
  let type = first(actions, clause);
  if (!type && (region || color)) type = color || /\b(sheep|ones|hon\w*)\b/.test(clause) ? 'GATHER' : 'MOVE_TO';
  if (!type) return /^(basar\w*|first|ehled)?$/.test(clause) ? SKIPPED : null;

  if (type === 'MOVE_TO' && !region) return null;
  // "home" words are the goal, not a place to search.
  if (type === 'DRIVE_TO_PEN' && (region === 'PEN' || region === 'GER')) region = null;
  if (['RETURN', 'STOP', 'SIT', 'PRAISE', 'FOLLOW', 'CALL', 'FIND_LAMB', 'CHASE_WOLF', 'PROTECT'].includes(type)) region = null;
  const action: Action = { type };
  if (region) action.region = region;
  if (color && (type === 'GATHER' || type === 'DRIVE_TO_PEN')) action.color = color;
  return action;
};

export const parseLocally = (raw: string): ParsedCommand => {
  const cleaned = clean(raw);
  const canonical = canonicalMongolian(raw);
  const language = detectLanguage(cleaned, canonical);
  const text = language === 'en' ? cleaned : canonical;
  const fail: ParsedCommand = { understood: false, language, actions: [], append: false, confidence: 0 };
  if (!text) return fail;

  // Calling his name and nothing else.
  if (/^(hey |hi |hei )?(basar\w{0,3})( ,| aa?| ee?| oo?)*$/.test(text)) return { ...fail, understood: true, actions: [{ type: 'CALL' }], confidence: 1 };

  // "Don't chase the wolf" / "битгий": the safe reading is to stop.
  if (/\b(don't|do not|dont|never)\b/.test(cleaned) || /\b(bitgi\w*|bugi)\b/.test(canonical)) {
    return { ...fail, understood: true, actions: [{ type: 'STOP' }], confidence: 0.4 };
  }

  const append = language === 'en' ? /^(basar ,? ?)?(and )?(then|after that|next)\b/.test(text) : /^(basar ,? ?)?(dara\w* n|teged|tegd)\b/.test(text);
  const source = language === 'mn' ? text.replace(MN_CONVERB, '$1 , ') : text;
  const clauses = source.split(language === 'en' ? EN_SPLIT : MN_SPLIT).map((c) => c.trim()).filter(Boolean);

  const actions: Action[] = [];
  let misses = 0;
  for (const clause of clauses) {
    const a = parseClause(clause, language);
    if (a === SKIPPED) continue;
    if (!a) {
      misses++;
      continue;
    }
    const prev = actions.at(-1);
    // "хургаа олоод ир": the closing "come" belongs to the search, not a new action.
    if (a.type === 'RETURN' && prev && ['FIND_LAMB', 'DRIVE_TO_PEN'].includes(prev.type) && /^(ir\w*|come|back|return)( ,)*$/.test(clause)) continue;
    if (prev && prev.type === a.type && !a.region && !a.color) continue;
    if (prev?.type === 'PRAISE') actions.pop();
    if (a.type === 'PRAISE' && prev) continue;
    actions.push(a);
  }
  if (!actions.length) return fail;

  const known = language === 'en' ? EN_KNOWN : MN_KNOWN;
  const [ruleActions, ruleRegions, ruleColors] = language === 'en' ? [EN_ACTIONS, EN_REGIONS, EN_COLORS] : [MN_ACTIONS, MN_REGIONS, MN_COLORS];
  const words = text.split(/[\s,]+/).filter(Boolean);
  const hits = words.filter((w) => known.test(w) || first(ruleActions, w) || first(ruleRegions, w) || first(ruleColors, w)).length;
  return {
    understood: true,
    language,
    actions: actions.slice(0, MAX_QUEUED_ACTIONS),
    append,
    confidence: Math.max(0.1, hits / words.length - misses * 0.25),
  };
};
