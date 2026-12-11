// zod schemas for our own output files. The data script validates every file against these before writing.
import { z } from 'zod';
import { STAT_KEYS, type Champion, type Item, type Manifest } from '../engine/types.ts';

const finite = z.number().finite();
const arr = z.array(finite).min(1);
const stat = z.enum(STAT_KEYS);

const Part = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('rank'), values: arr }),
  z.strictObject({ kind: z.literal('stat'), stat, scope: z.enum(['total', 'base', 'bonus']), values: arr }),
  z.strictObject({ kind: z.literal('level'), values: z.array(finite).length(18) }),
  z.strictObject({ kind: z.literal('targetHealth'), of: z.enum(['max', 'missing', 'current']), values: arr }),
]);

const DamageEffect = z.strictObject({
  id: z.string(),
  damageType: z.enum(['physical', 'magic', 'true']),
  parts: z.array(Part).min(1),
  ramp: z.strictObject({ param: z.string(), minFraction: finite }).optional(),
});

const Ability = z.strictObject({
  key: z.enum(['P', 'Q', 'W', 'E', 'R']),
  name: z.string(),
  maxRank: z.number().int().positive(),
  empoweredAttack: z.enum(['next', 'toggle']).optional(),
  effects: z.array(DamageEffect),
  values: z.record(z.string(), z.array(finite)),
});

const Growth = z.strictObject({ base: finite, perLevel: finite });

export const ChampionSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  hp: Growth, armor: Growth, mr: Growth, ad: Growth,
  moveSpeed: finite, attackRange: finite,
  attackSpeed: finite, attackSpeedRatio: finite, attackSpeedPerLevel: finite,
  abilities: z.strictObject({ P: Ability, Q: Ability, W: Ability, E: Ability, R: Ability }),
}) satisfies z.ZodType<Champion>;

export const ItemSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  cost: finite,
  completed: z.boolean(),
  stats: z.partialRecord(stat, finite),
  values: z.record(z.string(), finite),
}) satisfies z.ZodType<Item>;

export const ManifestSchema = z.strictObject({
  patch: z.string(),
  cdragonVersion: z.string(),
  champions: z.array(z.strictObject({ id: z.string(), name: z.string() })),
}) satisfies z.ZodType<Manifest>;
