# Data usage form

For the **Privacy** tab of the dashboard. Google compares this form with what
the extension does, with the privacy policy and with the texts inside the
product; a mismatch gets an extension removed. Checked against the code on
28 December 2026.

Google counts data as collected even when it never leaves the user's computer
([FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)),
so the boxes below include what is only kept on the device. The category names
are the ones the form is known to use; read the wording on the screen before
ticking.

## What to tick

| Category | Tick? | Why |
|---|---|---|
| Personally identifiable information | **Yes** | The email address of anyone who signs in, and with Google sign-in the name and profile picture. Names on a page the agent works on are not removed before the page is sent to the model |
| Health information | No | Never asked for. A page the user picks could show some, and it is then handled as website content |
| Financial and payment information | **Yes** | A reference and an amount for each purchase, on our server. Card details go to Paddle and never reach us. Card numbers and IBANs on pages are removed before anything is sent |
| Authentication information | **Yes** | The user's own API key and the sign-in tokens, encrypted on the device. A key is sent only to its provider. Password fields on pages are never read |
| Personal communications | **Yes** | Only if the user points a task at a page with messages, such as webmail: its text then goes to the model like any page |
| Location | **Yes** | The form counts an IP address as location. Our server's technical logs can hold one for 30 days, and the server uses it for a moment to limit abuse. No other location is read |
| Web history | **Yes** | Only pages used by a run: each run keeps the sites it visited and the steps it took, on the device. Nothing is recorded outside a run |
| User activity | No | The extension doesn't watch what the user does. The step list records the agent's own clicks |
| Website content | **Yes** | The texts, links and buttons of the page a run works on, and sometimes a picture of it, go to the model. With Collect data on, the items the user chose are also kept on the device |

Three of these could be argued either way: personal communications, location
and health. Ticking a box costs a line on the store page; leaving out one that
applies can cost the listing. A lawyer can confirm them together with the
privacy policy.

## The three statements to certify

All three are true and must be ticked:

- **Data isn't sold or passed to third parties outside the approved uses.** It
  goes only to the companies that do the work: the model provider, the cloud
  host and the payment company, as the privacy policy lists.
- **Data isn't used for anything unrelated to the single purpose.** There are
  no analytics and no ads.
- **Data isn't used to judge creditworthiness or for lending.**

## Privacy policy link

The public address of `docs/store/privacy-policy.md` once it is hosted
([accounts-checklist.md](accounts-checklist.md)).

## Where each answer comes from

| What | Credits | Own key |
|---|---|---|
| The page (texts, links, buttons; sometimes a picture) | Extension → our server → our model provider (OpenAI). Not stored or logged by us; the provider may keep it for up to 30 days to detect abuse | Extension → the provider the user chose (OpenAI, Anthropic, Google Gemini, OpenRouter, OpenCode Zen), under its own terms. OpenRouter and OpenCode pass it on to the company that runs the model; the extension asks OpenRouter for companies that don't keep or train on requests |
| Removed or covered first | Card numbers, IBANs, runs of 8 or more digits, API keys; password fields are never read. In pictures also filled card fields and other sites' frames. Text inside images can't be covered; names and addresses aren't removed. Pictures can be turned off (Settings › Guardrails) | The same |
| The account (email, balance, licence, purchases) | Our server, in Belgium | The same, for the free run and the licence |
| Automations, run history, collected data, settings | On the device only. When Collect data learns a page, a few sample values per column go to the model once, with the same removals | The same |
| Sent encrypted? | Yes, always HTTPS | The same |
| Can the user delete it? | Yes: Settings › Account deletes the account and everything on the computer; each automation and table can also be deleted by itself | The same |

This file names the provider because Google's reviewers and our lawyer need
it. Texts for users say "our providers" (PROJECT.md, rule 13); only the
privacy policy's list of companies names it.

## Where users are told, inside the product

The store asks for a clear notice and a clear yes inside the product before
any data is sent. A line in the store listing or the privacy policy doesn't
count.

| Where | What it says | The yes |
|---|---|---|
| Welcome screens, step 2 | What goes to our providers or to the user's own, what is removed, what isn't | Continue, or "Use your own key instead" |
| Beside every Sign in button (`src/ui/WhatIsSent.tsx`) | The same, and that an account is made with the email address | Sign in |
| Under the key field, Settings › Keys | The same for an own key | Add |
| When a site is first used | Chrome's own question for that one site | Allow |

`node scripts/prod-check.mjs copy` checks that these texts are there.
