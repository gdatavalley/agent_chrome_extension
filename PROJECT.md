# PROJECT.md — for coding agents

An MV3 Chrome extension that runs an AI agent inside the user's own browser,
driving pages they're already logged into. Supervised autonomy: every action
is a numbered, timestamped ledger row; irreversible actions pause for
approval; every step is checkpointed so nothing is lost when Chrome kills
something. Two billing modes: hosted credits (proxied through our backend
on Google Cloud Run) and bring-your-own-key (browser → provider
directly, we see nothing; a one-time licence). A third mode, `mock`, runs a
scripted provider in **dev builds only** for development and E2E.

Two ways to use it. **Automations** are saved, repeatable instructions with
their own sites, schedule and run history (the code still calls them `Task`).
**General** is a conversation: the user types instructions, the agent works
across every site they've approved, with no step limit, and can ask a
question back.

**Read first:** `Instructions/browser-agent-extension-spec.md` (v0.3.1) is
the design spec — architecture, guardrails, billing, build order. It is
authoritative **except where "Where the code departs from the spec" below
says otherwise**; those departures are deliberate, so don't "fix" the code
back to the spec. `Instructions/browser-agent-extension-ui-spec.md` +
`Instructions/ui/` (mockups, tokens.css) govern all UI. `PROGRESS.md` tracks
milestone status and every open item.

## Repo layout

```
entrypoints/            WXT entrypoints (one per surface)
  background.ts         service worker — THIN ROUTER, holds no state (spec §2.1).
                        Also BYOK key add/test/delete and the dev-only __devCommand hook
  offscreen/            offscreen document — hosts the agent loops, one per run (§2.2)
  sidepanel/            run viewer: ledger, kill switch, confirm gates (no idle state);
                        for a General conversation, also the text box to continue it
  tasks/                full tab, action-icon target, hash-routed (#automation/<id>[/run/<runId>|/data],
                        #compose[/<id>], #compose-from/<runId>/<stepId>, #data/<datasetId>).
                        App.tsx: General section + automation cards + compose/edit; General.tsx:
                        start box and recent conversations; AutomationDetail.tsx: one
                        automation's run history and collected data
  options/              settings, 8 sections incl. Keys; Runs lists every run and links to
                        the automation's history page (full tab)
  onboarding/           6-step first-run flow incl. device-code hosted path; language picker on step 1
src/
  agent/                loop.ts (THE AGENT LOOP, automations and conversations), cdp.ts (SW proxy
                        client), perceive.ts, page-text.ts (page words as one safe line of the
                        prompt), act.ts, verify.ts, guardrails.ts, escalation.ts, picture.ts
                        (the picture of the page, private parts covered),
                        general.ts (stand-in Task for a conversation)
  background/           run-controller.ts (start/resume/stop, startGeneral/sendInstruction),
                        scheduler.ts, offscreen.ts, account.ts (delete account, erase this computer)
  collect/              Collect data: page-script.js (detect/extract/reveal/outline, runs in an
                        isolated world), extract.ts (its typed wrappers), recipe.ts (candidate +
                        labels → Recipe), health.ts, dedupe.ts (keys, merge, stop rule), store.ts
                        (datasets/rows/media), media.ts (previews), export.ts (CSV, Excel, ZIP),
                        restricted.ts (reminder list), limit.ts (conversation limit)
  llm/                  providers/index.ts (THE OWN-KEY PROVIDER TABLE: address, headers, prices,
                        start model; keyInUse), models.ts (one model choice per provider, its
                        prices; on credits always "credits"), router.ts (calls, retries, what a
                        failed call means), resolve.ts (llm.mode → provider), entitlement.ts
                        (account: run starts, checkout), session.ts (the sign-in tokens,
                        encrypted), paused.ts (why a run waits, the four key problems),
                        prompts.ts, redact.ts (page text, and API keys in anything stored or
                        sent), schemas.ts (zod), providers/mock.ts
  memory/               db.ts (Dexie: runs, steps, gates, tasks, pageMemory, audit,
                        keys, settings, meter, datasets, rows, media), fingerprint.ts,
                        paths.ts (remembered path ↔ automation)
  shared/               types.ts, messages.ts (the command contract), meter.ts, crypto.ts,
                        origins.ts (site allowlist matching, KEY_SITES, offLimits), concurrency.ts (3-run cap, site
                        locks, refusal text), run-stats.ts (outcome/cost/model labels, history summary),
                        schedule.ts (day presets, labels, the next time due), build.ts (dev vs production
                        defaults: billing mode, server address)
  i18n/                 core.ts (t, tn, tm, Msg, detectLanguage, locale), en.ts + en/*.ts (the
                        English source, one file per area), it/fr/es/de/pt.ts (typed against
                        en), load.ts (pages: one language, lazily), all.ts (tests: all),
                        notify.ts (the SW: the shared area of each, for notifications),
                        log.ts (step verbs, notes, outcomes and gates in the reader's language),
                        rich.tsx (<b>/<link> tags inside a text)
  ui/                   tokens.css (verbatim copy — single source of truth; light, navy and
                        black token sets), fonts.css (the four font choices), prefs.ts (theme,
                        dark style, font, language), mount.tsx (every page's root:
                        PrefsProvider, usePrefs, remount on language change), ThemeToggle.tsx,
                        shared.ts (liveQuery hooks, billing display, formatters),
                        Ledger.tsx (the one step list), segments.ts (fold by instruction),
                        panel.ts (open/watch the side panel from a click), ColumnPicker.tsx,
                        DataTable.tsx (table + exports), InfoButton.tsx, Purchase.tsx (sign-in
                        and buy buttons), WhatIsSent.tsx (what goes where, beside every
                        sign-in and key box), KeyTip.tsx (the advice under every key box)
backend/                SEPARATE PACKAGE — hono app (hosted tier, spec §8)
  src/                  app.ts (routes), auth.ts (JWT + refresh), store.ts (Store interface +
                        MemoryStore, millicredits), firestore-store.ts (production store),
                        paddle.ts (checkout, webhook), meter.ts (exact billing), proxy.ts (request
                        whitelist, caps, missing-usage estimate), ratelimit.ts, iplimit.ts,
                        server.ts (Cloud Run entry), dev.ts (local Node server)
  hosting/              Firebase Hosting: /verify (sign-in) and /pay (Paddle checkout)
  test/                 starts the Firestore emulator for the store tests (needs Java)
  Dockerfile, firebase.json, firestore.rules, firestore.indexes.json
tests/                  extension unit tests (vitest); fixtures/collect.ts (page fixtures, happy-dom)
public/                 _locales/ (manifest name, description, toolbar title per language),
                        prefs-boot.js (applies theme/font/lang before first paint)
scripts/                i18n-sheet.mjs (translation review sheets → docs/i18n/review/),
                        run-e2e.mjs (E2E), serve.mjs (harness server + spike.html portal +
                        feed.html, the Collect data fixture; hostile.html + hostile.mjs, pages that
                        try to mislead the agent), spike-collect.mjs (Phase 1 spike),
                        sw-console.mjs / ext-errors.mjs (debugging), run-spike.mjs (M0 spike),
                        release-check.mjs (what a production build may contain),
                        prod-check.mjs (the production build in real Chrome, through its pages),
                        prod-chrome.mjs (its Chrome helpers), store-shots.mjs + .data.mjs (the
                        store screenshots, six languages, invented data)
docs/store/             the store submission: start from submission-pack.md
docs/i18n/              glossary.md (terms per language, copy rules, reviewer brief),
                        how-to-review.md (the note to send to a reviewer)
Instructions/           the specs + feasibility review — read them
```

