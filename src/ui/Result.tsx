import type { ComboResult, ComboStep } from '../engine/combo.ts';
import type { Hit } from '../engine/handlers/types.ts';
import type { Champion, Item } from '../engine/types.ts';
import type { BuildRow } from './Builds.tsx';
import { Unverified } from './controls.tsx';
import { HitTable } from './HitTable.tsx';
import { HpBar } from './HpBar.tsx';
import { assumptionUnverified, barLayout, bySource, DAMAGE_TYPES, fmt, hitLabel, killStatus, pctOf } from './result.ts';

const TYPE_NAME = { physical: 'Physical', magic: 'Magic', true: 'True' } as const;

/** Headline: % of max HP, the health bar and the damage-type legend. */
export function Summary({ result, maxHp, currentHp, targetName, compared, active, onActive }: {
  result: ComboResult; maxHp: number; currentHp: number; targetName: string;
  compared: BuildRow[]; active: number | null; onActive: (i: number | null) => void;
}) {
  const { kills, status } = killStatus(result.total, currentHp);
  const overkill = result.total - currentHp;
  const layout = barLayout(result.hits, maxHp, currentHp, Math.max(0, ...compared.map((b) => b.result?.total ?? 0)));
  const trackHp = maxHp / layout.killAt;
  const markers = compared.flatMap((b) => (b.result ? [{ label: b.label, at: (maxHp - currentHp + b.result.total) / trackHp }] : []));

  return (
    <section className="summary" aria-labelledby="summary-title">
      <h2 id="summary-title" className="summary-target">
        {targetName}, {fmt(maxHp)} HP{currentHp < maxHp && <span className="muted">, {fmt(currentHp)} now</span>}
      </h2>
      <HpBar layout={layout} maxHp={maxHp} active={active} onActive={onActive} markers={markers}
        label={`Health bar: ${fmt(result.total)} damage of ${fmt(currentHp)} current HP, ${status}`} />
      <p className="headline">
        <strong className="hero">{pctOf(result.total, maxHp)}</strong>
        <span className="headline-text">of max HP <span className="muted">({fmt(result.total)} damage)</span></span>
        <span className={kills ? 'kills' : 'left'}>{kills ? <>Kills <span className="muted">({fmt(overkill)} overkill)</span></> : status}</span>
      </p>
      <ul className="legend" aria-label="Damage by type">
        {DAMAGE_TYPES.map((t) => (
          <li key={t}><span className={`swatch dmg-${t}`} aria-hidden="true" /><span className="legend-name">{TYPE_NAME[t]}</span> <b>{fmt(result.byType[t])}</b></li>
        ))}
      </ul>
    </section>
  );
}

/** Damage per ability or item and damage type, with columns for compared builds, then every hit in order. */
export function Breakdown({ result, champion, items, steps, maxHp, compared, active, onActive }: {
  result: ComboResult; champion: Champion; items: Item[]; steps: ComboStep[]; maxHp: number;
  compared: BuildRow[]; active: number | null; onActive: (i: number | null) => void;
}) {
  const label = (h: Hit) => hitLabel(h, steps, champion, items);
  const rows = bySource(result.hits, label);
  const others = compared.filter((b) => b.result).map((b) => ({ label: b.label, rows: bySource(b.result!.hits, label) }));

  return (
    <section className="block" id="breakdown" aria-labelledby="breakdown-title">
      <h2 id="breakdown-title">Breakdown</h2>
      <div className="table-scroll">
        <table className="breakdown">
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col" className="bar-col"><span className="sr-only">Share of max HP</span></th>
              {DAMAGE_TYPES.map((t) => <th key={t} scope="col" className="num">{TYPE_NAME[t]}</th>)}
              <th scope="col" className="num">Total</th>
              <th scope="col" className="num">% max HP</th>
              {others.map((o) => <th key={o.label} scope="col" className="num compared">{o.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className="bar-col" aria-hidden="true">
                  <span className="mini-bar">
                    {DAMAGE_TYPES.map((t) => r.dealt[t] > 0 && <span key={t} className={`dmg-${t}`} style={{ width: `${Math.min(r.dealt[t] / maxHp, 1) * 100}%` }} />)}
                  </span>
                </td>
                {DAMAGE_TYPES.map((t) => <td key={t} className="num">{r.dealt[t] ? fmt(r.dealt[t]) : <span className="muted" aria-label="none">–</span>}</td>)}
                <td className="num strong">{fmt(r.total)}</td>
                <td className="num">{pctOf(r.total, maxHp)}</td>
                {others.map((o) => {
                  const v = o.rows.find((x) => x.label === r.label)?.total ?? 0;
                  return <td key={o.label} className="num compared">{pctOf(v, maxHp)}</td>;
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th><td />
              {DAMAGE_TYPES.map((t) => <td key={t} className="num">{fmt(result.byType[t])}</td>)}
              <td className="num strong">{fmt(result.total)}</td>
              <td className="num strong">{pctOf(result.total, maxHp)}</td>
              {compared.filter((b) => b.result).map((b) => <td key={b.key} className="num compared strong">{pctOf(b.result!.total, maxHp)}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
      <details className="hits-details">
        <summary>Every hit in order ({result.hits.length})</summary>
        <HitTable hits={result.hits} assumptions={result.assumptions} label={label} active={active} onActive={onActive} />
      </details>
    </section>
  );
}

/** Every default the engine used; open by default so the numbers are never read without them. */
export function Assumptions({ result, champion }: { result: ComboResult; champion: Champion }) {
  const unverified = result.assumptions.filter((a) => assumptionUnverified(a.text)).length;
  return (
    <section className="block assumptions" aria-labelledby="assumptions-title">
      <div className="block-head">
        <h2 id="assumptions-title">Assumptions</h2>
        <p className="hint">
          {result.assumptions.length} used{unverified > 0 && `, ${unverified} unverified`}. All buffs and debuffs last the whole combo.
        </p>
      </div>
      {result.assumptions.length ? (
        <ol>
          {result.assumptions.map((a, i) => {
            const ability = champion.abilities[a.ability];
            return (
              <li key={i}>
                <span className="muted">Step {a.step + 1}, {a.ability} {ability.name}{ability.hits.length > 1 ? ` (${a.hit})` : ''}:</span> {a.text}
                {assumptionUnverified(a.text) && <> <Unverified /></>}
              </li>
            );
          })}
        </ol>
      ) : <p className="muted">None beyond that. Every hit used a fixed value.</p>}
    </section>
  );
}
