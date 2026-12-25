# Progress

Status as of 25 December 2026: commit `0a0553f` (main) plus uncommitted work
adding Collect data and the General conversation limit.
Verification commands: `npm run compile` · `npm test` (150 unit tests, extension
and backend together) · `node scripts/run-e2e.mjs all` (13 scenarios, incl. the
paid `real`) · `node scripts/run-e2e.mjs shots` (screenshots of the new
screens) · `cd backend && npx vitest run` (the backend's 15 on their own).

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
| **7 — Scheduling & concurrency** | ✅ Done | `chrome.alarms` schedules, missed-run detection with reason (each miss now recorded in the audit log and listed in the automation's history), forced read-only for scheduled runs (per run; it used to overwrite the automation's saved setting), 3-run cap + refusal on any origin overlap, 3-minute gate detach timer. Schedules offer Every day, Weekdays, one day or a custom set; saving an automation now sets its alarm straight away (before, a new schedule waited for a browser restart). |
| **8 — Tier 3, then Tier 1** | ✅ Done + E2E | Screenshot escalation after first miss; fingerprint replay cache with per-step live-menu verification — second run of an automation completes with **0 model calls**. Remembered paths are keyed by automation id (title only for older entries), so renaming keeps them; `replay` E2E renames between runs. |
| **9 — Store submission** | 🟡 Prep done; blocked on accounts/decisions | `docs/store/` (permission justifications, privacy policy draft, data-disclosure worksheet, submission checklist). Production zip builds clean, no key inlined, no remote code, fonts bundled. The unused `scripting` permission is gone, and the store docs describe Collect data's local storage. |

## Since the last update (`0a0553f` → working tree, uncommitted)

General conversations and per-automation run history, listed here last
time, are committed (`07e7390`, `0a0553f`). New since then, beyond the spec;
the design choices are in PROJECT.md's departures table.

- **Collect data, automations.** A toggle with an explanation in New
  automation. Turning it on asks to confirm the columns first: "OK, find the
  columns" saves a draft, opens the side panel and starts a setup run. The
  agent drives to the page, code finds the repeating items, and one label
  call names their fields. The column picker lets the user rename or untick
  columns, choose how repeats are spotted, cap new items per run, try the
  next match or ask for a missing column. Confirm collects the first rows,
  and only then can the automation be saved; Cancel deletes the draft.
- **Later runs collect with 0 model calls.** The saved recipe is tried on the
  start page first, then after the remembered path; only if both fail does
  the model drive, followed by one repair label call. If that fails too, the
  card shows Needs attention with "Run and re-learn". A run scrolls until it
  meets 3 already-saved items in a row, its cap (50 by default), 2 rounds
  with nothing new, or about 30 seconds.
- **Data tab** on each automation's page: the table, newest first, with this
  run's rows marked new; a filter; Download CSV, Download Excel, Images (ZIP);
  Delete collected data. Images and video stills are kept as 160 px previews
  plus their links. Cards show "N rows · X new today".
- **Collect data, General.** The same toggle under both message boxes,
  applying to whatever is sent while it's on. The column picker appears in
  the conversation; the Done row offers View data, Download CSV and Save as
  automation, which carries the confirmed columns over so it saves straight
  away.
- **Reminder** on LinkedIn, Facebook, Instagram and X, whose terms forbid
  automated collection. It never blocks.
- **Conversation limit.** 500K tokens by default (Settings › Guardrails),
  counting every token sent and received. A meter and a notice from 80%; at
  the limit the current step finishes and the conversation is archived, and
  the panel offers a new one with the same sites and settings.
- **Privacy.** Collected rows stay on the device and are stored as the page
  showed them (unredacted; the samples sent to the model are redacted).
  Deleting the automation, the conversation's table, or the account removes
  them. Settings › Your data says so. The `scripting` permission is
  removed; the page script runs in an isolated world over the existing CDP
  proxy.
- **Gaps closed along the way:**
  - Saving an automation with a schedule didn't set its alarm until Chrome
    restarted. It now does on save.
  - Delete account didn't touch collected data (new tables); it does now.
  - A conversation's per-instruction spend (the Done row's tokens and the
    per-instruction credit cap) restarted from zero whenever its loop
    resumed: after a gate approval, the column picker or a restart. The
    starting point is now stored on the instruction row.
  - "1 steps" in the side panel; the Archived row reused the last step's
    number.
- **Dependencies:** `write-excel-file` and `fflate` (both MIT, loaded only
  when exporting: 61 KB and 12 KB chunks), `happy-dom` for tests.
  `npm audit fix` applied; 16 findings remain (see Still missing).
- **Harness:** scenarios `collect`, `general-collect` and `limit` on a new
  feed fixture (`scripts/feed.html`); a `shots` mode that saves screenshots
  of the new screens.