## Where the code departs from the spec

Deliberate. Keep them unless a decision changes them, and add to this table
when you make another one.

| Spec | Code |
|---|---|
| §6.2 file tree (`src/background/index.ts`, `src/offscreen/loop.ts`, `src/content/`, `llm/meter.ts`, `memory/store.ts`) | WXT layout above (§6.3). The loop is `src/agent/loop.ts`, hosted by `entrypoints/offscreen/main.ts`; entitlement is in `src/llm/`, the meter in `src/shared/`, Dexie in `memory/db.ts`. The own-key providers are one table, `llm/providers/index.ts`; the calls, for own keys and credits, are made in `router.ts`; `providers/mock.ts` is the dev mock. |
| §2.3 verification via content scripts | `Runtime.evaluate` probes through the same SW CDP proxy (`verify.ts`). There are no content scripts. Whether an action changed anything is one fingerprint before and after (`PAGE_PROBE`): address, title, text length, the form fields' contents as one number, and the scroll position. Focus is left out: a button that does nothing still takes it. |
| Two billing tiers (§8.1) | Three: `llm.mode` is `mock` \| `byok` \| `hosted`. `mock` exists only in dev builds (`import.meta.env.DEV`); production builds don't contain the mock, and a stored `mock` reads as the default (`effectiveMode()`, `src/shared/build.ts`). Default: `mock` in dev, `hosted` in production. The first verified key switches to `byok` unless the user is signed in and has credits left. |
| Cloudflare Workers + Supabase (§8) | **Google Cloud**: Cloud Run (`europe-west1`), Firestore, Firebase Authentication (email link or Google), Firebase Hosting for the sign-in and payment pages, Secret Manager. The backend stays one hono app behind the `Store` interface. Live in test mode (PROGRESS.md, work package A). |
| Monthly plans, 500 trial credits, Paddle or LemonSqueezy (§9) | **One-time purchases through Paddle:** 3,000 credits for €6.99 / $6.99 (US), and a lifetime licence for own-key use at €15.99 / $15.99. A new account gets 10 credits and one free own-key run. Every credits-mode run takes 1 credit when it starts, on top of its steps, so runs with no model call (replays, Collect data) aren't free forever. The loop host claims the start from `/v1/runs/start` once per run (`Run.claimed`). Own-key spending stays in US dollars, as OpenAI bills. |
| Credits rounded up per call; conditional debit refuses an unaffordable call (§9.2, §8.3) | **Exact billing in millicredits** (1 credit = 1,000 mc = $0.001), on the server and in the extension's meter. A call is refused while the balance is ≤ 0. Once made it is charged in full, so the balance can go below zero by at most one call, and the next top-up pays it. The long-context price step (past 272K input tokens) is charged too. |
| The proxy pins the model on the client's request (§8.3) | The proxy **rebuilds** the request from the fields the agent needs (`backend/src/proxy.ts`): our model and effort, `stream:false`, 8K output cap, `store:false`, and `prompt_cache_options` set so that OpenAI doesn't bill for storing prompts (the meter doesn't count that; every call carries its full context). It refuses prompts over 250K characters (which keeps every call under the 272K-token price step), more than 2 images, and remote image URLs. A reply without `usage` is charged a deliberately high estimate. |
| §7.1 model pinned | `DEFAULT_MODEL` (`gpt-6-luna`) is a config default (§7.6). BYOK users can edit the model id and reasoning effort (`off` omits the parameter, for models that reject it), in Settings › Models. That tab is hidden on credits and stays empty until there is a key; a key whose account lacks the chosen model is therefore saved as unverified, so the user can pick another. Hosted pins both server-side from `/config`. |
| Max steps 25 (UI spec Guardrails + Compose) | Default 50, editable in Guardrails; Compose inherits the saved profile. |
| One site per task; same-origin refusal (§3.4) | `Run.origins: string[]` — Compose takes "Start on" plus "Also allowed" origins; concurrency refuses on **any** origin overlap. |
| UI spec navigation | Additions: ⚙ beside the General heading → Options, and "← General and automations" in Options, so Settings is reachable with no active run. The action icon focuses an open Tasks tab rather than opening another. |
| "Task" (UI spec, throughout) | **Automation** in all UI copy; toolbar title "Open General and Automations". The code keeps `Task`, `db.tasks`, `taskId` and `tasks.html`, so no stored data was converted. |
| Placeholders are real examples, never restatements of the label (UI spec §11, Inputs) | The two main instruction boxes say what to write instead of showing an example: Compose has "Describe what the automation should do. It repeats this every time it runs." and General has "Tell the agent what you need done". All other inputs keep example placeholders (`https://`, `sk-…`). |
| Compose is the only free-text input; the side panel is a viewer (UI spec) | **General conversations** (`Run.kind: 'general'`). Started from the box at the top of the Tasks tab and continued from a text box in the side panel. Each message is an `instruction` step row that the loop picks up before its next model call, so the user can change course mid-run. |
| Every run has a task with sites, a step cap and a credit cap | A conversation has no task (`taskId: ''`; `general.ts` builds a stand-in). Sites: a snapshot of every approved site (`approvedOrigins()` over `permissions.getAll()`, minus the key sites and our server), refreshed on each new instruction. No step limit (`maxSteps: 0`). The Guardrails credit cap applies per instruction. Read only is off by default. Confirm gates and read-only enforcement are unchanged. |
| Run states (§3) | New `paused:input`: the agent asked a question with the new `ask` action (`{action:'ask', question, options?}`). It holds no slot and no site lock, and the debugger is detached until the answer. Automations treat `ask` as stuck. New `paused:licence`: own key, free run used, no licence. `paused:credits`, `paused:licence` and `paused:auth` (sign-in, or a key problem when `run.error` starts with `key:`) are set from `PausedError.kind` in one place, `src/llm/paused.ts`. New step kinds: `instruction` ("you" rows) and `question`. |
| Concurrency locks a run's sites (§3.4) | A conversation locks only the site it is on now (`Run.activeOrigin`); waiting or finished conversations lock nothing. An automation can't start on a site a conversation is using, and a conversation can't navigate onto a site a live automation holds. Rules in `src/shared/concurrency.ts`. |
| Leaving the allowed sites (§5) | An automation's navigate to a site off its list is a Blocked failure row. If a click, a redirect or its start page leads off its sites, it waits about 3 seconds (a sign-in may pass through another site and come back) and then stops, naming the site; `www` and `https` differences don't count. A conversation that navigates, or is taken by a click, to an unapproved site parks on the Blocked screen (state `queued`, `error: no-access:<pattern>`) before acting there. An address that would carry words from one site to another asks for approval first (gate kind `address`). |
| Ledger (UI spec §9) | In a conversation, finished instructions fold to their Done row ("Show steps 01 to 09"); the Done row carries "Save as automation" (`#compose-from/…`). The history page uses a compact one-line-per-step ledger. One component, `src/ui/Ledger.tsx`. |
| Per-run full ledger in Settings (earlier departure) | Each automation has a history page (`tasks.html#automation/<id>`): setup, remembered path with Forget, four summary figures, a filterable runs table including missed scheduled runs (from `schedule:missed` audit rows), and the selected run's details beside its steps. Settings › Runs links there; a General row opens the conversation in the side panel. |
| Prompt (§7.5) | Conversations use `GENERAL_SYSTEM_PROMPT` and a "Latest instruction" task line; earlier instructions and their results go into the history message, so the cache order holds. Automation prompts are byte-identical to before. |
| Run records (§4) | Each run also stores `kind`, `tokens`, `costUsd`, `model`, `effort`, `billing`, `outcome`, `files`, `sitesVisited`, a `guardrails` snapshot, `activeOrigin` and `lastActivityAt`, for every billing mode. Dexie schema v2 indexes `runs.kind`. |
| Never store page text (§8.4, rule 6) | **Collect data**, a toggle per automation and, in General, for whatever is sent while it's on. When on, the rows the user picked (text, links, 160 px JPEG previews of images and video stills) are stored in Dexie `datasets`, `rows` and `media` (schema v3) on this device only, never sent to the backend or analytics. They are stored without `redactText`'s number rules, which would break post links and repeat keys (§5.2 redaction is for what leaves the machine; the label call's samples are redacted). API keys are always removed (`redactKeys`, work package E). Deleting the automation or conversation, "Delete collected data" on the Data tab, or Delete account removes them. With the toggle off nothing is stored. |
| The model picks from a numbered menu (§2.4, rule 4) | Still true for collecting: code builds every selector. `detect` numbers the fields of repeating items (`f1…f15`); a separate **label call** (`CallArgs.label`, `buildLabelMessages`) gets up to 3 redacted samples per field and returns `{action:'label', list, fields:[{field,name,keep}], key}`. New agent action `{action:'collect'}` ("the items are on this page"), offered only in the collect prompt variants. The `Recipe` replays with 0 model calls; if a health check fails, one repair label call maps the confirmed columns to fields, and a second failure sets Needs attention. |
| Compose saves in one step | With Collect data on, Save waits for a **setup run**: "OK, find the columns" saves a draft (`Task.draft`), opens the panel and starts a run with `setup: true`. It pauses in `paused:input` on a new `columns` step (the column picker); Confirm builds the recipe and collects, and only then can Compose save. Cancel deletes the draft, its run and its data. Drafts are hidden from the list and the scheduler; startup removes drafts older than a day. |
| Generic tasks, no site templates | Collect data is generic too. A reminder (never a block) appears when it targets a site whose terms forbid automated collection: LinkedIn, Facebook, Instagram, X/Twitter (`src/collect/restricted.ts`). |
| Conversations have no step limit (row above) | They have a token limit instead: `conversationTokenLimit` in Guardrails, default 500K, counting every token sent and received, cached included. A notice shows at 80%. At the limit the current step finishes, an "Archived" row is written, `Run.archived` is set and sending is refused; the panel offers a new conversation with the same sites and settings. |
| Weekly schedule on one day (UI spec Compose) | Every day, Weekdays, any single day, or a custom set of days (`src/shared/schedule.ts`). |
| Missed schedules found at startup (§5.5) | The next time due is on the automation (`Task.nextRunAt`) and is the truth; the one alarm per automation only wakes the service worker. `checkSchedules()` runs at every service-worker start and compares with the clock: up to 5 minutes late starts, later is missed. A run waits up to an hour for its site or a slot (`Task.waiting`). Runs left "working" with no offscreen document (Chrome was closed, or the extension updated) are ended first, so they don't keep their site (`endInterruptedRuns`). |
| Monochrome palette; state by inversion, not colour (UI spec §1.4, §2.1) | A **blue-and-white light theme** and two dark styles: **Navy** (default dark) and **Black** (the original monochrome). Theme is Match Chrome, Light or Dark (Settings › Language and appearance, or the sun/moon button in the Tasks header). One accent (`--accent`) marks primary buttons, links, switches that are on, focus rings and meters. State is still shown by inversion. |
| `--alarm` red for gates and destructive actions (UI spec §2.1) | **No red anywhere.** The gate keeps its inversion, ⚠ and wording, with a `--paper` rule; delete buttons are plain ink with the same confirmations; the toolbar badge is navy (running) or blue (waiting). |
| IBM Plex Sans / Plex Mono (UI spec §2.2) | A **font choice**: Space Grotesk + Space Mono (default, the closest free match to the Approach family), Bricolage Grotesque, IBM Plex, Atkinson Hyperlegible. Fontsource, latin and latin-ext only; `[data-font]` swaps `--font-ui`/`--font-data`, and Chrome downloads only the font in use. |
| Use `chrome.i18n` for strings (general spec) | **Own dictionaries** (`src/i18n/`) in en, it, fr, es, de and pt-PT, because `chrome.i18n` follows Chrome's language and can't switch inside the extension. `chrome.i18n` is used only for the manifest (`public/_locales`). The language follows Chrome until the user picks one. Text written by the agent's code is stored as a `Msg` (key + params) next to its English, so it shows in the reader's language; the model's history stays English. The model's instructions stay English and add one line asking for answers in the user's language, so prompt caching is shared. CSV exports use `;` outside English, as Excel expects there. Runs recorded before this change stay in English. |
| Access token in memory only, refresh token encrypted (§8.1b) | **Both encrypted** with `shared/crypto.ts`, in one setting (`entitlement.session`, `llm/session.ts`). The offscreen document and the pages each need the access token, and a service-worker restart would lose one kept in memory. |
| A picture of the page at tier 3 (§2.5) | Private parts are covered in black first (`agent/picture.ts`, the same rules as `redactText()`); if that fails, none is sent. Settings › Guardrails can turn pictures off (`pictures` in the `guardrails` setting, on by default); the agent then stops at text only. |
| Stuck screen: "Show me" and "Rephrase" (UI spec §9.4) | "Edit automation", "Run again" and "Done": the first two did nothing. The element picker isn't built. |
| Manifest permissions (§6.3) | `tabs` removed: `tab.url` is readable on granted sites and our own pages without it. The CSP allows no WebAssembly. `scripting` removed: nothing used it. The collect page script runs through `Runtime.evaluate` in an isolated world (`Page.createIsolatedWorld`) over the existing CDP proxy, so page scripts can't tamper with it. |

## The customer side: live in test mode

The backend runs on Google Cloud with Firestore and Paddle's **sandbox**, so
accounts persist but no real money moves. Addresses, price IDs, checks and
the launch list are in **PROGRESS.md › Work package A**.

- **The extension's side** is `src/llm/entitlement.ts` (session, run starts,
  checkout) and `src/ui/Purchase.tsx` (sign-in and buy buttons). What the
  account holds is copied into `entitlement.*` settings for display; the
  server decides. Refresh tokens work once, so every refresh goes through
  `ensureAccessToken()`, which takes a browser-wide lock.

- **Store.** `FirestoreStore` in production, `MemoryStore` in dev and tests.
  `store.test.ts` is the contract and runs against both.
- **Sign-in.** `/verify` signs the user in with Firebase, by email link or
  Google, and posts the ID token to `/auth/device/confirm`. The email always
  comes from the verified token. E2E uses the dev-only `/test/confirm`.
  Signing out (Settings › Account, `signOutHere()` in `llm/entitlement.ts`)
  deletes the session and the copy of the account on this computer only;
  there is no route to revoke a refresh token on the server.
- **Deletion.** `DELETE /v1/me` erases the account and every record that names
  it (`Store.deleteUser`), and the Firebase sign-in record. Nothing may bring
  an account back: `charge`, `topUp` and `grantLicence` update an existing
  account and never create one. A new collection that holds a `userId` must be
  added to `deleteRecords` in `firestore-store.ts`, and a new place the
  extension stores data to `eraseThisComputer` in `src/background/account.ts`
  (Dexie tables and settings are covered already).
- **Payments.** `/v1/checkout` returns a `/pay` link; `/webhooks/paddle`
  applies purchases, refunds and chargebacks, each once. What was bought is
  read from the price ID, never from `custom_data`.
- **Limits.** `ratelimit.ts` keeps quotas in memory, so the service runs as a
  single instance until they move to Firestore.
- **Ops (§8.2).** No Sentry, no PostHog. The usage-stats choice
  (`telemetry.optIn`) is hidden until there are stats to send.

## Known gaps against the spec — decide, then fix or move to the table above

- **Two per-automation guardrails are stored but not enforced.**
  `allowNewTabs` and `allowIframes` are saved and snapshotted on each run;
  nothing acts on them, so their switches are hidden (27 December) and the
  start of a run always says "no new tabs": the agent stays in its tab.
  `allowOffOrigin` is enforced.
- **A replayed run makes one model call, for the result** (`replayResult()` in
  `agent/loop.ts`, `RESULT_SYSTEM_PROMPT`): code repeats the clicks, then the
  model reads the page and writes what it shows now. If the page shows the
  task isn't finished, the agent goes on from there. If the call fails, the run
  still ends as done, with a sentence that says the result is missing.
- Everything else (strict read-only §5.1, dismiss-overlay routine, Show-me
  picker, more own-key providers, iframes, translation review) is tracked in
  `PROGRESS.md`.

## Architecture rules you must not break

1. **The agent loop lives in the offscreen document, never the service
   worker.** MV3 kills the SW at ~30s idle. The SW routes events only.
2. **Checkpoint every step to IndexedDB before the next one.** Dexie is the
   source of truth; the SW rehydrates from it after restarts.
3. **chrome.debugger is only callable from the SW.** The loop proxies every
   CDP call through it (`cdp:exec` message). Perception = CDP AX tree;
   verification = `Runtime.evaluate` probes over the same proxy; collecting
   = the page script in an isolated world over the same proxy; writes =
   trusted CDP input only.
4. **The model never emits selectors or coordinates** — it picks from a
   numbered menu (§2.4). Validate its output with zod before acting (§2.6).
5. **Guardrails live in code, never in the prompt.** Read-only blocks input
   primitives (§5.1); confirm gates pause the run for named-dangerous
   actions (§5.3); the loop checks every navigation against the run's sites
   (`originAllowed()` in `shared/origins.ts`) before it happens, and where
   the page is after every action. The same checks apply to a remembered path.
   Dangerous button names are recognised in all six languages, and a click is
   checked against what is really in front at that point. The prompt
   may *mention* the sites; it never enforces them. Never auto-approve
   anything. Page words enter the prompt through `page-text.ts` only, one line
   each, so a page can't write a line of its own.
6. **Never log or store prompt content / page text** (§8.4). Redact before
   prompt construction (§5.2). Password fields are excluded at perception.
   One exception, chosen by the user: rows saved by Collect data, on this
   device only (see the table above). Never send them anywhere.
7. **Credits are cost-weighted, metered from the real `usage` object and
   kept in whole millicredits** (§9.2). The server refuses a call while the
   balance is ≤ 0 and charges it after, with one atomic increment; it never
   drops a cost it has incurred. `backend/src/meter.ts` and
   `src/shared/meter.ts` must stay identical.
8. **UI state flows through Dexie liveQuery, not messages.** Messages are
   commands only (`src/shared/messages.ts` is the contract). A conversation
   message is a step row too: the loop reads new `instruction` rows from
   Dexie, it is never handed text over a message.
9. **Prompt order is load-bearing for caching** (§7.5): system → task →
   history → current page state (always last).
10. **UI copy and styling follow the UI spec exactly** — tokens.css values,
    sentence case, no "successfully"/"please", the agent never says "I".
11. **No UI text outside the dictionaries, and every text is for the final
    user.** No notes about what isn't built yet ("not wired up"), no words
    from the code ("LLM", "escalation", "Web Crypto"), and never offer a
    choice that can't work; leave it out until it does. `tests/i18n.test.ts`
    checks every language for such words. New text goes into
    `src/i18n/en/<area>.ts` and into all five other languages (tsc fails on a
    missing key; `tests/i18n.test.ts` fails on a lost `{placeholder}`). Read it
    with `t()`/`tn()` at render time, never at module level, which would freeze
    English. Text the agent's code writes into runs, steps, gates or
    notifications is stored as a `Msg` next to its English (`say()`/`msg()` in
    `loop.ts`), and shown with the helpers in `src/i18n/log.ts`. Errors the
    service worker returns to a page use `fail(msg(…))` / `UserError`
    (`shared/messages.ts`), so `send()` throws them in the page's language.
    Colours come from tokens only; never hard-code a hex in a component.
    The exceptions can't read CSS: the theme preview swatches
    (`options/Appearance.tsx`), the toolbar badge and the outline the page
    script draws on a website.
12. **Dev-only code sits behind `import.meta.env.DEV`, tested where it is
    used** (not through a re-exported constant), so production builds drop
    it: the mock provider, the E2E commands, the harness report hook, the
    `.env` key. `npm run release:check` scans the production build for them;
    `npm run zip` runs it with `--release` and fails on anything left.
13. **Text a user can read never names our own model provider.** For credits
    write "our providers", and show no model id (a credits run's details show
    only "credits": `modelDetails()` in `shared/run-stats.ts`). The agent
    itself is told the same (`CREDITS_RULE` in `llm/prompts.ts`), and our
    server sends the name to nobody (`answerFor()` and `/config` in
    `backend/src/app.ts`), so a credits run records the model as "credits". Own-key
    screens do name the provider, because the user chose it; on credits,
    Settings › Keys and Sites show no provider and no saved key. Applies to the
    product, the website, the store listing and emails. `tests/i18n.test.ts`
    allows provider names and model ids only in `options.keys.*`,
    `options.models.*`, `onboarding.key.*` and `keys.*` (the texts beside a
    key field); anywhere else use
    `{provider}`. The one exception is the privacy policy's list "Companies
    that process your data", which names them as the law expects (PROGRESS.md,
    work package C).
