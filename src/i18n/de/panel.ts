// The side panel: the run viewer for automations and General conversations
// (see common.ts for conventions). Mono status lines are lower case on
// purpose; they sit beside step numbers and costs.
import type { panel as en } from '../en/panel';

export const panel: { readonly [K in keyof typeof en]: string } = {
  // Every screen.
  'panel.settings': 'Einstellungen',
  'panel.noRun': 'Noch keine Ausführung zum Anzeigen.',
  'panel.reading': 'Seite wird gelesen…',
  'panel.working': 'In Arbeit…',
  'panel.stoppedAfter': 'Gestoppt nach {steps}',
  'panel.stop': 'Stoppen',
  'panel.resume': 'Fortsetzen',
  'panel.done': 'Fertig',
  'panel.viewData': 'Daten ansehen',
  'panel.readOnlyOn': 'nur lesen an',
  'panel.readOnlyOff': 'nur lesen aus',
  'panel.stepN': 'Schritt {n}',

  // An automation's setup run, choosing the columns.
  'panel.setup.title': 'Spalten werden eingerichtet',
  'panel.setup.nothingSaved': 'noch nichts gespeichert',
  'panel.setup.untilConfirm': 'nichts ändert sich, bis Sie bestätigen',
  'panel.setup.cancel': 'Einrichtung abbrechen',
  'panel.newRows': 'neu in dieser Ausführung',

  // Paused because the agent lost the tab.
  'panel.paused': 'Pausiert',
  'panel.detached.devtools': 'DevTools hat diesen Tab übernommen, daher hat der Agent die Kontrolle verloren.',
  'panel.detached.closed': 'Der Tab wurde geschlossen, daher hat der Agent die Kontrolle verloren.',
  'panel.detached.dismissed': 'Die Debugging-Leiste wurde geschlossen, daher hat der Agent die Kontrolle verloren.',
  'panel.detached.nothingLost': 'Nichts ging verloren — es kann ab Schritt {n} weitergehen.',

  // Paused because the hosted sign-in expired.
  'panel.signIn.title': 'Anmeldung nötig',
  'panel.signIn.body': 'Credits gehören zu Ihrem Konto. Melden Sie sich an und setzen Sie die Ausführung dann fort.',
  'panel.signIn.ownKey': 'Die erste Ausführung mit Ihrem eigenen Schlüssel ist kostenlos, weitere brauchen eine Lizenz. Melden Sie sich an, damit wir das prüfen können. Ihren Schlüssel sehen wir nie.',
  'panel.signIn.done': 'Sie sind angemeldet',
  'panel.key.missing.title': 'Fügen Sie Ihren API-Schlüssel hinzu',
  'panel.key.missing.body': 'Es ist kein Schlüssel gespeichert. Fügen Sie unter <link>Einstellungen › Schlüssel</link> einen hinzu und setzen Sie dann fort.',
  'panel.key.refused.title': 'Ihr Anbieter hat Ihren Schlüssel abgelehnt',
  'panel.key.refused.body': 'Prüfen Sie ihn unter <link>Einstellungen › Schlüssel</link> oder fügen Sie dort einen neuen hinzu, und setzen Sie dann fort.',
  'panel.key.balance.title': 'Ihr Anbieterkonto hat kein Guthaben mehr',
  'panel.key.balance.body': 'Laden Sie bei Ihrem Anbieter Guthaben auf oder erhöhen Sie Ihr Ausgabenlimit, und setzen Sie dann fort.',
  'panel.key.model.title': 'Ihr Anbieter führt dieses Modell nicht aus',
  'panel.key.model.body': 'Wählen Sie unter <link>Einstellungen › Modelle</link> ein anderes Modell oder schalten Sie den Denkaufwand aus, und setzen Sie dann fort.',

  // General conversation: header lines.
  'panel.general.title': 'Allgemein',
  'panel.general.archived': 'Archiviert',
  'panel.general.canUse': 'darf nutzen  {sites}',
  'panel.general.noSites': 'noch keine freigegebenen Websites',
  'panel.general.noStepLimit': 'kein Schrittlimit',
  'panel.general.collectOn': 'Daten sammeln an',
  'panel.general.approvalsOn': 'Genehmigungen an',
  'panel.general.tokensUsed': 'Verbrauchte Token',
  'panel.general.tokens': '{used} von {limit} Token',

  // Under each Done row in a conversation.
  'panel.done.saveAsAutomation': 'Als Automatisierung speichern',
  'panel.done.downloadCsv': 'CSV herunterladen',
  'panel.done.tableGone': 'Diese Tabelle gibt es nicht mehr.',

  // A conversation's status line under the step log.
  'panel.status.picking': 'Bei Schritt {n} pausiert. Nichts wird gespeichert, bis Sie bestätigen oder unten sagen, was sich ändern soll.',
  'panel.status.waiting': 'Bei Schritt {n} pausiert. Nichts geht verloren: Es geht dort weiter, sobald Sie antworten, und der Tab bleibt bis dahin unberührt.',
  'panel.status.stopped': 'Bei Schritt {n} gestoppt. Senden Sie eine weitere Anweisung, um fortzufahren.',
  'panel.status.stuck': 'Festgefahren. Formulieren Sie es um oder sagen Sie unten, was versucht werden soll.',

  // The instruction box at the bottom of a conversation.
  'panel.composer.limitWarning': 'Diese Unterhaltung hat {used} von {limit} Token verbraucht. Bei {limit} wird sie archiviert und Sie beginnen eine neue. Jeder Schritt sendet die bisherige Unterhaltung erneut, eine neue kostet also auch weniger.',
  'panel.composer.answer': 'Antworten oder neue Anweisung geben',
  'panel.composer.add': 'Anweisung hinzufügen',
  'panel.composer.changeCourse': 'Anweisung ergänzen oder Kurs ändern',
  'panel.composer.another': 'Weitere Anweisung geben',
  'panel.composer.send': 'Senden',
  'panel.collect.ariaOn': 'Daten sammeln, an',
  'panel.collect.ariaOff': 'Daten sammeln, aus',
  'panel.collect.on': 'Daten sammeln — an',
  'panel.collect.off': 'Daten sammeln — aus',
  'panel.collect.infoLabel': 'Info zu Daten sammeln',

  // A conversation archived at its token limit.
  'panel.archived.note': 'Sie können diese Unterhaltung weiter lesen und ihre Daten herunterladen, aber nichts mehr senden.',
  'panel.archived.newConversation': 'Neue Unterhaltung beginnen',
  'panel.archived.sameSettings': 'Dieselben Websites und Einstellungen, ohne diesen Verlauf.',
  'panel.archived.start': 'Starten',

  // Confirm gate. The detail and approve button come from the step log
  // (gate.detail.*, gate.approve.*).
  'panel.gate.title': 'Ihre Genehmigung ist erforderlich',
  'panel.gate.irreversible': 'Dies kann nicht rückgängig gemacht werden.',
  'panel.gate.stop': 'Hier stoppen',

  // An automation that couldn't make progress.
  'panel.stuck.tried': 'Was ich versucht habe',
  'panel.stuck.triedDefault': 'Nach dem Element gesucht, das die Aufgabe braucht',
  'panel.stuck.retried': 'Gewartet und erneut versucht',
  'panel.stuck.help': 'Was helfen würde',
  'panel.stuck.helpText': 'Zeigen Sie mir, wo ich klicken soll, oder beschreiben Sie es anders.',
  'panel.stuck.showMe': 'Stelle zeigen',
  'panel.stuck.rephrase': 'Umformulieren',

  // Out of hosted credits. {credits} and {price} are filled in.
  'panel.credits.title': 'Ihre Credits sind aufgebraucht',
  'panel.credits.body': 'Diese Ausführung wurde bei Schritt {n} gestoppt. Nichts ging verloren — Sie können sie dort fortsetzen, sobald Sie Credits haben.',
  'panel.credits.notStarted': 'Diese Ausführung hat noch nicht begonnen. Sie können sie fortsetzen, sobald Sie bezahlt haben.',
  'panel.credits.ownKey': 'Oder <link>nutzen Sie Ihren eigenen API-Schlüssel</link>. Die erste Ausführung ist kostenlos, danach brauchen Sie eine einmalig bezahlte Lizenz.',
  'panel.credits.readyTitle': 'Bereit zum Fortsetzen',
  'panel.credits.ready': 'Sie haben {credits}.',
  'panel.credits.readyKey': 'Diese Ausführung läuft mit Ihrem eigenen Schlüssel weiter.',
  'panel.licence.title': 'Ihre kostenlose Ausführung ist verbraucht',
  'panel.licence.body': 'Für weitere Ausführungen mit Ihrem eigenen Schlüssel brauchen Sie eine Lizenz. Sie zahlen einmal, und Ihr Anbieter berechnet Ihnen weiterhin das Modell.',
  'panel.licence.waiting': 'Diese Ausführung wurde bei Schritt {n} gestoppt. Sie können sie dort fortsetzen, sobald Sie bezahlt haben.',
  'panel.licence.readyCredits': 'Diese Ausführung läuft mit Credits weiter.',

  // An automation run that finished.
  'panel.complete.notSaved': 'Die Automatisierung ist noch nicht gespeichert. Gehen Sie zurück zum Tab Neue Automatisierung und klicken Sie auf Speichern.',
  'panel.complete.runAgain': 'Erneut ausführen',
  'panel.complete.fullLog': 'Ganzes Protokoll ansehen',

  // Blocked: the run needs a site the user hasn't approved. <host> wraps
  // the site's address.
  'panel.blocked.title': 'Kein Zugriff auf diese Website',
  'panel.blocked.general': 'Der Agent möchte <host>{host}</host> öffnen, das nicht zu Ihren freigegebenen Websites gehört. Er wartet hier, bis Sie entscheiden.',
  'panel.blocked.automation': 'Diese Automatisierung braucht eine Berechtigung für <host>{host}</host>, bevor sie laufen kann.',
  'panel.blocked.revoke': 'Sie können sie jederzeit in den Einstellungen widerrufen.',
  'panel.blocked.revokeGeneral': 'Sie können sie jederzeit in den Einstellungen widerrufen. Oder sagen Sie unten, was er stattdessen tun soll.',
  'panel.blocked.grant': 'Zugriff gewähren',
  'panel.blocked.notNow': 'Nicht jetzt',
  'panel.blocked.granted': 'Bereits gewährt',

  // Footer while an automation runs, and the spend meter otherwise.
  'panel.footer.notStarted': 'nicht gestartet',
  'panel.footer.progress': 'Schritt {n} von {max} · {cost}',
  'panel.meter.byok': '{tokens}K Token · {usd} diesen Monat',
  'panel.meter.yourKey': 'Ihr Schlüssel',
  'panel.meter.mock': 'Mock-Anbieter',
  'panel.meter.nothingSpent': 'es wird nichts ausgegeben',
};
