import type { ComboStep, HitChoice } from '../engine/combo.ts';
import { CHAMPION_HANDLERS } from '../engine/handlers/champions.ts';
import type { AbilityHit, Champion } from '../engine/types.ts';
import { NumberField } from './controls.tsx';
import { MAX_REPEAT, stepChoices, withHitChoice } from './form.ts';
import { stepKey } from './result.ts';

// 'DamageFloor' -> 'Damage Floor'. shortcut: the hit id is the data's formula name; use an engine label once it has one.
const words = (id: string) => id.replace(/([a-z])([A-Z])/g, '$1 $2');
const orUndefined = (v: number) => (Number.isNaN(v) ? undefined : v);

/** Choices for each hit of one cast step: times it lands, version or charge/travel, and whether its condition holds. Empty = engine default. */
export function StepChoices({ id, champion, step, index, onChange }: {
  id: string; champion: Champion; step: ComboStep; index: number; onChange: (s: ComboStep) => void;
}) {
  const key = stepKey(step) as 'Q' | 'W' | 'E' | 'R';
  const ability = champion.abilities[key];
  const chosen = stepChoices(step);
  const handlerRepeat = CHAMPION_HANDLERS[champion.id]?.repeat?.[key];
  const set = (hit: AbilityHit, patch: HitChoice) => onChange(withHitChoice(step, hit.id, patch));

  return (
    <section id={id} className="step-choices" aria-labelledby={`${id}-title`}>
      <div className="block-head">
        <h4 id={`${id}-title`}>Step {index + 1}: {key} {ability.name}</h4>
        <button type="button" className="quiet" disabled={!Object.keys(chosen).length} onClick={() => onChange(key)}>Reset to defaults</button>
      </div>
      {!ability.hits.length && <p className="muted">This ability deals no damage.</p>}
      {ability.hits.map((hit, i) => {
        const c = chosen[hit.id] ?? {};
        const p = hit.range?.param;
        // Ticks and handler counts (Garen E spins) depend on stats and the damage-over-time window; the engine reports them as assumptions.
        const autoRepeat = hit.repeat || (i === 0 && handlerRepeat);
        return (
          <fieldset key={hit.id} className="hit-choice">
            <legend>{ability.hits.length > 1 ? words(hit.id) : 'Damage'}</legend>
            <NumberField label="Times it lands" value={c.repeat ?? null} max={MAX_REPEAT} placeholder={hit.count ? String(hit.count.default) : autoRepeat ? 'auto' : '1'}
              onChange={(v) => set(hit, { repeat: orUndefined(v) })} />
            {p && 'input' in p ? (
              <NumberField label={p.input === 'charge' ? 'Charge %' : 'Travel %'} value={c.at === undefined ? null : Math.round(c.at * 100)}
                max={100} placeholder="100" onChange={(v) => set(hit, { at: orUndefined(v / 100) })} />
            ) : p ? (
              <p className="hint">Grows with the target’s missing health.</p>
            ) : hit.variants.length > 1 && (
              <label className="field">
                <span>Version</span>
                <select value={c.variant ?? ''} onChange={(e) => set(hit, { variant: e.target.value || undefined })}>
                  <option value="">Default ({hit.defaultVariant ?? hit.variants[0].id})</option>
                  {hit.variants.map((v) => <option key={v.id} value={v.id}>{v.id}</option>)}
                </select>
              </label>
            )}
            {hit.condition && (
              <label className="check">
                <input type="checkbox" checked={c.when ?? hit.condition.default}
                  onChange={(e) => set(hit, { when: e.target.checked === hit.condition!.default ? undefined : e.target.checked })} />
                <span>{hit.condition.label}</span>
              </label>
            )}
          </fieldset>
        );
      })}
    </section>
  );
}
