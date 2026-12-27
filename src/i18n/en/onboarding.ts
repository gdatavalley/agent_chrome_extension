// Onboarding (entrypoints/onboarding): six steps in a full tab. See common.ts
// for conventions.
export const onboarding = {
  // Progress, top left of every step: "2 of 6".
  'onboarding.stepOf': '{n} of {total}',

  // Language picker, top right of the first step.
  'onboarding.language': 'Language',
  'onboarding.languageDetected': 'detected from Chrome',

  // Above the first step, after deleting the account or this computer’s data.
  'onboarding.deleted.account': 'Your account and everything the extension kept on this computer are deleted.',
  'onboarding.deleted.data': 'Everything the extension kept on this computer is deleted.',

  // Step 1: welcome.
  'onboarding.welcome.title': 'Your browser, working on its own',
  'onboarding.welcome.body': 'Describe a task. The agent works through it in your own browser, using the accounts you’re already signed in to.',
  'onboarding.welcome.stops': 'It shows you every step and stops before anything it can’t undo.',
  'onboarding.welcome.start': 'Get started',

  // Step 2: hosted credits or your own key.
  'onboarding.provider.title': 'How should the agent get its intelligence?',
  'onboarding.provider.hosted': 'We handle it',
  'onboarding.provider.hostedBody': 'Nothing to set up. Your automations and collected data stay on your computer. To do a task, the agent sends the page it is working on through our servers to our providers. We don’t keep it. Our providers don’t train on it, and may keep it for up to 30 days to detect abuse.',
  // <b>…</b> is the clickable part.
  'onboarding.provider.byok': 'Already have an API key? <b>Use your own key instead</b> — the first run is free, then a lifetime licence costs {price} once. Your pages go straight to your provider, not through us.',
  'onboarding.continue': 'Continue',
  'onboarding.skip': 'Skip for now',

  // Step 3, hosted: confirm the sign-in code shown here in the other tab.
  'onboarding.hosted.title': 'Confirm your sign-in',
  'onboarding.hosted.waiting': 'Waiting for confirmation…',
  'onboarding.hosted.expired': 'The code expired. Get a new one to try again.',
  'onboarding.hosted.newCode': 'Get a new code',
  'onboarding.hosted.tabOpened': 'A tab just opened — sign in there and enter this code.',
  'onboarding.hosted.openAgain': 'Open the tab again',

  // Step 3, own key: enter and test an API key.
  'onboarding.key.title': 'Your API key',
  'onboarding.key.provider': 'Provider',
  'onboarding.key.keyAria': 'API key',
  'onboarding.key.testing': 'Testing…',
  'onboarding.key.works': 'Works',
  'onboarding.key.test': 'Test',
  'onboarding.key.billingConfirm': 'This is a billing-enabled Google Cloud project',
  'onboarding.key.geminiTitle': 'Free Gemini keys aren’t private',
  'onboarding.key.geminiBody': 'On Google’s free tier, page content the agent reads may be used to train Google’s models, and reviewers may read it. Use a billing-enabled project.',
  'onboarding.key.storedTitle': 'Where this is stored',
  'onboarding.key.storedBody': 'Encrypted on this computer and sent only to the provider you chose, never to us. Deleting the key in Settings, or removing the extension, erases it.',

  // Step 4: the two things Chrome asks about.
  'onboarding.permissions.title': 'Two things Chrome will ask you about',
  'onboarding.permissions.siteAccess': 'Site access',
  'onboarding.permissions.siteAccessBody': 'The agent needs permission for each site you use it on. You grant them one at a time, and you can revoke any of them later. We never ask for access to all sites.',
  'onboarding.permissions.banner': 'The debugging banner',
  // A picture of Chrome's own bar; match the wording Chrome uses in your
  // language. {name} is the extension's name.
  'onboarding.permissions.bannerText': '{name} started debugging this browser',
  'onboarding.permissions.bannerCancel': 'Cancel',
  'onboarding.permissions.bannerBody': 'Chrome shows this bar whenever the agent is controlling a page. It’s how Chrome tells you something has real control — we can’t hide it, and you shouldn’t want us to. It disappears when the run ends.',
  'onboarding.permissions.ok': 'Makes sense',

  // Step 5: grant the first site.
  'onboarding.site.title': 'Which site first?',
  'onboarding.site.urlAria': 'Site URL',
  'onboarding.site.thisTab': '(this tab)',
  'onboarding.site.badUrl': 'That doesn’t look like a site URL.',
  'onboarding.site.refused': 'Chrome turned that down. You can grant it later from an automation instead.',
  'onboarding.site.grant': 'Grant access',

  // Step 6: hand-off to the Tasks tab.
  'onboarding.ready.title': 'Ready',
  'onboarding.ready.body': 'Create your first automation, then run it whenever you like.',
  'onboarding.ready.tip': 'Start with something small and reversible — reading and summarising rather than submitting.',
  'onboarding.ready.create': 'Create an automation',
} as const;
