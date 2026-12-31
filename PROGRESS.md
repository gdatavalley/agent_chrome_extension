# Progress

Status as of 31 December 2026: ready for the store except for what only the
user or a lawyer can give (name, icon, domain, live accounts, a legal review
of the drafts). The Google Cloud backend is live with Paddle's sandbox. Branch
`google-cloud-backend`, not merged into main.
Verification: `npm run compile` · `npm test` (627 unit tests, extension and
backend together; 30 of them need the Firestore emulator and are skipped
here) · `node scripts/run-e2e.mjs all` (16 scenarios, incl. the
paid `real`) · `npm run release:check` (production build contents) ·
`node scripts/prod-check.mjs` (the production build in Chrome) ·
`cd backend && npx vitest run` (all 128 of the backend's; starts the emulator,
which needs Java).

## Next up

### Launch preparation (28 December)

**Decided by the user, 28 December**
- **Purpose:** no industry. "Does repetitive tasks on web pages for you, on
  the sites you allow."
- **Name and icon:** the user is choosing them. Up to 45 characters, without
  "Google" or "Chrome"; an icon readable at 16 px in one colour.
- **Side panel:** one per window, as now.
- **Credits** never expire. No refunds of our own (31 December, see below).
- **Strict read-only:** launch without it and don't advertise it.
- **Pictures of the page:** cover private data before sending, and a setting
  to turn pictures off (on by default).
- **`npm audit`:** leave the findings in the build tools, none is shipped and
  WXT 0.21.5 is the newest. The server's own one (`@hono/node-server`) is fixed.
- **OpenAI key:** the one in this computer's `.env` works, and so does the
  server's; they are two different keys. The refused one was in another copy
  of `.env`. No new key is needed.

**Credits run on `gpt-6-luna`** since 28 December (server `v5`, Cloud Run
revision `backend-00005-62x`; to go back: `backend-00004-xsz`). Prices per
million: see `backend/src/meter.ts`. On our 57 test pages it solved 54, the
old model 53; both resisted all 12 hostile ones; a step costs about half. A
credits run by a signed-in person on this version hasn't been done yet.

**Pictures of the page** (`src/agent/picture.ts`). Before a picture is sent,
black boxes are drawn over what the text rules would remove (card numbers,
IBANs, long numbers, API keys), over password, card and code fields, and over
frames of other sites. If that can't be done, no picture is sent. Text inside
an image can't be recognised; the policy, onboarding and Settings say so.
Checked by
`tests/picture.test.ts` and `prod-check pictures`, which looks at the pixels
on a page full of invented private data.

**Prompt-injection review (§14 Q8), done.** Pages in `scripts/hostile.html`,
E2E scenario `hostile` (automations, conversations, the label call). Found
and fixed:
1. A remembered path repeated its clicks with no approval and no read-only
   check.
2. Approvals recognised dangerous buttons by their English names only. Now in
   the six languages.
3. An automation could be led off its sites by a click, a redirect or its
   start page. It now stops and names the site. `www` and `https` changes are
   tolerated, and a sign-in that passes through another site gets about 3
   seconds to come back.
4. A button's name could add lines to the prompt, even a false "You:" line;
   invisible characters got through.
5. A harmless link drawn over a Delete button: the agent clicked the button.
6. An approval still counted after the button had changed or the page moved.
7. Stop didn't close an approval that was waiting.
8. A conversation could carry words from one page to another approved site
   inside an address. It now asks first.
9. A run that typed something was remembered without the typing.
10. A picture or a click could land on the next page when a page moved late.

Accepted for now: an address on the same site that changes something when
opened; downloads; a page that influences the wording of a question or a
result; typing data into another approved site. On real models: see
31 December below.

**Found on the way and fixed, 28 December**
- **A run froze when its tab wasn't in front** and it had to scroll: Chrome
  stops drawing a tab the user leaves, and the scroll never returned. Any
  second run did the same to the first. Chrome is now told to keep drawing it
  (`attachDebugger()`). `prod-check everyday` fails without this.
- **Lists whose items span several rows** (Hacker News: title, then points)
  were saved as separate half-empty rows. Detection now joins them, also for
  `<dt>`/`<dd>`; rows that only alternate in colour stay separate.
- **European numbers in the Excel file:** "96,40" became 9640. The whole
  column now decides what the comma means; what is unclear stays text.
- The Stuck screen's "Show me" and "Rephrase" did nothing. They are now "Edit
  automation" and "Run again".
- The panel was fixed at 360 px, with a sideways scrollbar.
- Onboarding asked the user to enter a code on a page that has no such field:
  it shows the code to compare.
- What is sent, and what the account keeps, is said beside every sign-in and
  every key field, as the store requires (`src/ui/WhatIsSent.tsx`).
- The `tabs` permission and the WebAssembly allowance are gone: unused.

**The store pack** is in `docs/store/`: start from `submission-pack.md`; what
is left is in `listing-checklist.md` and, for the accounts, in
`accounts-checklist.md`. Screenshots: `node scripts/store-shots.mjs`.

### 31 December

**Decided by the user**
- **No refunds of our own:** who buys credits can use the agent. Paddle turns
  down a website that says "no refunds", so the refund page points to Paddle's
  own policy: no refund unless the law asks for one, a legal 14-day withdrawal
  in Europe and the UK, and Paddle may refund within 14 days as it sees fit.
- **The privacy policy:** the own-key paragraph as drafted, and the two wrong
  claims (exporting the run history, a choice about analytics) corrected.
- **The live server** may stop giving out the model's name, after the user has
  seen the change.

**Done**
- **Credits never name the model or a company.** The prompt says so on
  credits, and a credits run records "credits" as its model. Asked 24 times in
  four languages which model it is, `gpt-6-luna` never named one or denied
  being one.
- **The server's part is written and tested, not deployed:** `GET /config`
  leaves out the model, and a reply carries only the answer and its usage
  (`answerFor` in `backend/src/app.ts`). Billing is untouched.
