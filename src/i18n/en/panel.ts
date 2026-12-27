// The side panel: the run viewer for automations and General conversations
// (see common.ts for conventions). Mono status lines are lower case on
// purpose; they sit beside step numbers and costs.
export const panel = {
  // Every screen.
  'panel.settings': 'Settings',
  'panel.noRun': 'No run to show yet.',
  'panel.reading': 'Reading the page…',
  'panel.working': 'Working on it…',
  'panel.stoppedAfter': 'Stopped after {steps}',
  'panel.stop': 'Stop',
  'panel.resume': 'Resume',
  'panel.done': 'Done',
  'panel.viewData': 'View data',
  'panel.readOnlyOn': 'read only on',
  'panel.readOnlyOff': 'read only off',
  'panel.stepN': 'step {n}',

  // An automation's setup run, choosing the columns.
  'panel.setup.title': 'Setting up the columns',
  'panel.setup.nothingSaved': 'nothing saved yet',
  'panel.setup.untilConfirm': 'nothing changes until you confirm',
  'panel.setup.cancel': 'Cancel setup',
  'panel.newRows': 'new in this run',

  // Paused because the agent lost the tab.
  'panel.paused': 'Paused',
  'panel.detached.devtools': 'DevTools took over this tab, so the agent lost control.',
  'panel.detached.closed': 'The tab was closed, so the agent lost control.',
  'panel.detached.dismissed': 'The debugging bar was dismissed, so the agent lost control.',
  'panel.detached.nothingLost': 'Nothing was lost — it can pick up from step {n}.',

  // Paused because the hosted sign-in expired.
  'panel.signIn.title': 'Sign-in needed',
  'panel.signIn.body': 'Runs on credits need your account. Sign in, then resume this run.',
  'panel.signIn.ownKey': 'The first run on your own key is free, later ones take a licence. Sign in so we can check which this is. We never see your key.',
  'panel.signIn.done': 'You’re signed in',
  'panel.key.missing.title': 'Add your API key',
  'panel.key.missing.body': 'No key is saved. Add one in <link>Settings › Keys</link>, then resume.',
  'panel.key.refused.title': 'Your provider refused your key',
  'panel.key.refused.body': 'Check it, or add a new one, in <link>Settings › Keys</link>, then resume.',
  'panel.key.balance.title': 'Your provider account is out of funds',
  'panel.key.balance.body': 'Add funds or raise your spending limit with your provider, then resume.',
  'panel.key.model.title': 'Your provider won’t run this model',
  'panel.key.model.body': 'Choose another model, or turn reasoning effort off, in <link>Settings › Models</link>, then resume.',

  // General conversation: header lines.
  'panel.general.title': 'General',
  'panel.general.archived': 'Archived',
  'panel.general.canUse': 'can use  {sites}',
  'panel.general.noSites': 'no approved sites yet',
  'panel.general.noStepLimit': 'no step limit',
  'panel.general.collectOn': 'collect data on',
  'panel.general.approvalsOn': 'approvals on',
  'panel.general.tokensUsed': 'Tokens used',
  'panel.general.tokens': '{used} of {limit} tokens',

  // Under each Done row in a conversation.
  'panel.done.saveAsAutomation': 'Save as automation',
  'panel.done.downloadCsv': 'Download CSV',
  'panel.done.tableGone': 'That table no longer exists.',

  // A conversation's status line under the step log.
  'panel.status.picking': 'Paused at step {n}. Nothing is saved until you confirm, or say below what to change.',
  'panel.status.waiting': 'Paused at step {n}. Nothing is lost: it carries on from there when you answer, and leaves the tab alone until then.',
  'panel.status.stopped': 'Stopped at step {n}. Send another instruction to carry on.',
  'panel.status.stuck': "Couldn't make progress. Rephrase it, or say what to try, below.",

  // The instruction box at the bottom of a conversation.
  'panel.composer.limitWarning': 'This conversation has used {used} of its {limit} tokens. At {limit} it’s archived and you start a new one. Each step resends the conversation so far, so a new one also costs less.',
  'panel.composer.answer': 'Answer, or give a new instruction',
  'panel.composer.add': 'Add an instruction',
  'panel.composer.changeCourse': 'Add to the instruction, or change course',
  'panel.composer.another': 'Give another instruction',
  'panel.composer.send': 'Send',
  'panel.collect.ariaOn': 'Collect data, on',
  'panel.collect.ariaOff': 'Collect data, off',
  'panel.collect.on': 'Collect data — on',
  'panel.collect.off': 'Collect data — off',
  'panel.collect.infoLabel': 'What Collect data does',

  // A conversation archived at its token limit.
  'panel.archived.note': 'You can still read this conversation and download its data, but not send to it.',
  'panel.archived.newConversation': 'Start a new conversation',
  'panel.archived.sameSettings': 'Same sites and settings, without this history.',
  'panel.archived.start': 'Start',

  // Confirm gate. The detail and approve button come from the step log
  // (gate.detail.*, gate.approve.*).
  'panel.gate.title': 'Needs your approval',
  'panel.gate.irreversible': 'This can’t be undone.',
  'panel.gate.stop': 'Stop here',

  // An automation that couldn't make progress.
  'panel.stuck.tried': 'What I tried',
  'panel.stuck.triedDefault': 'Looked for the element the task needs',
  'panel.stuck.retried': 'Waited and retried',
  'panel.stuck.help': 'What would help',
  'panel.stuck.helpText': 'Show me where to click, or describe it differently.',
  'panel.stuck.showMe': 'Show me',
  'panel.stuck.rephrase': 'Rephrase',

  // Out of hosted credits. {credits} and {price} are filled in.
  'panel.credits.title': 'You’re out of credits',
  'panel.credits.body': 'This run stopped at step {n}. Nothing was lost — you can resume it from there once you have credits.',
  'panel.credits.notStarted': 'This run hasn’t started yet. You can resume it once you’ve paid.',
  'panel.credits.ownKey': 'Or <link>use your own API key</link>. The first run is free, then it takes a one-time licence.',
  'panel.credits.readyTitle': 'Ready to resume',
  'panel.credits.ready': 'You have {credits}.',
  'panel.credits.readyKey': 'This run will carry on with your own key.',
  'panel.licence.title': 'Your free run is used up',
  'panel.licence.body': 'More runs on your own key take a licence. You pay once, and your provider still bills you for the model.',
  'panel.licence.waiting': 'This run stopped at step {n}. You can resume it from there once you’ve paid.',
  'panel.licence.readyCredits': 'This run will carry on with credits.',

  // An automation run that finished.
  'panel.complete.notSaved': 'The automation isn’t saved yet. Go back to the New automation tab and click Save.',
  'panel.complete.runAgain': 'Run again',
  'panel.complete.fullLog': 'View full log',

  // Blocked: the run needs a site the user hasn't approved. <host> wraps
  // the site's address.
  'panel.blocked.title': 'No access to this site',
  'panel.blocked.general': 'The agent wants to open <host>{host}</host>, which isn’t one of your approved sites. It waits here until you decide.',
  'panel.blocked.automation': 'This automation needs permission for <host>{host}</host> before it can run.',
  'panel.blocked.revoke': 'You can revoke it any time in Settings.',
  'panel.blocked.revokeGeneral': 'You can revoke it any time in Settings. Or say below what it should do instead.',
  'panel.blocked.grant': 'Grant access',
  'panel.blocked.notNow': 'Not now',
  'panel.blocked.granted': 'Already granted',

  // Footer while an automation runs, and the spend meter otherwise.
  'panel.footer.notStarted': 'not started',
  'panel.footer.progress': 'step {n} of {max} · {cost}',
  'panel.meter.byok': '{tokens}K tokens · {usd} this month',
  'panel.meter.yourKey': 'your key',
  'panel.meter.mock': 'mock provider',
  'panel.meter.nothingSpent': 'nothing is being spent',
} as const;
