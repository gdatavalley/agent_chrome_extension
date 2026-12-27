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
  'options.runs.intro': 'Every automation run and conversation. Select one to read its steps. To run an automation again, go to General and automations.',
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
  'options.guardrails.offOrigin': 'Other sites',
  'options.guardrails.iframes': 'Enter iframes',
  'options.guardrails.limit': 'Conversation limit',
  'options.guardrails.limitNote': 'A General conversation is archived once it has used this many tokens, and you start a new one. Each step resends the conversation so far, so a long one costs more per step.',

  // Sites: the sites the agent may work on.
  'options.sites.intro': 'Sites the agent may work on. Automations use the ones they list; General conversations can use all of them. Revoking takes effect immediately.',
  'options.sites.empty': 'Nothing granted yet. The agent asks per site, the first time it needs one.',
  'options.sites.revoke': 'Revoke',
  // {list} is the provider hosts, e.g. "api.openai.com".
  'options.sites.providers': 'Access to {list} is how your key reaches your provider. It’s managed in Keys, and the agent never opens these sites.',

  // Keys: your own provider keys.
  'options.keys.intro': 'Saved keys are never shown again. To replace a key, add the new one, then delete the old one.',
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
  'options.keys.addNote': 'Before it’s saved, the key is checked with a tiny request to your provider. It’s stored encrypted on this computer and never shown again. Adding your first key switches the agent to your own key.',
  // Followed by the mode drop-down.
  'options.keys.mode': 'Mode:',
  'options.keys.modeAria': 'Billing mode',
  'options.keys.modeMock': 'mock (dev, no key)',
  'options.keys.modeByok': 'your own key',
  'options.keys.modeHosted': 'hosted credits',

  // Models: model id, reasoning effort and prices.
  'options.models.needsKey': 'Add your OpenAI key in <link>Keys</link> first. Then you can choose the model and see its prices here.',
  'options.models.intro': 'The agent uses this model for every step. Choose one your provider account can use. If your key fails its test, the model is often the reason.',
  'options.models.model': 'Model',
  'options.models.modelAria': 'Model id',
  'options.models.effort': 'Reasoning effort',
  'options.models.effortLow': 'low',
  'options.models.effortMedium': 'medium',
  'options.models.effortHigh': 'high',
  'options.models.effortOff': 'off',
  'options.models.input': 'Input / 1M',
  'options.models.cachedInput': 'Cached input / 1M',
  'options.models.output': 'Output / 1M',
  // <m>…</m> is the option name in monospace: the text of effortOff.
  'options.models.costNote': 'Thinking is billed as output, which costs several times more than input, so a higher effort makes every run cost more. Choose <m>off</m> if your model doesn’t accept an effort setting.',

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
  'options.spending.byokIntro': 'You pay your provider directly for what the agent uses. We set no limit here, so set one with your provider.',
  'options.spending.tokensThisMonth': 'Tokens this month',
  'options.spending.estimatedCost': 'Estimated cost',
  'options.spending.byokNote': 'Estimated from the token counts your provider returns, priced with the rates in Models. Your provider’s own dashboard is the authority.',
  'options.spending.licenceNote': 'The first run on your own key is free. After that it takes a licence: you pay once, and your provider still bills you for the model.',
  'options.spending.mockIntro': 'The agent is running against the built-in mock provider, so nothing is being spent. Add a key in Keys, or sign in for hosted credits.',
  'options.spending.hostedIntro': 'Your credit balance. A run takes 1 credit to start, plus what its steps use.',
  'options.spending.plan': 'Plan',
  'options.spending.balance': 'Balance',
  'options.spending.estimate': 'Estimate',

  // Account: plan and deletion.
  'options.account.intro': 'Your sign-in, your plan and account deletion.',
  'options.account.plan': 'Plan',
  'options.account.planByok': 'your own key',
  'options.account.planMock': 'mock provider',
  'options.account.planTrial': 'trial',
  'options.account.planCredits': 'credits',
  'options.account.licence': 'Licence',
  'options.account.licenceActive': 'lifetime, active',
  'options.account.licenceFreeRun': 'first run free',
  'options.account.licenceNone': 'none, free run used',
  'options.account.signIn': 'Sign-in',
  'options.account.signedIn': 'signed in',
  'options.account.signedOut': 'not signed in',
  'options.account.byokNote': 'You’re running on your own provider key. There’s no subscription to cancel: the licence is one payment, and your provider bills you for the model.',
  'options.account.delete': 'Delete account',
  'options.account.deleteBody': 'Deletes your account and everything we hold on it: your email address, credits, licence and sign-ins. On this computer it deletes your automations, run history, page memory, collected data, keys and site access. Only your language and appearance settings stay.',
  'options.account.deleteLoss': 'Unused credits and your licence are lost, and deleting your account doesn’t refund them. Paddle, which handles payments, keeps its own records of the ones you made.',
  'options.account.deleting': 'Deleting…',
  // The question, then a line for each thing there is to lose. {credits}: "12 credits".
  'options.account.deleteConfirm': 'Delete your account and everything the extension keeps on this computer? This can’t be undone.',
  'options.account.loseCredits': 'You lose {credits}.',
  'options.account.loseLicence': 'You lose your lifetime licence.',
  // Signed out: only what is on this computer.
  'options.account.erase': 'Delete everything on this computer',
  'options.account.eraseBody': 'You’re not signed in, so this only clears this computer: your automations, run history, page memory, collected data, keys and site access. To delete your account too, sign in first.',
  'options.account.eraseConfirm': 'Delete everything the extension keeps on this computer? If you have an account, it stays, with its credits and licence. This can’t be undone.',
} as const;
