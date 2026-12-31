// Screen parts shared by the side panel, General and the run history: the
// step ledger and the column picker (see common.ts for conventions).
export const ui = {
  // Step ledger. "you" marks the user's own instruction where a step number
  // would be; lower case, like the mono step numbers beside it.
  'ui.ledger.you': 'you',
  'ui.ledger.needsAnswer': 'needs your answer',
  'ui.ledger.needsAnswerLabel': 'Needs your answer',
  'ui.ledger.noSteps': 'This run recorded no steps.',
  'ui.ledger.steps': 'Steps',

  // A General conversation folds earlier steps behind a link. Step numbers
  // arrive zero-padded ("01").
  'ui.fold.rows_one': 'Show {n} earlier row',
  'ui.fold.rows_other': 'Show {n} earlier rows',
  'ui.fold.step': 'Show step {step}',
  'ui.fold.steps': 'Show steps {from} to {to}',

  // A column-picker row in the step log once the choice is made:
  // "Found 26 items" / "2 columns confirmed".
  'ui.columns.found': 'Found',
  'ui.columns.items_one': '{n} item',
  'ui.columns.items_other': '{n} items',
  'ui.columns.aList': 'a list',
  'ui.columns.confirmed_one': '{n} column confirmed',
  'ui.columns.confirmed_other': '{n} columns confirmed',
  'ui.columns.next': 'tried the next match',
  'ui.columns.hint': 'looked for “{hint}”',
  'ui.columns.cancelled': 'setup cancelled',
  'ui.columns.replaced': 'replaced by a new instruction',
  'ui.columns.waiting': 'waiting for you to choose the columns',

  // Column picker (Collect data): choose what to save from each item.
  'ui.picker.needsChoice': 'needs your choice',
  'ui.picker.found_one': 'Found {n} item. Choose what to save from it.',
  'ui.picker.found_other': 'Found {n} items. Choose what to save from each one.',
  'ui.picker.outlined': 'The first one is outlined on the page.',
  'ui.picker.save': 'Save {name}',
  'ui.picker.columnName': 'Column name',
  'ui.picker.preview': 'small preview and a link',
  'ui.picker.still': 'a still and a link',
  'ui.picker.stillOn': 'a still and a link, on {on} of {count}',
  'ui.picker.hintLabel': 'The column to look for',
  'ui.picker.hintPlaceholder': 'e.g. the number of comments',
  'ui.picker.lookForIt': 'Look for it',
  'ui.picker.cancel': 'Cancel',
  'ui.picker.addColumn': 'Add a column',
  'ui.picker.nextMatch': 'Wrong items? Try the next match',
  'ui.picker.spotRepeats': 'Spot repeats by',
  'ui.picker.allValues': 'All the values',
  'ui.picker.maxNew': 'New items per run, at most',
  'ui.picker.reminder': "Reminder: {site}'s terms prohibit automated data collection, and accounts that do it can be restricted.",
  'ui.picker.keepOne': 'Keep at least one column.',
  'ui.picker.working': 'Working on it…',
  'ui.picker.confirm_one': 'Confirm {n} column',
  'ui.picker.confirm_other': 'Confirm {n} columns',

  // The kind of each column, shown small beside its name.
  'ui.kind.text': 'text',
  'ui.kind.link': 'link',
  'ui.kind.image': 'image',
  'ui.kind.video': 'video',
  'ui.kind.date': 'date',
  'ui.kind.number': 'number',

  // Signing in and buying (src/ui/Purchase.tsx). {price} is a formatted
  // amount, {credits} a number in the button and "3,002 credits" once paid.
  'ui.signIn.button': 'Sign in',
  // Beside every Sign in button and key field: what leaves the computer, said
  // before anything does (src/ui/WhatIsSent.tsx).
  'ui.sent.credits': 'To do a task, the agent sends the page it is working on through our servers to our providers. We don’t keep it. Our providers don’t train on it, and may keep it for up to 30 days to detect abuse.',
  'ui.sent.ownKey': 'To do a task, the agent sends the page it is working on straight to your provider, under your provider’s terms. It never goes through us.',
  'ui.sent.private': 'Password fields are left out, and card numbers, IBANs, other long numbers and API keys are removed first. When the agent can’t find its way, it also sends a picture of the page with those parts covered in black. Names and other text aren’t removed.',
  'ui.sent.account': 'Signing in creates an account with your email address.',
  'ui.buy.signIn': 'A purchase belongs to your account, so sign in first.',
  'ui.buy.credits': 'Buy {credits} credits — {price}',
  'ui.buy.licence': 'Buy the lifetime licence — {price}',
  'ui.buy.once': 'One payment, no subscription.',
  'ui.buy.opening': 'Opening the checkout…',
  'ui.buy.waiting': 'The checkout is open in a tab. This page updates by itself once you’ve paid.',
  'ui.buy.openAgain': 'Open the checkout again',
  'ui.buy.paid': 'Payment received. You have {credits}.',
  'ui.buy.licensed': 'Your licence is active.',
  // Links to the pages on the website (src/ui/SiteLinks.tsx).
  'ui.links.privacy': 'Privacy policy',
  'ui.links.terms': 'Terms of service',
  'ui.links.refunds': 'Refunds',
  'ui.links.support': 'Support',
} as const;
