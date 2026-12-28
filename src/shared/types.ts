// Core domain types. Run states mirror spec §3.5 exactly.
import type { Lang, Msg } from '../i18n/core';

export type RunState =
  | 'queued'
  | 'planning'
  | 'running'
  | 'complete'
  | 'paused:gate'
  | 'paused:detached'
  | 'paused:credits'
  | 'paused:auth'
  // Own key: the free run is used up and the account has no licence.
  | 'paused:licence'
  // General conversations only: the agent asked a question and the loop has
  // exited. Holds no concurrency slot and no debugger; an answer resumes it.
  | 'paused:input'
  | 'stopped:stuck'
  | 'stopped:user'
  | 'stopped:cap';

export const isPaused = (s: RunState) => s.startsWith('paused:');
export const isTerminal = (s: RunState) => s === 'complete' || s.startsWith('stopped:');

export type DetachReason = 'replaced_with_devtools' | 'canceled_by_user' | 'target_closed';

export interface Task {
  id: string;
  title: string;
  site: string; // START origin — the tab the run opens on
  // Additional origins the agent may use during the run (§5.2 "domain
  // allowlist per session"). The run's allowlist is site + these.
  extraSites?: string[];
  readOnly: boolean; // default ON (spec §5.1)
  maxSteps: number;
  maxCredits?: number;
  allowNewTabs: boolean;
  allowOffOrigin: boolean;
  allowIframes: boolean;
  schedule: { days: number[]; time: string } | null; // days 0-6, time "HH:MM"
  strictReadOnly?: boolean; // per-site network hardening (§5.1 secondary layer)
  createdAt: number;
  lastRunAt?: number;
  // The next time the schedule is due, set by the scheduler. While waiting is
  // on, that moment has come and the run waits for its site or a free slot.
  nextRunAt?: number;
  waiting?: boolean;
  missedReason?: string; // why the last scheduled run didn't happen, in English
  missedMsg?: Msg;
  // Saved by Compose before the column-setup run, so that run has a task to
  // drive. Hidden from the cards list and the scheduler; Save clears it,
  // Cancel deletes it, and startup removes drafts older than a day.
  draft?: boolean;
  collect?: TaskCollect;
}

// --- Collect data -------------------------------------------------------------
// The model learns a page once (it names numbered fields the page script
// found); code reads the page on every later run. Everything collected stays
// on this device (PROJECT.md, departures from the spec).

export type FieldKind = 'text' | 'link' | 'image' | 'video' | 'date' | 'number';
export type FieldAttr = 'text' | 'href' | 'src' | 'poster' | 'datetime';

// One field the page script found inside a group of repeating items.
export interface CandidateField {
  id: string; // f1…f15, numbered per candidate
  kind: FieldKind;
  path: string; // CSS path relative to the item; '' = the item itself
  attr: FieldAttr;
  fill: number; // 0–1: share of items where it has a value
  unique: number; // 0–1: share of those values that are distinct
  samples: string[]; // up to 3 distinct values, cut to 80 characters
}

// One group of repeating items on the page, as the page script found it.
export interface Candidate {
  itemSelector: string; // built by code, never by the model
  count: number;
  fields: CandidateField[];
}

export interface DetectResult {
  url: string;
  title: string;
  candidates: Candidate[];
}

// One column of a table: a confirmed name bound to a path in the item.
export interface RecipeField {
  id: string; // column id (c1, c2…): stable for the dataset's life
  name: string;
  kind: FieldKind;
  path: string;
  attr: FieldAttr;
  // Read but not shown or exported: the key column, when the user unticked
  // it. Without it a changing count (likes) would make every run look new.
  hidden?: boolean;
}

export interface Recipe {
  itemSelector: string;
  fields: RecipeField[];
  keyField: string | null; // column id that identifies an item; null = hash of all values
  // What a healthy page looked like when the columns were confirmed: later
  // runs compare against it to notice a site redesign.
  golden: { count: number; fill: Record<string, number> };
  pageUrl: string;
}

export interface TaskCollect {
  enabled: boolean;
  datasetId: string;
  recipe?: Recipe;
  confirmedAt?: number; // Save is allowed once this is set
  maxNewPerRun: number;
  attention?: { reason: string; reasonMsg?: Msg; at: number }; // set when a repair failed
}

