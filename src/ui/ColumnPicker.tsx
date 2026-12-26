// The column picker (approved canvas: "Side panel, choosing the columns during
// setup" and "General conversation, choosing the columns"). It shows what the
// loop stored on the 'columns' step; every button is a message to the service
// worker, which writes the decision onto the step and resumes the run.
//
//   setup    an automation's setup run: names can be edited, plus "Spot
//            repeats by" and the per-run cap; Confirm sits in the panel footer
//   general  a conversation: tick the columns, Confirm inside the box
import { useState } from 'react';
import { send } from '../shared/messages';
import { initialColumns, keyOptions, pickKey } from '../collect/recipe';
import { DEFAULT_COLLECT_LIMITS } from '../collect/dedupe';
import { dateLabel } from '../collect/export';
import { restrictedSite } from '../collect/restricted';
import type { Candidate, CandidateField, PickerState, Step } from '../shared/types';
import { clockTime } from './shared';
import { t, tm, tn, type Key } from '../i18n/core';

// The picker the run is waiting on: the newest 'columns' step, unless it has
// been handled.
export function pendingPicker(steps: readonly Step[]): Step | undefined {
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]!;
    if (s.kind === 'columns') return s.picker && !s.picker.handled ? s : undefined;
  }
  return undefined;
}

interface Col {
  field: string;
  name: string;
  keep: boolean;
}

export interface PickerModel {
  step: Step;
  picker: PickerState;
  cand: Candidate;
  cols: Col[];
  setCol: (i: number, patch: Partial<Col>) => void;
  keys: CandidateField[];
  key: string | null;
  setKey: (k: string) => void;
  maxNew: number;
  setMaxNew: (n: number) => void;
  kept: number;
  busy: boolean; // a decision is on its way; the loop hasn't answered yet
  error: string | null;
  confirm: () => void;
  next: () => void;
  hint: (text: string) => void;
  cancel: () => void;
}

// Key the caller by step id: a new picker step starts from its own labels.
export function usePicker(runId: string, step: Step, maxNewDefault = DEFAULT_COLLECT_LIMITS.maxNew): PickerModel {
  const picker = step.picker!;
  const cand = picker.candidates[picker.index]!;
  const [cols, setCols] = useState<Col[]>(() => initialColumns(cand, picker.labels));
  const [key, setKey] = useState<string | null>(() => pickKey(cand, picker.labels?.key));
  const [maxNew, setMaxNew] = useState(maxNewDefault);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = (msg: Parameters<typeof send>[0]) => {
    setError(null);
    setSending(true);
    void send(msg)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setSending(false));
  };

  const kept = cols.filter((c) => c.keep).length;
  return {
    step, picker, cand, cols, keys: keyOptions(cand), key, maxNew, kept, error,
    busy: sending || picker.decision != null,
    setCol: (i, patch) => setCols((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c))),
    setKey,
    setMaxNew,
    confirm: () => {
      if (kept === 0) return setError(t('ui.picker.keepOne'));
      run({
        type: 'collect:confirm', runId,
        columns: cols.filter((c) => c.keep).map((c) => ({ field: c.field, name: c.name.trim() || c.name })),
        key, maxNew,
      });
    },
    next: () => run({ type: 'collect:relabel', runId, next: true }),
    hint: (text) => run({ type: 'collect:relabel', runId, hint: text }),
    cancel: () => run({ type: 'collect:cancel', runId }),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

function sampleOf(f: CandidateField, count: number): { text: string; mono?: boolean; picture?: boolean } {
  const first = (f.samples[0] ?? '').trim();
  switch (f.kind) {
    case 'image': return { text: t('ui.picker.preview'), picture: true };
    case 'video': {
      const on = Math.round(f.fill * count);
      return { text: on < count ? t('ui.picker.stillOn', { on, count }) : t('ui.picker.still') };
    }
    case 'link': return { text: first.replace(/^https?:\/\/(www\.)?/, ''), mono: true };
    case 'number': return { text: first, mono: true };
    case 'date': return { text: dateLabel(first) };
    default: return { text: first };
  }
}

