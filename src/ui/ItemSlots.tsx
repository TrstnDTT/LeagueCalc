import { useRef, useState } from 'react';
import type { Item } from '../engine/types.ts';
import { Icon, NotCounted } from './controls.tsx';
import { MAX_ITEMS } from './form.ts';
import { fmt, passiveIgnored } from './result.ts';
import { Search } from './Search.tsx';

/**
 * Six item slots. Clicking (or tapping) a slot shows its name with Lock and Remove; the search adds an item.
 * Lock appears only when onLock is given (your build, not the target's).
 */
export function ItemSlots({ who, patch, items, ids, onChange, locked = [], onLock }: {
  who: string; patch: string; items: Item[]; ids: string[]; onChange: (ids: string[]) => void;
  locked?: string[]; onLock?: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  // Stat-less completed items are wards, potions, elixirs and jungle pets. Each item can be added once.
  const choices = items.filter((i) => i.completed && Object.keys(i.stats).length && !ids.includes(i.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const byId = (id: string) => items.find((i) => i.id === id);
  const shown = open && ids.includes(open) ? byId(open) : undefined;
  const isLocked = (id: string) => locked.includes(id);

  const remove = (id: string) => {
    onChange(ids.filter((x) => x !== id));
    if (isLocked(id)) onLock?.(locked.filter((x) => x !== id));
    setOpen(null);
    search.current?.focus();
  };

  return (
    <div className="items">
      <ul className="slots" aria-label={`${who} items, ${ids.length} of ${MAX_ITEMS}`}>
        {Array.from({ length: MAX_ITEMS }, (_, n) => {
          const id = ids[n];
          const item = id ? byId(id) : undefined;
          if (!id) return <li key={`empty-${n}`} className="slot slot-empty" aria-hidden="true" />;
          const name = item?.name ?? id;
          return (
            <li key={id} className="slot">
              <button type="button" className={`slot-button${isLocked(id) ? ' locked' : ''}`} data-tip={name}
                aria-label={`${name}${isLocked(id) ? ', locked' : ''}`} aria-expanded={open === id}
                onClick={() => setOpen(open === id ? null : id)}>
                <Icon patch={patch} kind="item" id={id} name={name} size={40} />
                {isLocked(id) && <span className="lock-mark" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>

      {shown && (
        <div className="slot-detail">
          <span className="slot-name">{shown.name}</span>
          <span className="muted">{fmt(shown.cost)} gold</span>
          {passiveIgnored(shown) && <NotCounted>passive not counted</NotCounted>}
          <span className="slot-actions">
            {onLock && (
              <button type="button" className="quiet" aria-pressed={isLocked(shown.id)}
                onClick={() => onLock(isLocked(shown.id) ? locked.filter((x) => x !== shown.id) : [...locked, shown.id])}>
                {isLocked(shown.id) ? 'Unlock' : 'Lock'}
              </button>
            )}
            <button type="button" className="quiet" onClick={() => remove(shown.id)}>Remove</button>
          </span>
        </div>
      )}

      <Search label={`Add an item to ${who.toLowerCase()} build`} inputRef={search} options={choices}
        placeholder={ids.length >= MAX_ITEMS ? 'Six items chosen' : 'Add an item'} disabled={ids.length >= MAX_ITEMS}
        icon={(o) => <Icon patch={patch} kind="item" id={o.id} name={o.name} size={24} />}
        onPick={(id) => onChange([...ids, id])} />
    </div>
  );
}
