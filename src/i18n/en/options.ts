// Settings (entrypoints/options). See common.ts for conventions.
// Section headings reuse the nav labels (options.nav.*).
export const options = {
  'options.back': '← General and automations',
  'options.nav.runs': 'Runs',
  'options.nav.guardrails': 'Guardrails',
  'options.nav.sites': 'Sites',
  'options.nav.keys': 'Keys',
  'options.nav.models': 'Models',
  'options.nav.yourData': 'Your data',
  'options.nav.spending': 'Spending',
  'options.nav.account': 'Account',

  // A switch's state, shown next to it.
  'options.on': 'on',
  'options.off': 'off',
  // Screen-reader name of a switch: "Read only — on".
  'options.toggleAria': '{label} — {value}',

  // Runs: every run and conversation. The filter buttons are lower case.
  'options.runs.intro': 'Every automation run and conversation. Select one to read its steps. Re-running an automation lives in the Tasks tab.',
  'options.runs.filter.all': 'all',
  'options.runs.filter.complete': 'complete',
  'options.runs.filter.stopped': 'stopped',
  'options.runs.filter.paused': 'paused',
  'options.runs.empty': 'No runs yet. They appear here after the first one.',
  'options.runs.noMatch': 'No runs match that filter.',
  // Tag in front of a General conversation's title.
  'options.runs.general': 'General',
  // A run whose automation was deleted; {title} is the automation's name.
  'options.runs.deleted': '{title} (deleted)',

  // Guardrails: defaults for new automations.
  'options.guardrails.intro': 'The default profile for new automations, and the limit for General conversations.',
  'options.guardrails.readOnly': 'Read only',
  'options.guardrails.maxSteps': 'Max steps',
  'options.guardrails.newTabs': 'New tabs',
  'options.guardrails.offOrigin': 'Navigate off-origin',
  'options.guardrails.iframes': 'Enter iframes',
  'options.guardrails.limit': 'Conversation limit',
  'options.guardrails.limitNote': 'A General conversation is archived once it has used this many tokens, and you start a new one. Each step resends the conversation so far, so a long one costs more per step.',

  // Sites: the sites the agent may work on.
  'options.sites.intro': 'Sites the agent may work on. Automations use the ones they list; General conversations can use all of them. Revoking takes effect immediately.',
  'options.sites.empty': 'Nothing granted yet. The agent asks per site, the first time it needs one.',
  'options.sites.revoke': 'Revoke',
  // {list} is the provider hosts, e.g. "api.openai.com".
  'options.sites.providers': 'Model provider access ({list}) is how your key reaches the API. It’s managed in Keys, and the agent never browses it.',

  // Keys: your own provider keys.
  'options.keys.intro': 'Stored keys are never shown back. To rotate, add the new key and delete the old one.',
  'options.keys.verified': 'verified {date}',
  'options.keys.unverified': 'unverified',
  'options.keys.testing': 'Testing…',
  'options.keys.works': 'Works',
  'options.keys.test': 'Test',
  'options.keys.delete': 'Delete',
  'options.keys.addTitle': 'Add an OpenAI key',
  'options.keys.keyAria': 'OpenAI API key',
  'options.keys.verifying': 'Verifying…',
  'options.keys.add': 'Add',
  'options.keys.addNote': 'The key is verified with a real one-token call before it’s stored, encrypted on this machine with Web Crypto. Adding the first key switches the agent to your own key. Gemini keys aren’t wired up yet.',
  // Followed by the mode drop-down.
  'options.keys.mode': 'Mode:',
  'options.keys.modeAria': 'LLM mode',
  'options.keys.modeMock': 'mock (dev, no key)',
  'options.keys.modeByok': 'your own key',
  'options.keys.modeHosted': 'hosted credits',

  // Models: model id, reasoning effort and prices.
  'options.models.needsKey': 'Add your OpenAI key in <link>Keys</link> first. Then you can choose the model and see its prices here.',
  'options.models.intro': 'One model serves every escalation tier. Set an id your provider account can reach — a key that tests as rejected is usually a model id the account can’t use.',
  'options.models.model': 'Model',
  'options.models.modelAria': 'Model id',
  'options.models.effort': 'Reasoning effort',
  'options.models.effortLow': 'low',
  'options.models.effortMedium': 'medium',
  'options.models.effortHigh': 'high',
  'options.models.effortOff': 'off — don’t send',
  'options.models.input': 'Input / 1M',
  'options.models.cachedInput': 'Cached input / 1M',
  'options.models.output': 'Output / 1M',
  // <m>…</m> is the option name in monospace: the first word of effortOff.
  'options.models.costNote': 'Output costs about 6x input and reasoning tokens bill as output, so anything above low multiplies what a run spends. Pick <m>off</m> for models that reject the parameter.',

  // Your data: what the agent remembers about pages.
  'options.data.intro': 'The agent remembers the shape of pages it has used, so it works faster next time. This stays on your machine.',
  'options.data.pages_one': '{n} page',
  'options.data.pages_other': '{n} pages',
  'options.data.sites_one': '{n} site',
  'options.data.sites_other': '{n} sites',
  'options.data.forget': 'Forget',
  'options.data.export': 'Export everything',
  'options.data.deleteAll': 'Delete all remembered pages',
  'options.data.deleteAllConfirm': 'Delete all remembered pages? The agent re-learns them on the next runs.',
  'options.data.neverStored': 'What’s never stored',
  'options.data.neverStoredBody': 'Page text, form values, passwords, and anything matching a card or ID number. Only page structure and the steps that worked.',
  'options.data.collectException': 'The one exception is what you choose to save with Collect data. Those rows are kept as the page showed them, on this device only, and you can export or delete them from each automation’s Data tab.',
  'options.data.telemetry': 'Share anonymous usage stats — run counts and credit totals, never page content, instructions, or URLs.',

  // Spending: what runs cost, per billing mode.
  'options.spending.byokIntro': 'Your key, your bill with the provider. No cap from us, so no bar.',
  'options.spending.tokensThisMonth': 'Tokens this month',
  'options.spending.estimatedCost': 'Estimated cost',
  'options.spending.byokNote': 'Estimated from the token counts your provider returns, priced with the rates in Models. Your provider’s own dashboard is the authority.',
  'options.spending.mockIntro': 'The agent is running against the built-in mock provider, so nothing is being spent. Add a key in Keys, or sign in for hosted credits.',
  'options.spending.hostedIntro': 'Credit balance and history.',
  'options.spending.plan': 'Plan',
  'options.spending.balance': 'Balance',
  'options.spending.estimate': 'Estimate',
  'options.spending.topUp': 'Top up — 3,000 for $5',
  'options.spending.upgrade': 'Upgrade to Pro',

  // Account: plan and deletion.
  'options.account.intro': 'Subscription, top-ups, cancellation, and account deletion.',
  'options.account.plan': 'Plan',
  'options.account.planByok': 'your own key',
  'options.account.planMock': 'mock provider',
  'options.account.planTrial': 'trial',
  'options.account.byokNote': 'You’re running on your own provider key, so there’s no subscription here and nothing to cancel. Billing is between you and your provider.',
  'options.account.delete': 'Delete account',
  'options.account.deleteBody': 'Deletes your sign-in, runs history, page memory, collected data, keys, and credits. Credits are forfeit — that’s stated here before you confirm, not after.',
  'options.account.deleteConfirm': 'Delete your account and everything on this machine? Credits are forfeit.',
} as const;
