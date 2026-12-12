import { useState } from 'react';
import type { ComboResult, ComboStep } from '../engine/combo.ts';
import type { Hit } from '../engine/handlers/types.ts';
import type { Champion, Item } from '../engine/types.ts';
import { Unverified } from './controls.tsx';
import { HitTable } from './HitTable.tsx';
import { HpBar } from './HpBar.tsx';
import { assumptionUnverified, barLayout, bySourceLabel, DAMAGE_TYPES, fmt, hitLabel, killStatus } from './result.ts';

export function Result({ result, champion, items, steps, maxHp, currentHp }: {
  result: ComboResult; champion: Champion; items: Item[]; steps: ComboStep[]; maxHp: number; currentHp: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const label = (h: Hit) => hitLabel(h, steps, champion, items);
  const { kills, status } = killStatus(result.total, currentHp);

  return (
    <>
      <div className="summary">
        <HpBar layout={barLayout(result.hits, maxHp, currentHp)} active={active} onActive={setActive}
          label={`Target health bar: ${fmt(result.total)} damage of ${fmt(currentHp)} current HP`} />
        <p className="total">
          <strong>{fmt(result.total)}</strong> of {fmt(currentHp)} HP <span className={kills ? 'kills' : 'left'}>{status}</span>
        </p>
        <dl className="types">
          {DAMAGE_TYPES.map((t) => <div key={t}><dt className={t}>{t}</dt><dd>{fmt(result.byType[t])}</dd></div>)}
        </dl>
      </div>

      <section className="assumptions" aria-labelledby="assumptions-title">
        <h2 id="assumptions-title">Assumptions</h2>
        {result.assumptions.length ? (
          <ol>
            {result.assumptions.map((a, i) => {
              const ability = champion.abilities[a.ability];
              return (
                <li key={i}>
                  Step {a.step + 1}, {a.ability} {ability.name}{ability.hits.length > 1 ? ` (${a.hit})` : ''}: {a.text}
                  {assumptionUnverified(a.text) && <> <Unverified /></>}
                </li>
              );
            })}
          </ol>
        ) : <p className="muted">None. Every hit used a fixed value.</p>}
      </section>

      <div className="tables">
        <HitTable hits={result.hits} assumptions={result.assumptions} label={label} active={active} onActive={setActive} />
        <table className="sources">
          <caption>By source</caption>
          <tbody>
            {bySourceLabel(result.hits, label).map(([s, v]) => <tr key={s}><th scope="row">{s}</th><td>{fmt(v)}</td></tr>)}
          </tbody>
        </table>
      </div>
    </>
  );
}
