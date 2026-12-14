// Fuzzy search for champion and item names: the query's letters in order, ranked by word starts and runs.

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const isWordStart = (s: string, i: number) => i === 0 || !/[a-z0-9]/i.test(s[i - 1]);

/** Higher is better; null when the letters don't all appear in order. Greedy left-to-right match. */
export function fuzzyScore(query: string, name: string): number | null {
  const q = norm(query);
  if (!q) return 0;
  const n = name.toLowerCase();
  let score = norm(name).startsWith(q) ? 10 : 0;
  let qi = 0;
  let prev = -2;
  for (let i = 0; i < n.length && qi < q.length; i++) {
    if (n[i] !== q[qi]) continue;
    score += 1 + (isWordStart(n, i) ? 3 : 0) + (prev === i - 1 ? 2 : 0);
    prev = i;
    qi++;
  }
  return qi === q.length ? score : null;
}

/** Matches best first; ties go to the shorter name, then alphabetical. An empty query keeps the order given. */
export function fuzzyFilter<T>(list: T[], query: string, name: (t: T) => string): T[] {
  if (!norm(query)) return list;
  return list
    .map((t) => ({ t, s: fuzzyScore(query, name(t)) }))
    .filter((m): m is { t: T; s: number } => m.s !== null)
    .sort((a, b) => b.s - a.s || name(a.t).length - name(b.t).length || name(a.t).localeCompare(name(b.t)))
    .map((m) => m.t);
}
