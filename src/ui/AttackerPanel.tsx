import { DEFAULT_DOT_WINDOW } from '../engine/combo.ts';
import type { Champion, Item, Manifest } from '../engine/types.ts';
import { ComboStrip } from './ComboStrip.tsx';
import { Icon, NumberField } from './controls.tsx';
import { MAX_DOT_WINDOW, maxRanks, standardRanks, type FormState, type SetForm } from './form.ts';
import { ItemSlots } from './ItemSlots.tsx';
import { stepKey } from './result.ts';
import { Search } from './Search.tsx';

const KEYS = ['Q', 'W', 'E', 'R'] as const;

export function AttackerPanel({ manifest, items, champion, form, set }: {
  manifest: Manifest; items: Item[]; champion?: Champion; form: FormState; set: SetForm;
}) {
  const name = manifest.champions.find((c) => c.id === form.championId)?.name ?? form.championId;
  const setLevel = (level: number) =>
    set(form.ranksAuto && Number.isInteger(level) && level >= 1 && level <= 18 ? { level, ranks: standardRanks(level, maxRanks(champion)) } : { level });

  return (
    <section className="panel" aria-labelledby="you-title">
      <h2 id="you-title">You</h2>
      <div className="pick">
        <Icon patch={manifest.patch} kind="champion" id={form.championId} name={name} size={44} />
        <label className="field grow">
          <span>Champion</span>
          <Search label="Your champion" options={manifest.champions} value={name} onPick={(championId) => set({ championId, steps: form.steps.map(stepKey), dotWindow: null })}
            icon={(o) => <Icon patch={manifest.patch} kind="champion" id={o.id} name={o.name} size={24} />} />
        </label>
        <NumberField label="Level" value={form.level} min={1} max={18} onChange={setLevel} className="field field-short" />
      </div>

      <div className="ranks">
        {KEYS.map((k) => (
          <NumberField key={k} label={`${k} rank`} value={form.ranks[k]} max={champion?.abilities[k].maxRank}
            onChange={(v) => set({ ranks: { ...form.ranks, [k]: v }, ranksAuto: false })} />
        ))}
        {form.ranksAuto
          ? <p className="hint ranks-note">Standard skill order</p>
          : <button type="button" className="quiet ranks-note" onClick={() => set({ ranks: standardRanks(form.level, maxRanks(champion)), ranksAuto: true })}>Use standard order</button>}
      </div>

      <ItemSlots who="Your" patch={manifest.patch} items={items} ids={form.itemIds} onChange={(itemIds) => set({ itemIds })}
        locked={form.locked} onLock={(locked) => set({ locked })} />

      <ComboStrip champion={champion} steps={form.steps} onChange={(steps) => set({ steps })} />

      {/* Only champions with damage over time (ticking hits) use the window. */}
      {champion && Object.values(champion.abilities).some((a) => a.hits.some((h) => h.repeat)) && (
        <NumberField label="Damage over time (s)" value={form.dotWindow} max={MAX_DOT_WINDOW} placeholder={String(DEFAULT_DOT_WINDOW)}
          onChange={(v) => set({ dotWindow: Number.isNaN(v) ? null : v })} className="field field-pct" />
      )}
    </section>
  );
}
