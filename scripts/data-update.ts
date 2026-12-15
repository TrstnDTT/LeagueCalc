// npm run data:update    -> fetch current patch, build + validate, write public/data/{patch}/ and public/data/manifest.json
// npm run data:fixtures  -> write trimmed raw source JSON to src/data/__fixtures__/ for the normalizer tests
// npm run data:coverage  -> run the adapter on every champion and write COVERAGE.md (no data written)
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { adaptItems, stringsFor } from '../src/data/cdragon/adapter.ts';
import { buildChampion } from '../src/data/build.ts';
import { itemGroups } from '../src/data/itemGroups.ts';
import type { RawChampion } from '../src/data/cdragon/adapter.ts';
import { coverageReport } from './coverage.ts';
import { ItemSchema, ManifestSchema } from '../src/data/schema.ts';
import type { Champion, Manifest } from '../src/engine/types.ts';

/** Champions we ship. Add one at a time once its tests pass. */
const SUPPORTED = ['Garen', 'Lux', 'Jinx'];
/** Extra champions used only by tests (stat code pins, GameCalculationModified, hits model, separate-hit overrides, formula parts, crit stat codes). */
const FIXTURE_ONLY = ['Malphite', 'Gangplank', 'Twitch', 'Tristana', 'Gwen', 'Graves', 'Rammus', 'Jax', 'Pantheon', 'Galio', 'Veigar', 'Vi', 'Annie', 'Cassiopeia', 'Anivia', 'Ivern', 'Swain', 'Ambessa', 'Malzahar', 'Fizz', 'JarvanIV', 'Riven', 'Aatrox', 'XinZhao', 'Sivir', 'TahmKench', 'TwistedFate'];
const FIXTURE_ITEMS = ['1028', '1029', '1033', '1037', '1038', '1042', '1058', '3020', '3031', '3071', '3089', '3135', '3142', '6694'];

const DDRAGON = 'https://ddragon.leagueoflegends.com';
const ROOT = join(import.meta.dirname, '..');

