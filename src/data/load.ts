// Browser loader for the files written by `npm run data:update`. Plain fetch; HTTP caching does the rest.
// The files were validated when they were generated, so they are trusted here.
import type { Champion, Item, Manifest } from '../engine/types.ts';

const base = `${import.meta.env.BASE_URL}data`;

async function get<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${base}/${path}`, init);
  if (!res.ok) throw new Error(`Could not load game data ${path} (${res.status}). Run npm run data:update.`);
  return res.json() as Promise<T>;
}

// The manifest changes every patch, so always revalidate it; patch folders never change once written.
export const loadManifest = () => get<Manifest>('manifest.json', { cache: 'no-cache' });
export const loadChampion = (m: Manifest, id: string) => get<Champion>(`${m.patch}/champions/${id}.json`);
export const loadItems = (m: Manifest) => get<Item[]>(`${m.patch}/items.json`);
