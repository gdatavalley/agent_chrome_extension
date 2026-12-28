// The ledger (UI §9.2): gutter, mono indices and timestamps, tier dots,
// failures as first-class rows. One component for every surface that shows a
// run's steps — the side panel, a general conversation, and the run history.
//
//   fold     general conversations: earlier instructions collapse to their
//            outcome ("Show steps 01 to 09"), the current one keeps its tail
//   compact  run history: one line per step, no gutter
//   scroll   side panel: own scroll box that follows new steps unless the
//            user has scrolled up
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Step } from '../shared/types';
import { clockTime } from './shared';
import { columnsRow, foldSegment, segmentSteps, type Segment } from './segments';
import { t } from '../i18n/core';
import { noteText, targetText, verbText } from '../i18n/log';

export interface LedgerProps {
  steps: Step[];
  activeN?: number;
  fold?: boolean;
  compact?: boolean;
  scroll?: boolean;
  // Extra content under a Done row (the panel adds "Save as automation").
  renderAfterDone?: (done: Step, segment: Segment) => ReactNode;
}

export function tierDots(tier: number): string {
  return '·'.repeat(Math.min(Math.max(tier - 1, 1), 3));
}

const pad = (n: number) => String(n).padStart(2, '0');

// What a row says, in the reader's language. Column-picker rows are worded
// from their picker; every other row from what the code stored.
function rowText(s: Step): { verb: string; target: string; note: string } {
  if (s.kind === 'columns') {
    const c = columnsRow(s);
    return { verb: c.verb, target: c.target, note: c.note ?? '' };
  }
  return { verb: verbText(s), target: targetText(s), note: noteText(s) };
}

export function Ledger({ steps, activeN, fold, compact, scroll, renderAfterDone }: LedgerProps) {
  if (compact) return <CompactLedger steps={steps} />;
  const list = (
    <ul className="ledger" aria-live="polite">
      {fold
        ? <FoldedRows steps={steps} activeN={activeN} renderAfterDone={renderAfterDone} />
        : steps.map((s) => (
          <Row
            key={s.id}
            step={s}
            active={s.n > 0 && s.n === activeN}
            renderAfterDone={renderAfterDone ? (d) => renderAfterDone(d, { key: 'all', rows: steps }) : undefined}
          />
        ))}
    </ul>
  );
  return scroll ? <ScrollBox count={steps.length}>{list}</ScrollBox> : list;
}

function ScrollBox({ count, children }: { count: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    if (pinned.current) ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [count]);
  return (
    <div
      ref={ref}
      style={{ maxHeight: '60vh', overflowY: 'auto' }}
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
    >{children}</div>
  );
}

function FoldedRows({
  steps, activeN, renderAfterDone,
}: Pick<LedgerProps, 'steps' | 'activeN' | 'renderAfterDone'>) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const segments = segmentSteps(steps);
  return (
    <>
      {segments.map((seg, i) => {
        const { folded, visible, label } = foldSegment(seg, i < segments.length - 1);
        const expanded = open.has(seg.key);
        return (
          <Fragment key={seg.key}>
            {seg.instruction && <InstructionRow step={seg.instruction} first={i === 0} />}
            {folded.length > 0 && !expanded && (
              <li className="step">
                <div className="step__gutter" />
                <div className="step__content" style={{ paddingBottom: 12 }}>
                  <button
                    className="mono meta"
                    style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textDecoration: 'underline', color: 'var(--ink-60)' }}
                    onClick={() => setOpen(new Set(open).add(seg.key))}
                  >{label}</button>
                </div>
              </li>
            )}
            {(expanded ? seg.rows : visible).map((s) => (
              <Row
                key={s.id}
                step={s}
                active={i === segments.length - 1 && s.n > 0 && s.n === activeN}
                renderAfterDone={renderAfterDone ? (d) => renderAfterDone(d, seg) : undefined}
              />
            ))}
          </Fragment>
        );
      })}
    </>
  );
}

// The user's own words, set apart from the agent's steps: no gutter, "you"
// where a step number would be. Not a chat bubble — the ledger stays a ledger.
function InstructionRow({ step, first }: { step: Step; first: boolean }) {
  return (
    <li style={{ padding: first ? '0 0 12px' : '12px 0', borderTop: first ? undefined : '1px solid var(--rule)' }}>
      <div className="step__head"><span>{t('ui.ledger.you')}</span><span>{clockTime(step.ts).slice(0, 5)}</span></div>
      <div className="step__action" style={{ whiteSpace: 'pre-wrap' }}>{step.note}</div>
    </li>
  );
}

