// Small shared pieces: number input and badges.

export function NumberField({ label, value, onChange, min = 0, max, placeholder }: {
  label: string; value: number | null; onChange: (v: number) => void; min?: number; max?: number; placeholder?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" inputMode="numeric" min={min} max={max} placeholder={placeholder}
        value={value === null || Number.isNaN(value) ? '' : value} onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  );
}

/** Data that has not been checked in game. */
export const Unverified = () => <span className="badge badge-unverified">unverified</span>;
/** Data we know is missing. */
export const NotCounted = ({ children }: { children: string }) => <span className="badge badge-missing">{children}</span>;