// The model's answer to a label call: which list holds the items, a name for
// each of its fields, and which field identifies an item.
export interface LabelAnswer {
  list: number; // 1-based; 0 = none of these lists holds the items
  fields: Array<{ field: string; name: string; keep: boolean }>;
  key?: string | null;
}

// A column the user kept in the picker: a candidate field and its name.
export interface PickedColumn {
  field: string; // candidate field id (f3)
  name: string;
}

// What the user did with the column picker. Written onto the 'columns' step
// by the service worker; the loop reads it when it resumes.
export type PickerDecision =
  | { kind: 'confirm'; columns: PickedColumn[]; key?: string | null; maxNew?: number }
  | { kind: 'next' } // "Try the next match"
  | { kind: 'hint'; hint: string } // "Add a column"
  | { kind: 'cancel' };

// A 'columns' step: what the side panel's column picker shows. Stored on the
// step so a resumed loop (or a reopened panel) can rebuild the picker.
export interface PickerState {
  candidates: Candidate[];
  index: number; // 0-based: the candidate shown
  labels: LabelAnswer | null;
  passed: number[]; // 0-based candidates the user moved past
  pageUrl: string; // where the lists were found
  hint?: string;
  reminder?: string; // site whose terms forbid automated collection
  note?: string; // e.g. "No other list on this page fits"
  noteMsg?: Msg;
  decision?: PickerDecision;
  handled?: boolean; // the loop has acted on the decision (or moved on)
}

// A table of collected rows: one per automation, or one per General instruction.
export interface Dataset {
  id: string;
  taskId: string; // '' for a General conversation's table
  runId: string; // the run that created it
  title: string;
  columns: Array<{ id: string; name: string; kind: FieldKind }>;
  keyField: string | null;
  rowCount: number;
  createdAt: number;
  updatedAt: number;
  // How the rows were read. A General table keeps it here so "Save as
  // automation" can carry it over; automations keep theirs on the task too.
  recipe?: Recipe;
}

export interface DataRow {
  id?: number;
  datasetId: string;
  key: string; // normalised key value, or a hash of all values
  values: Record<string, string>; // by column id
  runId: string;
  collectedAt: number;
}

// A small preview of an image or a video's still, kept next to its link.
export interface MediaRecord {
  id?: number;
  datasetId: string;
  rowKey: string;
  columnId: string;
  url: string;
  preview?: Blob; // 160 px JPEG
  createdAt: number;
}

// 'automation' runs a saved Task; 'general' is an open-ended conversation with
// no saved task behind it. Rows written before conversations existed carry no
// kind and are automations (db.ts version 2 backfills them).
export type RunKind = 'automation' | 'general';

// The guardrail settings in force when a run started, so an old run still
// explains itself after the user changes Settings.
export interface RunGuardrails {
  allowNewTabs: boolean;
  allowOffOrigin: boolean;
  allowIframes: boolean;
  maxCredits?: number;
}

export interface Run {
  id: string;
  kind?: RunKind;
  taskId: string; // general conversations: '' (no saved automation)
  taskTitle: string; // general conversations: the first instruction
  state: RunState;
  detachReason?: DetachReason;
  tabId?: number;
  origins: string[];
  readOnly: boolean;
  maxSteps: number; // 0 = no step limit (general conversations)
  stepCount: number;
  creditsUsed: number;
  tier: 1 | 2 | 3 | 4;
  scheduled: boolean;
  startedAt: number;
  endedAt?: number;
  error?: string;
  errorMsg?: Msg; // the same reason as a key, when code wrote it (shown translated)
  // Per-run record for the run history (all optional: older rows lack them).
  tokens?: number; // prompt + completion, every billing mode
  costUsd?: number; // provider cost at config prices, every billing mode
  model?: string;
  effort?: ModelConfig['reasoningEffort'];
  billing?: BillingTier;
  provider?: ProviderId; // own key: whose key the run used
  // Own key: some calls had no known price, so costUsd leaves them out.
  unpriced?: boolean;
  // The billing mode our server let this run start in (claimRunStart). Unset
  // until then; a run taken up again in another mode is claimed again.
  claimed?: BillingTier;
  outcome?: string; // the "done" sentence
  outcomeMsg?: Msg; // set when code wrote the outcome (Collect data)
  lang?: Lang; // the language the agent was asked to answer in
  files?: string[];
  sitesVisited?: string[]; // origins actually perceived, in first-visit order
  guardrails?: RunGuardrails;
  activeOrigin?: string; // the origin the tab is on now (general locks only this)
  lastActivityAt?: number;
  // Collect data. Automations: setup is the run that learns the columns.
  // General: collect is the toggle under the message box, right now.
  setup?: boolean;
  collect?: boolean;
  collected?: { found: number; new: number; datasetId: string };
  // General conversations that reached the token limit. Readable, not sendable.
  archived?: boolean;
}

