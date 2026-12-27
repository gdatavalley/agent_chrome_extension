# Progress

Status as of 27 December 2026: the Google Cloud backend is live with Paddle's
sandbox, and the extension has its buying screens, on branch
`google-cloud-backend` (not merged into main).
Verification: `npm run compile` · `npm test` (384 unit tests, extension and
backend together; 30 of them need the Firestore emulator and are skipped
here) · `node scripts/run-e2e.mjs all` (14 scenarios, incl. the
paid `real`) · `npm run release:check` (production build contents) ·
`cd backend && npx vitest run` (all 126 of the backend's; starts the emulator,
which needs Java).

## Next up

### Work package A — Google Cloud backend (built, live in test mode)

**What's live**

| | |
|---|---|
| Server (`WXT_WORKER_URL`) | https://backend-883243986945.europe-west1.run.app |
| Sign-in and payment pages | https://linear-time-518920-c0.web.app (`/verify`, `/pay`) |
| Google Cloud project | `linear-time-518920-c0`, everything in `europe-west1` |
| Paddle | **sandbox**: no real money moves |
| Credits price (sandbox) | `pri_01mat9a69kf5xs9sj0dmwgknmp` |
| Licence price (sandbox) | `pri_01mat9a74ntawyf4k477aw1f78` |

**Checked on the live service, 26–27 December**
- `/health` answers `ok`; `/test/*` routes answer 404.
- Sign-in from the extension works by email link and with Google.
- A credits-mode run was charged 8.326 credits for 6 calls, which matches
  OpenAI's token counts at our prices.
- A sandbox purchase added 3,000 credits once, about 4 seconds after the
  payment. A licence purchase set `licence`. Replaying both webhooks changed
  nothing.
- Full refunds of both took back the 3,000 credits and the licence, within a
  second or two of Paddle approving them. Replaying those changed nothing.
- **Not checked live:** a partial refund and a chargeback (unit tests only),
  and a model call since prompt storing was turned off (checked with one real
  call through the local server).

**Changed from the brief**
- **Google sign-in** is offered next to the email link.
- **Checkout address:** Paddle refuses `checkout.url` for a domain it hasn't
  approved, sandbox included, so the server uses the account's default
  payment link (`/pay`).
- **No stored prompts:** `proxy.ts` sends `prompt_cache_options:
  { mode: 'explicit' }`. OpenAI had been billing most input at 1.25× to save
  it for reuse, which `meter.ts` doesn't count: up to $0.58 a pack, with
  nothing reused. The agent sends its full context with every call, so it
  loses nothing.
- **Alerts** exist in Google Cloud but send no email yet.
- **Firestore delete protection** is on. There are no backups and no
  point-in-time recovery, so a deleted account is gone; turning either on
  means saying in the privacy policy how long copies stay.
- **Permissions:** `backend-run` reads and writes Firestore, and through the
  custom role `deleteSignInRecords` may delete a Firebase sign-in record and
  nothing else there.

**Before launch**
- An own domain for both pages and the sign-in emails, which land in spam
  today.
- Paddle's live account: approval of that domain, live products, webhook,
  keys and client token, then `PADDLE_ENVIRONMENT=live` on Cloud Run and
  in `backend/hosting/config.js`.
- The seller name customers see at checkout is "Singularity".
- An email address for the alerts.
- Chargebacks that are reversed are only logged; give the purchase back by
  hand.

The brief it was built from follows. The endpoints are the contract with the
extension.

**Goal.** Deploy `backend/` so the hosted tier works for real customers:
accounts and balances that persist, a verified sign-in, and payments.

**Decided — don't revisit**
- **Hosting:** Cloud Run in `europe-west1`; Firestore (Native mode, Standard
  edition, same region); Firebase Authentication with email-link sign-in;
  Firebase Hosting for the sign-in page (the marketing site comes later);
  Secret Manager. The project is on the Blaze plan; set a budget alert.
- **Payments:** Paddle, as merchant of record (it handles EU VAT and US
  sales tax). Use its sandbox first. Lemon Squeezy was rejected.
- **Products, one-time purchases only:**
  - a credit pack of 3,000 credits for €6.99, or $6.99 in the US;
  - a lifetime licence for using your own key, €15.99, or $15.99 in the US.

  US prices are Paddle country overrides on the EUR price.
