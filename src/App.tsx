import { useEffect, useRef, useState } from 'react';
import { loadChampion, loadItems, loadManifest } from './data/load.ts';
import { runCombo, validateRanks, type ComboInput, type ComboResult } from './engine/combo.ts';
import type { Champion, Item, Manifest } from './engine/types.ts';
import { AttackerPanel } from './ui/AttackerPanel.tsx';
import { Builds, MAX_COMPARED, type BuildRow } from './ui/Builds.tsx';
import { Unverified } from './ui/controls.tsx';
import { initialForm, toComboInput, type FormState, type SetForm, type TargetForm } from './ui/form.ts';
import { Assumptions, Breakdown, Summary } from './ui/Result.tsx';
import { fmt, killStatus, mockTopBuilds, pctOf, championUnverified } from './ui/result.ts';
import { TargetPanel } from './ui/TargetPanel.tsx';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function App() {
  const [manifest, setManifest] = useState<Manifest>();
  const [items, setItems] = useState<Item[]>([]);
  const [bootError, setBootError] = useState<string>();
  const [boot, setBoot] = useState(0);
  const [form, setForm] = useState<FormState>();
  // Champions load once each; a failed one stays failed until Retry clears it.
  const [champs, setChamps] = useState<Record<string, Champion>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});
  const inFlight = useRef(new Set<string>());
  const [pinned, setPinned] = useState<BuildRow[]>([]);
  const pinSeq = useRef(0);
  const [compared, setCompared] = useState<string[]>([]);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    loadManifest()
      .then(async (m) => {
        setItems(await loadItems(m));
        setManifest(m);
        setForm((f) => f ?? initialForm(m.champions.map((c) => c.id)));
      })
      .catch((e) => setBootError(errorText(e)));
  }, [boot]);

  const wanted = form ? [form.championId, form.target.championId].filter((id): id is string => !!id) : [];
  const wantedKey = wanted.join(',');
  useEffect(() => {
    if (!manifest) return;
    for (const id of wantedKey.split(',').filter(Boolean)) {
      if (champs[id] || failed[id] || inFlight.current.has(id)) continue;
      inFlight.current.add(id);
      loadChampion(manifest, id)
        .then((c) => setChamps((m) => ({ ...m, [id]: c })))
        .catch((e) => setFailed((m) => ({ ...m, [id]: errorText(e) })))
        .finally(() => inFlight.current.delete(id));
    }
  }, [manifest, wantedKey, champs, failed]);

  if (bootError) {
    return (
      <Shell>
        <div className="state state-error" role="alert">
          <h2>Game data did not load</h2>
          <p>{bootError}</p>
          <button type="button" onClick={() => { setBootError(undefined); setBoot((n) => n + 1); }}>Try again</button>
        </div>
      </Shell>
    );
  }
  if (!manifest || !form) {
    return <Shell><div className="state" role="status"><EmptyBar />Loading game data…</div></Shell>;
  }

  const set: SetForm = (patch) => setForm((f) => f && { ...f, ...patch });
  const setTarget = (patch: Partial<TargetForm>) => setForm((f) => f && { ...f, target: { ...f.target, ...patch } });
  const nameOf = (id: string) => manifest.champions.find((c) => c.id === id)?.name ?? id;

  const champion = champs[form.championId];
  const targetChampion = form.target.championId ? champs[form.target.championId] : undefined;
  const pending = wanted.filter((id) => !champs[id] && !failed[id]);
  const broken = wanted.filter((id) => failed[id]);

  let input: ComboInput | undefined;
  let result: ComboResult | undefined;
  let formError: string | undefined;
  if (champion && !pending.length && !broken.length) {
    try {
      input = toComboInput(form, champion, items, targetChampion);
      // Empty combo: no result (the strip says to add a step), but impossible ranks still get their message.
      if (input.steps.length) result = runCombo(input);
      else validateRanks(input.champion, input.level, input.ranks);
    } catch (e) {
      formError = errorText(e);
    }
  }

  const runFor = (b: BuildRow): BuildRow => {
    try {
      return { ...b, result: runCombo({ ...input!, items: b.itemIds.map((id) => items.find((i) => i.id === id)!).filter(Boolean) }) };
    } catch (e) {
      return { ...b, error: errorText(e) };
    }
  };
  const yours: BuildRow = { key: 'yours', label: 'Yours', itemIds: form.itemIds, result };
  const others = result
    ? [
        ...pinned,
        ...mockTopBuilds(items, form.locked, result.byType.magic > result.byType.physical ? 'ap' : 'ad')
          .map((itemIds, n) => ({ key: `top-${n + 1}`, label: `Top ${n + 1}`, itemIds, mock: true })),
      ].map(runFor)
    : [];
  const comparedRows = others.filter((b) => compared.includes(b.key));

  const maxHp = input?.target.maxHp ?? 0;
  const currentHp = input?.target.currentHp ?? maxHp;
  const targetName = form.target.championId ? `${nameOf(form.target.championId)}, level ${form.target.level}` : 'Custom target';
  const status = result && killStatus(result.total, currentHp).status;

  const live = pending.length
    ? `Loading ${pending.map(nameOf).join(' and ')}…`
    : broken.length ? `Could not load ${broken.map(nameOf).join(' and ')}.`
    : formError ?? (result ? `${pctOf(result.total, maxHp)} of max HP, ${fmt(result.total)} damage, ${status}` : '');

  const toggleCompare = (key: string) =>
    setCompared((c) => (c.includes(key) ? c.filter((k) => k !== key) : c.length < MAX_COMPARED ? [...c, key] : c));
  const pin = () => {
    const key = `pin-${++pinSeq.current}`;
    setPinned((p) => [...p, { key, label: `Pinned ${pinSeq.current}`, itemIds: [...form.itemIds], pinned: true }]);
    setCompared((c) => (c.length < MAX_COMPARED ? [...c, key] : c));
  };

  return (
    <Shell patch={manifest.patch} unverified={!champion || championUnverified(champion)}>
      <div className="layout">
        <div className="inputs">
          <AttackerPanel manifest={manifest} items={items} champion={champion} form={form} set={set} />
          <TargetPanel manifest={manifest} items={items} target={form.target} setTarget={setTarget} resolved={input?.target} />
        </div>

        <div className="results" aria-busy={pending.length > 0}>
          {/* The page's only live region, always mounted so screen readers hear the new total after each change. */}
          <p className="sr-only" aria-live="polite">{live}</p>

          {broken.length > 0 ? (
            <div className="state state-error">
              {broken.map((id) => (
                <p key={id}>
                  <b>{nameOf(id)} did not load.</b> {failed[id]}{' '}
                  <button type="button" onClick={() => setFailed((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)))}>Retry {nameOf(id)}</button>
                </p>
              ))}
            </div>
          ) : pending.length > 0 ? (
            <div className="state"><EmptyBar />Loading {pending.map(nameOf).join(' and ')}…</div>
          ) : formError ? (
            <div className="state state-error"><p>{formError}</p></div>
          ) : !result ? (
            <div className="state"><EmptyBar />The combo is empty. Add Q, W, E, R or an auto attack under You to see the damage.</div>
          ) : (
            <>
              <Summary result={result} maxHp={maxHp} currentHp={currentHp} targetName={targetName}
                compared={comparedRows} active={active} onActive={setActive} />
              <Builds patch={manifest.patch} items={items} yours={yours} rows={others} maxHp={maxHp} compared={compared}
                onCompare={toggleCompare} onPin={pin}
                onUse={(ids) => set({ itemIds: ids, locked: form.locked.filter((id) => ids.includes(id)) })}
                onUnpin={(key) => { setPinned((p) => p.filter((b) => b.key !== key)); setCompared((c) => c.filter((k) => k !== key)); }} />
              <Breakdown result={result} champion={champion!} items={items} maxHp={maxHp}
                compared={comparedRows} active={active} onActive={setActive} />
              <Assumptions result={result} champion={champion!} />

              <a className="sticky-result" href="#breakdown">
                <strong>{pctOf(result.total, maxHp)}</strong>
                <span className="sticky-bar" aria-hidden="true"><span style={{ width: `${Math.min(result.total / maxHp, 1) * 100}%` }} /></span>
                <span>{status}</span>
              </a>
            </>
          )}
        </div>
      </div>
    </Shell>
  );
}

/** Header with the patch label, the page, and Riot's required fan-project notice. */
function Shell({ patch, unverified, children }: { patch?: string; unverified?: boolean; children: React.ReactNode }) {
  return (
    <>
      <header className="masthead">
        <h1>LeagueCalc</h1>
        {patch && <p className="patch">Patch {patch}</p>}
        {patch && unverified && <p className="patch-note"><Unverified /> Numbers not yet checked in game</p>}
      </header>
      <main className="page">{children}</main>
      <footer className="footer">
        <p>
          LeagueCalc isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or anyone officially involved in
          producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
        </p>
        <p>Game data from CommunityDragon and Data Dragon.</p>
      </footer>
    </>
  );
}

/** An empty, notched health bar for loading and empty states. */
const EmptyBar = () => <div className="hpbar hpbar-empty" aria-hidden="true"><div className="hp-ticks" /></div>;
