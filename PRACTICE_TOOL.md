# Practice-tool checklist (patch 16.24)

One session, five champions. For each block: set the level with the practice-tool level-up button, put the ranks in, buy the items (free gold), then hover the abilities and note the numbers. Tooltips round, so a difference under 1 is fine.

Every expected number is a test case in `src/data/build.test.ts`. If the game shows something else, write the game's number down; I'll fix the formula and the test.

## Garen

**A. Level 6, ranks Q3 W1 E1 R1, no items**

| Read | Expected |
|---|---|
| AD (stats panel) | 87 |
| Q damage | 220 |
| E damage per spin | 39 |
| E "… times" | 7 |
| W shield | 65 |
| R true damage | 125 + 25% missing health |

**B. Level 18, ranks Q5 W5 E5 R3, buy B. F. Sword + Ruby Crystal**

| Read | Expected |
|---|---|
| AD / bonus HP | 186 / +150 |
| Q damage | 428 |
| E damage per spin | 112 |
| E "… times" | 9 |
| W shield | 172 |
| R true damage | 275 + 35% missing health |

**C. Same as B, plus 4 Daggers**

| Read | Expected |
|---|---|
| E "… times" | 11 (spin rule is unconfirmed: 7 + 1 per 25% bonus attack speed) |

## Lux

**A. Level 6, ranks Q3 W1 E1 R1, no items:** passive 70, Q 160, E 65, R 300.

**B. Level 18, ranks Q5 W5 E5 R3, 2× Needlessly Large Rod (130 AP):** passive 236, Q 338, E 369, R 656.

## Jinx

**A. Level 6, ranks Q3 W1 E1 R1, no items:** AD 71, Q rocket damage 78, W 109, E 90, R "20 to 200".

**B. Level 18, ranks Q5 W5 E5 R3, B. F. Sword + Pickaxe:** AD 175, Q rocket damage 193, W 455, E 290, R "58 to 578" + 35% missing health.

## Stat-code pins

| Champion | Setup | Read | Expected |
|---|---|---|---|
| Malphite | Level 1, E rank 1, Cloth Armor | armor / E damage | 55 / 82 |
| Galio | Level 1, Null-Magic Mantle | MR / passive damage | 52 / 86 |

## Optional behaviour checks (target dummy)

These can't be read from tooltips. Note the dummy's max HP and armor first.

1. **Jinx R missing-health part.** Fire R point-blank at a damaged dummy. Is the missing-health damage the full 25%, or is it also cut to 10% like the base damage? The model assumes the full 25%.
2. **Garen E armor shred.** Do 6 spins on the dummy lower its armor by the tooltip's %?
3. **Lethality at low level.** Garen level 1 with Youmuu's: does an auto on a dummy with known armor deal `AD * 100 / (100 + armor - 18)`? If it deals less, lethality still scales with level.
4. **Crit damage.** Jinx with Infinity Edge, autos on a dummy: a crit should deal 205% of a normal hit (175% + 30%).
5. **Black Cleaver as Jinx.** Do a ranged champion's hits apply full stacks (6% each, up to 30%)?
