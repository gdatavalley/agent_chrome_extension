<!--
DRAFT for legal review. `node website/build.mjs` turns this file into the
public page, fills the {{…}} from website/details.json and leaves out comments
like this one. Its address goes in the store's dashboard.

Approved by the user: the data flows, the own-key paragraph and the Limited Use
sentence (28 and 31 December 2026). Written for the lawyer to check: "Who we
are", "Why we may use the data", "Your rights", "Keeping data safe", "Cookies".
-->

# Privacy policy

Effective date: {{effective}}

## Who we are

{{seller}}, {{address}}, is responsible for the personal data described here
(the "controller"). For anything about privacy, write to
[{{support}}](mailto:{{support}}).

## What this extension does

{{product}} runs user-described tasks in the user's own browser, on sites the
user is already signed in to, showing every step and asking before
irreversible actions.

## The two modes, stated plainly

**Bring your own key (BYOK).** Page content travels directly from the user's
browser to the model provider the user chose: OpenAI, Anthropic, Google
(Gemini API), OpenRouter or OpenCode (Zen). Our servers are not in the path
and never see page content, task text, or results. The user's API key is
encrypted on their machine with Web Crypto and is never sent anywhere except
that provider. The provider receives it under its own terms and privacy
policy. OpenRouter and OpenCode pass each request on to the company that runs
the model; the extension asks OpenRouter to use only companies that don't keep
or train on requests. On Google's free tier, Google may use what it receives
to improve its products and people may read it, so the extension accepts a
Google key only after the user confirms that billing is turned on for its
project.

**Hosted credits.** Page content needed for each task step passes through our
server on its way to our model providers. We do not train on it, we do not
store it, and we never log prompt content. For each step we keep only: the account's
ID, the time, the model, the token counts, how long the answer took and what
it cost. We do not record which sites or pages were used, what was asked, or
what was answered.

**What a step sends, in both modes.** The task, the steps so far, and a list
of the texts, links and buttons on the page. Card numbers, IBANs, digit runs
of 8 or more and API keys are removed from the page's part of it first, and
password fields are left out.

**Pictures of the page.** When the agent cannot find its way from that list,
it also sends a picture of the visible part of the page. Before the picture
leaves the user's computer, these parts are covered in black:

- lines of text with a card number, an IBAN, a run of 8 or more digits, an API
  key or a written-out password;
- password, card and security-code fields that are filled in;
- parts of the page that come from another site (frames).

If one of these parts moves while the picture is taken, the picture is not
sent. Text inside an image, such as a photo, a scan or an editor that draws
its page, cannot be recognised and is not covered. Names, addresses and other
personal details on the page are not removed, from the text or from the
picture. The user can turn pictures off in Settings → Guardrails → Pictures
of the page.

## What is stored, and where

- **On the user's machine:** task definitions, run history and checkpoints,
  page-structure memory (shape, not content), encrypted API keys, settings,
  credit meter. The page memory can be viewed, exported and deleted in
  Settings → Your data. The run history is shown with each automation and
  conversation, and is deleted with it.
- **Data the user chose to collect, on the user's machine only:** when the
  user turns on Collect data for an automation or a General conversation,
  the items it saves (text, links and small image previews) are stored in
  the extension's local database. This is page content, and it is kept only
  because the user asked for it. It is never sent to our servers. The user can view, export and delete it from the automation's
  Data tab; deleting the automation deletes it too.
- **On our servers, for anyone who signs in:** the account's email address,
  its sign-in record (with Google sign-in, Google also passes the name and
  profile picture, which are kept there) and sessions, credit balance,
  licence, a reference and amount for each payment, and (hosted mode only)
  the usage record described above. The run history itself is never sent to
  us. Card details never reach us: Paddle takes the
  payment.

## What we never do

