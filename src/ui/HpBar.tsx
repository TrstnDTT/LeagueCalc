import type { BarLayout } from './result.ts';

const pct = (f: number) => `${f * 100}%`;

/** The target's health, eaten left to right in combo order. Hovering a segment highlights its hit row. */
export function HpBar({ layout, active, onActive, label }: { layout: BarLayout; active: number | null; onActive: (i: number | null) => void; label: string }) {
  return (
    <div className="hpbar" role="img" aria-label={label} onMouseLeave={() => onActive(null)}>
      <div className="hp-alive" style={{ width: pct(layout.killAt) }} />
      {layout.missing > 0 && <div className="hp-missing" style={{ width: pct(layout.missing) }} />}
      {layout.parts.map((p, i) => (
        <div key={i} className={`hp-part ${p.type}${active === p.hit ? ' active' : ''}${active !== null && active !== p.hit ? ' dim' : ''}`}
          style={{ left: pct(p.from), width: pct(p.width) }} onMouseEnter={() => onActive(p.hit)} />
      ))}
      {layout.killAt < 1 && <div className="hp-overkill" style={{ left: pct(layout.killAt) }} />}
      <div className="hp-kill" style={{ left: pct(layout.killAt) }} />
    </div>
  );
}
