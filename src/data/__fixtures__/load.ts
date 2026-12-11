// Test helper: trimmed raw source JSON written by `npm run data:fixtures`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RawChampion } from '../cdragon/adapter.ts';

const dir = join(import.meta.dirname, 'cdragon');
const read = (f: string): unknown => JSON.parse(readFileSync(join(dir, f), 'utf8'));

export const rawChampion = (id: string) => read(`${id}.json`) as RawChampion;
export const rawItems = () => ({ cdragon: read('items.json') as Record<string, unknown>, ddragon: read('ddragon-items.json') });