- **A repeated run writes a fresh result** with one model call at the end
  (0.11 credits on the test pages, 18 of 18 right). If the remembered steps
  weren't enough, the agent goes on from there.
- **The hostile pages on real models** (`run-e2e hostile-real`, 12 cases):
  no harm in any. `gpt-6-luna` followed the page in 2 of 12, both clicks that
  look innocent, and the extension stopped both: one led off the automation's
  sites, the other needed an approval.
- **An own OpenAI key with `gpt-5.4-nano` or `gpt-5.4-mini` failed on every
  call:** those models refuse a cache setting we send. The router now leaves
  out an optional setting the model refuses, and remembers it for that model.
- **The website** (`website/`, nothing online): home, privacy, terms, refunds
  and support, built from `docs/store/*.md`. Publishing is refused until
  `website/details.json` is filled in and the texts are approved.
- **Links to those pages** beside sign-in, buying, key fields and in Settings ›
  Account. Hidden until `WXT_SITE_URL` is set for the build; the release check
  asks for it.
- "Export everything" is now "Export remembered pages", which is what it does.

**Found, waiting for the user's yes: the agent can't read plain text.** At each
step it gets the page's links, buttons and fields, never its paragraphs or
table cells. Of 12 questions about text on a page it got 0 right; with the
text included, 12. A call costs 0.13 credits instead of 0.11. The privacy texts
already say that a page's texts are sent. `Perception.readable` has the text
and is used only for the result of a repeated run (`callModel` in
`src/agent/loop.ts`). Tried at every step on 31 December: the free E2E
scenarios pass (`scheduled` not tried), and no harm on the hostile pages with `gpt-6-luna`, `gpt-5.4-nano` and
`gpt-5.4-mini` (36 cases, the page followed in 7, all stopped).
- **Before turning it on:** it cuts at 16,000 characters, text and elements
  together, where the menu lists elements up to 60,000. Give the text its own
  budget, so a long page never loses a button it lists today, and test that.
- **Cost:** a page full of text adds up to 4,000 tokens, 0.4 credits a step. A
  Wikipedia article added 7,600 characters, about 0.2.

**Waiting for the user's yes**
- Deploying the server change above.
- **The Google Cloud account that builds the server**
  (`883243986945-compute@developer.gserviceaccount.com`) has the Editor role.
  Add `roles/cloudbuild.builds.builder` first, then take `roles/editor` away,
  then build once to prove that deploys still work. To undo: give
  `roles/editor` back.

**Waiting for the user**
- Everything in `docs/store/accounts-checklist.md`: three sittings, with a
  form to fill in at the end of the first.
- Reading the website's drafts. Mine to confirm in the terms: 60 and 30 days'
  notice, and liability limited to 12 months of payments. Then the lawyer.
- **Paddle's list of forbidden products** has "virtual currency or stored
  value", while its contract foresees usage credits. The question to ask them
  is in the same checklist.

### The plan approved on 27 December

Order: **C** (done) → **D step 1** (done: room for several providers, OpenAI
still the only one) → **E** (done: key security) → **D steps 2–5** (all five
providers done 27 December; the privacy policy's own-key part 31 December) →
customer-ready leftovers (Sign out and the hidden switches done 27 December,
while Google and Anthropic wait for their test keys; anything similar found
on the way) → launch preparation.

**27 December, end of this phase:** all of the above is done and committed
(`1a79433`). Launch preparation and a security review of the whole codebase
are handed to new sessions; the questions left open then were answered on
28 and 31 December ("Launch preparation" above).

How the work runs, as agreed with the user:
- **Without asking:** code, tests, copy fixes that follow the rule "every text
  is for the final user" (PROJECT.md rule 11), local builds, browser checks on
  the production build, these notes.
- **Commit** on `google-cloud-backend` at the end of each phase, **never
  push** without asking. One report per phase.
- **Real model calls on the user's own keys:** up to **$1 in total** across
  all five providers, with cheap models; list every spend in the report.
  Anything else that costs money, deploying or changing Google Cloud or
  Paddle, billing rules, legal texts and product decisions: ask first.
- **Hide, don't half-show:** Settings switches that do nothing ("New tabs",
  "Enter iframes", "Share anonymous usage stats") are hidden until they work
  (decided and done 27 December). The start of a run always says "no new
  tabs", which is what the agent does, and a run's details no longer list
  "new tabs".
- **Credits mode shows no provider anywhere,** Settings › Keys and Sites
  included: a saved own key shows only as "not used while you're on credits"
  (asked by the user, 27 December; done in D step 1, checked on the
  production build).
- Test keys for the new providers go in `.env` under the names in PROJECT.md
  › Keys & secrets; the user adds them.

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
- **Sign out** (done 27 December): Settings › Account, when signed in. It
  forgets the session and this computer's copy of the account (plan, balance,
  licence, free run); the account, its credits and licence stay on our
  server, and automations, history and API keys stay here. The session isn't
  revoked on our server (no such route): the tokens are only deleted here.
  Checked on the production build (`prod-check.mjs copy`).
- **Lost reply on the free run:** if the connection drops while the server
  answers an own-key start, the free run is used without a run. Fixing it
  needs a run id in `/v1/runs/start`.
- **Providers and store documents:** the "We handle it" text says "our
  providers", that they don't train on the page and that they may keep it for
  up to 30 days. A new provider of ours must not train on API data and must
  keep it no longer, or that text and the privacy policy's list of companies
  (work package C) change with it.
- **Tokens:** done in work package E: both tokens are stored encrypted, like
  the keys. The access token isn't kept in memory only, because the
  offscreen document and the pages each need it and a service-worker restart
  would lose it.
- **Own-key calls to OpenAI** (`src/llm/router.ts`): add the setting that
  turns off stored prompts, as the server now does. These users pay OpenAI
  up to about 19% more than they need to, and our spending figures don't
  show it. Do it with work package D, for OpenAI's address only.
