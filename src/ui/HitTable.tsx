import type { Assumption } from '../engine/combo.ts';
import type { Hit } from '../engine/handlers/types.ts';
import { DAMAGE_TYPES, fmt } from './result.ts';

/** Every hit in order. A row shows the numbers of the assumptions its step and ability used (first row only). */
export function HitTable({ hits, assumptions, label, active, onActive }: {
  hits: Hit[]; assumptions: Assumption[]; label: (h: Hit) => string; active: number | null; onActive: (i: number | null) => void;
}) {
  const seen = new Set<string>();
  const marks = (h: Hit) => {
    const key = `${h.step}:${h.source}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return assumptions.flatMap((a, n) => (a.step === h.step && a.ability === h.source ? [n + 1] : []));
  };

  return (
    <table className="hits" onMouseLeave={() => onActive(null)}>
      <caption>Hits in order</caption>
      <thead>
        <tr><th scope="col">Step</th><th scope="col">Hit</th>{DAMAGE_TYPES.map((t) => <th scope="col" key={t} className={t}>{t}</th>)}<th scope="col">Total</th></tr>
      </thead>
      <tbody>
        {hits.map((h, i) => {
          const m = marks(h);
          return (
            <tr key={i} className={active === i ? 'active' : undefined} onMouseEnter={() => onActive(i)}>
              <td>{h.step + 1}</td>
              <td>{label(h)}{m.length > 0 && <sup className="mark"><span className="sr-only">assumption </span>{m.join(',')}</sup>}</td>
              {DAMAGE_TYPES.map((t) => <td key={t}>{h.dealt[t] ? fmt(h.dealt[t]) : ''}</td>)}
              <td className="sum">{fmt(h.total)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
