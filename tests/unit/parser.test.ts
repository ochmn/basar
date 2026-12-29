import { describe, expect, it } from 'vitest';
import { canonicalMongolian, parseLocally } from '../../src/ai/LocalCommandParser';

/** "TYPE:REGION#COLOR" shorthand. */
const short = (text: string): string[] =>
  parseLocally(text).actions.map((a) => a.type + (a.region ? `:${a.region}` : '') + (a.color ? `#${a.color}` : ''));

const cases = (table: Record<string, string[]>): void => {
  for (const [text, want] of Object.entries(table)) it(text, () => expect(short(text)).toEqual(want));
};

describe('Mongolian, Cyrillic', () =>
  cases({
    'Басар, нааш ир!': ['RETURN'],
    'Басар!': ['CALL'],
    'Хонио хураа!': ['GATHER'],
    'Хонио хашаанд оруул!': ['DRIVE_TO_PEN'],
    'Баруун талын хонио хураа.': ['GATHER:RIGHT'],
    'Зүүн талын хонио авчир.': ['DRIVE_TO_PEN:LEFT'],
    'Голын эрэг дээрх хонио авчир.': ['DRIVE_TO_PEN:RIVER'],
    'Голын цаана байгаа хонио хураа': ['GATHER:FAR_BANK'],
    'Хургаа олоод ир.': ['FIND_LAMB'],
    'Чоныг хөө!': ['CHASE_WOLF'],
    'Сүргээ хамгаал!': ['PROTECT'],
    'Чоноос хамгаал': ['PROTECT'],
    'Модны дэргэд оч.': ['MOVE_TO:TREES'],
    'Намайг дага.': ['FOLLOW'],
    'Зогс!': ['STOP'],
    'Суу!': ['SIT'],
    'Сайн байна, Басар!': ['PRAISE'],
    'Бор хонио хураа': ['GATHER#BROWN'],
    'Баруун зүгийн хонио хураа': ['GATHER:WEST_FIELD'],
    'Эхлээд голын дэргэдэх хонио хураагаад дараа нь хургаа олоод ир.': ['GATHER:RIVER', 'FIND_LAMB'],
    'Хар толгойтой хонинуудыг хураагаад, дараа нь над дээр ир.': ['GATHER#BLACK_HEAD', 'RETURN'],
    'Чоныг хөөгөөд хонио хураагаад хашаанд оруул': ['CHASE_WOLF', 'GATHER', 'DRIVE_TO_PEN'],
  }));

describe('Mongolian, Latin', () =>
  cases({
    'Basar naash ir': ['RETURN'],
    'Xonio xuraa': ['GATHER'],
    'Honio huraa': ['GATHER'],
    'Khonio khuraa': ['GATHER'],
    'Xonio xashaand oruul': ['DRIVE_TO_PEN'],
    'Baruun taliin xonio avchir': ['DRIVE_TO_PEN:RIGHT'],
    'Zuun tiishee yav': ['MOVE_TO:LEFT'],
    'Chonoo xuu': ['CHASE_WOLF'],
    'Xurgaa ol': ['FIND_LAMB'],
    'Namaig daga': ['FOLLOW'],
    Zogs: ['STOP'],
    Suu: ['SIT'],
    'Sain baina Basar': ['PRAISE'],
  }));

describe('English', () =>
  cases({
    'Basar, come here!': ['RETURN'],
    Basar: ['CALL'],
    'Gather the sheep.': ['GATHER'],
    'Bring the sheep home.': ['DRIVE_TO_PEN'],
    'Gather the sheep on the left.': ['GATHER:LEFT'],
    'Bring the sheep near the river.': ['DRIVE_TO_PEN:RIVER'],
    'Gather the sheep across the river': ['GATHER:FAR_BANK'],
    'Find the lost lamb.': ['FIND_LAMB'],
    'Chase the wolf away.': ['CHASE_WOLF'],
    'Protect the herd.': ['PROTECT'],
    'Protect the sheep from the wolf': ['PROTECT'],
    'Follow me.': ['FOLLOW'],
    'Stop.': ['STOP'],
    'Sit.': ['SIT'],
    'Good boy, Basar!': ['PRAISE'],
    'Go to the bridge': ['MOVE_TO:BRIDGE'],
    'First chase the wolf away, then gather the sheep near the trees.': ['CHASE_WOLF', 'GATHER:TREES'],
    'Gather the brown sheep and bring them home': ['GATHER#BROWN', 'DRIVE_TO_PEN'],
    'gather the sheep on the right, bring them home, then come back to me': ['GATHER:RIGHT', 'DRIVE_TO_PEN', 'RETURN'],
  }));

describe('robustness', () => {
  it('folds both scripts to one spelling', () => {
    expect(canonicalMongolian('Хонио хураа')).toBe(canonicalMongolian('Xonio xuraa'));
    expect(canonicalMongolian('Чоныг хөө')).toBe('chonig ho');
  });
  it('detects the language regardless of UI language', () => {
    expect(parseLocally('Хонио хураа').language).toBe('mn');
    expect(parseLocally('honio huraa').language).toBe('mn');
    expect(parseLocally('gather the sheep').language).toBe('en');
  });
  it('admits when it does not understand', () => {
    for (const t of ['', '   ', 'what is the capital of France', 'asdf qwer', '🐑🐑', 'өнөөдөр цаг агаар ямар вэ']) {
      expect(parseLocally(t).understood, t).toBe(false);
    }
  });
  it('treats negation as stop with low confidence', () => {
    expect(parseLocally("don't chase the wolf")).toMatchObject({ actions: [{ type: 'STOP' }], confidence: 0.4 });
    expect(short('Чоныг битгий хөө')).toEqual(['STOP']);
  });
  it('appends when the phrase starts with "then"', () => {
    expect(parseLocally('then find the lamb').append).toBe(true);
    expect(parseLocally('дараа нь хургаа ол').append).toBe(true);
    expect(parseLocally('find the lamb').append).toBe(false);
  });
  it('is sure about simple phrases and unsure about elaborate ones', () => {
    expect(parseLocally('Хонио хураа').confidence).toBe(1);
    expect(parseLocally('Bring the sheep home').confidence).toBe(1);
    expect(parseLocally('those wooly rascals hiding beside the boulders need rounding up').confidence).toBeLessThan(0.8);
  });
  it('never returns more than three actions', () => {
    expect(short('gather the sheep, bring them home, find the lamb, chase the wolf').length).toBe(3);
  });
});
