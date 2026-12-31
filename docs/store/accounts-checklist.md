# Your list, from here to the store

Three sittings. They can't be one, because the second needs what I prepare
from the first, and the third needs answers from Paddle and Google. Nothing in
a sitting waits for anything else in the same sitting, except where it says so.

Never paste a password or a secret key in the chat. Each step says where it
goes instead.

---

## Sitting 1: choose, buy, open the accounts

Do them in this order: each uses the one before.

### 1. The name

- [ ] Up to 45 characters, without "Google" or "Chrome"
- [ ] Not already used by another extension: search it in the Chrome Web Store
- [ ] Not a registered trademark: search it on
      [TMview](https://www.tmdn.org/tmview/), which covers Europe and more
- [ ] Its domain is free

### 2. The domain

- [ ] Buy it from any registrar (Cloudflare, Namecheap, OVH…)
- [ ] Turn on automatic renewal and two-step sign-in
- [ ] Check that you can open its DNS page: in sitting 2 you paste a few lines
      there

### 3. Three addresses on that domain

- [ ] `support@`: read by a person. It is shown in the store, on the website
      and at checkout
- [ ] `alerts@`: for Google Cloud's warnings. It can forward to the same inbox
- [ ] `review@`: a real inbox with its own password, used by nobody but the
      store's reviewers. Its password goes in the store form, not to me

### 4. The icon

- [ ] The drawing as an SVG, or as a PNG of at least 1024 × 1024 with a
      transparent background
- [ ] A simpler one-colour version, if the drawing isn't readable at 16 px
- [ ] Put both in `docs/brand/`. I make every size from them

### 5. Paddle's live account

It is separate from the test one.

- [ ] Sign up at [paddle.com](https://www.paddle.com) and complete **Get
      started**. A person or sole trader needs an identity document; a company
      also needs its registration document
- [ ] **Business account › Payouts:** your bank account
- [ ] Send the question below to `sellers@paddle.com`, from the address of
      that account. It is the one answer that could change our plans, so send
      it first
- [ ] Leave **Website approval** for sitting 2: the pages must be online

> Subject: Is this product acceptable before I launch?
>
> Hello,
>
> I'm preparing to sell a Chrome extension through Paddle and would like to
> check it against your Acceptable Use Policy first.
>
> The extension is an AI agent that does repetitive tasks on web pages for its
> user: it reads, clicks and types in the user's own browser, only on the
> sites the user has allowed, and asks before payments, deletions and sending
> forms. It can also save a list the user is looking at, such as posts or
> prices, into a table on their computer. It doesn't solve captchas, isn't
> made for social media engagement, and shows a reminder on sites whose terms
> forbid automated collection.
>
> I would sell two one-time purchases:
> 1. A pack of 3,000 usage credits for €6.99. Credits only pay for the
>    extension's own AI usage. They can't be transferred, exchanged for money
>    or spent anywhere else, and they don't expire.
> 2. A lifetime licence for €15.99, to use the extension with the user's own
>    AI provider key.
>
> My refund page would point to your own Refund Policy, instead of adding rules
> of my own.
>
> Is the product acceptable, and are the credits fine as software usage
> rather than stored value? Is there anything you would want to see on the
> website or in the terms?
>
> Thank you.

### 6. The Chrome Web Store account

- [ ] Choose which Google account owns it. **Its email address can't be
      changed later:** use one on your domain, not a personal one
- [ ] Turn on two-step verification for it
- [ ] Register in the
      [developer dashboard](https://chrome.google.com/webstore/devconsole) and
      pay the one-time fee it shows
- [ ] **Account** page: publisher name and contact email, then confirm the
      email from the message Google sends
- [ ] Decide which address and phone you accept to publish. Selling to
      consumers in the EU makes you a "trader", and **the trader's name,
      address, phone and email are shown to everyone on the store page.** If
      you don't want your home address and own number there, get a business
      address and number first
- [ ] Then fill in the trader details. The phone is checked by SMS, and the
      name must match your Google payments profile

### 7. A spending limit on the AI provider's account

- [ ] In the account of the server's key, set a monthly limit. Without one,
      a fault or an abuse has no ceiling on that side

### 8. A lawyer

- [ ] Find one now; they read the texts in sitting 2. What to ask them is at
      the end of this page

### 9. Send me this, filled in

```text
Product name:
Domain:
You sell as (person / sole trader / company):
Legal name, exactly as on your documents:
Address to publish:
Country, and VAT or tax number:
Phone to publish:
Support address:
Alerts address:
Review address (no password):
Icon files are in docs/brand (yes / no):
Website colours (same as the extension / others):
First release (only people with the link / public):
Countries (all that Paddle serves / which):
What Paddle answered, when it does:
```

For the first release I'd choose "only people with the link": the review is
the same, and you can open it to everyone with one click when it has run well
for a few days.

---

## Sitting 2: connect and approve

I give you the exact lines and texts first.

- [ ] Paste the DNS lines at your registrar: website, sign-in emails, proof
      that the domain is yours. They can take up to 24 hours to work
- [ ] Read the website yourself first: `node website/build.mjs --serve`, then
      open http://localhost:8898. Yellow words are the blanks your form fills
- [ ] The lawyer reads the privacy policy, the terms and the refund page
      (`privacy-policy.md`, `terms.md`, `refunds.md` in this folder). Send me
      the changes, or a yes
- [ ] [Google Search Console](https://search.google.com/search-console), with
      the store's Google account: confirm the domain
- [ ] Paddle, **My account › Settings › Website approval:** add the domain.
      Most are checked at once, some by a person
- [ ] Paddle, **Authentication › API keys:** make a live key that can read and
      write products, prices, transactions, notification settings and
      client-side tokens, and read adjustments and customers. Save it in
      Google Cloud's Secret Manager as `paddle-live-api-key`
- [ ] Check the seller name customers will see. In the test account it is
      "Singularity"; Paddle's support changes it if it should be something else
- [ ] Google sign-in: press the button that asks Google to approve the name
      and logo. I prepare the page
- [ ] Tell me: DNS done, domain approved, key saved

---

## Sitting 3: try it, then submit

With the final package, in your own Chrome:

- [ ] Install it, sign in by email link and with Google
- [ ] Buy one credit pack with your own card, run one task, then ask for the
      refund. This is the check that real money works in both directions
- [ ] Collect data on LinkedIn and on Marketplace, with your account
- [ ] Set a schedule, let the computer sleep past its time, wake it: the run
      must be listed as missed, not lost
- [ ] Answer Chrome's question for access to a site, once yes and once no
- [ ] Delete the test account from Settings
- [ ] Fill in the store form with [submission-pack.md](submission-pack.md),
      tab by tab. Choose **deferred publishing**
- [ ] Press Submit

---

## What to ask the lawyer

- Are the privacy policy, terms and refund page complete for your country and
  for selling to consumers in the EU, the UK and the US?
- The companies listed in the policy: are the legal names, places and transfer
  safeguards right?
- Legal reasons for using the data, people's rights and how to complain: my
  drafts are in the policy and need checking
- Do you need a register of processing, or a representative somewhere?
- The store's data form: three boxes that could be argued either way
  ([data-disclosure.md](data-disclosure.md))
- The website's footer: which company details must it show?
- Refunds: the page only points to Paddle's policy. Is that enough, and does
  Paddle's checkout ask EU buyers to agree that the 14 days end once they
  start using the credits?
- The terms promise 60 days' notice before the product closes and 30 days
  before a change that matters, and limit our responsibility to what someone
  paid in 12 months. Are these right for your country?
- The pages are in English, while the product is in six languages. Do buyers
  in Italy, France, Spain, Germany and Portugal need them in their language?
- An AI agent has to say that it is one. The product and the store page do; is
  that enough?
