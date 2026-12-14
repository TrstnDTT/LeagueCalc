import { useEffect, useState } from 'react';
import { loadChampion, loadItems, loadManifest } from './data/load.ts';
import { runCombo, validateRanks, type ComboResult } from './engine/combo.ts';
import type { Champion, Item, Manifest } from './engine/types.ts';
import { AttackerPanel } from './ui/AttackerPanel.tsx';
import { ComboStrip } from './ui/ComboStrip.tsx';
import { Unverified } from './ui/controls.tsx';
import { initialForm, toComboInput, type FormState, type SetForm } from './ui/form.ts';
import { ItemsPanel } from './ui/ItemsPanel.tsx';
import { Result } from './ui/Result.tsx';
import { fmt, killStatus, VERIFIED_PATCHES } from './ui/result.ts';
import { TargetPanel } from './ui/TargetPanel.tsx';

export default function App() {
  const [manifest, setManifest] = useState<Manifest>();
  const [items, setItems] = useState<Item[]>([]);
  // A new object per pick, so picking a champion that failed to load retries it.
  const [pick, setPick] = useState<{ id: string }>();
  const [champion, setChampion] = useState<Champion>();
  const [loadError, setLoadError] = useState<string>();
  const [form, setForm] = useState<FormState>(initialForm);
  // The live region reads a load error once, when it appears; later form edits read only the new total.
  const [errorFresh, setErrorFresh] = useState(false);

  useEffect(() => {
    loadManifest()
      .then(async (m) => {
        setItems(await loadItems(m));
        setManifest(m);
        const first = m.champions[0];
        if (first) setPick({ id: first.id });
      })
      .catch((e: Error) => setLoadError(e.message));
  }, []);

  useEffect(() => {
    if (!manifest || !pick) return;
    let live = true;
    loadChampion(manifest, pick.id)
      .then((c) => { if (live) { setChampion(c); setLoadError(undefined); } })
      .catch((e: Error) => { if (live) { setErrorFresh(true); setLoadError(e.message); } });
    return () => { live = false; };
  }, [manifest, pick]);

  // Without a champion there is nothing to show; after that a failed switch shows inline and keeps the last champion.
  if (loadError && !champion) return <main className="page"><p className="error" role="alert">{loadError}</p></main>;
  // Only before the first champion: later switches keep the form mounted (and focused) while the next one loads.
  if (!manifest || !champion) return <main className="page"><p className="muted">Loading game data…</p></main>;

  const edit = (next: (f: FormState) => FormState) => { setErrorFresh(false); setForm(next); };
  const set: SetForm = (patch) => edit((f) => ({ ...f, ...patch }));
  const setTarget = (patch: Partial<FormState['target']>) => edit((f) => ({ ...f, target: { ...f.target, ...patch } }));

  const currentHp = form.target.currentHp ?? form.target.maxHp;
  let result: ComboResult | undefined;
  let formError: string | undefined;
  try {
    const input = toComboInput(form, champion, items);
    // Empty combo: no result (the strip says to add a step), but impossible ranks still get their message.
    if (input.steps.length) result = runCombo(input);
    else validateRanks(input.champion, input.level, input.ranks);
  } catch (e) {
    formError = e instanceof Error ? e.message : String(e);
  }
  const error = [loadError, formError].filter(Boolean).join(' ');
  const totalText = result && `${fmt(result.total)} damage, ${killStatus(result.total, currentHp).status}`;
  // While a pick loads, the dropdown shows it and a note says so; on failure the dropdown goes back to the loaded champion.
  const loading = pick && pick.id !== champion.id && !loadError ? manifest.champions.find((c) => c.id === pick.id)?.name : undefined;

  return (
    <main className="page">
      <header className="masthead">
        <h1>LeagueCalc</h1>
        <p className="patch">Patch {manifest.patch}</p>
        {!VERIFIED_PATCHES.includes(manifest.patch) && <p className="patch-note"><Unverified /> Numbers not yet checked in game</p>}
      </header>

      <div className="layout">
        <section className="inputs" aria-label="Inputs">
          <AttackerPanel manifest={manifest} championId={loading && pick ? pick.id : champion.id} onChampion={(id) => { setLoadError(undefined); setPick(id === champion.id ? undefined : { id }); }} loading={loading} champion={champion} form={form} set={set} />
          <ItemsPanel items={items} itemIds={form.itemIds} set={set} />
          <TargetPanel target={form.target} setTarget={setTarget} />
        </section>

        <section className="output" aria-label="Result">
          <ComboStrip champion={champion} steps={form.steps} onChange={(steps) => set({ steps })} />
          {/* The page's only live region, always mounted so screen readers announce the total again after an error clears. */}
          <p className="sr-only" aria-live="polite">
            {loading ? `Loading ${loading}…` : loadError && errorFresh ? loadError : formError ?? totalText}
          </p>
          {error && <p className="error">{error}</p>}
          {result && (
            <Result result={result} champion={champion} items={items} steps={form.steps}
              maxHp={form.target.maxHp} currentHp={currentHp} />
          )}
        </section>
      </div>
    </main>
  );
}