async function get(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status} ${res.statusText}`);
  return res.json();
}

const writeJson = async (path: string, data: unknown, pretty = false) => {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, pretty ? 1 : undefined) + '\n');
};

// ---------- trimming for fixtures ----------

function trimBin(bin: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(bin)) {
    const rec = v as { __type?: string; mSpell?: Record<string, unknown> };
    if (rec.__type === 'CharacterRecord') out[k] = v;
    else if (rec.mSpell) {
      const { DataValues, mSpellCalculations, mSpellTags, mEffectAmount, mClientData } = rec.mSpell as Record<string, any>;
      const keyTooltip = mClientData?.mTooltipData?.mLocKeys?.keyTooltip;
      out[k] = { mSpell: { DataValues, mSpellCalculations, mSpellTags, mEffectAmount, ...(keyTooltip && { mClientData: { mTooltipData: { mLocKeys: { keyTooltip } } } }) } };
    }
  }
  return out;
}

function trimRcp(rcp: any) {
  return {
    id: rcp.id, name: rcp.name, alias: rcp.alias,
    passive: { name: rcp.passive.name, description: rcp.passive.description },
    spells: rcp.spells.map((s: any) => ({ spellKey: s.spellKey, name: s.name, dynamicDescription: s.dynamicDescription, maxLevel: s.maxLevel })),
  };
}

// ---------- main ----------

async function main() {
  const fixtures = process.argv.includes('--fixtures');

  const patch = z.array(z.string()).parse(await get(`${DDRAGON}/api/versions.json`))[0];
  const mm = patch.split('.').slice(0, 2).join('.');
  const CDRAGON = `https://raw.communitydragon.org/${mm}`;
  const meta = z.object({ version: z.string() }).parse(
    await get(`${CDRAGON}/content-metadata.json`).catch(() => {
      throw new Error(`CommunityDragon has not published patch ${mm} yet (Data Dragon is on ${patch}). Try again later.`);
    }),
  );
  if (!meta.version.startsWith(mm + '.')) throw new Error(`CommunityDragon ${mm} reports version ${meta.version}`);
  console.log(`patch ${patch} (CommunityDragon ${meta.version})`);

  const ddChampions = z.object({ data: z.record(z.string(), z.object({ key: z.string() })) })
    .parse(await get(`${DDRAGON}/cdn/${patch}/data/en_US/champion.json`)).data;
  const ddItems = await get(`${DDRAGON}/cdn/${patch}/data/en_US/item.json`);
  const cdItems = (await get(`${CDRAGON}/game/items.cdtb.bin.json`)) as Record<string, unknown>;
  // 33 MB; only the entries a champion uses are kept (see stringsFor).
  const stringTable = z.object({ entries: z.record(z.string(), z.string()) })
    .parse(await get(`${CDRAGON}/game/en_us/data/menu/en_us/lol.stringtable.json`)).entries;

  const fetchChampion = async (id: string) => {
    const key = ddChampions[id]?.key;
    if (!key) throw new Error(`${id} is not a Data Dragon champion id`);
    const alias = id.toLowerCase();
    const bin = (await get(`${CDRAGON}/game/data/characters/${alias}/${alias}.bin.json`)) as Record<string, unknown>;
    const rcp = await get(`${CDRAGON}/plugins/rcp-be-lol-game-data/global/default/v1/champions/${key}.json`);
    return { id, bin, rcp, strings: stringsFor(bin, rcp as { spells: { dynamicDescription: string }[] }, stringTable) };
  };

  if (process.argv.includes('--coverage')) {
    const ids = Object.keys(ddChampions).sort();
    const raws: RawChampion[] = [];
    const fetchErrors: { id: string; error: string }[] = [];
    const queue = [...ids];
    // 8 downloads at a time: ~340 files, be polite to the CDN.
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        try { raws.push(await fetchChampion(id)); } catch (e) { fetchErrors.push({ id, error: (e as Error).message }); }
      }
    }));
    await writeFile(join(ROOT, 'COVERAGE.md'), coverageReport(patch, raws, fetchErrors));
    console.log(`COVERAGE.md written: ${raws.length} champions analysed, ${fetchErrors.length} failed to download`);
    return;
  }

  if (fixtures) {
    const dir = join(ROOT, 'src/data/__fixtures__/cdragon');
    for (const id of [...SUPPORTED, ...FIXTURE_ONLY]) {
      const raw = await fetchChampion(id);
      await writeJson(join(dir, `${id}.json`), { id, bin: trimBin(raw.bin), rcp: trimRcp(raw.rcp), strings: raw.strings }, true);
    }
    const items = Object.fromEntries(Object.entries(cdItems).filter(([, v]) => FIXTURE_ITEMS.includes(String((v as { itemID?: number }).itemID))));
    await writeJson(join(dir, 'items.json'), items, true);
    const dd = ddItems as { data: Record<string, unknown> };
    await writeJson(join(dir, 'ddragon-items.json'), { data: Object.fromEntries(FIXTURE_ITEMS.map((i) => [i, dd.data[i]])) }, true);
    await writeJson(join(dir, 'source.json'), { patch, cdragonVersion: meta.version }, true);
    console.log(`fixtures written to ${dir}`);
    return;
  }

  const out = join(ROOT, 'public/data');
  const champions: Champion[] = [];
  const errors: string[] = [];
  for (const id of SUPPORTED) {
    try {
      champions.push(buildChampion(await fetchChampion(id)));
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  const warn = (m: string) => console.warn(`warn: ${m}`);
  const groups = itemGroups(cdItems, warn);
  const items = z.array(ItemSchema).parse(adaptItems(cdItems, ddItems, warn).map((i) => (groups.has(i.id) ? { ...i, groups: groups.get(i.id) } : i)));
  if (errors.length) throw new Error(`${errors.length} champion(s) failed, nothing written:\n- ${errors.join('\n- ')}`);

  for (const c of champions) await writeJson(join(out, patch, 'champions', `${c.id}.json`), c);
  await writeJson(join(out, patch, 'items.json'), items);
  const manifest: Manifest = ManifestSchema.parse({
    patch,
    cdragonVersion: meta.version,
    champions: champions.map((c) => ({ id: c.id, name: c.name })),
  });
  await writeJson(join(out, 'manifest.json'), manifest, true);
  console.log(`wrote ${champions.length} champions and ${items.length} items to public/data/${patch}/`);
}

main().catch((e) => {
  console.error(`data:update failed: ${(e as Error).message}`);
  process.exit(1);
});
