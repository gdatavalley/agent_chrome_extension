// General conversations have no saved automation behind them. The loop still
// runs against a Task, so the offscreen host builds a stand-in from the run:
// the goal is the latest instruction, there is no step limit, the spending
// cap is the Guardrails "max credits per run" (applied per instruction), and
// read only is whatever the user chose when they started the conversation.
import { db, getSetting } from '../memory/db';
import { DEFAULT_GUARDRAILS, type Run, type Task } from '../shared/types';

export async function taskForGeneral(run: Run): Promise<Task> {
  const steps = await db.steps.where('runId').equals(run.id).sortBy('id');
  const latest = [...steps].reverse().find((s) => s.kind === 'instruction');
  const guardrails = await getSetting('guardrails', DEFAULT_GUARDRAILS);
  return {
    id: '',
    title: latest?.note ?? run.taskTitle,
    site: 'about:blank',
    readOnly: run.readOnly,
    maxSteps: 0,
    maxCredits: guardrails.maxCreditsPerRun,
    allowNewTabs: false,
    allowOffOrigin: false,
    allowIframes: guardrails.allowIframes,
    schedule: null,
    createdAt: run.startedAt,
  };
}