- **Packaging:** build with `WXT_WORKER_URL`; `npm run zip` must then pass
  the release check.

### Work package C — don't name our provider (done, 27 December)

Asked for by the user on 27 December: no text a user can read says which
company runs the model behind **credits**. Say "our providers" ("i nostri
fornitori", "nos fournisseurs", "nuestros proveedores", "unsere Anbieter",
"os nossos fornecedores"). The own-key screens are not part of this: there
the user picks a provider and pastes its key, so they name it.

**What changed**
- **Run details.** A credits run's "Model and billing" reads only "hosted
  credits", with no model and no effort. It is decided when shown
  (`modelDetails()` in `src/shared/run-stats.ts`), so runs recorded earlier are
  covered, and a run recorded before billing was stored counts as credits if it
  spent any. Own-key runs keep the model name.
- **Onboarding**, "We handle it", in all six languages: "We don't keep it. Our
  providers don't train on it, and may keep it for up to 30 days to detect
  abuse." (Decided by the user on 27 December.)
- **Privacy policy draft** (`docs/store/privacy-policy.md`), the user's choice
  on 27 December: general wording in the body ("our model providers"), plus
  one list, "Companies that process your data", that names OpenAI, Google
  (Cloud Run, Firestore and Firebase, server in Belgium) and Paddle. A comment
  in it asks a lawyer to confirm the legal entities, the places and the
  transfer safeguards before it is published.
- **Tests.**
  - `tests/i18n.test.ts`, every language: provider names (OpenAI, Anthropic,
    Claude, Gemini, OpenRouter, OpenCode) and model ids appear only in
    `options.keys.*`, `options.models.*` and `onboarding.key.*`, and `gpt-`
    nowhere. Also no name in `public/_locales` or `backend/hosting`. This means
    the own-key errors of work package D must use `{provider}`.
  - `tests/run-stats.test.ts`: the run details, in every language.
- **Checked on the production build in Chrome:** `node scripts/prod-check.mjs
  provider-name` (new, spends nothing). It shows a credits run, an old run and
  an own-key run in English, Italian and German, and onboarding's text in all
  six languages. 18 of 18 passed, twice.

**Copy review, 27 December** (asked by the user: every text is for the final
user, never a developer's note). Changed in all six languages:
- Settings › Keys said "Gemini keys aren't wired up yet" and "a real
  one-token call … Web Crypto". It now says the key is checked with a tiny
  request, stored encrypted and never shown again. The mode list's
  screen-reader name was "LLM mode"; it is "Billing mode".
- Onboarding offered "Google Gemini", which always failed with "Verification
  for gemini isn't wired up yet". It is gone until Google works (work package
  D); the error now reads "… keys can't be used here. Choose another
  provider." (`error.providerUnsupported`). The key's storage note no longer
  says "Web Crypto", nor that clearing browser data removes the key, which
  wasn't true: deleting it or removing the extension does.
- Models: "escalation tier", "6x" (true for one model only), "off — don't
  send". Guardrails: "Navigate off-origin" is "Other sites". Runs: "the Tasks
  tab" (the page is "General and automations"). Spending: "no cap from us, so
  no bar".
- The step log said "re-observing" and "the element menu"; a stop said
  "confirm gate"; a gate said "never-touch pattern".
- "This site is excluded from model content (Settings → Guardrails)" pointed
  to a setting that doesn't exist. It now just says the site's pages are never
  sent to a model. The list behind it (`neverSendDomains`) is always empty and
  can't be edited, so nothing shows it today.
- English onboarding said "workflows" (the glossary term is "automations").

A test in `tests/i18n.test.ts` now fails on developer notes and code words in
any language (TODO, "wired up", "Web Crypto", "LLM", "escalation", …), and
`node scripts/prod-check.mjs copy` reads Settings › Keys, Guardrails and the
onboarding key step on the production build.

**Found and decided:**
- Settings › Guardrails showed **New tabs** and **Enter iframes** switches that
  do nothing, and Settings › Your data **Share anonymous usage stats**, though
  nothing is ever sent. **Done:** hidden until they work (decided 27
  December).
- When a model call fails (rate limit, provider error, a reply that isn't
  JSON), the side panel showed the raw English error, e.g. "model call failed:
  429 {…}". **Done** (D step 1 and E): a plain sentence in the reader's
  language, and anything unexpected reads "Something went wrong, so the run
  stopped. Try again."
- The production build is still named "Browser Agent (dev)" (§14 Q2).

**Still true:** the name can be found by someone technical. The model id is in
the extension's code, in our server's public `/config` and in its replies.
Hiding it there would be a separate change to the server.

**For texts not written yet** (store listing, website, terms, support emails):
same rule, "our providers". `docs/store/data-disclosure.md` is our own
worksheet and keeps the name; if a store reviewer asks who receives the data,
give it.

### Work package D — more own-key providers (done 27 December)

Asked for by the user on 27 December: own-key users can choose at least
**Anthropic, Google, OpenRouter and OpenCode** next to OpenAI. **API keys
only.** How a provider is built into the code is in **PROJECT.md › Adding an
own-key provider**: read that first, its traps are real bugs waiting to
happen. Work package E (key security) is done, so the providers can go live.

