# CWS Data Usage Disclosure — worksheet

Answers for the developer dashboard's data-use form (spec §12: the form must
match actual behaviour — misrepresentation gets you removed, not rejected).
Review against the code before submitting.

| Question | Answer | Notes |
|---|---|---|
| Collects user data? | **Yes** (hosted mode); limited (BYOK) | Be precise — the form's categories matter |
| Personally identifiable info (email) | Yes — account email, for anyone who signs in; with Google sign-in also the name and profile picture Google passes on | For authentication and billing |
| Website content (page text, etc.) | **Yes — processed; stored only on the device, and only when the user turns on Collect data** | Hosted mode: in transit to the model provider; never logged. BYOK: never touches our servers. When the agent is lost it sends a picture of the visible page, from which nothing is removed. With credits, our model provider (OpenAI) may keep requests up to 30 days to detect abuse; with the user's own key, the provider they chose keeps what its own terms say. Collect data: the items the user chose to save (text, links, 160 px image previews) are kept in the extension's local database and never sent to our servers. While the user picks the columns, a few redacted sample values per field go to the model provider once, like any other step. Confirm how the dashboard form treats local-only storage before submitting |
| Browsing history | No | Runs touch only tabs the user started a task on |
| User activity (clicks etc.) | Metadata only — step counts, credits, latency | Never page content |
| Location | No | |
| Data sold to third parties? | **No** | |
| Data shared with third parties? | Yes — the model provider processing the task | Disclose as "service provider" processing. With credits: our provider (OpenAI), through our server. With the user's own key: the provider the user chose (OpenAI, Anthropic, Google Gemini API, OpenRouter or OpenCode Zen), straight from the browser, never through our server. OpenRouter and OpenCode pass each request on to the company that runs the model; the extension asks OpenRouter for companies that don't keep or train on requests |
| Data used for advertising? | No | |
| Data used for analytics? | No | Nothing is collected for analytics yet, and the usage-stats choice is hidden. When analytics arrive (opt-in, off by default), update this answer |
| Encryption in transit? | Yes (TLS) | |
| Data deletion mechanism? | Yes — in-product full account deletion (Settings → Account) | GDPR: not optional |