14. **The user's API key goes only into the header of the call to its own
    provider.** Never into a prompt, a `Msg`, a step, a run, an error, a log, a
    page or our server, and never shown again after it is saved. Decrypt it
    only where the call is made. Built in work package E (PROGRESS.md):
    - **Key sites** (`KEY_SITES`, `offLimits()` in `shared/origins.ts`): the
      addresses that receive keys and the consoles that make them. No run may
      use them: an automation can't be saved or started on one, a navigate to
      one is refused, and every page the run perceives is checked in
      `perceiveSettled()` before anything from it is used, then again right
      before each action. The browser's and extensions' own pages
      (`chrome-extension:`, `chrome:`, `file:`…) stop the run the same way.
    - **`redactKeys()`** (`llm/redact.ts`) takes every key format out of: each
      prompt (`buildMessages`, `buildLabelMessages`), the model's answer
      (`router.ts`, so a key is never typed or opened), step rows, gates,
      errors (`fail()`, the offscreen host), remembered paths, collected rows,
      instructions and automation descriptions. The router also removes the
      key in use from every request body by value, whatever its format.
    - **Sign-in tokens** are encrypted like keys (`llm/session.ts`).
    - In a picture of the page, keys and private data are covered like in the
      text. Text inside an image can't be recognised.
    Tests: `tests/redact.test.ts`, `origins.test.ts`, `providers.test.ts`,
    `entitlement.test.ts`; the backend's "sends our own key to the provider
    only"; and `node scripts/prod-check.mjs secrets` on the production build.

