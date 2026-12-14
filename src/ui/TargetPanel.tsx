import type { Target } from '../engine/combo.ts';
import type { Item, Manifest } from '../engine/types.ts';
import { Icon, NumberField } from './controls.tsx';
import type { TargetForm } from './form.ts';
import { ItemSlots } from './ItemSlots.tsx';
import { fmt } from './result.ts';
import { Search } from './Search.tsx';

const CUSTOM = { id: '', name: 'Custom stats' };

/** The target: a champion (stats from level and items) or custom HP, armor and MR. `resolved` is what the engine gets. */
export function TargetPanel({ manifest, items, target, setTarget, resolved }: {
  manifest: Manifest; items: Item[]; target: TargetForm; setTarget: (p: Partial<TargetForm>) => void; resolved?: Target;
}) {
  const id = target.championId;
  const name = id ? manifest.champions.find((c) => c.id === id)?.name ?? id : CUSTOM.name;

  return (
    <section className="panel" aria-labelledby="target-title">
      <h2 id="target-title">Target</h2>
      <div className="pick">
        {id ? <Icon patch={manifest.patch} kind="champion" id={id} name={name} size={44} /> : <span className="icon icon-custom" aria-hidden="true" />}
        <label className="field grow">
          <span>Champion</span>
          <Search label="Target champion" options={[...manifest.champions, CUSTOM]} value={name}
            onPick={(championId) => setTarget({ championId: championId || null })}
            icon={(o) => (o.id ? <Icon patch={manifest.patch} kind="champion" id={o.id} name={o.name} size={24} /> : <span className="icon icon-custom" style={{ width: 24, height: 24 }} />)} />
        </label>
        {id && <NumberField label="Level" value={target.level} min={1} max={18} onChange={(level) => setTarget({ level })} className="field field-short" />}
      </div>

      {id ? (
        <ItemSlots who="Target's" patch={manifest.patch} items={items} ids={target.itemIds} onChange={(itemIds) => setTarget({ itemIds })} />
      ) : (
        <div className="custom-stats">
          <NumberField label="Max HP" value={target.maxHp} min={1} onChange={(maxHp) => setTarget({ maxHp })} />
          <NumberField label="Armor" value={target.armor} onChange={(armor) => setTarget({ armor })} />
          <NumberField label="Magic resist" value={target.mr} onChange={(mr) => setTarget({ mr })} />
        </div>
      )}

      <div className="target-foot">
        <NumberField label="Current health %" value={target.currentPct} min={1} max={100} placeholder="100"
          onChange={(v) => setTarget({ currentPct: Number.isNaN(v) ? null : v })} className="field field-pct" />
        {id && resolved && (
          <p className="derived" aria-label="Target stats">
            <span><b>{fmt(resolved.maxHp)}</b> HP</span> <span><b>{fmt(resolved.armor)}</b> armor</span> <span><b>{fmt(resolved.mr)}</b> magic resist</span>
          </p>
        )}
      </div>
    </section>
  );
}
