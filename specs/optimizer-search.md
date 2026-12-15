# Spec: optimizer search (`topBuilds`)

Phase 3 step 2 (ROADMAP). Design and user decisions: NOTES "Key decisions" → "Phase 3 optimizer".

## What changes

New pure function in `src/optimizer/search.ts`:

```ts
export interface TopBuild { itemIds: string[]; total: number; cost: number }
export interface SearchOptions { count?: number; beam?: number; size?: number } // defaults 3, 100, 6
export function topBuilds(input: ComboInput, items: Item[], locked: string[], options?: SearchOptions): TopBuild[]
```

It returns the `count` item builds that deal the most combo damage (`runCombo(...).total`) with `input`'s champion, level, ranks, target, steps and dotWindow. `input.items` is ignored: each build's items replace it.

## Expected behavior

- **Slots:** a build has `size` items: the locked items, then picked items filling every free slot.
- **`itemIds` order:** locked items first, in the order given, then the picked items in the order the search added them (the best single addition first).
- **`total`:** exactly `runCombo({ ...input, items: <the build's items> }).total`. **`cost`:** the sum of the items' `cost`.
- **Candidates:** only items with `completed: true` and at least one stat (`stats` not empty). Each item at most once per build.
- **Group limits:** for every group in an item's `groups` (`{ group: max }`), a build holds at most `max` items that list that group. Every group must hold, not just one (an item can be in a max-1 and a max-3 group: 1 wins). Items without `groups` have no limit. Locked items count towards the limits: a locked item in group G (max 1) means no other G item gets added.
- **Ranking:** more damage first; equal damage → cheaper first; still equal → a fixed order (same input, same output).
- **Distinct:** no two returned builds hold the same set of items.
- **Pool filter:** an item whose addition alone to the locked items adds 0 damage is left out, unless it has an entry in `ITEM_HANDLERS` (`src/engine/handlers/items.ts`). Example: an AP-only item for a combo of one auto.
- **Pool runs out:** if fewer candidates than free slots remain, builds are shorter than `size` (as many items as could be added). If only k distinct builds exist, k builds are returned.
- **Search:** beam search, slot by slot, keeping the best `beam` partial builds. It is allowed to miss the true best only when the pruning cuts it; on pools of about 12 real items it must find the same best total as checking every legal build.

## Examples (Garen, level 1, ranks all 0, target armor 0, steps `['auto']`)

One auto = total AD × 1 (no crit, no mitigation) = Garen's base AD + the items' AD. Let `base` be `Garen.ad.base`. Items (all completed):
A 10 AD 100 gold; B 30 AD 300 gold; C 30 AD 200 gold; E 40 AD 500 gold, group G max 1; F 35 AD 400 gold, group G max 1; D 50 AP 50 gold; U 99 AD 10 gold but `completed: false`.

- `size: 2`, nothing locked → `[E, C]` (base + 70, 700), `[E, B]` (base + 70, 800), `[F, C]` (base + 65, 600). E+F (75 AD) is not allowed: both in G. D adds nothing; U is not finished.
- `size: 2`, locked `[A]` → `[A, E]` (base + 50, 600), `[A, F]` (base + 45, 500), `[A, C]` (base + 40, 300).
- `size: 2`, locked `[E]` → `[E, C]`, `[E, B]`, `[E, A]` (F is out: G full).
- `size: 3`, pool only A and C → one build `[C, A]` (base + 40, 300).

## Edge cases

- Every slot locked (`locked.length >= size`) → `[]`.
- A locked id not in `items` → throws `Error` with message `locked item <id> not found`.
- The same id locked twice → throws (`locked item <id> is locked twice`); locked items that together break a group limit → throws (`locked item <id> breaks a shop limit (<groups>)`). (Added after review, 2026-12-15.)
- Totals within 1e-9 (relative) count as equal for ranking, since item stats are float32 values; the cheaper build then wins. (Added after review.)
- Errors from `runCombo` (invalid ranks, rank-0 ability in the combo) are thrown, not swallowed.
- `count` larger than the number of distinct builds → returns only those that exist.

## Must NOT happen

- An item twice in one build.
- A build over any group limit, including limits a locked item already fills.
- An unfinished item or a stat-less item in a build.
- The same item set returned twice (in any order).
- `input.items` leaking into a build or its total.
- A locked item missing from a build, or not at the front.
