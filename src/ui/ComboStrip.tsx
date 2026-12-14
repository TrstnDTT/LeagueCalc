import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { ComboStep } from '../engine/combo.ts';
import type { Champion } from '../engine/types.ts';
import { moveStep } from './form.ts';
import { stepKey } from './result.ts';
import { StepChoices } from './StepChoices.tsx';

const KINDS = ['auto', 'Q', 'W', 'E', 'R'] as const;
const letter = (k: string) => (k === 'auto' ? 'A' : k);

export function ComboStrip({ champion, steps, onChange }: { champion?: Champion; steps: ComboStep[]; onChange: (s: ComboStep[]) => void }) {
  const keys = useRef<(HTMLButtonElement | null)[]>([]);
  const firstAdd = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<number | null>(null);
  // The cast step whose hit choices are open.
  const [open, setOpen] = useState<number | null>(null);
  const choicesId = useId();
  const name = (k: string) => (k === 'auto' ? 'Auto attack' : `${k} ${champion?.abilities[k as 'Q'].name ?? ''}`.trim());

  // Keep focus on the step the keyboard just moved, or on its neighbour after a removal (the first Add key once none is left).
  useEffect(() => {
    if (focusAfter.current === null) return;
    (keys.current[Math.min(focusAfter.current, steps.length - 1)] ?? firstAdd.current)?.focus();
    focusAfter.current = null;
  });

  const move = (i: number, delta: number) => {
    const next = moveStep(steps, i, delta);
    if (next === steps) return;
    focusAfter.current = i + delta;
    if (open === i || open === i + delta) setOpen(open === i ? i + delta : i);
    onChange(next);
  };
  const remove = (i: number) => {
    focusAfter.current = i;
    if (open !== null && open >= i) setOpen(open === i ? null : open - 1);
    onChange(steps.filter((_, j) => j !== i));
  };
  const onKey = (i: number) => (e: KeyboardEvent) => {
    if (e.altKey && e.key === 'ArrowLeft') move(i, -1);
    else if (e.altKey && e.key === 'ArrowRight') move(i, 1);
    else if (e.key === 'Delete' || e.key === 'Backspace') remove(i);
    else return;
    e.preventDefault();
  };

  return (
    <section className="combo" aria-labelledby="combo-title">
      <div className="combo-head">
        <h3 id="combo-title">Combo</h3>
        <div className="add" role="group" aria-label="Add a step">
          <span className="muted">Add</span>
          {KINDS.map((k) => (
            <button type="button" key={k} ref={k === 'auto' ? firstAdd : undefined} className="key key-small" aria-label={`Add ${name(k)}`} title={name(k)}
              onClick={() => onChange([...steps, k])}>{letter(k)}</button>
          ))}
          <button type="button" className="quiet" disabled={!steps.length} onClick={() => { focusAfter.current = 0; setOpen(null); onChange([]); }}>Clear</button>
        </div>
      </div>

      {steps.length ? (
        <ol className="strip">
          {steps.map((s, i) => {
            const k = stepKey(s);
            const cast = k !== 'auto';
            const changed = typeof s !== 'string';
            return (
              <li key={i} className="step">
                <button type="button" className={`key${open === i ? ' open' : ''}${changed ? ' changed' : ''}`} title={name(k)} ref={(el) => { keys.current[i] = el; }}
                  aria-label={`Step ${i + 1}: ${name(k)}${changed ? ', choices set' : ''}`}
                  aria-expanded={cast ? open === i : undefined} aria-controls={cast && open === i ? choicesId : undefined}
                  onClick={() => cast && setOpen(open === i ? null : i)} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Delete Backspace" onKeyDown={onKey(i)}>
                  {letter(k)}
                </button>
                {/* Out of the Tab order (keyboards use the shortcuts on the key) but labelled for touch screen readers. */}
                <span className="step-tools">
                  <button type="button" tabIndex={-1} aria-label={`Move step ${i + 1} left`} disabled={i === 0} onClick={() => move(i, -1)}>‹</button>
                  <button type="button" tabIndex={-1} aria-label={`Remove step ${i + 1}`} onClick={() => remove(i)}>✕</button>
                  <button type="button" tabIndex={-1} aria-label={`Move step ${i + 1} right`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>›</button>
                </span>
              </li>
            );
          })}
        </ol>
      ) : <p className="empty">No steps yet. Add Q, W, E, R or an auto attack.</p>}
      {champion && open !== null && steps[open] !== undefined && stepKey(steps[open]) !== 'auto' && (
        <StepChoices id={choicesId} champion={champion} step={steps[open]} index={open}
          onChange={(s) => onChange(steps.map((x, j) => (j === open ? s : x)))} />
      )}
      <p className="hint">Click a Q, W, E or R step to set how its hits land. On a step: Alt + ← → moves it, Delete or Backspace removes it.</p>
    </section>
  );
}
