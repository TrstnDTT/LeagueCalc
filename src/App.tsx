import { useEffect, useState } from 'react';
import { loadChampion, loadItems, loadManifest } from './data/load.ts';
import { runCombo, type ComboResult } from './engine/combo.ts';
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
  const [championId, setChampionId] = useState<string>();
  const [champion, setChampion] = useState<Champion>();
  const [loadError, setLoadError] = useState<string>();
  const [form, setForm] = useState<FormState>(initialForm);

  useEffect(() => {
    loadManifest()
      .then(async (m) => {
        setItems(await loadItems(m));
        setManifest(m);
        setChampionId(m.champions[0]?.id);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, []);

  useEffect(() => {
    if (!manifest || !championId) return;
    let live = true;
    loadChampion(manifest, championId)
      .then((c) => live && setChampion(c))
      .catch((e: Error) => setLoadError(e.message));
    return () => { live = false; };
  }, [manifest, championId]);

  if (loadError) return <main className="page"><p className="error" role="alert">{loadError}</p></main>;
  // Only before the first champion: later switches keep the form mounted (and focused) while the next one loads.
  if (!manifest || !champion || !championId) return <main className="page"><p className="muted">Loading game data…</p></main>;

  const set: SetForm = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setTarget = (patch: Partial<FormState['target']>) => setForm((f) => ({ ...f, target: { ...f.target, ...patch } }));

  const currentHp = form.target.currentHp ?? form.target.maxHp;
  let result: ComboResult | undefined;
  let error: string | undefined;
  try {
    result = runCombo(toComboInput(form, champion, items));
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  return (
    <main className="page">
      <header className="masthead">
        <h1>LeagueCalc</h1>
        <p className="patch">Patch {manifest.patch}</p>
        {!VERIFIED_PATCHES.includes(manifest.patch) && <p className="patch-note"><Unverified /> Numbers not yet checked in game</p>}
      </header>

      <div className="layout">
        <section className="inputs" aria-label="Inputs">
          <AttackerPanel manifest={manifest} championId={championId} onChampion={setChampionId} champion={champion} form={form} set={set} />
          <ItemsPanel items={items} itemIds={form.itemIds} set={set} />
          <TargetPanel target={form.target} setTarget={setTarget} />
        </section>

        <section className="output" aria-label="Result">
          <ComboStrip champion={champion} steps={form.steps} onChange={(steps) => set({ steps })} />
          {/* The page's only live region, always mounted so screen readers announce the total again after an error clears. */}
          <p className="sr-only" aria-live="polite">{error ?? (result && `${fmt(result.total)} damage, ${killStatus(result.total, currentHp).status}`)}</p>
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