// 'instruction' is the user's own message in a general conversation; 'question'
// is the agent asking the user something (it pauses the run as paused:input).
// 'columns' is the column picker of Collect data (it pauses the same way).
export type StepKind =
  | 'action' | 'failure' | 'info' | 'gate' | 'system' | 'instruction' | 'question' | 'columns';

export interface Step {
  id?: number;
  runId: string;
  n: number;
  ts: number;
  tier: number;
  kind: StepKind;
  verb: string; // "Clicked", "Typed", "Retried" — ledger voice (UI spec §14), stored in English
  verbMsg?: Msg; // a verb whose wording carries a count ("Found 72 things…")
  target?: string;
  ref?: string; // ⟨button #12⟩
  note?: string;
  noteMsg?: Msg; // set when code wrote the note; note keeps the English text
  options?: string[]; // 'question' rows: suggested answers
  tokens?: number; // general 'Done' rows: tokens this instruction used
  picker?: PickerState; // 'columns' rows
  collect?: boolean; // 'instruction' rows: Collect data was on when sent
  // 'instruction' rows: the run's credits and tokens when the loop picked it
  // up, so a resumed loop (picker, gate, restart) still counts this
  // instruction's spend and its credit cap from the start.
  segmentStart?: { credits: number; tokens: number };
  datasetId?: string; // 'Collected' rows: where the rows went
}

export type GateKind =
  | 'form-submit' | 'payment' | 'send' | 'delete'
  | 'upload' | 'file-overwrite' | 'never-touch'
  | 'address'; // opening another site with this page's words in the address

export interface Gate {
  id: string;
  runId: string;
  stepN: number;
  kind: GateKind;
  detail: string; // what will happen, e.g. "3 of these filenames already exist"
  detailMsg?: Msg;
  ref: string; // literal element, mono
  irreversible: boolean;
  approveLabel: string; // outcome-named (§9.3.5)
  approveMsg?: Msg;
  stopLabel: string;
  status: 'pending' | 'approved' | 'stopped';
  createdAt: number;
  resolvedAt?: number;
}

export interface CachedActionStep {
  role: string;
  name: string;
}

export interface CachedSequence {
  // Keyed by automation id so renaming an automation keeps its remembered
  // path. Entries saved before this field existed match on taskTitle.
  taskId?: string;
  taskTitle: string;
  savedAt?: number;
  outcome: string;
  files?: string[];
  steps: CachedActionStep[];
}

export interface PageMemoryEntry {
  fingerprint: string; // pk — hash(normalised URL + AX tree shape), §4.1
  origin: string;
  url: string;
  actions: Record<string, string>; // "submit button" → resolved selector/index hint
  successes: CachedSequence[]; // action sequences that worked (tier-1 replay, M8)
  failures: string[];
  updatedAt: number;
  ttl: number;
}

export interface AuditEvent {
  id?: number;
  ts: number;
  runId?: string;
  taskId?: string;
  type: string;
  summary: string;
  meta?: Record<string, unknown>;
}

// The providers a user can bring an API key for. Everything about each one
// (address, headers, prices) is in src/llm/providers/index.ts.
export type ProviderId = 'openai' | 'openrouter' | 'opencode' | 'google' | 'anthropic';

export interface KeyRecord {
  id: string;
  provider: ProviderId;
  label: string; // sk-··········4f2a — never the key itself
  ciphertext: number[]; // AES-GCM
  iv: number[];
  billingEnabledConfirmed?: boolean; // Google: the user said billing is on (§7.7)
  createdAt: number;
  lastVerifiedAt?: number;
}

