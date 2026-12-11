// Spike: print every spell calculation of a CDragon champion bin as a readable formula.
import fs from 'node:fs';
const [file] = process.argv.slice(2);
const bin = JSON.parse(fs.readFileSync(file));
const STAT = { 0: 'AP', 1: 'Armor', 2: 'AD', 3: 'AS', 5: 'MR', 6: 'MS', 7: 'Crit', 8: 'CritDmg', 10: 'MaxHP', 11: 'CurHP', 12: 'HPRegen' };
const FORM = { undefined: '', 0: '', 1: 'base ', 2: 'bonus ' };
const unknown = new Set();
const st = (p) => `${FORM[p.mStatFormula] ?? `formula${p.mStatFormula} `}${STAT[p.mStat ?? 0] ?? `stat${p.mStat}`}`;

function show(part, dv) {
  const v = (name) => (dv[name] ? `${name}[${dv[name].slice(1, 6).map((x) => +x.toFixed(4)).join('/')}]` : `${name}=MISSING`);
  switch (part.__type) {
    case 'NamedDataValueCalculationPart': return v(part.mDataValue);
    case 'NumberCalculationPart': return String(part.mNumber);
    case 'StatByNamedDataValueCalculationPart': return `${v(part.mDataValue)}*${st(part)}`;
    case 'StatByCoefficientCalculationPart': return `${part.mCoefficient}*${st(part)}`;
    case 'SumOfSubPartsCalculationPart': return `(${part.mSubparts.map((p) => show(p, dv)).join(' + ')})`;
    case 'ProductOfSubPartsCalculationPart': return `(${show(part.mPart1, dv)} * ${show(part.mPart2, dv)})`;
    case 'ByCharLevelBreakpointsCalculationPart': return `lvlBreakpoints(start=${part.mLevel1Value}, ${JSON.stringify(part.mBreakpoints)})`;
    case 'ByCharLevelInterpolationCalculationPart': return `lvlLerp(${part.mStartValue}->${part.mEndValue})`;
    case 'ByCharLevelFormulaCalculationPart': return `lvlTable(${(part.values??[]).slice(0,18).join(",")})`;
    case 'BuffCounterByNamedDataValueCalculationPart': return `${v(part.mDataValue)}*stacks(${part.mBuffName})`;
    case 'BuffCounterByCoefficientCalculationPart': return `${part.mCoefficient}*stacks(${part.mBuffName})`;
    case 'StatBySubPartCalculationPart': return `${show(part.mSubpart, dv)}*${st(part)}`;
    case 'ClampSubPartsCalculationPart': return `clamp(${part.mFloor},${part.mCeiling}, ${part.mSubparts.map((p) => show(p, dv)).join(' + ')})`;
    default: unknown.add(part.__type); return `?${part.__type}${JSON.stringify(part)}`;
  }
}

for (const [key, rec] of Object.entries(bin)) {
  const s = rec.mSpell; if (!s?.mSpellCalculations) continue;
  const dv = Object.fromEntries((s.DataValues ?? []).map((d) => [d.name ?? d.mName, d.values ?? d.mValues ?? []]));
  console.log(`\n## ${key.split('/').pop()}`);
  for (const [name, c] of Object.entries(s.mSpellCalculations)) {
    if (c.__type === 'GameCalculation') console.log(`  ${name} = ${(c.mFormulaParts ?? []).map((p) => show(p, dv)).join(' + ')}${c.mMultiplier ? ` * mult${JSON.stringify(c.mMultiplier)}` : ''}${c.mIsPercent ? ' [percent]' : ''}`);
    else if (c.__type === 'GameCalculationModified') console.log(`  ${name} = ${c.mModifiedGameCalculation} * ${show(c.mMultiplier, dv)}`);
    else console.log(`  ${name} = ?${c.__type} ${JSON.stringify(c).slice(0, 300)}`);
  }
}
if (unknown.size) console.log('\nUNKNOWN PART TYPES:', [...unknown]);
