import type { CSSProperties } from 'react';
import type { BarLayout } from './result.ts';

const pct = (f: number) => `${Math.min(f, 1) * 100}%`;

export interface Marker { label: string; at: number }

/**
 * The target's health bar, eaten left to right in combo order, with a notch every 100 HP and a heavier one every 1,000
 * (as in game). Hovering a segment highlights its hit row. Markers show where compared builds end.
 */
export function HpBar({ layout, maxHp, active, onActive, label, markers = [] }: {
  layout: BarLayout; maxHp: number; active: number | null; onActive: (i: number | null) => void; label: string; markers?: Marker[];
}) {
  // The notch layer spans max HP only (not the overkill part), so spacing is relative to max HP.
  const ticks = { '--tick': `${(100 / maxHp) * 100}%`, '--tick-big': `${(1000 / maxHp) * 100}%` } as CSSProperties;
  return (
    <div className="hpbar-wrap">
      <div className="hpbar" role="img" aria-label={label} onMouseLeave={() => onActive(null)}>
        <div className="hp-alive" style={{ width: pct(layout.killAt) }} />
        {layout.missing > 0 && <div className="hp-missing" style={{ width: pct(layout.missing) }} />}
        {layout.parts.map((p, i) => (
          <div key={i} className={`hp-part dmg-${p.type}${active === p.hit ? ' active' : ''}${active !== null && active !== p.hit ? ' dim' : ''}`}
            style={{ left: pct(p.from), width: pct(p.width) }} onMouseEnter={() => onActive(p.hit)} />
        ))}
        <div className="hp-ticks" style={{ ...ticks, width: pct(layout.killAt) }} />
        {layout.killAt < 1 && <div className="hp-overkill" style={{ left: pct(layout.killAt) }} />}
        <div className="hp-kill" style={{ left: pct(layout.killAt) }} />
      </div>
      {markers.map((m) => (
        <span key={m.label} className={`hp-marker${m.at > 0.85 ? ' hp-marker-end' : ''}`} style={{ left: pct(m.at) }} aria-hidden="true"><span>{m.label}</span></span>
      ))}
    </div>
  );
}
