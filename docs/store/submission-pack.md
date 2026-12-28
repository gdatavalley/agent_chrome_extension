# Submission pack: the store form, tab by tab

Follow it from top to bottom in the
[developer dashboard](https://chrome.google.com/webstore/devconsole). Texts to
paste are in the grey blocks here and in the files each step links to. Replace
`[Product name]`, `[Company]`, `[domain]` and `[support email]` first.

What is still missing before you can submit is in
[listing-checklist.md](listing-checklist.md).

## 1. Package

Run `npm run zip`, with the live server's address:

```
WXT_WORKER_URL=https://<live server> npm run zip
```

It builds the package, puts it in `.output/`, and refuses it if the name, the
version or the icons are still the placeholders. Upload that `.zip`.

## 2. Store listing

| Field | What to enter |
|---|---|
| Title and summary | Come from the package |
| Description | [listing.md](listing.md), one text per language |
| Category | Workflow & Planning |
| Language | English first, then add the other five |
| Store icon | 128 × 128 PNG: the drawing 96 × 96, with 16 px of empty space around it |
| Screenshots | [screenshots/](screenshots/), five per language, already 1280 × 800 |
| Small promo tile (optional) | 440 × 280 PNG or JPEG, no text needed |
| Marquee tile (optional) | 1400 × 560; only used if Google features the extension |
| Official URL | `[domain]`, once verified in Google Search Console |
| Homepage URL | `https://[domain]` |
| Support URL | `https://[domain]/support`, or `mailto:[support email]` if the form accepts it |
| Mature content | No |

## 3. Privacy

| Field | What to enter |
|---|---|
| Single purpose | [permission-justifications.md](permission-justifications.md), first block |
| One reason per permission | The same file, one block each |
| Remote code | No, I am not using remote code |
| Data usage | [data-disclosure.md](data-disclosure.md): what to tick, and the three statements |
| Privacy policy URL | `https://[domain]/privacy` |

## 4. Distribution

| Field | What to enter |
|---|---|
| Payments | Contains in-app purchases |
| Visibility | Public. For a first round with people you know, choose Unlisted: only people with the link can install it, and the review is the same |
| Countries | The ones where Paddle sells and where you want to answer support. The European Union needs the trader details first ([accounts-checklist.md](accounts-checklist.md)) |

## 5. Test instructions

Reviewers must be able to use the extension without paying. Make one account
for them, put credits on it, and enter its details here.

```text
The extension does a task the user describes, on a site the user allows. Please test it like this:

1. After installing, the welcome page opens. Choose "Get started", then "Continue" to use credits.
2. A sign-in tab opens, showing the same code as the welcome page. Enter the email address [review@domain]. The page sends a link to that address; its inbox is at [inbox address], password [password]. Open the link in the same browser.
3. Chrome's permission question names one site at a time. Allow https://en.wikipedia.org.
4. Click the extension's icon. In the box under "General", type: Go to https://en.wikipedia.org and tell me the title of today's featured article. Click Start.
5. The side panel opens and lists each step. Chrome shows its debugging bar while the agent works. Stop ends it at any time.

Why the debugger permission is needed: many sites ignore clicks made by page scripts, and the agent reads the page through its accessibility tree. The extension attaches only to the tab of a running task, on a site the user has allowed, and detaches when the task ends.

What is sent: the texts, links and buttons of the page the task works on. Password fields are left out, and card numbers, IBANs, long numbers and API keys are removed first. The welcome page says this before the user chooses, and it is repeated beside every Sign in button.

The account has enough credits for about 100 short tasks. Contact: [support email].
```

## 6. Submit

Choose **deferred publishing**: when the review is done, you have 30 days to
press Publish yourself, so you decide the day. The first review can take from
a few days to a few weeks: a new developer account, the debugger permission
and access to any site all add time. If you need to change something during
the review, cancel the review first, then submit again.

If it is refused, the email names the rule. Send it to me as it is: most
refusals are about a text, and a reply or a corrected text is enough.
