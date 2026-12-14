import type { Champion, Manifest } from '../engine/types.ts';
import { NumberField } from './controls.tsx';
import type { FormState, SetForm } from './form.ts';

const KEYS = ['Q', 'W', 'E', 'R'] as const;

export function AttackerPanel({ manifest, championId, onChampion, loading, champion, form, set }: {
  manifest: Manifest; championId: string; onChampion: (id: string) => void; loading?: string; champion: Champion; form: FormState; set: SetForm;
}) {
  return (
    <fieldset className="panel">
      <legend>Attacker</legend>
      <div className="row">
        <label className="field grow">
          <span>Champion</span>
          <select value={championId} onChange={(e) => onChampion(e.target.value)}>
            {manifest.champions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <NumberField label="Level" value={form.level} min={1} max={18} onChange={(level) => set({ level })} />
      </div>
      {loading && <p className="muted loading">Loading {loading}…</p>}
      <div className="row ranks">
        {KEYS.map((k) => (
          <NumberField key={k} label={`${k} rank`} value={form.ranks[k]} max={champion.abilities[k].maxRank}
            onChange={(v) => set({ ranks: { ...form.ranks, [k]: v } })} />
        ))}
      </div>
    </fieldset>
  );
}
