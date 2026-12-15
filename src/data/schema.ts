// zod schemas for our own output files. The data script validates every file against these before writing.
import { z } from 'zod';
import { STAT_KEYS, type Champion, type Item, type Manifest } from '../engine/types.ts';

const finite = z.number().finite();
const arr = z.array(finite).min(1);
const levels = z.array(finite).length(18);
const stat = z.enum(STAT_KEYS);
const scope = z.enum(['total', 'base', 'bonus']);
const statRefs = z.array(z.strictObject({ stat, scope })).min(1).optional();

const Part = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('rank'), values: arr, byLevel: levels.optional() }),
  z.strictObject({ kind: z.literal('stat'), stat, scope, values: arr, byLevel: levels.optional(), times: statRefs }),
  z.strictObject({ kind: z.literal('level'), values: levels }),
  z.strictObject({ kind: z.literal('targetHealth'), of: z.enum(['max', 'missing', 'current']), values: arr, byLevel: levels.optional(), times: statRefs }),
]);

const DamageEffect = z.strictObject({
  id: z.string(),
  damageType: z.enum(['physical', 'magic', 'true']),
  parts: z.array(Part).min(1),
  rankOf: z.enum(['P', 'Q', 'W', 'E', 'R']).optional(),
});

const RangeParam = z.union([
  z.strictObject({ input: z.enum(['charge', 'travel']) }),
  z.strictObject({ target: z.literal('missingHealth'), fullAt: finite.positive().max(1) }),
]);

const AbilityHit = z.strictObject({
  id: z.string(),
  variants: z.array(z.strictObject({ id: z.string(), effects: z.array(DamageEffect).min(1) })).min(1),
  range: z.strictObject({ from: z.string(), to: z.string(), param: RangeParam }).optional(),
  defaultVariant: z.string().optional(),
  repeat: z.strictObject({ ticksPerSecond: finite.positive(), tickRateFromData: z.boolean(), durationValue: z.string().optional() }).optional(),
  count: z.strictObject({ default: z.number().int().nonnegative(), label: z.string() }).optional(),
  condition: z.strictObject({ label: z.string(), default: z.boolean() }).optional(),
  verified: z.boolean().optional(),
}).check((c) => {
  const ids = c.value.variants.map((v) => v.id);
  for (const ref of [c.value.range?.from, c.value.range?.to, c.value.defaultVariant])
    if (ref !== undefined && !ids.includes(ref)) c.issues.push({ code: 'custom', input: c.value, message: `hit ${c.value.id}: unknown version ${ref}` });
  if (c.value.count && c.value.repeat) c.issues.push({ code: 'custom', input: c.value, message: `hit ${c.value.id}: count and repeat together` });
  if (new Set(ids).size !== ids.length) c.issues.push({ code: 'custom', input: c.value, message: `hit ${c.value.id}: duplicate version ids` });
});

const Ability = z.strictObject({
  key: z.enum(['P', 'Q', 'W', 'E', 'R']),
  name: z.string(),
  maxRank: z.number().int().positive(),
  empoweredAttack: z.enum(['next', 'toggle']).optional(),
  hits: z.array(AbilityHit),
  values: z.record(z.string(), z.array(finite)),
}).check((c) => {
  for (const h of c.value.hits)
    if (h.repeat?.durationValue && !c.value.values[h.repeat.durationValue]) c.issues.push({ code: 'custom', input: c.value, message: `${c.value.key} hit ${h.id}: duration value ${h.repeat.durationValue} missing` });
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
  groups: z.record(z.string(), z.number().int().nonnegative()).optional(),
}) satisfies z.ZodType<Item>;

export const ManifestSchema = z.strictObject({
  patch: z.string(),
  cdragonVersion: z.string(),
  champions: z.array(z.strictObject({ id: z.string(), name: z.string() })),
}) satisfies z.ZodType<Manifest>;