- **Free use:** every new account gets 10 credits for credits mode and one
  free run for own-key mode.
- **Minimum charge:** every credits-mode run costs at least 1 credit, charged
  when it starts. Runs that make no model call (remembered-path replays,
  Collect data) would otherwise be free forever. An own-key run needs the
  licence or the unused free run.
- **Units:** balances, charges and the ledger are whole **millicredits**
  (1 credit = 1,000 mc = $0.001 of model cost). The API reports credits as
  mc ÷ 1000.

**Already done in `backend/src` — keep it as it is**
- **`Store` interface (`store.ts`):** `charge()` always applies and may take
  the balance below zero, because the provider has already billed us.
  `topUp()` is idempotent per payment reference. `MemoryStore` is the
  reference implementation; `store.test.ts` is its contract.
- **The model proxy (`app.ts` + `proxy.ts`):**
  - refuses the call while the balance is ≤ 0;
  - rebuilds the request from whitelisted fields, with our model and
    effort, `stream:false`, `max_completion_tokens` 8000 and `store:false`;
  - caps prompts at 250K characters and 2 inline images;
  - charges the exact cost from `usage`, or a deliberately high estimate
    when `usage` is missing;
  - writes a metadata-only ledger row.
- **Billing (`meter.ts`):** exact billing in millicredits, including the
  model's long-context price step past 272K tokens.
- **Limits (`ratelimit.ts`):** the daily spend ceiling blocks further calls.
- **Production lock:** `/auth/device/confirm` refuses with 501 in
  production. It used to accept any email unverified, which allowed taking
  over any account and creating unlimited trial accounts. `/test/*` routes
  exist only in development.
- **Device-code sign-in and tokens (`auth.ts`):** a 15-minute HS256 access
  JWT and a 30-day refresh token, rotated on use and stored hashed. The
  extension already speaks this protocol.

**To build**
1. **`FirestoreStore implements Store`** (`backend/src/firestore-store.ts`).
   - **Data model:**
     - `users/{id}`: `email`, `firebaseUid`, `createdAt`, `balanceMc`,
       `plan` (`trial` | `credits`), `licence` (`{ reference, purchasedAt }`
       or null), `byokFreeRunUsed`
     - `deviceCodes/{deviceCode}`: `userCode` (queried), `userId`, `status`,
       `expiresAt`, `createdAt`
     - `refreshTokens/{tokenHash}`: `userId`, `expiresAt`
     - `payments/{reference}`: `userId`, `product`, `amountMc`, `createdAt`
     - `ledger/{auto}`: the `LedgerRow` fields. Metadata only, never prompt
       content.
   - **How each operation works:**
     - `charge` = `FieldValue.increment(-costMc)`. It's atomic, needs no
       transaction, and may go negative.
     - `topUp` = a transaction: if `payments/{ref}` exists, return
       `applied:false`; otherwise create it and increment the balance.
     - `createUser` is idempotent by email.
     - `consumeRefreshToken` reads and deletes in one transaction.
   - **TTL policies** on `deviceCodes.expiresAt` and
     `refreshTokens.expiresAt`.
   - **Tests:** make `store.test.ts` run against both stores, Firestore on
     the emulator.
2. **The Cloud Run service.**
   - `backend/src/server.ts`: `@hono/node-server` on `process.env.PORT`,
     `environment: 'production'`, `FirestoreStore`, secrets from env, and
     `verifyUrl` = the Hosting origin.
   - Compile with `tsc` to `dist/`; `tsx` is a dev dependency only. Add a
     Dockerfile (node 22 slim).
   - **Settings:** min 0 and **max 1 instance** (the rate limiter and daily
     ceiling are in memory, so raising this needs them moved to Firestore
     first), concurrency 80, 1 vCPU, 512 MiB, request-based billing,
     120 s timeout. Model calls take 2–10 s.
   - Delete the Cloudflare and Supabase leftovers: `src/index.ts`,
     `wrangler.toml`, `schema.sql`, the `deploy` script, and the `wrangler`
     wording in `package.json`.
