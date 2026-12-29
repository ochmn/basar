/** Ground-plane vector. +x is east (screen right), +z is south (towards the camera). */
export interface Vec2 {
  x: number;
  z: number;
}

export type Lang = 'en' | 'mn';

export type SheepColor = 'WHITE' | 'BLACK_HEAD' | 'BROWN' | 'SPOTTED';

export type SheepState = 'GRAZING' | 'WALKING' | 'SCARED' | 'DRIVEN' | 'RESTING' | 'FOLLOWING' | 'SAFE';

export type DogState =
  | 'IDLE'
  | 'LISTENING'
  | 'FOLLOW_PLAYER'
  | 'MOVE_TO'
  | 'GATHER'
  | 'DRIVE_TO_PEN'
  | 'FIND_LAMB'
  | 'PROTECT'
  | 'CHASE_WOLF'
  | 'RETURN'
  | 'STOP'
  | 'SIT'
  | 'CELEBRATE';

export type WolfState = 'WAITING' | 'STALKING' | 'HARASSING' | 'FLEEING' | 'GONE';

export type WeatherKind = 'CLEAR' | 'CLOUDY' | 'WINDY' | 'LIGHT_SNOW' | 'SNOWSTORM';

export type LevelId = 1 | 2 | 3 | 4 | 5;

/** Why the dog could not do something. Each has a localized line. */
export type RejectReason =
  | 'NO_SHEEP'
  | 'NO_SHEEP_THIS_SIDE'
  | 'NO_WOLF'
  | 'NO_LAMB'
  | 'NOT_UNDERSTOOD'
  | 'LAMB_ALREADY_FOUND';

export interface WorldEvents {
  dogStateChanged: { from: DogState; to: DogState };
  dogBark: { pos: Vec2; loud: boolean };
  dogCalled: Record<string, never>;
  dogPraised: Record<string, never>;
  actionStarted: { type: string; count: number };
  actionDone: { type: string; remaining: number };
  actionRejected: { reason: RejectReason };
  whistle: { pos: Vec2 };
  sheepSaved: { id: number; pos: Vec2; saved: number; total: number };
  lambFound: { pos: Vec2 };
  lambSaved: Record<string, never>;
  wolfAppeared: { index: number; pos: Vec2 };
  wolfNearHerd: Record<string, never>;
  wolfChased: { index: number };
  timeWarning: { seconds: number };
  levelWon: Record<string, never>;
  levelLost: { missing: number };
}
