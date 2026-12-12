import { useEffect, useRef, useState } from 'react';
import type { Item } from '../engine/types.ts';
import { NotCounted } from './controls.tsx';
import { MAX_ITEMS, type SetForm } from './form.ts';
import { passiveIgnored } from './result.ts';

export function ItemsPanel({ items, itemIds, set }: { items: Item[]; itemIds: string[]; set: SetForm }) {
  const [toAdd, setToAdd] = useState('');
  const picker = useRef<HTMLSelectElement>(null);
  const refocus = useRef(false);
  // After a removal, focus the picker once it has re-rendered (it was disabled while six items were chosen).
  useEffect(() => {
    if (refocus.current) picker.current?.focus();
    refocus.current = false;
  });
  // Stat-less completed items are wards, potions, elixirs and jungle pets. Each item can be added once.
  const choices = items.filter((i) => i.completed && Object.keys(i.stats).length && !itemIds.includes(i.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const byId = (id: string) => items.find((i) => i.id === id);
  const full = itemIds.length >= MAX_ITEMS;

  return (
    <fieldset className="panel">
      <legend>Items <span className="count">{itemIds.length} of {MAX_ITEMS}</span></legend>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (!toAdd) return; set({ itemIds: [...itemIds, toAdd] }); setToAdd(''); }}>
        <select ref={picker} className="grow" aria-label="Item to add" value={toAdd} disabled={full} onChange={(e) => setToAdd(e.target.value)}>
          <option value="">{full ? 'Six items chosen' : 'Choose an item'}</option>
          {choices.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
        <button type="submit" disabled={!toAdd || full}>Add</button>
      </form>
      {itemIds.length > 0 && (
        <ul className="item-list">
          {itemIds.map((id) => {
            const item = byId(id);
            const name = item?.name ?? id;
            return (
              <li key={id}>
                <span className="item-name">{name}</span>
                {item && passiveIgnored(item) && <NotCounted>passive not counted</NotCounted>}
                <button type="button" className="icon" aria-label={`Remove ${name}`} onClick={() => { set({ itemIds: itemIds.filter((x) => x !== id) }); refocus.current = true; }}>✕</button>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