3. **The sign-in page** at `{hosting}/verify?code=XXXX-XXXX`.
   - The page asks for an email and sends a Firebase email link. On
     return it signs in and POSTs `{ user_code, id_token }` to
     `{server}/auth/device/confirm`.
   - **The server side of it:** `firebase-admin` `verifyIdToken`, require
     `email_verified`, take the email from the token and never from the
     body, then `createUser` and confirm the device code. Keep today's
     body-email behaviour outside production (E2E uses it).
   - **Abuse limit:** a per-IP limit on `/auth/device` and on
     confirmation, for example 10 per hour.
   - **Page copy:** English only for now, sentence case, no exclamation
     marks.
4. **Entitlement endpoints.** This is the contract with the extension;
   work package B builds the UI.
   - **`GET /v1/me`:** returns `{ user_id, plan, credits_remaining,
     licence: boolean, byok_free_run_available: boolean }`. It keeps
     today's fields.
   - **`POST /v1/runs/start`** with body `{ mode: 'hosted' | 'byok' }`.
     - **Credits mode:** if `balanceMc` ≤ 0, return 402
       `{ error: 'insufficient_credits', offer: 'credits' }`. Otherwise
       charge 1,000 mc with a ledger row whose model is `run-fee`, and
       return `{ credits_remaining }`.
     - **Own-key mode:** with the licence, return 200. If the free run is
       unused, set `byokFreeRunUsed` in a transaction and return
       `{ free_run: true }`. Otherwise return 402
       `{ error: 'licence_required', offer: 'licence' }`.
   - **`POST /v1/checkout`** with body `{ product: 'credits' | 'licence' }`
     (signed in). Create a Paddle transaction with
     `custom_data: { user_id, product }` and return
     `{ url: transaction.checkout.url }`.
   - **`GET /offers`** (public): returns `{ credits: { credits: 3000,
     eur: 6.99, usd: 6.99 }, licence: { eur: 15.99, usd: 15.99 } }`.
     `GET /config` stays the model price config.
5. **`POST /webhooks/paddle`.**
   - **Signature check:** verify `Paddle-Signature` (HMAC-SHA256 of
     `ts:rawBody` with the webhook secret) and reject more than 5 minutes of
     clock skew.
   - **`transaction.completed`:**
     - credits: `topUp(user, 3_000_000 × quantity, transaction.id)` and set
       `plan` to `credits`;
     - licence: set `licence`, made idempotent through
       `payments/{transaction.id}`.
   - **An approved refund or chargeback adjustment:**
     - credits: charge back the refunded credits, even if the balance goes
       negative;
     - licence: clear it.
   - **Other events:** answer 200 quickly; answer unknown events with 200
     too.
6. **Secrets.** Secret Manager, exposed as env:
   - **`OPENAI_API_KEY`:** a new production key, not the developer's `.env`
     key, with a monthly budget limit set in OpenAI;
   - **`JWT_SECRET`:** 32 or more random bytes;
   - **Paddle:** `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`,
     `PADDLE_PRICE_CREDITS`, `PADDLE_PRICE_LICENCE`.

   Firebase uses the service's default credentials, with no key file.
7. **Ops.** A billing budget alert, for example €20 a month. Log-based
   alerts on `upstream reply had no usage` and on 429s from
   `daily spend ceiling`.

**Done when**
- `cd backend && npx vitest run` passes, including the store contract on
  the emulator.
- **On the deployed service:**
  - `/health` answers `ok`.
  - Signing in from an extension built with
    `WXT_WORKER_URL=https://<service>` completes through the `/verify` page.
  - A credits-mode run is charged.
  - A Paddle sandbox purchase adds 3,000 credits once, even when the
    webhook is replayed.
  - A licence purchase sets `licence`.
- **Report back:** the service URL (it becomes `WXT_WORKER_URL`), the
  Hosting URL, and the Paddle sandbox price IDs.

**Leave alone:** the extension (`entrypoints/`, `src/`), and the billing
rules in `meter.ts` and `proxy.ts`.

### Work package B — buying from the extension