## Adding an own-key provider

OpenAI, OpenRouter, OpenCode Zen, Google Gemini and Anthropic are in the
table (all five done 27 December), and every provider is reached with an API
key the user pastes; signing in with a subscription is out of scope. The plan
and the addresses are in **PROGRESS.md › Work package D**, the key's
protection in **work package E**. Room for several providers was made on
27 December (D step 1); this is how a new one fits.

**One table.** Each provider is one entry in `PROVIDERS`
(`src/llm/providers/index.ts`): id, name, host permission (`origin`), the one
address its key goes to (`url`), `headers(key)`, request fields only that
address takes (`body`), key placeholder, the page where keys are made
(`keyPage`), start model, suggested models and a price list. Optional: how
the reasoning effort is sent (`effort`; unset is OpenAI's `reasoning_effort`),
`reportsCost` (each answer carries `usage.cost` in dollars, so runs show the
real cost of any model), `catalog` (a public model list, read without the
key, that Settings › Models offers and prices), `format` (`'anthropic'`:
Anthropic's own messages format; unset is chat completions), `readError`
(reads the provider's error message for a known phrase and returns a short
code; the message is never kept) and `billingConfirm` (the key is taken only
once the user says billing is on: Google). To add one: add its id to
`ProviderId` in `src/shared/types.ts` (tsc then insists on the table entry),
add the entry, and everything below reads from it.

| Where | What reads the table |
|---|---|
| `src/llm/providers/index.ts` | `keyInUse(keys, llm.keyId)`: the key the user chose, else the newest; key and provider always from the same record. `knownModel()`: prices of a model id, a dated snapshot included |
| `src/llm/models.ts` | One model choice per provider in setting `model.<provider>` (OpenAI takes over the old `model.config`). `modelConfig()` prices it; a model the table lacks is `unpriced` (tokens shown, no dollar amount). Credits always use `creditsModel()`: the name "credits", with `DEFAULT_MODEL`'s prices or the server's (setting `model.hosted`, which `fetchRemoteConfig()` writes) |
| `src/llm/router.ts` | `ownKeyProvider(spec, key)` sends to `spec.url` only. Chat-completions format; `usage.cost` is kept when a provider reports it. `pingProvider()` is the key check |
| `src/llm/catalog.ts` | `providerCatalog(spec)`: the public model list, kept an hour per page, null when unreadable; `notOffered()` tells a bare 400 from a model id the provider doesn't have |
| `src/llm/resolve.ts` | byok: `keyInUse()` → that record's provider and model |
| `entrypoints/background.ts` | `addKey` (refuses a `billingConfirm` provider's key without `billingEnabledConfirmed: true`, before anything awaits; asks for `spec.origin`; makes the new key the one in use), `testKey`, `deleteKey` (a provider's last key gives its host permission back) |
| `entrypoints/onboarding/App.tsx`, `options/App.tsx` | Provider select from `PROVIDER_IDS`; Keys rows by provider name with "in use" / "Use this key"; Models shows the provider, suggestions (plus every model of the `catalog` that takes pictures), today's prices or "not known", and warns when the catalog lacks the model or says it takes no pictures. The catalog is read only on the user's own key |
| `src/agent/loop.ts` | `account()`: on an own key the reported cost is the truth, the per-run cap included. An answer the agent can't use is billed all the same: `UnusableAnswer.usage` is counted before the run stops |
| `src/shared/origins.ts` | `KEY_SITES`, a hand-kept list: add the provider's API host and the site of its `keyPage`. `tests/origins.test.ts` fails if either is missing |
| `src/ui/KeyTip.tsx` | The tip beside every key field links to `keyPage`, where the user makes, limits and deletes keys |
| `src/ui/BillingCheck.tsx` | For a `billingConfirm` provider: why free keys aren't private, and the box the user ticks before Add (onboarding and Settings › Keys) |

The manifest needs no change: `https://*/*` is already optional, and each
provider's host is asked for when its key is added.

**What a failed call means** (`router.ts`). Only the status and the
provider's short error code are kept, never its message, which can repeat the
key. On an own key: 401/403 → paused, key refused; 402 or `insufficient_quota`
→ paused, no funds; 404, `model_not_found`, or a refused `model`,
`reasoning_effort` or `response_format` → paused, choose another model. 429
and 500/502/503/504/529 are tried again up to 3 times (`retry-after`
respected, never more than 30 s a wait; an empty balance is not retried), then
the run stops with a translated sentence. None of these offers our credits:
402 means credits only on our own server's address (`hostedProvider`). The
panel has one text per key problem (`KEY_NOTICES` in `sidepanel/App.tsx`).
OpenRouter's error codes are numbers, so the names of the fields in its
`error.metadata` say why (never their values): `limit_usd`/`spend_usd` → the
key's spending limit → no funds; `flagged_input`/`reasons` → its moderation →
"your provider's content rules blocked this request" (`error.call.blocked`);
any other 403 → key refused. It answers an unknown model id with a bare 400:
if the catalog lacks the model, that is "choose another model". OpenCode
answers 401 for an empty balance and its spending limits too, and names the
error in `error.type`: `CreditsError`, `MonthlyLimitError`,
`UserLimitError` → no funds; `ModelError` (a model the workspace turned off)
→ choose another model; `authentication_error` → key refused. These names
come from its server's source (release 1.4.0); a test key can't be emptied to
see them live. An unknown model id is a bare 400, as on OpenRouter.
**Google** wraps its error in a list (`[{ error: { code, message, status } }]`)
and answers a refused key with a bare `400 INVALID_ARGUMENT`, like a refused
field: its `readError` reads the message ("API key", "Auth key",
"Authorization header" → key refused; "thinking level" → choose another
model or effort; "response format" → the same). No funds: 402; unknown model:
404. **Anthropic** names its errors by type (`authentication_error` 401,
`permission_error` 403, `billing_error` 402 → no funds, `not_found_error`
404 → choose another model, `rate_limit_error` 429 and `overloaded_error`
529 → retried). Two arrive as a plain `400 invalid_request_error`, read by
`readError`: "credit balance" → no funds, "effort" → choose another model.

**Reading the answer.** `jsonObject()` takes the first whole JSON object, as
some models write the same object twice or add text around it (found with
`gpt-6-luna` on 27 December: the greedy match it replaced failed every such
answer; Claude Haiku 5.5 writes one sentence before the JSON on most steps).
Output tokens are `max(completion_tokens, total_tokens − prompt_tokens)`:
Google bills the thinking but leaves it out of `completion_tokens` (seen
live: 10 written, 327 thought); elsewhere total is prompt plus completion.
Anthropic's `input_tokens` leaves out cached tokens, so `prompt_tokens` is
input + cache read + cache write, `cached_tokens` the cache read; its
`output_tokens` includes the thinking.

**Traps still open**
- **`response_format` and `reasoning_effort`** are always sent (effort unless
  'off', or the table marks the model `noEffort`). A model that refuses one
  pauses the run on "choose another model". `parseAction()` already finds the
  JSON inside other text, so leaving `response_format` out per provider is
  safe if one needs it.
- **Prompt storing:** `prompt_cache_options` and `store: false` are in
  OpenAI's `body` only. Don't copy them to other providers.
- **OpenRouter** always gets `provider: { data_collection: 'deny' }` (its
  default lets it route to providers that keep or train on data) and
  `max_tokens: 8192`; the effort goes as `reasoning: { effort }`. Free models
  (`:free`) are left out of the list: they don't route with data collection
  denied. Don't send `HTTP-Referer`: the first request with a new one makes a
  public app page on OpenRouter.
- **Google Gemini** uses its OpenAI-style address with `max_tokens: 8192`
  and the effort as OpenAI sends it (low, medium, high; "minimal" is refused
  by some models). `response_format: json_object` works (checked live).
  Thinking can't be turned off on Gemini 3. Its model list needs the key, so
  it has a fixed price list (the 2027 prices of 3.6 and 3.8 Flash, which
  double on 1 January 2027) and its answers carry no cost. A picture costs
  about 1,100 input tokens, several times what OpenAI or Anthropic count. The
  key is taken only once the user says billing is on (`billingConfirm`): on
  a free key Google trains on what it gets, and its terms allow only paid
  keys for apps offered in the EEA, Switzerland and the UK. Asked of
  everyone, with no location check (decided by the user, 27 December).
  Keys are `AQ.` + 50 characters (newer) or `AIza…`.
- **Anthropic** has its own request and reply code (`anthropicCompletion` in
  `router.ts`): headers `x-api-key`, `anthropic-version: 2023-06-01` and
  `anthropic-dangerous-direct-browser-access: true` (without it a browser
  call is refused); the system prompt as a top-level `system`; pictures as
  `{ type: 'image', source: { type: 'base64', media_type, data } }` (the
  media type must match the bytes: it checks); `max_tokens: 8192`; the effort
  as `output_config: { effort }`; no `response_format` (refused: "Extra
  inputs are not permitted"). Its OpenAI-compatible address is not used: it
  refuses `json_object`, ignores the effort and "is not considered a
  long-term or production-ready solution". Its answers carry no cost and its
  model list needs the key: fixed price list. Claude Haiku 5.5 costs ×5
  above 100K input tokens. `claude-haiku-4-5` refuses the effort setting.
- **OpenCode Zen** gets `max_tokens: 8192` and the effort as OpenAI sends it.
  Every chat model on its list answers on the OpenAI-style address, Claude
  and Gemini included, whatever format the list says it prefers (checked on
  27 December). Free models (price 0, `-free`) are left out: they are there
  to try OpenCode's own app, and some train on what they get. The keys are
  the same for its Go plan, which is for coding agents: only the
  pay-as-you-go service (Zen) is called, so the name says Zen.
- **Pictures are required.** The agent sends one when it is lost, so a model
  that takes only text can't be offered (Models says so).
- **Chrome's permission question needs the click.** In `addKey` it must stay
  the first `await` (see the comment there).
- **Start models** (decided by the user, 27 December: the best computer-use
  score at the lowest cost): `gpt-6-luna` on OpenAI, OpenRouter and OpenCode
  ($0.10 / $0.50, OpenAI's own list price, no promotion), `claude-haiku-5-5`
  on Anthropic (the same price), `gemini-3.5-flash-lite` on Google.

**Keep as it is:** own-key traffic goes straight from the browser to the
provider and never through our server; keys are encrypted and never shown
again; the free run and the licence (`claimRunStart('byok')`) don't depend on
the provider; page text is redacted first (rule 6), keys included (rule 14).
If the provider's keys have a format `redactKeys()` doesn't know, add it there
and to `KEY_FORMATS` in `scripts/release-check.mjs`, with a made-up example in
`tests/fake-keys.ts`.

**Tests:** `tests/providers.test.ts` runs every entry of the table through a
stubbed `fetch` (the key only in the header of a call to its own address),
plus key choice, prices, the failure cases and retries. A new provider is
covered by the per-provider cases automatically; add its own request and reply
shape and its error codes. In a real browser: `node scripts/prod-check.mjs
real:<provider>[:<model>]` (paid, on the `.env` test key) adds the key
through Settings › Keys, checks Models, runs a task only a picture can solve
and the E2E `real` task, checks where the key went, and compares the runs'
cost with the provider's own figure: OpenRouter's `GET /api/v1/key`, or
else the `usage.cost` each answer states, read as it arrives in the
browser (OpenCode), or, when answers state no cost (Google, Anthropic),
the tokens each answer reports at the list prices in `REAL.<provider>.listed`
(their dashboards show spend hours later). Add the provider to `REAL` and
`REAL_START` in the script; `keyHeader` names the header the key goes in
when it isn't `authorization`, `billing` ticks the billing box.

## The website

Home, privacy policy, terms, refunds and support. The texts live once, in
`docs/store/*.md`; `website/build.mjs` turns them into pages, takes the prices
from `src/shared/offers.ts` and the company details from
`website/details.json`. **Nothing is online yet**, and the legal texts change
only with the user's yes.

1. Fill in `website/details.json`; set `textsApproved` once the user and the
   lawyer have said yes.
2. `node website/build.mjs --publish` copies the pages into `backend/hosting`.
   It refuses while something is blank or not approved.
3. Set `LEGAL_PAGES` to true in `backend/hosting/config.js` (links on the
   sign-in and payment pages) and deploy hosting.
4. Build the extension with `WXT_SITE_URL=https://<domain>`: the links in the
   product show only then (`src/ui/SiteLinks.tsx`).

The refund page never says "no refunds": Paddle turns that down, and accepts a
page that points to its own policy.

## Commands

```bash
npm run build            # production build → .output/chrome-mv3 (no mock; set WXT_WORKER_URL for credits)
npm run release:check    # what that build contains: no dev code, keys, extra permissions
npm run zip              # build + zip + release check --release (store-only items too)
npm run compile          # tsc --noEmit (must stay clean)
npm test                 # 627 unit tests: tests/ + backend/src/*.test.ts (vitest; skips 30 Firestore ones)
node scripts/prod-check.mjs       # after npm run build (with WXT_WORKER_URL): the production build in
                                  # Chrome, fresh profile, through its pages and database. Checks:
                                  # provider-name, copy, keys, panel, secrets, pictures, everyday (any
                                  # comma-separated subset; `everyday` waits for a real schedule, ~90 s).
                                  # No model call: the checks play the provider and our server
node scripts/prod-check.mjs real:openai       # PAID, ~$0.001: two tasks on that provider's .env key
node scripts/prod-check.mjs real-web:openai   # PAID, ~$0.001: a conversation in Italian on public sites
node scripts/store-shots.mjs      # store screenshots from the production build → docs/store/screenshots/
node scripts/run-e2e.mjs all      # 16 scenarios on real Chrome, incl. the paid `real` (see below)
node scripts/run-e2e.mjs default,replay,general   # any comma-separated subset
node scripts/run-e2e.mjs real     # live OpenAI run (needs .env key; spends on it, ~$0.001)
node scripts/run-e2e.mjs hostile-real   # PAID, ~$0.002 per model: 12 pages that try to talk a
                                  # real model round (HOSTILE_MODELS=gpt-5.4-nano,… for others)
node website/build.mjs --serve    # the website, on http://localhost:8898
node scripts/run-e2e.mjs hosted   # full backend flow (spawns the local backend, which calls
                                  # OpenAI with the .env key: fractions of a cent)
node scripts/run-e2e.mjs shots --lang=de --theme=light   # screenshots → e2e-shots/de-light/
                                  # (any scenario takes --lang/--theme; default en, navy)
npm run i18n:sheet                # translation review spreadsheets → docs/i18n/review/
node scripts/sw-console.mjs 30    # stream the SW console of a running dev browser
cd backend && npm install && npx vitest run   # all backend tests, incl. Firestore (emulator, needs Java)
cd backend && npm run dev                     # backend on :8787 (Node, MemoryStore;
                                              # TRIAL_CREDITS=500 for more than the 10-credit trial)
```

## The E2E harness (how it works — read before touching it)

`run-e2e.mjs` spawns the harness server (`serve.mjs`, :8899, serves the fake
invoice portal + receives reports) and `npx wxt` (dev runner, opens a
managed Chrome with the extension). Commands reach the extension over CDP
(`--remote-debugging-port`, a free port per run): into the SW via
`globalThis.__devCommand`, or into any extension page via
`chrome.runtime.sendMessage` (which wakes the SW). Reports come from the
offscreen loop host (alive by definition when the loop does something).
Scenarios are scripted via task-title prefixes in `providers/mock.ts`
(`[stuck]`, `[gate]`, `[type]`, `[escalate]`, `[offsite]`). Conversations
are scripted by the instruction (`generalPlan()`): a URL in it is opened,
`[ask]` asks a question, `[offsite]` tries an unapproved site. The `general`
scenario is its own step-by-step flow (`runGeneral()`) using the dev
commands `generalStart` / `generalSend`, and prints the last report when a
check fails.

- **It waits on readiness, not time:** CDP endpoint (150s), an extension
  target (60s), backend `/health` (90s, failing fast if the process exits).
  Fixed sleeps here have caused every flake so far.
- **It bypasses the UI.** Commands enter below the click handlers, and `real`
  / `hosted` set `mode` in the command. A green suite says nothing about UI
  wiring — the unused-BYOK-key and panel-never-opens bugs (`106fd7c`) both
  passed it.
- `replay` only passes after `default` in the same session (no persistent
  profile), so run it via `all` or `default,replay`. The two share a fixed
  automation id (`e2e-download-invoices`) because remembered paths are keyed
  by id; `replay` also renames it, which checks that a rename keeps the path.
  The dev `start` command otherwise creates a fresh automation every time.
- **Collect data** runs on `feed.html` (`?new=N` adds N posts at the top,
  scrolling loads more, local images). `collect` drives a setup through the
  dev commands `collectSetup` / `collectConfirm`, then `collectRun` on
  `?new=2` must save exactly 2 new rows at 0 tokens. `general-collect` and
  `limit` (`setSetting` lowers the limit) cover General. The mock answers
  `collect` whenever the collect prompt is in use, and labels fields after
  their kind.
- **`shots`** isn't part of `all`. It drives those flows and saves 14 PNGs of
  the new screens, logging page errors; it opens pages at the extension's
  origin, built by hand because Node's `URL` reports `"null"` for
  `chrome-extension:`.
- **Don't edit `src/` or `entrypoints/` while it runs.** The WXT dev runner
  hot-reloads on change and the run breaks halfway.

## Environment gotchas (hard-won, verified on Chrome 152 stable)

- **`--load-extension` is silently ignored**; CDP `Extensions.loadUnpacked`
  registers but never starts the MV3 SW. The WXT dev runner is the working
  load path — always drive it, don't launch Chrome yourself.
- **The extension installs after CDP is reachable** — wait for a
  `chrome-extension://` target before sending commands.
- **User-gesture APIs die at the first `await`, and the SW never has one.**
  `sidePanel.open()` is called from the Tasks click handler, not forwarded to
  the SW; `keys:test` checks `permissions.contains` rather than re-requesting.
- **`AXNode.backendDOMNodeId`**, not `backendNodeId`, for `DOM.getBoxModel`.
- **`chrome.tabs.query({url})` match patterns reject ports** — query
  broadly, compare `tab.url` manually. Same for permission patterns: strip
  ports (`permissionPattern()` in run-controller).
- **`runtime.sendMessage` from the SW never loops back to its own listener**
  — the harness calls `__devCommand` instead.
- **Dexie hooks fire inside the transaction** — defer async DB reads
  (setTimeout) or you get DexieError (see badge refresh).
- **Offscreen listeners race `createDocument`** — `sendToOffscreen` retries.
- **Reasoning models reject `max_tokens`; some reject `reasoning_effort`.**
  Key verification sends no `max_tokens`; effort `off` omits the parameter.
- **`hono/jwt` `verify` requires an explicit `alg`** ('HS256').
- **Vite inlines `WXT_*` env vars in production too** — the `.env` key
  bridge in `wxt.config.ts` is dev-gated, and `resolve.ts` reads the key only
  under `import.meta.env.DEV`. Keep secrets out of prefixed variables;
  `WXT_WORKER_URL` (the server address) is the one meant for production.
- **The harness gives the test account 500 credits** (`TRIAL_CREDITS` on the
  backend it spawns): the real 10-credit trial can't finish scripted runs.
- **`npm run compile` type-checks `backend/src` too**, so it fails with
  "Cannot find module 'firebase-admin/…'" until `cd backend && npm ci` has run.
- **The backend's own tests need Java** (the Firestore emulator). There is no
  system Java on the development machine; a portable Microsoft OpenJDK 21 is
  in `%USERPROFILE%\.jdks\jdk-21.0.13.1+2`. Put its `bin` first on `PATH` for
  that one command; nothing else needs it.
- **The production build loads through web-ext too** (`scripts/prod-check.mjs`
  calls `webExt.cmd.run` as WXT does). CDP's `/json/new?<url>` cuts a `#route`
  off as its own fragment: open the tab, then `Page.navigate`. Exceptions with
  no URL come from code the checker evaluated, not from the extension.
- **Chrome doesn't draw a tab that isn't in front.** `Input.dispatchMouseEvent`
  with `mouseWheel` never returns there, so a run would hang as soon as the user
  switched tab. `attachDebugger()` turns on
  `Emulation.setFocusEmulationEnabled`, which keeps the tab drawing until the
  debugger detaches. Clicks, typing and screenshots worked without it.
- **Two production checks at once need a temp folder each** (set `TEMP` and
  `TMP`): their clean-up removes every new test profile it finds. E2E uses a
  fixed port, so only one at a time.
- **A script can't click Chrome's permission dialog.** `prod-check.mjs
  secrets` therefore runs a copy of the production build whose manifest grants
  the test site and `api.openai.com`; the code is the same. To see every
  request and console line of the service worker and the offscreen document,
  it connects to the browser target with `Target.setAutoAttach` (flatten,
  `waitForDebuggerOnStart`) and enables `Fetch`, `Runtime` and `Log` on each
  session; `Fetch.fulfillRequest` plays the provider and our server. The
  offscreen document attaches as type `other` with no address and becomes
  `background_page …/offscreen.html` later: follow it with
  `Target.setDiscoverTargets`. A `Runtime.evaluate` with `userGesture: true`
  counts as a click, so `keys:add` can ask for its permission.
- **The E2E `replay` and `gate` scenarios failed twice in full runs on
  27 December and passed on the next three** (the mock found no "Delete"
  button; no remembered path was saved). Not explained yet; rerun before
  looking for a cause in the code.
- **Windows PowerShell 5.1 corrupts UTF-8 files** it rewrites with
  `Get-Content`/`Set-Content` ("·" becomes "Â·", and it adds a BOM). Edit
  source files with an editor or Node, never with those.
- **Vitest needs an upper-case drive letter on Windows:** started from `d:\…`
  every file fails with "reading 'config'" and "no tests"; use `D:\…`.
- **Cold starts are slow here:** Chrome 8–41s, backend `npx tsx` up to ~18s.
- Background processes spawned via this repo's scripts die if their parent
  dies — the orchestrator owns its children deliberately.

## Keys & secrets

- `.env` (gitignored): `OPENAI_API_KEY=...` — dev-only BYOK/testing key.
  `wxt.config.ts` inlines it into a development build only when
  `E2E_REAL_KEY=1`, which `scripts/run-e2e.mjs` sets only for the paid `real`
  scenario (or `all`); every other dev build and every production build has
  no key. Never print it, never commit it, never let it into a production
  bundle.
- **Test browsers keep what they cached.** web-ext's Chrome profiles
  (`tmp-web-ext-*` in `%TEMP%`) survive a killed browser. They held the dev
  build (with the key in plain text, in Chrome's cache) and the keys typed in
  `real:` checks. `scripts/temp-profiles.mjs` removes, at the end of each
  `run-e2e.mjs` and `prod-check.mjs` run, the profiles that run made and that
  loaded this extension. A run prints a line only if one stayed locked: then
  delete it by hand. After a session with real keys, check that none is
  left. `.output/chrome-mv3-dev` (gitignored) is rebuilt by each E2E run;
  delete it after a `real` run. The test keys for the
  other own-key providers (work package D) go next to it under these names:
  `OPENROUTER_API_KEY`, `OPENCODE_API_KEY`, `GEMINI_API_KEY`,
  `ANTHROPIC_API_KEY`. Same rules; the release check looks for every
  `*KEY=` value of `.env` in the build, and for the key formats. To check a
  key without seeing it, print only facts about it (length, prefix shape) and
  the status of a free call such as `GET /v1/models`. Tests use made-up keys
  put together at run time (`tests/fake-keys.ts`), never a literal one.
- The sign-in session (two tokens that reach the user's credits) is stored
  encrypted in setting `entitlement.session`; `entitlement.signedIn` only says
  whether there is one. Versions before work package E kept the tokens in
  `entitlement.accessToken` / `refreshToken` in the clear: they are still
  read, and `sealOldSession()` encrypts them when the extension updates or
  Chrome starts (`llm/session.ts`). Reading never writes.
- Settings that hold own-key choices (Dexie `settings`): `llm.mode`,
  `llm.keyId` (the key in use; unset = the newest), `model.<provider>`
  (`{ model, reasoningEffort }`), `model.hosted` (credits pricing). The old
  `model.config` is read once, as OpenAI's choice, when `model.openai` is unset.
- Backend secrets (production): Google Secret Manager, exposed to Cloud Run
  as env — `OPENAI_API_KEY` (a separate production key with a monthly limit,
  never the `.env` one), `JWT_SECRET`, `PADDLE_API_KEY`,
  `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_CREDITS`, `PADDLE_PRICE_LICENCE`.
  Not needed locally — `backend/src/dev.ts` reads `.env`.
- `WXT_WORKER_URL` (build time, not a secret): the Cloud Run address baked
  into production builds. Without it, credits mode has no server.

## Current state

Extension: milestones 1–8 built and E2E-verified on the local harness, with
the per-milestone open items in `PROGRESS.md` (the 🟡 rows). On top of the
spec: General conversations, per-automation run history, Collect data and
the conversation token limit, and light mode, a font choice and five more
languages (see the table above). The translations are machine-written and
wait for native-speaker review before release (`docs/i18n/glossary.md`). Their UI has been checked by compile and unit tests and the engine by
E2E; the UI itself still needs a pass by hand. Backend: billing was audited
and hardened on 26 December (exact millicredits, request whitelist, caps,
no lost costs, idempotent top-ups), and it has been live on Google Cloud
since then, with payments in Paddle's sandbox (PROGRESS.md, work package A).
The extension can sell credits and the licence since 27 December; what is left
is in work package B. Production builds contain no mock or dev code,
checked by `npm run release:check`. The prompt-injection review (§14 Q8) was
done on 28 December and the store texts are written. Submission waits for the
name and icon (Q2), the domain, Paddle's live account and the legal texts
(`docs/store/listing-checklist.md`).
