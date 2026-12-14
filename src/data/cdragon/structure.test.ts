import { describe, expect, it } from 'vitest';
import { rawChampion } from '../__fixtures__/load.ts';
import { DAMAGE_TAG_RE } from './adapter.ts';
import { TOKEN_RE, hitShapes } from './structure.ts';

/** Real tooltip from the fixtures, with the damage token ids the adapter would turn into effects. */
function shapesOf(id: string, key: string) {
  const tt = (rawChampion(id).rcp as { spells: { spellKey: string; dynamicDescription: string }[] }).spells.find((s) => s.spellKey === key)!.dynamicDescription;
  const ids = [...new Set([...tt.matchAll(DAMAGE_TAG_RE)].flatMap((t) => [...t[2].matchAll(TOKEN_RE)].map((m) => m[1])))];
  return hitShapes(tt, ids);
}

describe('hitShapes (tooltip wording -> hits)', () => {
  it('a version "instead to structures" is dropped like a minion-only one (Ziggs P wording)', () => {
    const tt = 'next Attack deals an additional <magicDamage>@TotalDamage@ magic damage</magicDamage>. It deals <magicDamage>@StructureDamage@ damage</magicDamage> instead to structures.';
    expect(hitShapes(tt, ['TotalDamage', 'StructureDamage'])).toEqual([{ id: 'TotalDamage', effects: ['TotalDamage'], variants: [], unclear: false }]);
  });

  it('Veigar R "between Min and Max … missing Health … below 33% Health": one hit, missing-health range', () => {
    expect(shapesOf('Veigar', 'r')).toEqual([{
      id: 'MinDamage', effects: ['MinDamage'], variants: [{ id: 'max', effects: ['MaxDamage'] }],
      range: { to: 'max', param: { target: 'missingHealth', fullAt: 0.67 } }, unclear: false,
    }]);
  });

  it('Vi Q "between … based on charge time": charge range', () => {
    expect(shapesOf('Vi', 'q')[0].range).toEqual({ to: 'max', param: { input: 'charge' } });
  });

  it('Jinx R "floor to max + % … travel": the % part is in both versions', () => {
    expect(shapesOf('Jinx', 'r')).toEqual([{
      id: 'DamageFloor', effects: ['DamageFloor', 'PercentDamage'], variants: [{ id: 'max', effects: ['DamageMax', 'PercentDamage'] }],
      range: { to: 'max', param: { input: 'travel' } }, unclear: false,
    }]);
  });

  it('Garen R "base plus % missing health" is one hit', () => {
    expect(shapesOf('Garen', 'r')).toEqual([{ id: 'BaseDamage', effects: ['BaseDamage', 'ExecuteDamage'], variants: [], unclear: false }]);
  });

  it('Annie R: Tibbers "per second" for TibbersLifetime seconds repeats', () => {
    const [burst, aura] = shapesOf('Annie', 'r');
    expect(burst).toEqual({ id: 'InitialBurstDamage', effects: ['InitialBurstDamage'], variants: [], unclear: false });
    expect(aura).toMatchObject({ id: 'TibbersAuraDamage', perSecond: { durationValue: 'TibbersLifetime' }, unclear: false });
  });

  it('Cassiopeia E "If the enemy is Poisoned, … an additional": conditional hit, and "reduced to" (healing) is not a variant', () => {
    const [basic, bonus] = shapesOf('Cassiopeia', 'e');
    expect(basic.variants).toEqual([]);
    expect(bonus).toMatchObject({ id: 'BonusPoisonedDamage', condition: 'the enemy is Poisoned', unclear: false });
  });

  it('Malphite W splash: separate hit without condition or "per second" is unclear (the earlier "additional" belongs to the first hit)', () => {
    expect(shapesOf('Malphite', 'w').map((h) => [h.id, h.unclear])).toEqual([['TotalBonusDamage', false], ['ThunderclapSplash', true]]);
  });

  const tag = (x: string, extra = '') => `<magicDamage>@${x}@ ${extra}magic damage</magicDamage>`;

  it('"instead" makes a version; minion-only versions are dropped', () => {
    expect(hitShapes(`Deals ${tag('QDamage')}. If it hits one enemy, it instead deals ${tag('QSingleTargetDamage')}.`, ['QDamage', 'QSingleTargetDamage']))
      .toEqual([{ id: 'QDamage', effects: ['QDamage'], variants: [{ id: 'QSingleTargetDamage', effects: ['QSingleTargetDamage'] }], unclear: false }]);
    expect(hitShapes(`Deals ${tag('Damage')}. Damage to minions is reduced to ${tag('DamageMinion')}.`, ['Damage', 'DamageMinion']))
      .toEqual([{ id: 'Damage', effects: ['Damage'], variants: [], unclear: false }]);
  });

  it('"bonus" damage with a variant-looking name is not a version (Vayne E)', () => {
    expect(hitShapes(`Deals ${tag('TotalDamage')}. On a wall they take ${tag('EmpoweredDamageTT', 'bonus ')}.`, ['TotalDamage', 'EmpoweredDamageTT']).map((h) => h.id))
      .toEqual(['TotalDamage', 'EmpoweredDamageTT']);
  });

  it('empowered "plus" pair replaces the base pair as one version (Evelynn E shape)', () => {
    const tt = `Deals ${tag('BaseDamage')} plus ${tag('PctBase')}. When empowered, deals ${tag('EmpoweredDamage')} plus ${tag('PctEmp')}.`;
    expect(hitShapes(tt, ['BaseDamage', 'PctBase', 'EmpoweredDamage', 'PctEmp'])).toEqual([{
      id: 'BaseDamage', effects: ['BaseDamage', 'PctBase'], variants: [{ id: 'EmpoweredDamage', effects: ['EmpoweredDamage', 'PctEmp'] }], unclear: false,
    }]);
  });
});
