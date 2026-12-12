import { describe, expect, it } from 'vitest';
import { rawChampion } from '../src/data/__fixtures__/load.ts';
import { DAMAGE_TAG_RE, TOKEN_RE } from '../src/data/cdragon/adapter.ts';
import { damageStructure } from './coverage.ts';

/** Real tooltip from the fixtures, plus the damage token ids the adapter would turn into effects. */
function structureOf(id: string, key: string) {
  const tt = (rawChampion(id).rcp as { spells: { spellKey: string; dynamicDescription: string }[] }).spells.find((s) => s.spellKey === key)!.dynamicDescription;
  const ids = [...new Set([...tt.matchAll(DAMAGE_TAG_RE)].flatMap((t) => [...t[2].matchAll(TOKEN_RE)].map((m) => m[1])))];
  return damageStructure(tt, ids);
}

describe('damageStructure (coverage: alternatives vs. separate hits)', () => {
  it('Veigar R "between Min and Max" and Vi Q "between Total and MaxDamageTooltip" are variants of one hit', () => {
    expect(structureOf('Veigar', 'r')).toEqual({ variants: [{ base: 'MinDamage', alt: 'MaxDamage', why: 'range' }], hits: [['MinDamage']] });
    expect(structureOf('Vi', 'q')).toEqual({ variants: [{ base: 'TotalDamage', alt: 'MaxDamageTooltip', why: 'range' }], hits: [['TotalDamage']] });
  });

  it('Jinx R "floor to max + % missing health": one variant, the % part is the same hit', () => {
    expect(structureOf('Jinx', 'r')).toEqual({ variants: [{ base: 'DamageFloor', alt: 'DamageMax', why: 'range' }], hits: [['DamageFloor', 'PercentDamage']] });
  });

  it('Garen R "base plus % missing health" is one hit, no variants', () => {
    expect(structureOf('Garen', 'r')).toEqual({ variants: [], hits: [['BaseDamage', 'ExecuteDamage']] });
  });

  it('Malphite W bonus damage and aftershock splash are separate hits', () => {
    expect(structureOf('Malphite', 'w').hits).toEqual([['TotalBonusDamage'], ['ThunderclapSplash']]);
  });

  it('"instead" marks a variant; "additional" / "bonus" does not, even with an alternative-looking name', () => {
    const tag = (x: string) => `<magicDamage>@${x}@ magic damage</magicDamage>`;
    expect(damageStructure(`Deals ${tag('QDamage')}. If it hits one enemy, it instead deals ${tag('QSingleTargetDamage')}.`, ['QDamage', 'QSingleTargetDamage']).variants)
      .toEqual([{ base: 'QDamage', alt: 'QSingleTargetDamage', why: 'alternative wording' }]);
    expect(damageStructure(`Deals ${tag('TotalDamage')}. On a wall they take <magicDamage>@EmpoweredDamageTT@ bonus magic damage</magicDamage>.`, ['TotalDamage', 'EmpoweredDamageTT']))
      .toEqual({ variants: [], hits: [['TotalDamage'], ['EmpoweredDamageTT']] });
  });
});
