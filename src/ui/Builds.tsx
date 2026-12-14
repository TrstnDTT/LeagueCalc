import type { ComboResult } from '../engine/combo.ts';
import type { Item } from '../engine/types.ts';
import { Icon, Mock } from './controls.tsx';
import { fmt, pctOf } from './result.ts';

export interface BuildRow {
  key: string;
  label: string;
  itemIds: string[];
  /** A placeholder top build (no optimizer yet). */
  mock?: boolean;
  /** A snapshot of your build kept for comparison. */
  pinned?: boolean;
  result?: ComboResult;
  error?: string;
}

export const MAX_COMPARED = 3;

/** Your build first, then pinned snapshots and top builds. Each other row can be compared (markers, breakdown column) or used. */
export function Builds({ patch, items, yours, rows, maxHp, compared, onCompare, onUse, onPin, onUnpin }: {
  patch: string; items: Item[]; yours: BuildRow; rows: BuildRow[]; maxHp: number; compared: string[];
  onCompare: (key: string) => void; onUse: (ids: string[]) => void; onPin: () => void; onUnpin: (key: string) => void;
}) {
  const name = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const base = yours.result?.total ?? 0;
  const hasMock = rows.some((r) => r.mock);

  const row = (b: BuildRow, own: boolean) => {
    const isCompared = compared.includes(b.key);
    return (
      <tr key={b.key} className={own ? 'own' : undefined}>
        <th scope="row">
          {b.label}{b.mock && <> <Mock /></>}
        </th>
        <td className="build-icons">
          {b.itemIds.length
            ? b.itemIds.map((id) => <Icon key={id} patch={patch} kind="item" id={id} name={name(id)} size={28} tip />)
            : <span className="muted">No items</span>}
        </td>
        {b.result ? (
          <>
            <td className="num strong">{pctOf(b.result.total, maxHp)}</td>
            <td className="num">{fmt(b.result.total)}</td>
            <td className="num">{own ? '' : <Delta v={b.result.total - base} />}</td>
          </>
        ) : <td colSpan={3} className="error-text">{b.error}</td>}
        <td className="build-actions">
          {!own && (
            <>
              <label className="check">
                <input type="checkbox" checked={isCompared} disabled={!isCompared && compared.length >= MAX_COMPARED}
                  onChange={() => onCompare(b.key)} />
                <span>Compare<span className="sr-only"> {b.label}</span></span>
              </label>
              <button type="button" className="quiet" onClick={() => onUse(b.itemIds)}>Use<span className="sr-only"> {b.label}</span></button>
              {b.pinned && <button type="button" className="quiet" onClick={() => onUnpin(b.key)}>Unpin<span className="sr-only"> {b.label}</span></button>}
            </>
          )}
          {own && <button type="button" className="quiet" onClick={onPin} disabled={!b.itemIds.length}>Pin for comparison</button>}
        </td>
      </tr>
    );
  };

  return (
    <section className="block" aria-labelledby="builds-title">
      <div className="block-head">
        <h2 id="builds-title">Builds</h2>
        {hasMock && <p className="hint">Top builds are placeholders until the optimizer is built. Their damage is calculated; the item choice is not optimized. Locked items stay in every top build.</p>}
      </div>
      <div className="table-scroll">
        <table className="builds">
          <thead>
            <tr><th scope="col">Build</th><th scope="col">Items</th><th scope="col" className="num">% max HP</th><th scope="col" className="num">Damage</th><th scope="col" className="num">vs yours</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {row(yours, true)}
            {rows.map((b) => row(b, false))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const Delta = ({ v }: { v: number }) => {
  const r = Math.round(v);
  return <span className={r > 0 ? 'up' : r < 0 ? 'down' : 'muted'}>{r > 0 ? `+${fmt(r)}` : r < 0 ? `−${fmt(-r)}` : '±0'}</span>;
};