**Built, 27 December** (not yet used with a real Paddle checkout from the
extension's own buttons)
- **Run start.** The loop host asks `/v1/runs/start` once per run, before the
  first step (`claimStart` in `entrypoints/offscreen/main.ts`). The run
  records the mode in `Run.claimed`; carrying a conversation on is not a new
  start, taking a run up again in the other mode is. On credits the start
  costs 1 credit **on top of** the steps, so a task whose steps use 8.3
  credits costs 9.3.
- **Paywall** in the side panel, on `paused:credits` and the new
  `paused:licence`: a buy button, then it waits for the payment by asking
  `/v1/me` every 4 seconds, then Resume. A run refused before its first step
  starts from the top. Settings › Spending has the same buttons.
- **Sign-in** is one component (`src/ui/Purchase.tsx`) in onboarding, the
  side panel, Spending, Keys and Account. Own-key users sign in too. A key
  that is missing or refused now says so instead of asking to sign in.
- **Balance:** "2 of 10 credits" on trial, "3,002 credits" once bought. It is
  asked for again after every run and whenever a page that shows it opens or
  comes back into view; before, only at sign-in. The "more tasks" estimate is
  left out when it would round to 0.
- **Prices** come from `/offers`: euros, or dollars when the computer's time
  zone is in the US. Paddle decides the real one at checkout.
- **When our server is down**, a paid licence keeps working. Anything else
  stops with "Our server didn't answer".
- **Fixed on the way:** a credits run kept the 15-minute access token it
  started with, so a task running past it was paused with "Your session
  expired". The token is now asked for at every call. Two pages refreshing at
  the same moment could sign the user out; one now waits for the other.

- **Delete account** (Settings › Account) erases everything. Decided on
  27 December: unused credits and the licence are lost, with no refund, and
  the page and the confirmation both say so.
  - Our server goes first (`DELETE /v1/me`): the Firebase sign-in record,
    then sign-in codes, sessions, payments and the ledger, then the account.
    If any of it fails, nothing on the computer is touched and the user can
    ask again.
  - Then this computer: every run is stopped, every table, setting, alarm and
    granted site is cleared. Language and appearance stay.
  - Signed out, the button only clears this computer, and says so.
  - A payment, refund or model call that ends after the deletion doesn't bring
    the account back. A payment made after it is logged as "needs a manual
    look": refund it in Paddle.
  - The same email can sign up again, with a new 10-credit trial and a new
    free own-key run: remembering who deleted an account would mean keeping
    data about them.
  - **Not checked live:** the first real deletion.

**Still to do**
- **Support email**, for someone who deletes an account with a large balance
  (planned by the user).
- **Sign out** button: there is none.
- **Lost reply on the free run:** if the connection drops while the server
  answers an own-key start, the free run is used without a run. Fixing it
  needs a run id in `/v1/runs/start`.
- **Providers and store documents:** the "We handle it" text says "our
  providers" and that they don't train on the page. The privacy policy still
  has to name each one, plus Google (Firebase, Cloud Run) and Paddle as
  processors. A new provider must also not train on API data.
- **Tokens:** move the refresh token to encrypted storage and the access
  token to memory only (known gap below).
- **Own-key calls to OpenAI** (`src/llm/router.ts`): add the setting that
  turns off stored prompts, as the server now does. These users pay OpenAI
  up to about 19% more than they need to, and our spending figures don't
  show it.
- **Packaging:** build with `WXT_WORKER_URL`; `npm run zip` must then pass
  the release check.

## Pricing check (26 December)

**Cost per step.** Measured on real pages with the production prompt and
`gpt-5.6-luna` at low effort:

| Page | Elements | Input tokens | Output (reasoning) | Credits |
|---|---|---|---|---|
| Hacker News, steps 1 and 4 | 163 | 1,867–1,890 | 71–741 (50–626) | 0.46–1.27 |
| GitHub trending | 161 | 1,790–1,813 | 186–198 | 0.58–0.60 |
| BBC News | 118 | 2,523–2,546 | 197–312 | 0.75–0.88 |

Wikipedia didn't load in the headless browser and is left out.

- **Average:** about 0.75 credits a step, so the 10-credit trial is about
  13 steps (one short run) and a 3,000-credit pack about 4,000 steps.
- **Caching:** `cached_tokens` arrives as `prompt_tokens_details.cached_tokens`,
  and reasoning tokens are billed as output. No call was cached, because
  the prefix that repeats between steps (system and task) is about 300
  tokens, under OpenAI's 1,024-token minimum. OpenAI still billed most input
  at 1.25× to store it, so the server turns storing off (27 December). Worth
  another look if that prefix ever passes 1,024 tokens.
- **Cost of the checks:** the whole measurement and the `real` run cost
  $0.0054.

**Profit per €6.99 pack**, with all credits used, €1 = $1.10 and Paddle's
5% + €0.50:

| | Germany (19%) | Italy (22%) | Hungary (27%) |
|---|---|---|---|
| VAT | −€1.12 | −€1.26 | −€1.49 |
| Paddle fee | −€0.85 | −€0.85 | −€0.85 |
| OpenAI cost ($3.00) | −€2.73 | −€2.73 | −€2.73 |
| Cloud Run, only past the free tier | up to −€0.25 | up to −€0.25 | up to −€0.25 |
| Profit | €2.05–2.30 | €1.90–2.15 | €1.68–1.93 |

- **US at $6.99:** sales tax is added at checkout, so profit is about
  $2.90–3.15.
- **Licence:** €11.30–12.15 profit per sale.
- **Trials:** about €0.009 per sign-up that uses all its credits.
- **Unused credits** are extra profit.
- **Paddle's fee:** the sandbox took €0.82 on the €6.99 pack and €1.27 on
  the licence (5% plus about €0.48), which leaves €4.91 and €11.84 after
  Italian VAT. Confirm it on the live account.
- **Firestore** runs to about €0.01 per pack.

## By milestone (spec §13)

✅ = everything in the milestone's §13 scope is built. 🟡 = the core is built
and verified; the items marked **Open** are §13 scope still missing.

| Milestone | Status | Evidence |
|---|---|---|
| **0 — Benchmark harness** | 🟡 Spike done | 3-step pipeline verified on real Chrome (SPIKE.md). Model-side checks done 26 Dec: `cached_tokens` shape confirmed, low reasoning effort accepted, step cost measured (above). **Open:** the 20-task suite on vertical sites (awaits §14 Q1). |
| **1 — Skeleton** | ✅ Done | Spec-compliant manifest (empty `host_permissions`, optional per-site grants, side panel, options-in-tab, offscreen, alarms, kill-switch command, CSP), Dexie schema, checkpoint-every-step from day one, tokens.css + bundled fonts. |
| **2 — Perceive & act** | 🟡 Done + E2E | AX-tree trim/index with depth walk, password-field exclusion, `getBoxModel` → trusted CDP input, mutation-probe verification with 800ms wait-retry, submit-control detection, wait-retry on initial perception. The element menu is now capped (names at 200 characters, the menu at 60K) so a long feed can't make one step expensive. **Open:** no deterministic dismiss-overlay routine. |
| **3 — Tier 2 + Tier 5** | 🟡 Done + E2E | Agent loop in the offscreen document, zod-validated action protocol, cache-ordered prompts, side-panel ledger with all run states, kill switch, badge sync. **Open:** Show me resumes the run; the pick-an-element overlay (UI §9.4) is not built. |
| **4 — Tasks tab & guardrails** | 🟡 Done + E2E | Automation library/compose/edit/schedule, multi-origin automations, runtime permission grants + Blocked flow, read-only action-layer blocking, code-enforced confirm gates, site allowlist enforced in code on every navigation, redaction, audit log, all 8 Options sections. **Open:** per-site network hardening (§5.1 secondary layer; only the `strictReadOnly` field exists). `allowNewTabs` and `allowIframes` are stored but not enforced. An automation's click that lands off its sites isn't stopped. |
| **5 — BYOK** | 🟡 Done + E2E | AES-GCM key storage, one-token verification, direct-to-OpenAI calls, token/$ meter, Gemini free-tier warning. Live `real` run passed 26 Dec. **Open:** Ollama provider (§10.6); Gemini verification path. |
| **6 — Backend & credits** | 🟡 Done + E2E (local) | hono backend: device-code auth, JWT + rotating refresh, hardened model proxy with exact billing, quotas with a blocking daily ceiling, metadata-only ledger, remote config. Full hosted flow passes locally, the extension's count and the server's charge match to the thousandth of a credit. On Google Cloud since 26 Dec, with Firestore, verified sign-in and Paddle's sandbox. **Open:** the "Before launch" list in work package A. |
| **7 — Scheduling & concurrency** | ✅ Done + E2E since 27 Dec | Schedules that run while Chrome is open and the computer awake, missed runs listed with the reason, forced read-only and notifications for scheduled runs, 3-run cap + refusal on any origin overlap, 3-minute gate detach timer, Every day / Weekdays / custom days. |
| **8 — Tier 3, then Tier 1** | ✅ Done + E2E | Screenshot escalation after first miss; fingerprint replay cache — the second run of an automation completes with **0 model calls**. Remembered paths are keyed by automation id. |
| **9 — Store submission** | 🟡 Prep done; blocked on accounts/decisions | `docs/store/` (permission justifications, privacy policy draft, data-disclosure worksheet, checklist). `npm run zip` now ends with `scripts/release-check.mjs --release`, which refuses a package with dev code, a key, unexpected permissions, the placeholder name/version/icon or no server address. Today it fails on exactly those last four. |

## The credit audit (26 December)

What was asked for then, and its fixes.

- **Money leaks closed in the backend:**
  1. Production accepted unverified emails at `/auth/device/confirm`.
  2. The client's request body was forwarded. `stream:true` made a call
     unreadable and so free, and the client could set `n`,
     `service_tier`, tools and output length.
  3. A reply with missing usage was charged 0.
  4. The cost of an overdrawing call was dropped.
  5. Each call was rounded up to a whole credit, overcharging about 50%
     per step.
  6. The daily ceiling only logged.
  7. The 272K long-context price wasn't charged.
  8. Top-ups weren't idempotent; the old SQL `top_up()` wasn't either.
  9. Remote image URLs were accepted.
- **Trial:** 10 credits ($0.01), down from 500. The dev server takes
  `TRIAL_CREDITS`; the harness uses 500.
- **No mock in production builds:**
  - The mock provider, the E2E commands, the harness report hook and the
    `.env` key fallback are compiled only into dev builds.
  - A fresh production install starts in credits mode.
  - The first verified key switches to own-key unless the user is signed
    in for credits.
  - The server address comes from `WXT_WORKER_URL` at build time
    (`src/shared/build.ts`).
  - Production no longer asks for the optional `http://localhost/*`
    permission.
- **Release check:** `npm run release:check` and `npm run zip`.
- **Credits on screen** are always whole; less than half a credit reads "<1".
  Charges stay exact.

## E2E suite (real Chrome, `node scripts/run-e2e.mjs all`)

Run 27 December 2026 with the buying screens in. `real` was left out; it
last passed on 26 December. After the last change to how runs resume,
`default`, `general`, `collect` and `hosted` ran again.

```
default          PASS  complete, 3 steps, 7.488 credits (mock usage)
replay           PASS  complete, 3 steps, 0 credits, after renaming the automation
escalate         PASS  complete with tier-3 screenshot steps
stuck            PASS  tier-5 handoff
gate             PASS  confirm gate → approve → complete
readonly         PASS  typing blocked in read-only → stuck
offsite          PASS  navigation off the automation's sites blocked in code
general          PASS  instruction → done; ask → paused:input; answer → done; Blocked
collect          PASS  setup → picker → confirm → 31 posts; rerun saves 2 new at 0 tokens
general-collect  PASS  picker in the conversation; Save as automation adopts it
limit            PASS  archived at the limit; spending stops; new instruction refused
hosted           PASS  extension 1.593 credits = server charge, start included; out of credits →
                       paused:credits → top-up → resume. Real OpenAI calls via .env key
real             PASS  live own-key run, complete, 0.558 credits (26 December)
```

The suite drives the extension through `__devCommand`, not the UI, so a green
suite says little about UI wiring. The buying screens were clicked through by
a script on the production build with a stand-in server (69 checks: sign-in,
running out, buying, resuming, an expired session, the server down, both
onboarding paths, deleting the account while an agent works, all six
languages). Nobody has done it by
hand yet.

## Unit tests — 384

`npm test` runs both sets, without the 30 Firestore tests.

- **Extension (258):**
  - the account: token refresh, run starts, refusals, prices, balances,
    deletion;
  - billing, fingerprints, redaction, site matching, concurrency;
  - run labels, the ledger, General prompts, remembered paths;
  - Collect data (page script on happy-dom fixtures, recipes, health,
    dedupe, exports);
  - schedules: the next time due, late, missed, waiting for the site,
    starting once;
  - the conversation limit, every language's dictionary rules;
  - preferences and the startup script, translatable errors;
  - the element menu cap.
- **Backend (126):**
  - the store contract, on memory and on the Firestore emulator;
  - sign-in with a verified Firebase token, account and run-start routes;
  - deleting an account: nothing left that names it, nothing late brings it
    back;
  - Paddle: checkout, signature, purchases, replays, refunds, chargebacks;
  - tokens;
  - millicredit balances: trial, exact charge, overdraw, concurrent
    charges, idempotent top-up;
  - billing incl. the long-context step;
  - nothing of a task, page, picture or answer is stored or logged;
  - the full app with a stub upstream: field whitelist, size and image
    caps, missing-usage estimate, unreadable reply, overdraw then 402, the
    blocking ceiling, production refusing unverified confirmation, refresh
    rotation.

## Still missing

**Accounts and setup:**
- Own domain, Paddle's live account, alert email: "Before launch" in work
  package A
- Privacy policy hosted at a public URL; DPA link for business buyers (§11)

**Needs product decisions (§14):**
- Vertical (Q1). It decides the single-purpose statement, the `debugger`
  justification and the M0 benchmark suite.
- Product name + icon (Q2). It decides the listing, the action icon and the
  release check.
- Panel attach per-tab or per-window (Q4)
- Billing policy (Q7). Prices, trial and minimum charge are decided (above);
  still open are credit expiry and refunds.
- Strict read-only rollout (Q9)

**Fixed on 27 December — schedules never ran.** One wrong property name meant
no alarm was ever set, and no test had ever set a real one. Rewritten and
checked in Chrome on the production build (a run saved in Compose started
36 ms after its time with the service worker stopped):
- The next time due is stored on the automation (`Task.nextRunAt`); the alarm
  only wakes the extension. Restarts, sleep and updates neither lose nor
  repeat a run.
- Up to 5 minutes late still runs; later is missed and listed.
- Two automations due together on one site run one after the other. A run
  waits up to an hour for its site or a free slot.
- A new time is missed, with a notification, while the last run still waits
  for the user.
- Saving a schedule asks for access to its sites straight away.
- A run cut off by closing Chrome used to keep its site locked for good. It
  is now ended when Chrome starts again.
- Automations saved with a schedule before the fix start running once the
  extension is updated.

**Privacy check, 27 December.** The run history is only in the browser. Two
corrections came out of it: the label of a clicked button went to the model
with its card or account number (now removed, like on the rest of the page),
and the privacy policy draft claimed too much. **Open:** pictures of the page
(sent when the agent is lost) go unredacted, and onboarding doesn't mention
that OpenAI may keep requests for up to 30 days. Settle both before the store
submission.

**Decided on 27 December: no list of deleted emails.** Someone who deletes
their account can sign up again and get a new trial. It buys one short task
and costs about €0.01; stopping it would mean keeping personal data.

**Known gaps against the spec:**
- Entitlement tokens stored unencrypted in Dexie settings (work package B)
- `allowNewTabs` and `allowIframes` stored, not enforced
- An automation's click that leads off its sites isn't stopped (needs a
  decision on sign-in redirects)
- Sentry + PostHog (§8.2); the Options telemetry toggle is stored but unread

**Needs a check by hand:**
- Collect data on real pages: a LinkedIn activity page, a Marketplace
  search, a news list
- Exports in Excel set to a European region (CSV uses semicolons there)
- Language, theme, dark style and font switched with the side panel open; a
  General task in Italian
- A scheduled collecting run at its real time, and a schedule across a real
  sleep and wake; General with Collect data on a real model
- Chrome's question for site access when a schedule is saved: that it opens is
  checked, answering it isn't (a test can't click it)

**Not yet built / open engineering items:**
- Prompt-injection adversarial review (§14 Q8). It has to cover General and
  the label call.
- Per-site network hardening / strict read-only (§5.1)
- Deterministic dismiss-overlay routine (§13 M2)
- Ollama provider (§10.6); Gemini verification path
- Show-me element picker (UI §9.4)
- Cross-origin iframe targets (§6.4)
- Source maps in the submission zip
- Native-speaker review of the five translations (`npm run i18n:sheet`)
- Store listing and privacy policy in the five languages
- Save the language on the account
- Collect data extras: full-resolution images, video, sync to a folder or
  Sheets
- 16 `npm audit` findings, all in build tools (`wxt`, `web-ext` chains), none
  shipped. Re-check when WXT updates.
