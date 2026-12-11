// Armor / magic resist mitigation. Order (League wiki, "Armor penetration"):
//   1. flat reduction   2. % reduction   3. % penetration   4. flat penetration (lethality / flat magic pen)
// Steps 2-4 only apply while the resist is positive, and penetration never takes it below 0.

export interface ResistModifiers {
  flatReduction?: number;
  /** Fractions (0.3 = 30%). Several reductions stack multiplicatively. */
  pctReductions?: number[];
  pctPen?: number;
  flatPen?: number;
}

export function effectiveResist(resist: number, m: ResistModifiers = {}): number {
  let r = resist - (m.flatReduction ?? 0);
  if (r <= 0) return r;
  for (const p of m.pctReductions ?? []) r *= 1 - p;
  r *= 1 - (m.pctPen ?? 0);
  return Math.max(0, r - (m.flatPen ?? 0));
}

/** Damage multiplier for a resist value; negative resist amplifies damage. */
export const resistMultiplier = (resist: number) => (resist >= 0 ? 100 / (100 + resist) : 2 - 100 / (100 - resist));