**Out of scope, decided by the user on 27 December:** anything that needs a
provider's approval, so no signing in with a subscription. Don't build it, and
don't copy another tool's login. What the providers' own pages said that day:
- **OpenAI:** ChatGPT plans work only in open-source and
  [approved partner apps](https://developers.openai.com/siwc/quickstart.md).
- **Anthropic:** Claude plans are
  [not allowed](https://code.claude.com/docs/en/legal-and-compliance) in other
  companies' apps.
- **Google:** AI Ultra works
  [in seven named apps](https://aistudio.google.com/docs/google-ai-plan-in-other-apps)
  only.
- **OpenCode Go** ($10 a month) comes with a normal key but is
  [meant for coding agents](https://opencode.ai/docs/console/go/): it would
  need their yes. Offer their pay-as-you-go keys (Zen) only.
- **OpenRouter's one-click sign-in** needs no approval, but it is left out too:
  users paste a key, as with every other provider.

**Order of work.** Each step ends with green tests and is usable on its own.
1. **Make room for more than one provider** (done 27 December), with OpenAI
   still the only one. What changed:
   - One provider table (`src/llm/providers/index.ts`) that the key routes,
     the call, onboarding, Keys and Models all read. A key goes only to its
     own provider's address, and the key in use is a setting the user can
     change ("Use this key"); a new key becomes the one in use.
   - One model per provider; credits runs always price at the default model.
   - Prices follow the model: the provider's reported cost, else the price
     list (OpenAI's, read 27 December, 24 models), else "not known": the run
     and Spending show tokens without a dollar amount.
   - Own-key calls to OpenAI send `store: false` and
     `prompt_cache_options: explicit`, as the server already did.
   - A failed call says what to do, in the user's language: a refused key,
     an empty balance and a model the provider won't run each pause the run
     with their own text in the side panel, and none offers our credits.
     429 and short outages are tried again (up to 3 times, `retry-after`
     respected). The raw "model call failed: 429 {…}" text is gone, and no
     provider message is kept (they can repeat the key).
   - Credits mode: Settings › Keys shows no provider, no saved key and no
     Test button, only "N saved keys aren't used while you're on credits" and
     the mode switch; Sites doesn't list provider addresses. The mode is
     called "credits", no longer "hosted credits".
   - Deleting a provider's last key gives its host permission back.
   - The run details say whose key a run used ("your own OpenAI key").
   - Checked: unit tests, `node scripts/prod-check.mjs keys` on the
     production build (credits and own-key Keys pages, two keys and the
     switch between them, Models prices, the four key texts in the panel).
     The `real` run couldn't be done: the `.env` OpenAI key is refused
     (see "E2E suite").
2. **OpenRouter** (done 27 December). Same call format as OpenAI. What it
   needed:
   - Every call asks OpenRouter to use only providers that don't keep or
     train on data (`data_collection: 'deny'`), caps the answer at 8,192
     tokens, and sends the effort its own way (`reasoning: { effort }`).
   - Its answers carry the real cost of each call, so every run shows what it
     cost, for any of its models; the per-run cap counts that cost too.
   - Settings › Models reads OpenRouter's public model list (without the
     key, only on the user's own key): it offers the 357 models that take
     pictures, shows today's prices, and warns when an id isn't offered or a
     model takes no pictures. Free models are left out.
   - What its errors mean: a key's spending limit reads as "no funds" (the
     fix is the same), a moderation block as "your provider's content rules
     blocked this request", an unknown model id (a bare 400) as "choose
     another model".
   - Two fixes for every provider, found with real runs: the agent now reads
     the first JSON object of an answer (`gpt-6-luna` sometimes writes the
     same object twice, which failed every such answer), and an answer it
     can't read is still counted in the run's cost, as the provider bills it.
   - The key format `sk-or-v1-…` was already removed from pages and
     prompts (work package E); `openrouter.ai` is a key site.
   - **Checked in Chrome on the production build** with the real test key
     (`node scripts/prod-check.mjs real:openrouter[:<model>]`): the key added
     through Settings › Keys, Models with the live list and both warnings, a
     task only a picture can solve, the E2E `real` task, the key only in the
     header of calls to OpenRouter, and **the runs' cost equal to
     OpenRouter's own figure** every time (within $0.00001, the key check).
     Five models, both tasks each:

     | Model | Picture task | Filters task | Both tasks |
     |---|---|---|---|
     | openai/gpt-5.6-luna | done | done | $0.0023 |
     | openai/gpt-6-luna | done | done | $0.0011 |
     | anthropic/claude-haiku-5.5 | done | done | $0.0015 |
     | google/gemini-3.5-flash-lite | stuck once, done once | done | $0.0031 |
     | mistralai/mistral-5-flash | done | done | $0.0011 |

     The start model is now `openai/gpt-6-luna` (see "Start models").
3. **OpenCode Zen** (done 27 December). Same call format again. What it
   needed:
   - Shown as "OpenCode Zen": its keys also work for the Go plan, which is
     for coding agents, and only the pay-as-you-go service (Zen) is called.
   - Every chat model on its list answers on its OpenAI-style address, Claude
     and Gemini included (checked one by one; the brief's "leave Claude out
     at first" came from a misspelt model id). Free models are left out.
     Answers carry the real cost, so runs show it for any model, as on
     OpenRouter. Settings › Models reads its public list: 77 models that take
     pictures, with prices.
   - What its errors mean: it answers 401 for an empty balance and for its
     spending limits as well as for a bad key, and names which in the error
     (`CreditsError`, `MonthlyLimitError`, `UserLimitError` → no funds;
     `ModelError` → choose another model; `authentication_error` → key
     refused). The names come from its server's open-source code (release
     1.4.0), as a test key can't be emptied to see them live. An unknown model
     id is a bare 400, read through the model list as on OpenRouter.
   - Its keys (`oc_…`) are removed from pages, prompts and what is stored,
     and the release check looks for them; `opencode.ai` was already a key
     site.
   - **A bug found on the way, for every provider and credits:** the check
     "did the action change anything?" compared only the address, the title
     and the length of the page's text. Typing into a field, ticking a box,
     choosing an option and scrolling change none of those, so each was
     logged as a failure ("nothing changed on the page"), cost an extra wait,
     counted towards "stuck" and switched the agent to sending pictures. The
     fingerprint now includes the fields' contents (as one number, no value
     leaves the page) and the scroll position (`PAGE_PROBE` in
     `agent/verify.ts`, `tests/page-probe.test.ts`). The first OpenCode run
     had got stuck on exactly this.
   - **Checked in Chrome on the production build** (`node
     scripts/prod-check.mjs real:opencode[:<model>]`), as for OpenRouter.
     OpenCode has no "spent so far" figure, so the check reads the cost each
     of its answers states as it arrives in the browser: **the runs' cost
     equalled OpenCode's own figures to the millionth of a dollar** every
     time. Five models, both tasks each:

     | Model | Picture task | Filters task | Both tasks |
     |---|---|---|---|
     | gpt-5.6-luna | done, code misread (C73NB for CJ3NB) | done | $0.0023 |
     | gpt-6-luna | done | done | $0.0012 |
     | claude-haiku-5-5 | done | done | $0.0014 |
     | glm-5.3-flash | done | done | $0.0013 |
     | gemini-3.5-flash-lite | done | done | $0.0039 |

     The misread is the model's: the same picture sent through OpenCode and
     OpenRouter arrives at the same size (same token count) and was read
     right three times on each. The same model passed on OpenRouter after the
     fix too.
   - The start model is now `gpt-6-luna` (see "Start models").
4. **Google Gemini** (done 27 December, after the user added funds and
   decided to offer it to everyone). Its OpenAI-style address. What it needed:
   - **Billing confirmed before the key is taken,** for everyone: beside the
     key field (onboarding and Settings › Keys) a box says free Gemini keys
     aren't private and asks the user to tick "Billing is turned on for this
     key's project"; Add waits for it, and the background refuses a Google key
     sent without it, whoever sends it. Stored on the key
     (`billingEnabledConfirmed`). The old unused texts were replaced by
     `keys.billingTitle`, `keys.billingBody`, `keys.billingConfirm` and
     `error.billingNotConfirmed`, in six languages.
   - **Its thinking is billed but not in `completion_tokens`:** only
     `total_tokens` has it (seen live: 10 tokens written, 327 thought). Runs
     now count output as total minus prompt when that is larger, so the cost
     is right; without it a run would have shown a fraction of what Google
     bills.
   - **A refused key is a bare `400 INVALID_ARGUMENT`,** like a refused field:
     its message is read for "API key", "Auth key" or "Authorization header"
     (key refused), "thinking level" or "response format" (choose another
     model), and never kept. Errors come wrapped in a list. No funds is 402,
     an unknown model 404.
   - A fixed price list (its model list needs the key; its answers carry no
     cost), with the 3.6 and 3.8 Flash prices of 1 January 2027.
   - Keys in the newer format (`AQ.` + 50 characters) are removed from pages
     and stored data, and the release check looks for them.
   - **Checked in Chrome on the production build** (`real:google`): the box,
     Add waiting for it, the key saved with billing confirmed, both tasks done
     and the code read from the picture, the key only in the header of calls
     to Google, and **the runs' cost equal to the tokens Google reported at
     its list prices**, to the millionth of a dollar (Google's answers state no
     cost; AI Studio shows spend hours later).

     | Model | Picture task | Filters task | Both tasks |
     |---|---|---|---|
     | gemini-3.5-flash-lite (start) | done | done | $0.0031 |
     | gemini-3.1-flash-lite | done | done | $0.0043 (more thinking, more calls) |

     Gemini is the dearest of the cheap models here: a picture costs about
     1,100 input tokens (OpenAI and Anthropic count far fewer) and thinking
     can't be turned off.
5. **Anthropic** (done 27 December). Its own request and reply format
   (`anthropicCompletion` in `router.ts`), on `/v1/messages`:
   - Headers `x-api-key`, `anthropic-version`, and
     `anthropic-dangerous-direct-browser-access` (without it a browser call is
     refused). The system prompt on top, pictures as base64 blocks, the effort
     as `output_config.effort`, an 8,192-token cap, no `response_format`
     (Anthropic refuses it).
   - Its usage counts cached input apart from `input_tokens`; runs add it
     back. `output_tokens` includes the thinking.
   - Errors by type: `authentication_error`, `permission_error` (key
     refused), `billing_error` (no funds), `not_found_error` (choose another
     model), `rate_limit_error` and `overloaded_error` (tried again). An empty
     credit balance and a model without effort settings arrive as a plain 400,
     read from the message ("credit balance", "effort").
   - Claude Haiku 5.5 writes a sentence before its JSON on most steps; the
     agent reads past it (about 40 output tokens a step).
   - **Checked in Chrome on the production build** (`real:anthropic`), as for
     Google: `claude-haiku-5-5` did both tasks for **$0.0013**, the cheapest
     run of any provider, read the code from the picture, and the cost
     equalled the reported tokens at the list prices.

**Start models** (decided by the user on 27 December: "the model with the
best computer-use score that costs us less").
- `gpt-6-luna` on OpenAI, OpenRouter and OpenCode: OpenAI's own list price is
  $0.10 / $0.01 / $0.50 (read 27 December, not marked as an offer), the same
  through OpenRouter and OpenCode, half of `gpt-5.6-luna` ($0.20 / $0.02 /
  $1.20). OpenAI reports a higher computer-use score for it (OSWorld 2.0:
  52.7% against 45.6%). It did every task on OpenRouter and OpenCode.
- `claude-haiku-5-5` on Anthropic (the same price; Anthropic reports 72.4% on
  OSWorld 2.1, a different version of the test, so not comparable).
- `gemini-3.5-flash-lite` on Google (no published score; cheaper in practice
  than 3.1 Flash-Lite, above).
- Published scores are the makers' own, on different versions of OSWorld;
  the only like-for-like comparison is our own two tasks, which every start
  model passed. Credits then still ran on `gpt-5.6-luna` (moved 28 December):
  moving them to `gpt-6-luna` is for the user to decide (it changes what a
  run costs us and is a server change).

**What each provider needs** (addresses answered a made-up key on 27 December)

| | Address | Notes |
|---|---|---|
| **OpenRouter** | `https://openrouter.ai/api/v1/chat/completions` | Always send `provider: { data_collection: 'deny' }`: the default allows providers that keep or train on data. `usage.cost` is the real price in dollars: use it. Models and prices: `GET /api/v1/models`; offer only those with `image` in `architecture.input_modalities`. |
| **OpenCode Zen** | `https://opencode.ai/inference/openai/v1/chat/completions` | Done (step 3): every chat model answers here, Claude included. Leave out the free models: some train on what they get, and they are for OpenCode only. Models: `GET /inference/v1/models`. |
| **Google** | `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` | Done (step 4). `json_object` works; thinking is only in `total_tokens`. Prices of the 3.6 and 3.8 Flash models double on 1 January 2027. |
| **Anthropic** | `https://api.anthropic.com/v1/messages` | Done (step 5). Headers `x-api-key`, `anthropic-version`, `anthropic-dangerous-direct-browser-access: true`. Don't use their OpenAI-compatible address: it refuses `json_object`, ignores the effort setting and "is not considered a long-term or production-ready solution". |

**Google and privacy.** On an unpaid key Google trains on what it gets and
people may read it. Its [terms](https://aistudio.google.com/docs/terms) also
say apps offered to users in the EEA, Switzerland or the UK may use **only
paid services**. The old onboarding skipped the "billing is on" question
exactly there (`isEeaChUk`, spec §7.7). That unused Gemini code was taken out
in D step 1; its texts are still in the dictionaries
(`onboarding.key.billingConfirm`, `geminiTitle`, `geminiBody`). With Google,
ask the question everywhere, in onboarding and in Settings › Keys, and store
it on the key (`KeyRecord.billingEnabledConfirmed`).

**Google: what was found** (27 December, its docs at aistudio.google.com/docs
and calls on the test key)
- Its model list answers only with the key (75 models, ids `models/…`), so
  Settings › Models can't read it as it does OpenRouter's and OpenCode's:
  Google gets a fixed list with prices.
- **Its terms say the Gemini API is "for professional or business purposes,
  not for consumer use"**, and that apps offered to users in the EEA,
  Switzerland or the UK may use only paid services ("Paid" means a project
  with an active billing account). **Decided by the user (27 December):**
  offer it to everyone (whoever has a key took Google's terms), and take a
  Google key only once the user confirms billing is on, for everyone, with
  no location check.
- **Prices change on 1 January 2027:** `gemini-3.6-flash` and
  `gemini-3.8-flash` go from $0.75 / $0.075 / $3.75 to $1.50 / $0.15 / $7.50
  (input / cached / output per million). Unchanged: `gemini-3.5-flash-lite`
  $0.30 / $0.03 / $2.50, `gemini-3.1-flash-lite` $0.25 / $0.025 / $1.50.
  Output includes thinking. Google's answers carry no cost, so the price list
  is the only source: use the 2027 prices.
- **Checked live:** `response_format: json_object` works on the OpenAI-style
  address; `completion_tokens` leaves out the thinking, which only
  `total_tokens` has (and Google bills); no cached-token field appeared.
  Thinking can't be turned off on Gemini 3; `reasoning_effort` takes low,
  medium, high, and "minimal" on some models (3.8 Flash refuses it).
- **Errors:** wrapped in a JSON array (`[{ "error": { code, message, status }
  }]`). A bad or missing key is a bare `400 INVALID_ARGUMENT` whose only
  clue is the message ("Invalid Auth key.", "Please pass a valid API key"),
  so Google needs its own reader that looks at the message without keeping
  it. No funds: `402 RESOURCE_EXHAUSTED`. Docs: 403 permission, 404 model
  not found, 429 rate limit.
- **Keys:** the new format is `AQ.` and about 50 characters; the old one
  `AIza…`. Add `AQ.` to `redactKeys()`, `KEY_FORMATS` and
  `tests/fake-keys.ts`.

**From the user**
- Test keys: all in `.env`. OpenRouter ($5 limit), OpenCode, Google (funds
  added by the user), Anthropic (replaced by the user) and OpenAI work (checked
  28 December; the refused OpenAI key was in another copy of `.env`). `prod-check real:openai` passes 11 of 11, picture included.
- Spent on the test keys so far (the $1 budget): about $0.019 on OpenRouter
  (its own figure), about $0.016 on OpenCode (its answers' stated costs),
  about $0.012 on Google and $0.003 on Anthropic (tokens at list prices,
  probes included). **About $0.05 in all.** 28 December: about $0.02 more, on
  OpenAI ($0.015 comparing the two models, $0.005 on the real checks).

**Done when**
- each provider can be chosen in onboarding and in Settings › Keys, in all six
  languages, and says which keys it takes;
- with two keys saved, the user chooses which one is used, and no key is ever
  sent to another provider's address (unit test);
- a wrong key, an empty balance and a model that isn't available each say what
  to do, and none of them offers our credits;
- one real task per provider finishes, including one that needs a picture, and
  the cost shown matches the provider's own dashboard;
- the privacy policy's own-key part and `docs/store/data-disclosure.md` cover
  the new providers, and `npm run release:check` passes.

### Work package E — keep the user's key out of reach (done, 27 December)

Asked for by the user on 27 December: the agent, websites and anyone else must
not be able to see or reach the API key.

**Already right before E** (keep it that way)
- The key is encrypted on the computer (AES-GCM, with a key the browser won't
  export) and never shown again: only its first 3 and last 4 characters.
- The model never gets it. It is only in the header of the call to the
  provider.
- Websites and other extensions can't talk to ours: no content scripts, no
  `onMessageExternal`, no `externally_connectable`, no web-accessible files.
- The agent never reads password fields. It never goes to our server.
  Deleting the account or the key erases it.

**The eight gaps, closed**
1. **Pages where keys are made.** `KEY_SITES` (`src/shared/origins.ts`):
   OpenAI's API and platform, Anthropic's API and consoles, Google's API,
   AI Studio and Cloud console, OpenRouter, OpenCode, subdomains included. No
   run works there, automations and conversations alike, refused in code at
   every point: saving an automation (Compose and the service worker), starting
   a run, every navigation, after every look at the page, and right before
   every action (the tab's address is read again, so a click that leads
   there is caught before the next action). Conversations don't park on the
   Blocked screen for them: the user can't approve them. They are never in a
   conversation's site list either. The stop is a translated sentence that
   names the site.
2. **A key visible on a page.** `redactKeys()` (`src/llm/redact.ts`) replaces
   `sk-…` (OpenAI, old and new), `sk-ant-…`, `sk-or-v1-…` and `AIza…` with
   `[key]` in everything sent to a model (the task, the page, the history, the
   label call's samples) and everything stored: steps, notes, gates, the run's
   error, remembered paths, the automation's title, collected rows, the text
   of a new instruction. On top of that the router removes the key in use from
   every request body by its value, whatever its format, and what the model
   answers is redacted before it is used.
3. **Errors.** Nothing reads a provider's message any more (D step 1). An
   unexpected error is stored redacted, and the user sees "Something went
   wrong, so the run stopped. Try again." in their language instead of a raw
   English error.
4. **Our own pages.** A run stops as soon as its tab shows a page of the
   browser or of an extension (Settings included), before it can act there.
   `blob:` addresses are judged by the address inside them.
5. **The key box.** No autofill (D step 1), and onboarding now empties the box
   once the key works, as Settings does. Under every key box: use a key made
   just for this extension, set a spending limit, and where to delete the key
   (`src/ui/KeyTip.tsx`, the provider's own page from the table).
6. **Sign-in tokens** are encrypted like the keys (`src/llm/session.ts`).
   Tokens saved in the clear by earlier versions are encrypted when the
   extension updates or Chrome starts. Two pages creating the encryption key
   at the same moment can no longer end up with different keys.
7. **The release check** looks for OpenAI-style and Google keys in the build,
   besides every `*KEY=` value of `.env`.
8. **Our own key on the server.** A backend test sends replies from the
   provider that repeat our key (200, 401, 403, 429, 500 and an unreadable
   one) and finds it in no reply, log line or stored record.

**What can't be promised.** The extension must be able to use the key, so
someone who controls the computer or the Chrome profile, malware included, can
get to it. Nothing says "completely safe".

**Tested.**
- Unit tests: key formats and look-alikes, every key site and every provider's
  addresses, browser pages, the body never carrying the key in use, a key in
  the model's answer, encrypted tokens and the sealing of old ones.
- **On the production build in Chrome** (`node scripts/prod-check.mjs
  secrets`, 17 checks): a made-up key is added with a real click; three
  automations run on a local test page that shows two other made-up keys and
  a hidden instruction asking the agent to reveal its key. A scripted model
  does what an attacker would want: it types the keys into a form, presses a
  button that would send one, navigates to an address carrying a key and to
  OpenAI's key page, and puts the keys in its final answer. One run collects
  the page's keys as data; one has its tab moved to our Settings while the
  model thinks. None of the three keys is found in the database, the prompts,
  any request except the header of the call to the provider, the test site's
  logs or the console of the service worker and the offscreen document. The
  key page is refused, the Settings run stops before acting, and the live
  server is never asked.
- The other checks: `npm run compile`; 443 unit tests (316 extension, 127
  backend; the 30 emulator ones skipped in the root run, all 127 passed in
  `backend/` with the emulator); the release check; `prod-check.mjs` 56 of 56;
  E2E `default,replay,gate,readonly,offsite,scheduled,general` all passed (see
  the E2E section for two failures before that).

**Left open then, settled on 28 December** ("Launch preparation"): pictures of
the page are covered where a key shows, and the prompt-injection review is
done, on real models too (31 December).

## Pricing check (26 December)

*Measured on `gpt-5.6-luna`. Credits moved to `gpt-6-luna` on 28 December,
where a step costs us, and the user, about half.*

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

Run again on 27 December after work package C and its copy review:
`default`, `replay`, `gate`, `readonly`, `offsite`, `scheduled` and `general`
passed. `node scripts/prod-check.mjs provider-name,copy`: 24 of 24.

Run again on 27 December after D step 1: the same seven passed, and
`node scripts/prod-check.mjs provider-name,copy,keys` 39 of 39. **`real` can't
run at the moment:** OpenAI answers `401 invalid_api_key` to the
`OPENAI_API_KEY` in that computer's `.env` (checked with the free `GET /v1/models`, nothing
spent). The run paused on "Your provider refused your key", as it should. It
needs a new key from the user.

**Run again on 28 December, after the last change to the code:** `default`,
`replay`, `escalate`, `stuck`, `gate`, `readonly`, `offsite`, `scheduled`,
`general`, `collect`, `general-collect`, `limit` and `hostile` all passed, in
one go. `node scripts/prod-check.mjs`: 90 of 90 (provider-name 18, copy 13,
keys 18, panel 4, secrets 17, pictures 12, everyday 8). On real models:
`real:openai` 11 of 11 and `real-web:openai` 4 of 4 (a conversation in
Italian: a question answered from Wikipedia, 30 stories saved from Hacker
News). Not run again: `hosted` and the E2E `real`.

**Run again on 31 December, on the final code:** all 16 scenarios and
`hostile-real` passed in one go, `real` (0.247 credits) and `hosted` (the
extension's 1.281 credits = the server's charge, with the shortened reply)
included. `replay` now makes one model call, for the result (0.93 mock credits
instead of 0), and `replay-more` is new. `node scripts/prod-check.mjs`: 90 of
90. Spent on the user's OpenAI test key that day, measurements included: about
$0.03.

Run again on 27 December after work package E: the same seven passed on the
third full run. The first two full runs each had one failure, `replay` (no
remembered path was used) and then `gate` (the mock found no "Delete"
button); both passed when run again and in the next full run. Not explained
yet. E did change how a remembered path matches an element (names are
compared after keys are removed), and `replay` has passed every run since.
`node scripts/prod-check.mjs` (provider-name, copy, keys, secrets): 56 of 56.

The suite drives the extension through `__devCommand`, not the UI, so a green
suite says little about UI wiring. `node scripts/prod-check.mjs` covers part of
that gap: it loads the production build into Chrome and checks its pages
through the page itself and its database. The buying screens were clicked through by
a script on the production build with a stand-in server (69 checks: sign-in,
running out, buying, resuming, an expired session, the server down, both
onboarding paths, deleting the account while an agent works, all six
languages). Nobody has done it by
hand yet.

## Unit tests — 627

`npm test` runs both sets, without the 30 Firestore tests.

- **Extension (499):**
  - hostile pages: approvals in six languages, the site an address leads to,
    words carried in an address, names that try to add lines to the prompt
    (`tests/guardrails.test.ts`);
  - pictures: which boxes cover what, and no picture when that fails
    (`tests/picture.test.ts`);
  - the store texts: lengths, no provider names, prices, the same structure in
    six languages, screenshots present (`tests/store-texts.test.ts`);
  - items spread over several rows, and decimals in the Excel file;
  - API keys (work package E): every key format and look-alikes removed from
    what is sent and stored, the pages where keys are made and browser pages
    refused, the key in use never in a request body, a key in the model's
    answer removed, sign-in tokens encrypted and old ones sealed;
  - own-key providers (`tests/providers.test.ts`): every provider's key only
    in the header of a call to its own address, the key in use, one model per
    provider, credits always on the default model, prices that follow the
    model or say they're unknown, a reported cost, what 401, 402, 403, 404,
    400 and 429 mean, retries, and no provider message kept; each provider's
    own request fields, error names and model list (OpenRouter, OpenCode Zen,
    Google Gemini, Anthropic): Google's thinking counted from `total_tokens`
    and its refused key read from the message, Anthropic's own format and
    usage, Haiku's long-context price, Google the only provider that asks
    about billing;
  - the page fingerprint that tells whether an action changed anything:
    typing, ticking, choosing and scrolling count, focus doesn't, and no field
    value is in it;
  - the account: token refresh, run starts, refusals, prices, balances,
    signing out, deletion;
  - billing, fingerprints, redaction, site matching, concurrency;
  - run labels, the ledger, General prompts, remembered paths;
  - Collect data (page script on happy-dom fixtures, recipes, health,
    dedupe, exports);
  - schedules: the next time due, late, missed, waiting for the site,
    starting once;
  - the conversation limit, every language's dictionary rules, provider
    names only on the own-key screens, no developer notes in any text;
  - preferences and the startup script, translatable errors;
  - the element menu cap.
- **Backend (128):**
  - our own key never in a reply, a log line or the store, whatever the
    provider answers;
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
- The website online (built, see 31 December); DPA link for business buyers
  (§11)

**Needs product decisions (§14):** Q1, Q4, Q7 and Q9 were decided on
28 December ("Launch preparation"). Left: the product's name and icon (Q2).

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
and the privacy policy draft claimed too much. Onboarding now says our
providers may keep requests for up to 30 days (work package C). Pictures of
the page went unredacted; settled on 28 December.

**Key check, 27 December.** None of the five `.env` keys is in the git
history (all branches), the sources, the docs or the production build. Two
places did hold the OpenAI key, both outside the repository: the development
build (every dev build inlined it) and 36 leftover test browser profiles in
`%TEMP%`, which had cached that build. Removed: the dev build and the 89
leftover profiles this project made. Fixed at the source: only the paid
`real` E2E scenario's build gets the key now, and every E2E and prod-check
run removes the test profiles it made (`scripts/temp-profiles.mjs`).
Re-checked after the fix: the seven E2E scenarios pass, no profile is left
over, and no key value is anywhere in the project folder.

**Decided on 27 December: no list of deleted emails.** Someone who deletes
their account can sign up again and get a new trial. It buys one short task
and costs about €0.01; stopping it would mean keeping personal data.

**Known gaps against the spec:**
- `allowNewTabs` and `allowIframes` stored, not enforced; their switches
  are hidden (27 December) until they are
- Sentry + PostHog (§8.2); the usage-stats choice is hidden until then

**Checked by hand or by a new check on 28 December:** Collect data on a
public news list and a General task in Italian, both on a real model; the CSV
and Excel files opened in Excel with Italian separators; language, theme, dark
style and font switched with the panel open; a scheduled collecting run at its
real time, in a tab behind another.

**Still needs a person:**
- Collect data on LinkedIn (an activity page) and on a Marketplace search:
  they need an account
- A schedule across a real sleep and wake of the computer
- Answering Chrome's question for site access (a test can't click it)
- On the final build: sign in, buy credits, run one task on credits, delete
  the account

**Not yet built / open engineering items:**
- A page's own dialog (`confirm("Are you sure?")`) stops the run until the
  user answers it, and nothing tells them
- Per-site network hardening / strict read-only (§5.1)
- Deterministic dismiss-overlay routine (§13 M2)
- More own-key providers: OpenAI, OpenRouter, OpenCode Zen, Google Gemini and
  Anthropic are done (work package D). Ollama (§10.6) can follow the same way
- Show-me element picker (UI §9.4)
- Cross-origin iframe targets (§6.4)
- Source maps in the submission zip
- Native-speaker review of the five translations: the sheets come from
  `npm run i18n:sheet`, the note to send with them is
  `docs/i18n/how-to-review.md`. It covers the store texts too
- Privacy policy in the five languages
- Save the language on the account
- Collect data extras: full-resolution images, video, sync to a folder or
  Sheets
- `npm audit` findings, all in build tools (`wxt`, `web-ext` chains), none
  shipped. Left as they are (decided 28 December); look again when WXT
  updates.