- We never log prompt content or page text on our servers.
- We never sell data, and never share it except with the companies that
  process it for us, each for the one job listed under
  [Companies that process your data](#companies-that-process-your-data).
  With the user's own key, page content goes only to the provider they chose.
- We never read password fields. Card numbers, IBANs, long numbers and API
  keys are removed from the page's text, and covered in pictures of it,
  before anything leaves the machine, within the limits described under
  "Pictures of the page".
- We never track how the extension is used: it has no analytics and no ads.

The extension's use of the data it handles complies with the Chrome Web Store
User Data Policy, including the Limited Use requirements.

## Why we may use the data

<!-- For the lawyer: the legal bases under Article 6 GDPR. -->

- **To provide what you asked for** (our contract with you): your account,
  sign-in, credits, licence and purchases, and carrying out each step of a
  task on credits.
- **To keep the service safe** (our legitimate interest): technical logs, and
  limits on how often one address or account can use our server.
- **To meet the law:** records we are obliged to keep.

You don't have to give us any data. Without an account the extension can't be
used, because the free run, the credits and the licence belong to an account.

## Data retention and deletion

The user can delete their account at any time in the product (Settings →
Account → Delete account). It takes effect at once:

- **On our servers** it erases everything listed above. Technical logs can
  hold an IP address, a shortened user ID or a payment reference; they expire
  after 30 days.
- **On the user's machine** it erases everything the extension stores,
  including collected data and API keys, and gives up the access to sites.
  Language and appearance settings stay. Files the user exported are theirs
  and stay, and so does data on another computer until it is deleted there.
- **Unused credits and the licence are lost**, and deleting the account does
  not refund them. The product says so before the user confirms.
- **Paddle** sold the credits and the licence as the merchant of record, and
  keeps its own payment records under its own privacy policy.

Without signing in, the same screen erases only what is on the machine.

## Model providers

In credits mode, our model providers process each step under their API terms:
they do not train on it, and they may keep requests and answers for up to
30 days to detect abuse. The product says so before the user chooses credits.
Who they are is listed under
[Companies that process your data](#companies-that-process-your-data).

With the user's own key, the provider the user chose receives page content
directly from the browser, under its own terms, as described under "Bring your
own key" above.

## Companies that process your data

<!-- DRAFT: a lawyer should confirm the legal entities, the locations and the
transfer safeguards (for example the EU Standard Contractual Clauses or the
EU-US Data Privacy Framework) before this is published. -->

Some of these companies are in the United States or use companies there. The
transfer is protected by the European Commission's standard contractual clauses
or by the EU-US Data Privacy Framework.

| Company | What it does for us | What it receives |
|---|---|---|
| OpenAI (United States) | Runs the model behind credits mode | Each step of a credits-mode task: the task, the steps so far, the page's texts, links and buttons after the removals described above, and sometimes a picture of the page with its private parts covered as described above |
| Google (Google Cloud and Firebase) | Runs our server and account database in Belgium (europe-west1), the sign-in, and the sign-in and payment pages | Everything we keep on our servers, listed above. Credits-mode steps pass through our server on Google Cloud without being stored. With Google sign-in, Google also confirms the user's identity |
| Paddle (merchant of record) | Sells the credits and the licence, and handles tax | What the checkout asks for (email, country, payment details), under Paddle's own privacy policy. Card details never reach us |

This list changes when one of these companies changes, and the effective date
above changes with it. We also give data to an authority when the law obliges
us to.

## Your rights

<!-- For the lawyer: complete for the EU and the UK? Which authority? -->

You can ask us at any time to:

- see the data we hold about you, or receive a copy you can take elsewhere;
- correct it;
- delete it, which you can also do yourself in Settings → Account;
- limit how we use it, or object to a use based on our legitimate interest.

Write to [{{support}}](mailto:{{support}}). We answer within one month, at no
cost. If you aren't satisfied, you can complain to the data protection
authority of the country where you live. We don't make decisions about you by
automated means.

## Keeping data safe

Everything sent between the extension, our server and the companies above is
encrypted on the way. Our database is encrypted, and only the people who run
the service can reach it. API keys are encrypted on your computer. If a breach
puts your data at risk, we tell you and the authority as the law requires.

## Cookies

This website has no analytics or advertising cookies. When you sign in by
email, the sign-in page keeps the address you typed in that browser until you
open the link. Google's sign-in window and Paddle's checkout use their own
cookies, under their own policies.

## Changes

We announce important changes in the extension's release notes and on this page,
with a new effective date.
