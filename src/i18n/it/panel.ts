import type { panel as en } from '../en/panel';

// The side panel: the run viewer for automations and General conversations
// (see en/common.ts for conventions). Mono status lines are lower case on
// purpose; they sit beside step numbers and costs.
export const panel: { readonly [K in keyof typeof en]: string } = {
  // Every screen.
  'panel.settings': 'Impostazioni',
  'panel.noRun': 'Ancora nessuna esecuzione da mostrare.',
  'panel.reading': 'Lettura della pagina…',
  'panel.working': 'Lavoro in corso…',
  'panel.stoppedAfter': 'Fermata dopo {steps}',
  'panel.stop': 'Ferma',
  'panel.resume': 'Riprendi',
  'panel.done': 'Fatto',
  'panel.viewData': 'Vedi i dati',
  'panel.readOnlyOn': 'sola lettura attivata',
  'panel.readOnlyOff': 'sola lettura disattivata',
  'panel.stepN': 'passaggio {n}',

  // An automation's setup run, choosing the columns.
  'panel.setup.title': 'Configurazione delle colonne',
  'panel.setup.nothingSaved': 'ancora nulla di salvato',
  'panel.setup.untilConfirm': 'nulla cambia finché non confermi',
  'panel.setup.cancel': 'Annulla configurazione',
  'panel.newRows': 'nuove in questa esecuzione',

  // Paused because the agent lost the tab.
  'panel.paused': 'In pausa',
  'panel.detached.devtools': 'DevTools ha preso questa scheda, quindi l’agente ne ha perso il controllo.',
  'panel.detached.closed': 'La scheda è stata chiusa, quindi l’agente ne ha perso il controllo.',
  'panel.detached.dismissed': 'La barra di debug è stata chiusa, quindi l’agente ne ha perso il controllo.',
  'panel.detached.nothingLost': 'Non si è perso nulla — può riprendere dal passaggio {n}.',

  // Paused because the hosted sign-in expired.
  'panel.signIn.title': 'Accesso richiesto',
  'panel.signIn.body': 'Per usare i crediti serve il tuo account. Accedi, poi riprendi questa esecuzione.',
  'panel.signIn.ownKey': 'La prima esecuzione con la tua chiave è gratis, per le altre serve una licenza. Accedi così possiamo verificarlo. Noi non vediamo mai la tua chiave.',
  'panel.signIn.done': 'Accesso effettuato',
  'panel.key.missing.title': 'Aggiungi la tua chiave API',
  'panel.key.missing.body': 'Non c’è nessuna chiave salvata. Aggiungine una in <link>Impostazioni › Chiavi</link>, poi riprendi.',
  'panel.key.refused.title': 'Il provider ha rifiutato la tua chiave',
  'panel.key.refused.body': 'Controllala, o aggiungine una nuova, in <link>Impostazioni › Chiavi</link>, poi riprendi.',
  'panel.key.balance.title': 'Il tuo account del provider ha esaurito i fondi',
  'panel.key.balance.body': 'Aggiungi fondi o alza il limite di spesa presso il provider, poi riprendi.',
  'panel.key.model.title': 'Il provider non esegue questo modello',
  'panel.key.model.body': 'Scegli un altro modello, o disattiva il ragionamento, in <link>Impostazioni › Modelli</link>, poi riprendi.',

  // General conversation: header lines.
  'panel.general.title': 'Generale',
  'panel.general.archived': 'Archiviata',
  'panel.general.canUse': 'può usare  {sites}',
  'panel.general.noSites': 'ancora nessun sito approvato',
  'panel.general.noStepLimit': 'nessun limite di passaggi',
  'panel.general.collectOn': 'raccogli dati attivato',
  'panel.general.approvalsOn': 'approvazioni attivate',
  'panel.general.tokensUsed': 'Token usati',
  'panel.general.tokens': '{used} di {limit} token',

  // Under each Done row in a conversation.
  'panel.done.saveAsAutomation': 'Salva come automazione',
  'panel.done.downloadCsv': 'Scarica CSV',
  'panel.done.tableGone': 'Quella tabella non esiste più.',

  // A conversation's status line under the step log.
  'panel.status.picking': 'In pausa al passaggio {n}. Nulla viene salvato finché non confermi, oppure scrivi qui sotto cosa cambiare.',
  'panel.status.waiting': 'In pausa al passaggio {n}. Non si perde nulla: riprende da lì quando rispondi e fino ad allora non tocca la scheda.',
  'panel.status.stopped': 'Fermata al passaggio {n}. Invia un’altra istruzione per continuare.',
  'panel.status.stuck': 'Impossibile proseguire. Riformula, oppure scrivi qui sotto cosa provare.',

  // The instruction box at the bottom of a conversation.
  'panel.composer.limitWarning': 'Questa conversazione ha usato {used} dei suoi {limit} token. A {limit} viene archiviata e ne inizi una nuova. Ogni passaggio invia di nuovo tutta la conversazione, quindi una nuova costa anche meno.',
  'panel.composer.answer': 'Rispondi o dai una nuova istruzione',
  'panel.composer.add': 'Aggiungi un’istruzione',
  'panel.composer.changeCourse': 'Aggiungi all’istruzione o cambia rotta',
  'panel.composer.another': 'Dai un’altra istruzione',
  'panel.composer.send': 'Invia',
  'panel.collect.ariaOn': 'Raccogli dati, attivato',
  'panel.collect.ariaOff': 'Raccogli dati, disattivato',
  'panel.collect.on': 'Raccogli dati — attivato',
  'panel.collect.off': 'Raccogli dati — disattivato',
  'panel.collect.infoLabel': 'Cosa fa Raccogli dati',

  // A conversation archived at its token limit.
  'panel.archived.note': 'Puoi ancora leggere questa conversazione e scaricarne i dati, ma non inviarle istruzioni.',
  'panel.archived.newConversation': 'Inizia una nuova conversazione',
  'panel.archived.sameSettings': 'Stessi siti e impostazioni, senza questa cronologia.',
  'panel.archived.start': 'Avvia',

  // Confirm gate. The detail and approve button come from the step log
  // (gate.detail.*, gate.approve.*).
  'panel.gate.title': 'Serve la tua approvazione',
  'panel.gate.irreversible': 'Non si può annullare.',
  'panel.gate.stop': 'Ferma qui',

  // An automation that couldn't make progress.
  'panel.stuck.tried': 'Cosa ho provato',
  'panel.stuck.triedDefault': 'Cercato l’elemento che serve all’attività',
  'panel.stuck.retried': 'Atteso e riprovato',
  'panel.stuck.help': 'Cosa aiuterebbe',
  'panel.stuck.helpText': 'Mostrami dove cliccare, o descrivilo in un altro modo.',
  'panel.stuck.showMe': 'Mostrami',
  'panel.stuck.rephrase': 'Riformula',

  // Out of hosted credits. {credits} and {price} are filled in.
  'panel.credits.title': 'Hai finito i crediti',
  'panel.credits.body': 'Questa esecuzione si è fermata al passaggio {n}. Non si è perso nulla — puoi riprenderla da lì quando hai crediti.',
  'panel.credits.notStarted': 'Questa esecuzione non è ancora partita. Puoi riprenderla dopo il pagamento.',
  'panel.credits.ownKey': 'Oppure <link>usa la tua chiave API</link>. La prima esecuzione è gratis, poi serve una licenza da pagare una volta sola.',
  'panel.credits.readyTitle': 'Pronta a riprendere',
  'panel.credits.ready': 'Hai {credits}.',
  'panel.credits.readyKey': 'Questa esecuzione continuerà con la tua chiave.',
  'panel.licence.title': 'Hai usato l’esecuzione gratuita',
  'panel.licence.body': 'Per altre esecuzioni con la tua chiave serve una licenza. La paghi una volta sola, e il modello continua a fatturartelo il tuo provider.',
  'panel.licence.waiting': 'Questa esecuzione si è fermata al passaggio {n}. Puoi riprenderla da lì dopo il pagamento.',
  'panel.licence.readyCredits': 'Questa esecuzione continuerà con i crediti.',

  // An automation run that finished.
  'panel.complete.notSaved': 'L’automazione non è ancora salvata. Torna alla scheda Nuova automazione e clicca Salva.',
  'panel.complete.runAgain': 'Esegui di nuovo',
  'panel.complete.fullLog': 'Vedi il registro completo',

  // Blocked: the run needs a site the user hasn't approved. <host> wraps
  // the site's address.
  'panel.blocked.title': 'Nessun accesso a questo sito',
  'panel.blocked.general': 'L’agente vuole aprire <host>{host}</host>, che non è tra i tuoi siti approvati. Resta in attesa finché non decidi.',
  'panel.blocked.automation': 'Questa automazione ha bisogno del permesso per <host>{host}</host> prima di poter essere eseguita.',
  'panel.blocked.revoke': 'Puoi revocarlo in qualsiasi momento nelle Impostazioni.',
  'panel.blocked.revokeGeneral': 'Puoi revocarlo in qualsiasi momento nelle Impostazioni. Oppure scrivi qui sotto cosa dovrebbe fare invece.',
  'panel.blocked.grant': 'Concedi l’accesso',
  'panel.blocked.notNow': 'Non ora',
  'panel.blocked.granted': 'Già concesso',

  // Footer while an automation runs, and the spend meter otherwise.
  'panel.footer.notStarted': 'non avviata',
  'panel.footer.progress': 'passaggio {n} di {max} · {cost}',
  'panel.meter.byok': '{tokens}K token · {usd} questo mese',
  'panel.meter.yourKey': 'la tua chiave',
  'panel.meter.mock': 'provider mock',
  'panel.meter.nothingSpent': 'non si sta spendendo nulla',
};
