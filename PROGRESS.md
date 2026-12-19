# Progress

Status as of 19 December 2026: commit `4048466` (main) plus uncommitted work
adding General conversations and per-automation run history.
Verification commands: `npm run compile` · `npm test` (82 unit tests, extension
and backend together) · `node scripts/run-e2e.mjs all` (10 scenarios, incl. the
paid `real`) · `cd backend && npx vitest run` (the backend's 15 on their own).

✅ = everything in the milestone's §13 scope is built. 🟡 = the core is built
and verified; the items marked **Open** are §13 scope still missing.

## By milestone (spec §13)

| Milestone | Status | Evidence |
|---|---|---|
| **0 — Benchmark harness** | 🟡 Spike done | 3-step pipeline verified on real Chrome (SPIKE.md). **Open:** the 20-task suite on vertical sites (awaits §14 Q1); the model-side checks SPIKE.md still lists as unvalidated — `cached_tokens` shape, caching behaviour (§7.5), reasoning-effort pinning (§14 Q3/Q6). `creditsFor()` treats a missing `cached_tokens` as 0, so the failure mode is overcharging, not undercharging. |
| **1 — Skeleton** | ✅ Done | Spec-compliant manifest (empty `host_permissions`, optional per-site grants, side panel, options-in-tab, offscreen, alarms, kill-switch command, CSP), Dexie schema, checkpoint-every-step from day one, tokens.css + bundled IBM Plex. |
| **2 — Perceive & act** | 🟡 Done + E2E | AX-tree trim/index with depth walk, password-field exclusion, `getBoxModel` → trusted CDP input, mutation-probe verification with 800ms wait-retry, submit-control detection. All CDP proxied through the SW. Wait-retry also covers initial perception (`perceiveSettled()`, `106fd7c`), so a run can no longer finish on a page that hasn't loaded. **Open:** no deterministic dismiss-overlay routine — overlays close only when the model picks the dismiss control. |
| **3 — Tier 2 + Tier 5** | 🟡 Done + E2E | Agent loop in the offscreen document, zod-validated action protocol, cache-ordered prompts, side-panel ledger with all run states (gate, stuck, detached, credits, auth, complete, blocked), kill switch, badge sync. The panel opens from the Tasks click (it needs a user gesture; it silently never opened before `106fd7c`). **Open:** Show me resumes the run; the pick-an-element overlay (UI §9.4) is not built. |
| **4 — Tasks tab & guardrails** | 🟡 Done + E2E | Task library/compose/edit/schedule, multi-origin tasks ("Start on" + "Also allowed"), runtime permission grants + Blocked flow, read-only action-layer blocking, code-enforced confirm gates, site allowlist enforced in code on every navigation (it was prompt-only until this update), `allowOffOrigin` honoured, redaction (card/IBAN/long-number, Luhn-checked), audit log, all 8 Options sections incl. Your data and per-run full ledger. **Open:** per-site network hardening (§5.1 secondary layer, `Fetch` non-GET abort). Only the `strictReadOnly` field in `src/shared/types.ts` exists — nothing enforces it and Settings → Sites doesn't surface it. `allowNewTabs` and `allowIframes` are stored but not enforced. An automation's click that lands off its sites isn't stopped (explicit navigations are). |
| **5 — BYOK** | 🟡 Done + E2E | AES-GCM key storage (non-extractable CryptoKey in IndexedDB), one-token verification round trip against the configured model, direct-to-OpenAI calls, BYOK token/$ meter, Gemini free-tier warning with EEA/CH/UK fail-safe detection. Options → Keys adds/tests/deletes keys; model id and reasoning effort are editable. Before `106fd7c` a verified key was stored but never used — every run outside the harness fell back to the mock provider. Live run last passed 8 Sep (`106fd7c`). **Open:** Ollama provider + capability check (§10.6); Gemini verification path (keys:add is OpenAI-only). |
| **6 — Backend & credits** | 🟡 Done + E2E (local) | `backend/`: hono Worker — device-code auth, HS256 JWT + rotating refresh, OpenAI proxy with atomic conditional debit, windowed quotas, metadata-only ledger, remote model/price config, Supabase schema. Full hosted flow passes locally: sign-in → proxy → exact debit match → out-of-credits → top-up → resume. Account and Spending read the real plan. **Open:** deploy, Supabase adapter, payments — see "Needs accounts". |
| **7 — Scheduling & concurrency** | ✅ Done | `chrome.alarms` schedules, missed-run detection with reason (each miss now recorded in the audit log and listed in the automation's history), forced read-only for scheduled runs (per run; it used to overwrite the automation's saved setting), 3-run cap + refusal on any origin overlap, 3-minute gate detach timer. |
| **8 — Tier 3, then Tier 1** | ✅ Done + E2E | Screenshot escalation after first miss; fingerprint replay cache with per-step live-menu verification — second run of an automation completes with **0 model calls**. Remembered paths are keyed by automation id (title only for older entries), so renaming keeps them; `replay` E2E renames between runs. |
| **9 — Store submission** | 🟡 Prep done; blocked on accounts/decisions | `docs/store/` (permission justifications, privacy policy draft, data-disclosure worksheet, submission checklist). Production zip builds clean, no key inlined, no remote code, fonts bundled. |

## Since the last update (`4048466` → working tree, uncommitted)

Beyond the spec; the design choices are in PROJECT.md's "Where the code
departs from the spec" table.

- **General conversations.** A box at the top of the Tasks tab starts one; the
  side panel has a text box to continue it or change course mid-run. No step
  limit, every approved site, read only off by default; the Guardrails credit
  cap applies per instruction. The agent can ask a question back (`ask`
  action, state `paused:input`), which frees its slot and detaches the
  debugger until the answer. Finished instructions fold in the ledger; each
  Done row has "Save as automation", which fills Compose. A conversation locks
  only the site it's on, and parks on Blocked before acting on an unapproved
  site.
- **Automation run history.** "Task" is now "Automation" in all UI copy (the
  code keeps `Task`). Clicking a card opens `tasks.html#automation/<id>`:
  setup, remembered path with Forget, four summary figures (runs, completed of
  finished, median time, median cost), a filterable runs table including
  missed scheduled runs, and the selected run's details — result, files,
  approvals, sites visited, how it found its way, retries, model and billing,
  guardrails at the time — beside its steps. Settings › Runs links there;
  the side panel's "View full log" too.
- **Per-run records.** Every run now stores tokens, dollar cost, model, effort,
  billing mode, outcome, files, sites visited and a guardrails snapshot, for
  every billing mode (before: BYOK monthly totals only).
- **Gaps closed along the way:**
  - The site allowlist was only described in the prompt; `navigate` went
    anywhere. It is now checked in code, and `allowOffOrigin` is honoured.
  - Remembered paths were keyed by title, so a rename lost them. Now by id.
  - Deleting a task left its runs, steps, gates and remembered paths behind,
    although the confirmation said otherwise. Delete now removes them all.
  - Scheduled runs set the automation's saved read-only flag permanently;
    now read only is forced per run.
  - Runs never left the `planning` state; they now move to `running` after the
    first perception.
- **Harness:** new `offsite` and `general` scenarios; comma-separated scenario
  lists; `default` and `replay` share a fixed automation id.

## E2E suite (real Chrome, `node scripts/run-e2e.mjs all`)

Re-run 19 December 2026 on the uncommitted work: one session with every
scenario except `real`, then `default,replay` again after the harness fix
below.

```
default   PASS  complete, 3 steps, 8 credits (mock)
replay    PASS  complete, 3 steps, 0 credits, after renaming the automation
escalate  PASS  complete with tier-3 screenshot steps
stuck     PASS  tier-5 handoff
gate      PASS  confirm gate → approve → complete
readonly  PASS  typing blocked in read-only → stuck
offsite   PASS  new: navigation off the automation's sites blocked in code
general   PASS  new, 11 checks: instruction → done, no step limit; ask →
                paused:input; an automation runs meanwhile on the same site;
                answer → done, step numbers carry on; unapproved site parks
                on Blocked and is never opened
hosted    PASS  full M6 flow against the local Worker
real      —     not re-run: spends on the live OpenAI key (last PASS 8 Sep, 106fd7c)
```

`replay` failed in the first session (8 credits, no replay). The dev `start`
command creates a new automation each time, and remembered paths are now
keyed by automation id rather than title, so it no longer found `default`'s
path. The harness now gives both scenarios the same id; the product was
already right, since running an automation twice reuses its id.

The suite drives the extension through `__devCommand`, not the UI, and `real`
forces `mode: 'byok'` in its command. Both bugs `106fd7c` fixed (unused key,
panel never opening) sat in UI paths the suite doesn't touch — a green suite
says nothing about UI wiring. That applies to the new General and run-history
screens too: they compile and their logic is unit-tested, but nobody has
clicked through them yet.

## Unit tests — 82 passing

`npm test` runs both sets. Extension (67): `creditsFor`, fingerprint
normalization/shape, redaction, plus 51 added with this update — site
matching and approved-site filtering, the 3-run cap and site locks,
outcome/cost labels and history figures, ledger folding, General prompts and
the `ask` schema, remembered path ↔ automation. Backend (15): token
issue/verify/rotate + replay rejection, atomic debit incl. 3-way concurrency,
full app flow with a stub upstream (device-code → token → entitled proxy →
debit → 402).

## Still missing

**Needs accounts (joint session):**
- Cloudflare Workers deploy of `backend/` (+ `wrangler secret put`)
- Supabase project; apply `backend/schema.sql`; swap MemoryStore → Supabase
  adapter in `backend/src/index.ts` (TODO marker there)
- Paddle or LemonSqueezy merchant account; webhook handler → `top_up()`
- Privacy policy hosted at a public URL
- DPA link for business buyers (§11)

**Needs product decisions (§14):**
- Vertical (Q1) — gates single-purpose statement, `debugger` justification,
  M0 benchmark suite
- Product name + icon (Q2) — gates listing, action icon
- Panel attach per-tab or per-window (Q4)
- Billing policy (Q7) — credit expiry, refunds, stacking, downgrade, dunning
- Strict read-only rollout (Q9) — who decides a site is safe for it; gates
  the §5.1 network layer below

**Customer side (backend) — not built; see PROJECT.md:**
- Supabase `Store` adapter. `backend/src/index.ts` builds a `MemoryStore`
  per request, so the Worker entry is not deployable as-is
- Sign-in web app: nothing serves `verify_url` (`/verify`); magic-link
  confirmation not built
- Trial abuse floor (§8.1b): email verification before credits, per-IP
  signup limit
- Sentry + PostHog (§8.2); the Options telemetry toggle is stored but unread

**Known gaps against the spec (decide: fix, or record as a departure):**
- `mock` is the default `llm.mode` in production builds too — an install
  with no key and no sign-in runs the mock provider
- Entitlement tokens stored unencrypted in Dexie settings (§8.1b: access
  token memory-only, refresh token encrypted)
- `scripting` permission requested but unused; its store justification
  describes content-script verification that doesn't exist
- `allowNewTabs` and `allowIframes` stored and snapshotted per run, not
  enforced
- An automation's click that leads off its sites isn't stopped (explicit
  navigations are; conversations park on Blocked). Needs a decision on
  sign-in redirects first

**Needs a check by hand:**
- General and the run-history page in the dev browser: run an automation
  twice, then open its card (one run replayed at zero cost); follow a
  Settings › Runs link; hold a conversation that asks a question, start an
  automation while it waits, answer, then "Save as automation"
- A General conversation on a real model (`real` covers automations only)

**Not yet built / open engineering items:**
- Prompt-injection adversarial review (§14 Q8 — due before M4's gates ship
  to users; the structural defenses are in place, the review isn't done).
  It now has to cover General, which reads every approved site with no step
  limit
- Model-side M0 checks: `cached_tokens` shape, caching, effort pinning
  (§14 Q3/Q6; SPIKE.md)
- Per-site network hardening / "strict read-only" (§5.1 secondary layer)
- Deterministic dismiss-overlay routine (§13 M2)
- Ollama provider + capability check (§10.6) — UI scaffold exists, provider
  not wired
- Show-me element picker (UI §9.4) — currently resumes the run; the
  pick-an-element overlay is not implemented
- Cross-origin iframe targets / flattened mode (§6.4)
- Source maps in the submission zip (checklist item)
- `chrome.i18n` string externalization (UI §13 — strings are inline today)
- Gemini provider verification path (keys:add supports OpenAI only)