const KINDS: Record<CandidateField['kind'], Key> = {
  text: 'ui.kind.text',
  link: 'ui.kind.link',
  image: 'ui.kind.image',
  video: 'ui.kind.video',
  date: 'ui.kind.date',
  number: 'ui.kind.number',
};

// The terms reminder, in the reader's language. The loop stored it in
// English from the same page address; an address this version doesn't
// recognise keeps the stored text.
function reminderText(picker: PickerState): string | undefined {
  if (!picker.reminder) return undefined;
  const site = restrictedSite(picker.pageUrl);
  return site ? t('ui.picker.reminder', { site }) : picker.reminder;
}

const ellipsis: React.CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

function PictureIcon() {
  return (
    <span aria-hidden style={{
      width: 44, height: 28, borderRadius: 2, background: 'var(--rule)', flex: 'none',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-60)',
    }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="1" />
        <path d="M3 16l5-5 4 4 3-3 6 6" />
      </svg>
    </span>
  );
}

export function PickerBox({ model: m, variant }: { model: PickerModel; variant: 'setup' | 'general' }) {
  const [hinting, setHinting] = useState(false);
  const [hintText, setHintText] = useState('');
  const fieldOf = (id: string) => m.cand.fields.find((f) => f.id === id)!;
  const headId = `pick-${m.step.id}`;
  const setup = variant === 'setup';
  const reminder = reminderText(m.picker);
  const note = tm(m.picker.noteMsg, m.picker.note ?? '');

  return (
    <div
      role="group"
      aria-labelledby={headId}
      style={{
        border: '1px solid var(--ink)', outline: '2px solid var(--ink)', outlineOffset: 2,
        borderRadius: 'var(--r-ctrl)', padding: 12, margin: '4px 3px 12px',
        display: 'flex', flexDirection: 'column', gap: 10,
      }}
    >
      <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-meta)' }}>
        <span>{m.step.n > 0 ? `${pad(m.step.n)}  ` : ''}{t('ui.picker.needsChoice')}</span>
        <span>{clockTime(m.step.ts)}</span>
      </div>
      <div id={headId}>
        {tn('ui.picker.found', m.cand.count)}
        {setup ? ` ${t('ui.picker.outlined')}` : ''}
      </div>
      {note && <div className="meta" style={{ color: 'var(--ink-60)' }}>{note}</div>}

      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', borderBottom: '1px solid var(--rule)' }}>
        {m.cols.map((c, i) => {
          const f = fieldOf(c.field);
          const sample = sampleOf(f, m.cand.count);
          return (
            <li key={c.field} style={{ display: 'flex', gap: 10, padding: setup ? '8px 0' : '6px 0', borderTop: '1px solid var(--rule)', alignItems: setup ? 'flex-start' : 'center' }}>
              <input
                type="checkbox"
                checked={c.keep}
                disabled={m.busy}
                aria-label={t('ui.picker.save', { name: c.name })}
                onChange={(e) => m.setCol(i, { keep: e.target.checked })}
                style={{ accentColor: 'var(--ink)', width: 14, height: 14, margin: setup ? '3px 0 0' : 0, flex: 'none' }}
              />
              {setup ? (
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <input
                      value={c.name}
                      disabled={m.busy}
                      aria-label={t('ui.picker.columnName')}
                      maxLength={40}
                      onChange={(e) => m.setCol(i, { name: e.target.value })}
                      style={{
                        background: 'transparent', border: 0, borderBottom: '1px dashed var(--ink-35)', color: 'var(--ink)',
                        font: 'inherit', fontWeight: 500, padding: '0 0 1px', width: 150, minWidth: 0,
                      }}
                    />
                    <span className="mono meta" style={{ color: 'var(--ink-60)' }}>{t(KINDS[f.kind])}</span>
                  </div>
                  {sample.picture ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                      <PictureIcon />
                      <span style={{ fontSize: 12, color: 'var(--ink-60)' }}>{sample.text}</span>
                    </div>
                  ) : (
                    <div className={sample.mono ? 'mono' : undefined} style={{ fontSize: sample.mono ? 11 : 12, color: 'var(--ink-60)', marginTop: 2, ...ellipsis }}>
                      {sample.text}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <span style={{ fontWeight: 500, width: 84, flex: 'none', ...ellipsis }}>{c.name}</span>
                  <span className={sample.mono ? 'mono' : undefined} style={{ fontSize: sample.mono ? 11 : 12, color: 'var(--ink-60)', minWidth: 0, ...ellipsis }}>
                    {sample.text}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>

      {hinting ? (
        <form
          style={{ display: 'flex', gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            const text = hintText.trim();
            if (!text) return;
            m.hint(text);
            setHinting(false);
            setHintText('');
          }}
        >
          <label htmlFor={`hint-${m.step.id}`} className="sr-only">{t('ui.picker.hintLabel')}</label>
          <input
            id={`hint-${m.step.id}`}
            className="input"
            autoFocus
            maxLength={200}
            placeholder={t('ui.picker.hintPlaceholder')}
            value={hintText}
            onChange={(e) => setHintText(e.target.value)}
            style={{ flex: 1, minWidth: 0, height: 28 }}
          />
          <button type="submit" className="btn btn--outline" style={{ height: 28, padding: '0 10px' }} disabled={m.busy}>{t('ui.picker.lookForIt')}</button>
          <button type="button" className="btn btn--ghost" style={{ height: 28, padding: '0 6px' }} onClick={() => setHinting(false)}>{t('ui.picker.cancel')}</button>
        </form>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn--outline" style={{ height: 28, padding: '0 10px' }} disabled={m.busy} onClick={() => setHinting(true)}>{t('ui.picker.addColumn')}</button>
          <button
            disabled={m.busy}
            onClick={m.next}
            style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink-60)', font: 'inherit', fontSize: 12, textDecoration: 'underline', cursor: 'pointer' }}
          >{t('ui.picker.nextMatch')}</button>
        </div>
      )}

      {setup && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 10, borderTop: '1px solid var(--rule)' }}>
            <label htmlFor={`key-${m.step.id}`} style={{ color: 'var(--ink-60)' }}>{t('ui.picker.spotRepeats')}</label>
            {m.keys.length > 0 ? (
              <select
                id={`key-${m.step.id}`}
                className="input"
                style={{ height: 28, fontSize: 12, padding: '0 6px' }}
                disabled={m.busy}
                value={m.key ?? ''}
                onChange={(e) => m.setKey(e.target.value)}
              >
                {m.keys.map((f) => <option key={f.id} value={f.id}>{m.cols.find((c) => c.field === f.id)?.name ?? f.id}</option>)}
              </select>
            ) : (
              <span id={`key-${m.step.id}`}>{t('ui.picker.allValues')}</span>
            )}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <label htmlFor={`cap-${m.step.id}`} style={{ color: 'var(--ink-60)' }}>{t('ui.picker.maxNew')}</label>
            <span className="stepper">
              <input
                id={`cap-${m.step.id}`}
                className="mono"
                type="number"
                min={1}
                max={500}
                disabled={m.busy}
                value={m.maxNew}
                onChange={(e) => m.setMaxNew(Number(e.target.value))}
              />
            </span>
          </div>
        </>
      )}

      {reminder && (
        <p style={{ margin: 0, padding: '10px 12px', background: 'var(--wash)', borderLeft: '2px solid var(--ink)', fontSize: 12, lineHeight: 1.6 }}>
          {reminder}
        </p>
      )}
      {m.error && <div className="alert">{m.error}</div>}
      {m.busy && <div className="meta" style={{ color: 'var(--ink-60)' }}>{t('ui.picker.working')}</div>}
      {!setup && (
        <button className="btn btn--solid btn--block" disabled={m.busy || m.kept === 0} onClick={m.confirm}>
          {tn('ui.picker.confirm', m.kept)}
        </button>
      )}
    </div>
  );
}
