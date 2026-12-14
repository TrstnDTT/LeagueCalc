import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { fuzzyFilter } from './fuzzy.ts';

export interface Option { id: string; name: string }

const SHOWN = 8;

/**
 * Combobox with fuzzy matching (ARIA 1.2 list autocomplete). Shows `value` when idle; typing filters the options.
 * Arrow keys move, Enter picks, Escape closes then clears.
 */
export function Search({ label, options, value = '', placeholder, onPick, icon, disabled, inputRef }: {
  label: string; options: Option[]; value?: string; placeholder?: string; onPick: (id: string) => void;
  icon?: (o: Option) => ReactNode; disabled?: boolean; inputRef?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  const [query, setQuery] = useState<string | null>(null); // null = not editing, show value
  const [active, setActive] = useState(0);
  const open = query !== null;
  const matches = open ? fuzzyFilter(options, query, (o) => o.name).slice(0, SHOWN) : [];

  const pick = (o: Option | undefined) => {
    if (!o) return;
    onPick(o.id);
    setQuery(null);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!open) { setQuery(''); setActive(0); }
      else setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % Math.max(matches.length, 1));
    } else if (e.key === 'Enter' && open) pick(matches[active]);
    else if (e.key === 'Escape' && open) setQuery(null);
    else return;
    e.preventDefault();
  };

  return (
    <div className="search">
      <input ref={inputRef} type="text" role="combobox" aria-label={label} aria-expanded={open && matches.length > 0}
        aria-controls={`${id}-list`} aria-autocomplete="list" autoComplete="off" spellCheck={false} disabled={disabled}
        aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined}
        placeholder={placeholder} value={query ?? value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
        onBlur={() => setQuery(null)} onKeyDown={onKey} />
      <ul id={`${id}-list`} role="listbox" aria-label={label} className="search-list" hidden={!open || !matches.length}>
        {matches.map((o, i) => (
          <li key={o.id} id={`${id}-${i}`} role="option" aria-selected={i === active} className="search-option"
            onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)} onMouseEnter={() => setActive(i)}>
            {icon?.(o)}<span>{o.name}</span>
          </li>
        ))}
      </ul>
      {open && query.trim() !== '' && !matches.length && <p className="search-none" role="status">No match for “{query}”</p>}
    </div>
  );
}