export interface MeterStats {
  id: 'local';
  ewmaCredits: number; // rolling avg credits per completed run (UI §5.1)
  completedRuns: number;
  byokTokens: number;
  byokCostUsd: number;
  // Tokens of models with no known price: in byokTokens, not in byokCostUsd.
  byokUnpricedTokens?: number;
  monthBucket: string; // "2026-09" — BYOK totals reset monthly
}

export interface GuardrailDefaults {
  readOnly: boolean;
  maxSteps: number;
  allowNewTabs: boolean;
  allowOffOrigin: boolean;
  allowIframes: boolean;
  maxCreditsPerRun?: number;
  neverSendDomains: string[]; // §5.2 Data — content never sent to any model
  // Send a picture of the page when the agent can't find its way (private
  // parts covered, agent/picture.ts). Unset counts as on: settings saved by
  // earlier versions lack it, so read it through picturesOn().
  pictures?: boolean;
  // General conversations are archived once they have used this many tokens
  // (prompt + completion, cached included). Optional: older saved settings
  // lack it, so read it through conversationLimit().
  conversationTokenLimit?: number;
}

export const DEFAULT_CONVERSATION_TOKEN_LIMIT = 500_000;

export function conversationLimit(g: Partial<GuardrailDefaults> | undefined): number {
  const v = g?.conversationTokenLimit;
  return typeof v === 'number' && v > 0 ? v : DEFAULT_CONVERSATION_TOKEN_LIMIT;
}

export const picturesOn = (g: Pick<GuardrailDefaults, 'pictures'>): boolean => g.pictures !== false;

export const DEFAULT_GUARDRAILS: GuardrailDefaults = {
  readOnly: true,
  // Spec §11 suggests 25, but real tasks measured here run past it — a
  // 13-step marketplace lookup left little headroom for retries, and hitting
  // the cap reads as a failure. Metering is per-token (§9.1), so a higher cap
  // costs nothing on tasks that finish early.
  maxSteps: 50,
  allowNewTabs: false,
  allowOffOrigin: false,
  allowIframes: true,
  neverSendDomains: [],
  pictures: true,
  conversationTokenLimit: DEFAULT_CONVERSATION_TOKEN_LIMIT,
};

export interface ModelConfig {
  model: string;
  inputPer1M: number;
  cachedInputPer1M: number;
  outputPer1M: number;
  // 'off' omits reasoning_effort entirely — models that don't accept the
  // parameter reject the whole request, so this has to be expressible in config
  // rather than being a code change (§7.6).
  reasoningEffort: 'low' | 'medium' | 'high' | 'off';
  // Prompts above this many input tokens are priced higher for the whole
  // request (gpt-6-luna: 2x input, 1.5x output past 272K).
  longContextThreshold?: number;
  longContextInputMultiplier?: number;
  longContextOutputMultiplier?: number;
  // No known price (an own-key model the price list lacks): the prices above
  // are 0, and runs show tokens without a cost.
  unpriced?: boolean;
}

// Fallback only — §7.6: model IDs and prices live in remote config.
export const DEFAULT_MODEL: ModelConfig = {
  model: 'gpt-6-luna',
  inputPer1M: 0.1,
  cachedInputPer1M: 0.01,
  outputPer1M: 0.5,
  reasoningEffort: 'low',
  longContextThreshold: 272_000,
  longContextInputMultiplier: 2,
  longContextOutputMultiplier: 1.5,
};

// Which tier is paying for inference. 'mock' is the dev stand-in, 'byok' bills
// the user's own provider account, 'hosted' spends credits we sold them.
export type BillingTier = 'mock' | 'byok' | 'hosted';

// What a full meter means on each plan: the free credits of a new account, or
// one bought pack ('credits', the plan of anyone who has paid).
export const PLAN_CREDITS: Record<string, number> = {
  trial: 10, // $0.01 of model use, about one euro cent
  credits: 3_000,
};

export function planAllowance(plan: string | undefined): number {
  return PLAN_CREDITS[plan ?? 'trial'] ?? PLAN_CREDITS.trial!;
}

export interface UsageObject {
  prompt_tokens: number;
  completion_tokens: number;
  prompt_tokens_details?: { cached_tokens?: number };
  // US dollars, when an own-key provider reports what the call cost.
  cost?: number;
}
