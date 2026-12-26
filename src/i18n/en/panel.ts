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
  'panel.signIn.body': 'Your session expired. The run is paused at step {n} and resumes once you sign in again.',
  'panel.signIn.button': 'Sign in',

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
  'panel.credits.body': 'This run stopped at step {n}. Nothing was lost — it resumes from there once you top up.',
  'panel.credits.topUp': 'Top up — {credits} for {price}',
  'panel.credits.upgrade': 'Upgrade to Pro — {credits}/mo',
  'panel.credits.ownKey': 'Or <b>use your own API key</b> and run without credits.',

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
