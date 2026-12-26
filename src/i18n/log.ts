// Showing what the agent's code wrote, in the reader's language. Rows,
// outcomes and gates keep their English text (the model's history and runs
// recorded before translation read it); the Msg next to it, when there is
// one, is what the screens show.
import { t, tm, type Key } from './core';
import type { Gate, Run, Step } from '../shared/types';

const VERBS: Record<string, Key> = {
  Clicked: 'verb.clicked',
  Typed: 'verb.typed',
  Scrolled: 'verb.scrolled',
  Navigated: 'verb.navigated',
  Acted: 'verb.acted',
  'Reading the page…': 'verb.reading',
  Blocked: 'verb.blocked',
  Retried: 'verb.retried',
  Asked: 'verb.asked',
  'Replaying a remembered path': 'verb.replaying',
  'Remembered path broke': 'verb.pathBroke',
  'Escalated to a screenshot': 'verb.escalated',
  'Needs your approval': 'verb.approval',
  Done: 'verb.done',
  "Couldn't make progress": 'verb.stuck',
  Stopped: 'verb.stopped',
  'The page looks different': 'verb.pageDifferent',
  'Choose the columns': 'verb.chooseColumns',
  'Found the columns again': 'verb.foundColumnsAgain',
  Collected: 'verb.collected',
  'Not here': 'verb.notHere',
  Archived: 'verb.archived',
  You: 'verb.you',
};

// Targets the code writes as words rather than page text.
const TARGETS: Record<string, Key> = {
  'after wait': 'log.afterWait',
  up: 'log.up',
  down: 'log.down',
};

export function verbText(step: Pick<Step, 'verb' | 'verbMsg'>): string {
  if (step.verbMsg) return tm(step.verbMsg, step.verb);
  const key = VERBS[step.verb];
  return key ? t(key) : step.verb;
}

// Page text (a button's name, a URL) is shown as it is.
export function targetText(step: Pick<Step, 'target'>): string {
  if (!step.target) return '';
  const key = TARGETS[step.target];
  return key ? t(key) : step.target;
}

export function noteText(step: Pick<Step, 'note' | 'noteMsg'>): string {
  return tm(step.noteMsg, step.note ?? '');
}

export function outcomeText(run: Pick<Run, 'outcome' | 'outcomeMsg'>): string {
  return tm(run.outcomeMsg, run.outcome ?? '');
}

export function errorText(run: Pick<Run, 'error' | 'errorMsg'>): string {
  return tm(run.errorMsg, run.error ?? '');
}

export function gateDetailText(gate: Pick<Gate, 'detail' | 'detailMsg'>): string {
  return tm(gate.detailMsg, gate.detail);
}

export function gateApproveText(gate: Pick<Gate, 'approveLabel' | 'approveMsg'>): string {
  return tm(gate.approveMsg, gate.approveLabel);
}

// A scheduled run that never happened: the audit summary the scheduler wrote.
export function missedReasonText(summary: string): string {
  if (summary === 'Chrome closed') return t('missed.chromeClosed');
  if (summary === "The columns aren't confirmed yet") return t('missed.notConfirmed');
  return summary;
}
