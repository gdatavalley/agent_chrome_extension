# What is left before submitting

Updated 31 December 2026. The texts are ready in
[submission-pack.md](submission-pack.md).

## Waiting for the name and the icon

- [ ] **Name**, 45 characters at most, without "Google" or "Chrome" in it.
      Goes in `extName` in the six `public/_locales/*/messages.json`, and in
      place of `[Product name]` in this folder
- [ ] **Icon** at 16, 32, 48, 96 and 128 px in `public/icon/`, plus the
      128 × 128 store icon. It must be readable at 16 px in one colour
- [ ] Remove `public/wxt.svg`, the starter's logo
- [ ] New screenshots with the final build: `npm run build`, then
      `node scripts/store-shots.mjs`

## Waiting for the accounts

Step by step in [accounts-checklist.md](accounts-checklist.md): the domain, the
privacy policy at a public address, Paddle's live account, the support email,
the store's developer account.

## Waiting for a decision or a lawyer

- [ ] Privacy policy (`privacy-policy.md`): the lawyer checks the list of
      companies and the parts marked for them. The own-key paragraph and the
      Limited Use sentence are in, approved by the user
- [ ] Terms (`terms.md`), refunds (`refunds.md`) and support (`support.md`):
      drafts, to be read by the user and the lawyer
- [ ] Then fill in `website/details.json` and publish
      ([PROJECT.md](../../PROJECT.md), "The website")
- [ ] The three borderline boxes in [data-disclosure.md](data-disclosure.md)

## The last hour

- [ ] Version `1.0.0` in `package.json`; every later upload needs a higher one
- [ ] The build points at the live server, and the live server at Paddle's live
      account
- [ ] `npm run zip` passes, with `WXT_WORKER_URL` and `WXT_SITE_URL` set: it
      fails on the placeholder name, version or icon, and if a page of the
      website doesn't open
- [ ] `node scripts/prod-check.mjs` passes on that build
- [ ] The zip installed by hand in a clean Chrome profile: sign in, one task,
      one purchase
- [ ] The reviewers' test account exists and has credits

## Already met

- Manifest V3, no remote code: everything is in the package, fonts included
- No site access at install; one site at a time, asked by Chrome
- Seven permissions, each with its reason
  ([permission-justifications.md](permission-justifications.md)); `tabs` and
  the WebAssembly allowance were removed on 28 December because nothing needed
  them
- What is sent, and to whom, is said inside the product before anything is
  sent
- The account and all its data can be deleted inside the product
- The code is minified, which the store accepts, and not obfuscated, which it
  refuses
