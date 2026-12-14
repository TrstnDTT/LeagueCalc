import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyScore } from './fuzzy.ts';

const names = ['Bloodthirster', 'Blade of The Ruined King', "Rabadon's Deathcap", 'Infinity Edge', 'Iceborn Gauntlet'];
const find = (q: string) => fuzzyFilter(names, q, (n) => n);

describe('fuzzyScore', () => {
  it('scores word starts and runs', () => {
    // "bork" in "Blade of The Ruined King": b, o, r, k each start a word: 4 x (1 + 3) = 16, no runs, no prefix.
    expect(fuzzyScore('bork', 'Blade of The Ruined King')).toBe(16);
    // "ie" in "Infinity Edge": i at a word start (4), e at "Edge" (4) = 8.
    expect(fuzzyScore('ie', 'Infinity Edge')).toBe(8);
    // "rab" prefix of "Rabadon's": 10 + r (1+3) + a (1+2) + b (1+2) = 20.
    expect(fuzzyScore('rab', "Rabadon's Deathcap")).toBe(20);
  });

  it('rejects letters out of order and ignores case and punctuation', () => {
    expect(fuzzyScore('kb', 'Blade of The Ruined King')).toBeNull();
    expect(fuzzyScore("RABADON'S", "Rabadon's Deathcap")).not.toBeNull();
  });
});

describe('fuzzyFilter', () => {
  it('finds acronyms and nicknames', () => {
    expect(find('bork')).toEqual(['Blade of The Ruined King']);
    expect(find('rabadon')).toEqual(["Rabadon's Deathcap"]);
    // Infinity Edge 8 beats Iceborn Gauntlet (i 4 + e mid-word 1 = 5).
    expect(find('ie').slice(0, 2)).toEqual(['Infinity Edge', 'Iceborn Gauntlet']);
  });

  it('keeps the list as given for an empty query', () => {
    expect(find('  ')).toEqual(names);
  });
});