## E2E suite (real Chrome, `node scripts/run-e2e.mjs all`)

Re-run 25 December 2026 on the uncommitted work, in one session with every
scenario except `real`:

```
default          PASS  complete, 3 steps, 8 credits (mock)
replay           PASS  complete, 3 steps, 0 credits, after renaming the automation
escalate         PASS  complete with tier-3 screenshot steps
stuck            PASS  tier-5 handoff
gate             PASS  confirm gate → approve → complete
readonly         PASS  typing blocked in read-only → stuck
offsite          PASS  navigation off the automation's sites blocked in code
general          PASS  11 checks: instruction → done, no step limit; ask →
                       paused:input; an automation runs meanwhile on the same
                       site; answer → done; unapproved site parks on Blocked
collect          PASS  new, 14 checks: setup shows the picker after one label
                       call and no page actions; Confirm collects all 31 posts,
                       scrolling for more, with image previews; Save turns the
                       draft into an automation; the next run on ?new=2 saves
                       exactly the 2 new posts with 0 tokens
general-collect  PASS  new, 5 checks: the agent opens the feed, the picker
                       appears in the conversation, the table belongs to the
                       instruction, the Done row counts its tokens across the
                       pause, Save as automation adopts the table and recipe
limit            PASS  new, 3 checks: archived at the limit, spending stops
                       there, a new instruction is refused
hosted           PASS  full M6 flow against the local Worker
real             —     not re-run: spends on the live OpenAI key (last PASS 8 Sep, 106fd7c)
```

`shots` (screenshots of the new screens) found problems the suite had
passed, all fixed before the run above:
- **Save left the draft flag on.** The automation stayed hidden from the
  list, never ran on schedule, and would have been deleted with old drafts
  a day later. `collect` now checks it.
- **Copy and layout:** "Saved 2 rows new.", "1 steps", raw ISO dates in the
  table, picker and side panel, the Done row's "0 tokens" after the picker
  (see the closed gaps above), and the conversation limit dropdown spanning
  its row.
- **The harness had its own bug:** Node's `URL` reports `"null"` as the
  origin of `chrome-extension:` addresses, so the first screenshots were of
  blank tabs.

The suite drives the extension through `__devCommand`, not the UI, and `real`
forces `mode: 'byok'` in its command. A green suite says little about UI
wiring. `shots` renders the new screens, but nobody has clicked through
them by hand yet.

## Unit tests — 150 passing

`npm test` runs both sets. Extension (135): `creditsFor`, fingerprint
normalization/shape, redaction, site matching, the 3-run cap and site locks,
outcome/cost labels and history figures, ledger folding, General prompts and
the `ask` schema, remembered path ↔ automation, plus 68 added with this
update — the page script on three fixtures in happy-dom (a feed with lazy
images and a pinned post, an invoices table, a list with navigation clutter),
recipe building and key choice, health checks, repeat keys and the stop rule,
CSV escaping and the formula guard, Excel values, dates on screen, the reminder list, the
conversation limit, schedule presets, the collect and label prompts and
schemas, and the picker's ledger rows. Backend (15): token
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
- `allowNewTabs` and `allowIframes` stored and snapshotted per run, not
  enforced
- An automation's click that leads off its sites isn't stopped (explicit
  navigations are; conversations park on Blocked). Needs a decision on
  sign-in redirects first

**Needs a check by hand:**
- Collect data on real pages, in your Chrome: a LinkedIn activity page, a
  Marketplace search and a news list. Judge item detection, previews, whether
  the full post text is there or cut at "see more", and the reminder. The
  harness only covers the feed fixture
- Exports opened in Excel. The CSV uses commas, which Excel in some locales
  (Italian among them) won't split into columns; Download Excel is the
  reliable option there
- A scheduled collecting run at its real time, and General with Collect data
  on a real model (`real` covers automations only)

**Not yet built / open engineering items:**
- Prompt-injection adversarial review (§14 Q8 — due before M4's gates ship
  to users; the structural defenses are in place, the review isn't done).
  It now has to cover General, which reads every approved site with no step
  limit, and the label call, which sends page samples that name the columns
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
- Collect data, not in this change: full-resolution images, video downloads,
  syncing to a folder or Google Sheets; Cancel in Edit doesn't undo
  re-learned columns (they're saved on Confirm)
- 16 `npm audit` findings (13 high, 3 moderate), all in build and dev tools:
  the `wxt` chain (`linkedom`, `htmlparser2`, `domutils`,
  `@wxt-dev/module-react`) has no fixed version, and `web-ext`'s
  (`addons-linter`, `cheerio`) is held back by it. None of it ships in the
  extension. Re-check when WXT releases an update
