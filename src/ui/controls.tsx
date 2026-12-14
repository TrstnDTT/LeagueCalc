// Small shared pieces: number input, game icons and badges.
import { iconUrl } from './result.ts';

export function NumberField({ label, value, onChange, min = 0, max, placeholder, className = 'field' }: {
  label: string; value: number | null; onChange: (v: number) => void; min?: number; max?: number; placeholder?: string; className?: string;
}) {
  return (
    <label className={className}>
      <span>{label}</span>
      <input type="number" inputMode="numeric" min={min} max={max} placeholder={placeholder}
        value={value === null || Number.isNaN(value) ? '' : value} onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  );
}

/**
 * A champion or item icon from Data Dragon over its initials (shown if the image fails).
 * With `tip` it is focusable and shows its name on hover, keyboard focus and tap.
 */
export function Icon({ patch, kind, id, name, size = 32, tip = false }: {
  patch: string; kind: 'item' | 'champion'; id: string; name: string; size?: number; tip?: boolean;
}) {
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2);
  return (
    <span className="icon" style={{ width: size, height: size }} data-tip={tip ? name : undefined}
      {...(tip ? { tabIndex: 0, role: 'img', 'aria-label': name } : { 'aria-hidden': true })}>
      <span className="icon-initials">{initials}</span>
      <img key={id} src={iconUrl(patch, kind, id)} alt="" width={size} height={size} loading="lazy"
        onError={(e) => { e.currentTarget.hidden = true; }} />
    </span>
  );
}

/** Data that has not been checked in game. */
export const Unverified = () => <span className="badge badge-unverified">unverified</span>;
/** Data we know is missing. */
export const NotCounted = ({ children }: { children: string }) => <span className="badge badge-missing">{children}</span>;
/** Placeholder content (top builds before the optimizer exists). */
export const Mock = () => <span className="badge badge-mock">mock</span>;