function Row({
  step: s, active, renderAfterDone,
}: { step: Step; active: boolean; renderAfterDone?: (done: Step) => ReactNode }) {
  if (s.kind === 'instruction') return <InstructionRow step={s} first={false} />;
  if (s.kind === 'question') return <QuestionRow step={s} />;
  const text = rowText(s);
  const isDone = s.kind === 'system' && s.verb === 'Done';
  // A conversation archived at its token limit ends like a Done row.
  const isEnd = isDone || (s.kind === 'system' && s.verb === 'Archived');
  return (
    <li className={`step${active ? ' step--active' : ''} step--new`}>
      <div className="step__gutter" />
      <div className="step__content">
        {s.n > 0 && (
          <div className="step__head">
            <span>{pad(s.n)} {s.kind === 'system' ? '' : tierDots(s.tier)}</span>
            <span>{clockTime(s.ts)}</span>
          </div>
        )}
        <div className="step__action">
          {s.kind === 'action' || s.kind === 'columns' || isEnd ? <b>{text.verb}</b> : text.verb}
          {text.target ? ` ${text.target}` : ''}
        </div>
        {s.ref && <div className="step__ref">{s.ref}</div>}
        {text.note && (
          <div className="step__note" style={{ whiteSpace: 'pre-line', ...(isEnd ? { color: 'var(--ink)', fontSize: 'var(--fs-body)' } : {}) }}>{text.note}</div>
        )}
        {isDone && renderAfterDone?.(s)}
      </div>
    </li>
  );
}

// The agent asking something: the run is paused on the user, so the row is
// inverted like a gate — the one thing on screen that wants an answer.
function QuestionRow({ step: s }: { step: Step }) {
  return (
    <li
      role="group"
      aria-label={t('ui.ledger.needsAnswerLabel')}
      style={{ background: 'var(--ink)', color: 'var(--paper)', padding: 12, marginBottom: 12, borderRadius: 'var(--r-ctrl)' }}
    >
      <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-meta)' }}>
        <span>{s.n > 0 ? `${pad(s.n)} ` : ''}{t('ui.ledger.needsAnswer')}</span>
        <span>{clockTime(s.ts)}</span>
      </div>
      <div style={{ marginTop: 6, lineHeight: 1.55 }}>{noteText(s)}</div>
      {s.options && s.options.length > 0 && (
        <div className="mono" style={{ marginTop: 8, fontSize: 'var(--fs-meta)', lineHeight: 1.8 }}>
          {s.options.map((o) => <div key={o}>{o}</div>)}
        </div>
      )}
    </li>
  );
}

// Run history: one line per step, top-ruled, the same voice as the panel.
function CompactLedger({ steps }: { steps: Step[] }) {
  if (steps.length === 0) {
    return <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>{t('ui.ledger.noSteps')}</p>;
  }
  return (
    <ol aria-label={t('ui.ledger.steps')} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {steps.map((s, i) => {
        const text = rowText(s);
        return (
        <li
          key={s.id}
          style={{
            display: 'flex', gap: 10, padding: '7px 0', borderTop: '1px solid var(--rule)',
            borderBottom: i === steps.length - 1 ? '1px solid var(--rule)' : undefined,
          }}
        >
          <span className="mono meta" style={{ width: 44, flex: 'none', color: 'var(--ink-60)' }}>
            {s.kind === 'instruction' ? t('ui.ledger.you') : s.n > 0 ? `${pad(s.n)} ${s.kind === 'system' ? '' : tierDots(s.tier)}` : ''}
          </span>
          <span style={{ minWidth: 0 }}>
            {s.kind === 'instruction' || s.kind === 'question'
              ? <>{s.kind === 'question' && <b style={{ fontWeight: 500 }}>{t('verb.asked')} </b>}{s.kind === 'question' ? noteText(s) : s.note}</>
              : (
                <>
                  {s.kind === 'action' || s.kind === 'system' || s.kind === 'columns' ? <b style={{ fontWeight: 500 }}>{text.verb}</b> : <span style={{ color: s.kind === 'failure' ? 'var(--ink)' : 'var(--ink-60)' }}>{text.verb}</span>}
                  {text.target ? ` ${text.target}` : ''}
                  {s.ref && <span className="mono meta" style={{ color: 'var(--ink-60)' }}> {s.ref}</span>}
                  {text.note && <span className="meta" style={{ display: 'block', color: 'var(--ink-60)' }}>{text.note}</span>}
                </>
              )}
          </span>
        </li>
        );
      })}
    </ol>
  );
}
