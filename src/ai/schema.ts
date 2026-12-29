import { z } from 'zod';
import { MAX_QUEUED_ACTIONS } from '../core/Config.js';

/**
 * The only contract between language models and the game. A model names goals from these whitelists, the
 * simulation decides what actually happens. Shared by the browser and the serverless function.
 */
export const ACTION_TYPES = [
  'CALL', 'GATHER', 'DRIVE_TO_PEN', 'FIND_LAMB', 'PROTECT', 'CHASE_WOLF',
  'RETURN', 'FOLLOW', 'MOVE_TO', 'STOP', 'SIT', 'PRAISE',
] as const;

export const REGIONS = [
  'GER', 'PEN', 'RIVER', 'BRIDGE', 'TREES', 'ROCKS', 'HILL',
  'NORTH_FIELD', 'SOUTH_FIELD', 'EAST_FIELD', 'WEST_FIELD',
  'LEFT', 'RIGHT', 'FAR_BANK', 'NEAR_PLAYER',
] as const;

export const COLORS = ['WHITE', 'BLACK_HEAD', 'BROWN', 'SPOTTED'] as const;

export const actionSchema = z.strictObject({
  type: z.enum(ACTION_TYPES),
  region: z.enum(REGIONS).nullish(),
  color: z.enum(COLORS).nullish(),
});

export const commandSchema = z.strictObject({
  understood: z.boolean(),
  language: z.enum(['en', 'mn']),
  actions: z.array(actionSchema).max(MAX_QUEUED_ACTIONS),
  /** One short line in the player's language describing what Basar will do. */
  feedback: z.string().max(140),
});

export type ActionType = (typeof ACTION_TYPES)[number];
export type Region = (typeof REGIONS)[number];
export type Action = z.infer<typeof actionSchema>;
export type CommandReply = z.infer<typeof commandSchema>;

export const commandRequestSchema = z.strictObject({
  text: z.string().trim().min(1).max(200),
  context: z.strictObject({
    level: z.number().int().min(1).max(5),
    secondsLeft: z.number().min(0).max(600),
    currentAction: z.enum(ACTION_TYPES).nullable(),
    dog: z.tuple([z.number(), z.number()]),
    player: z.tuple([z.number(), z.number()]),
    wolf: z.tuple([z.number(), z.number()]).nullable(),
    lambLost: z.boolean(),
    sheepHome: z.number().int().min(0).max(60),
    sheepTotal: z.number().int().min(0).max(60),
    groups: z
      .array(
        z.strictObject({
          count: z.number().int().min(1).max(60),
          at: z.tuple([z.number(), z.number()]),
          near: z.enum(REGIONS),
          farBank: z.boolean(),
          colors: z.partialRecord(z.enum(COLORS), z.number().int()),
        }),
      )
      .max(30),
  }),
});
export type CommandRequest = z.infer<typeof commandRequestSchema>;
