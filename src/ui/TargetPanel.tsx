import { NumberField } from './controls.tsx';
import type { FormState } from './form.ts';

export function TargetPanel({ target, setTarget }: { target: FormState['target']; setTarget: (p: Partial<FormState['target']>) => void }) {
  return (
    <fieldset className="panel">
      <legend>Target</legend>
      <div className="row pairs">
        <NumberField label="Max HP" value={target.maxHp} min={1} onChange={(maxHp) => setTarget({ maxHp })} />
        <NumberField label="Current HP" value={target.currentHp} placeholder="Full"
          onChange={(v) => setTarget({ currentHp: Number.isNaN(v) ? null : v })} />
        <NumberField label="Armor" value={target.armor} onChange={(armor) => setTarget({ armor })} />
        <NumberField label="Magic resist" value={target.mr} onChange={(mr) => setTarget({ mr })} />
      </div>
    </fieldset>
  );
}
