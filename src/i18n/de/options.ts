// Settings (entrypoints/options). See common.ts for conventions.
// Section headings reuse the nav labels (options.nav.*).
import type { options as en } from '../en/options';

export const options: { readonly [K in keyof typeof en]: string } = {
  'options.back': '← Allgemein und Automatisierungen',
  'options.nav.runs': 'Ausführungen',
  'options.nav.guardrails': 'Schutzregeln',
  'options.nav.sites': 'Websites',
  'options.nav.keys': 'Schlüssel',
  'options.nav.models': 'Modelle',
  'options.nav.yourData': 'Ihre Daten',
  'options.nav.spending': 'Ausgaben',
  'options.nav.account': 'Konto',

  // A switch's state, shown next to it.
  'options.on': 'an',
  'options.off': 'aus',
  // Screen-reader name of a switch: "Read only — on".
  'options.toggleAria': '{label} — {value}',

  // Runs: every run and conversation. The filter buttons are lower case.
  'options.runs.intro': 'Alle Ausführungen von Automatisierungen und alle Unterhaltungen. Wählen Sie eine aus, um ihre Schritte zu lesen. Erneut ausführen lassen sich Automatisierungen unter Allgemein und Automatisierungen.',
  'options.runs.filter.all': 'alle',
  'options.runs.filter.complete': 'abgeschlossen',
  'options.runs.filter.stopped': 'gestoppt',
  'options.runs.filter.paused': 'pausiert',
  'options.runs.empty': 'Noch keine Ausführungen. Sie erscheinen hier nach der ersten.',
  'options.runs.noMatch': 'Keine Ausführungen passen zu diesem Filter.',
  // Tag in front of a General conversation's title.
  'options.runs.general': 'Allgemein',
  // A run whose automation was deleted; {title} is the automation's name.
  'options.runs.deleted': '{title} (gelöscht)',

  // Guardrails: defaults for new automations.
  'options.guardrails.intro': 'Das Standardprofil für neue Automatisierungen und das Limit für Unterhaltungen in Allgemein.',
  'options.guardrails.readOnly': 'Nur lesen',
  'options.guardrails.maxSteps': 'Max. Schritte',
  'options.guardrails.newTabs': 'Neue Tabs',
  'options.guardrails.offOrigin': 'Andere Websites aufrufen',
  'options.guardrails.iframes': 'In Iframes wechseln',
  'options.guardrails.limit': 'Limit pro Unterhaltung',
  'options.guardrails.limitNote': 'Eine Unterhaltung in Allgemein wird archiviert, sobald sie so viele Token verbraucht hat, und Sie beginnen eine neue. Jeder Schritt sendet die bisherige Unterhaltung erneut, eine lange kostet also mehr pro Schritt.',

  // Sites: the sites the agent may work on.
  'options.sites.intro': 'Websites, auf denen der Agent arbeiten darf. Automatisierungen nutzen die, die sie aufführen; Unterhaltungen in Allgemein können alle nutzen. Widerrufen wirkt sofort.',
  'options.sites.empty': 'Noch nichts gewährt. Der Agent fragt pro Website, wenn er sie zum ersten Mal braucht.',
  'options.sites.revoke': 'Widerrufen',
  // {list} is the provider hosts, e.g. "api.openai.com".
  'options.sites.providers': 'Über den Zugriff auf Modellanbieter ({list}) erreicht Ihr Schlüssel die API. Er wird unter Schlüssel verwaltet, und der Agent surft dort nie.',

  // Keys: your own provider keys.
  'options.keys.intro': 'Gespeicherte Schlüssel werden nie wieder angezeigt. Zum Wechseln fügen Sie den neuen Schlüssel hinzu und löschen den alten.',
  'options.keys.verified': 'geprüft am {date}',
  'options.keys.unverified': 'ungeprüft',
  'options.keys.testing': 'Wird getestet…',
  'options.keys.works': 'Funktioniert',
  'options.keys.test': 'Testen',
  'options.keys.delete': 'Löschen',
  'options.keys.addTitle': 'OpenAI-Schlüssel hinzufügen',
  'options.keys.keyAria': 'OpenAI-API-Schlüssel',
  'options.keys.verifying': 'Wird geprüft…',
  'options.keys.add': 'Hinzufügen',
  'options.keys.addNote': 'Der Schlüssel wird vor dem Speichern mit einem echten Aufruf über ein Token geprüft und dann auf diesem Rechner mit Web Crypto verschlüsselt. Mit dem ersten Schlüssel wechselt der Agent zu Ihrem eigenen Schlüssel. Gemini-Schlüssel sind noch nicht eingebunden.',
  // Followed by the mode drop-down.
  'options.keys.mode': 'Modus:',
  'options.keys.modeAria': 'LLM-Modus',
  'options.keys.modeMock': 'mock (Dev, kein Schlüssel)',
  'options.keys.modeByok': 'Ihr eigener Schlüssel',
  'options.keys.modeHosted': 'gehostete Credits',

  // Models: model id, reasoning effort and prices.
  'options.models.needsKey': 'Fügen Sie zuerst unter <link>Schlüssel</link> Ihren OpenAI-Schlüssel hinzu. Danach können Sie hier das Modell wählen und seine Preise sehen.',
  'options.models.intro': 'Ein Modell bedient jede Eskalationsstufe. Legen Sie eine ID fest, die Ihr Anbieterkonto nutzen kann — wird ein Schlüssel beim Test abgelehnt, liegt das meist an einer Modell-ID, die das Konto nicht nutzen darf.',
  'options.models.model': 'Modell',
  'options.models.modelAria': 'Modell-ID',
  'options.models.effort': 'Denkaufwand',
  'options.models.effortLow': 'niedrig',
  'options.models.effortMedium': 'mittel',
  'options.models.effortHigh': 'hoch',
  'options.models.effortOff': 'aus — nicht senden',
  'options.models.input': 'Eingabe / 1 Mio.',
  'options.models.cachedInput': 'Gecachte Eingabe / 1 Mio.',
  'options.models.output': 'Ausgabe / 1 Mio.',
  // <m>…</m> is the option name in monospace: the first word of effortOff.
  'options.models.costNote': 'Ausgabe kostet etwa 6x so viel wie Eingabe, und Reasoning-Token werden als Ausgabe abgerechnet; alles über niedrig vervielfacht also die Kosten einer Ausführung. Wählen Sie <m>aus</m> für Modelle, die den Parameter ablehnen.',

  // Your data: what the agent remembers about pages.
  'options.data.intro': 'Der Agent merkt sich den Aufbau von Seiten, die er genutzt hat, damit er beim nächsten Mal schneller ist. Das bleibt auf Ihrem Rechner.',
  'options.data.pages_one': '{n} Seite',
  'options.data.pages_other': '{n} Seiten',
  'options.data.sites_one': '{n} Website',
  'options.data.sites_other': '{n} Websites',
  'options.data.forget': 'Vergessen',
  'options.data.export': 'Alles exportieren',
  'options.data.deleteAll': 'Alle gemerkten Seiten löschen',
  'options.data.deleteAllConfirm': 'Alle gemerkten Seiten löschen? Der Agent lernt sie bei den nächsten Ausführungen neu.',
  'options.data.neverStored': 'Was nie gespeichert wird',
  'options.data.neverStoredBody': 'Seitentext, Formularwerte, Passwörter und alles, was einer Karten- oder Ausweisnummer entspricht. Nur der Seitenaufbau und die Schritte, die funktioniert haben.',
  'options.data.collectException': 'Die einzige Ausnahme ist, was Sie mit Daten sammeln speichern. Diese Zeilen werden so gespeichert, wie die Seite sie zeigte, nur auf diesem Gerät, und Sie können sie im Tab Daten jeder Automatisierung exportieren oder löschen.',
  'options.data.telemetry': 'Anonyme Nutzungsstatistiken teilen — Anzahl der Ausführungen und Credit-Summen, nie Seiteninhalte, Anweisungen oder URLs.',

  // Spending: what runs cost, per billing mode.
  'options.spending.byokIntro': 'Ihr Schlüssel, Ihre Rechnung beim Anbieter. Kein Limit von uns, also kein Balken.',
  'options.spending.tokensThisMonth': 'Token diesen Monat',
  'options.spending.estimatedCost': 'Geschätzte Kosten',
  'options.spending.byokNote': 'Geschätzt aus den Token-Zahlen, die Ihr Anbieter meldet, berechnet mit den Preisen unter Modelle. Maßgeblich ist das Dashboard Ihres Anbieters.',
  'options.spending.licenceNote': 'Die erste Ausführung mit Ihrem eigenen Schlüssel ist kostenlos. Danach brauchen Sie eine Lizenz: Sie zahlen einmal, und Ihr Anbieter berechnet Ihnen weiterhin das Modell.',
  'options.spending.mockIntro': 'Der Agent läuft mit dem eingebauten Mock-Anbieter, es wird also nichts ausgegeben. Fügen Sie unter Schlüssel einen Schlüssel hinzu, oder melden Sie sich für gehostete Credits an.',
  'options.spending.hostedIntro': 'Ihr Credit-Guthaben. Eine Ausführung kostet 1 Credit zum Start, dazu kommt, was ihre Schritte verbrauchen.',
  'options.spending.plan': 'Tarif',
  'options.spending.balance': 'Guthaben',
  'options.spending.estimate': 'Schätzung',

  // Account: plan and deletion.
  'options.account.intro': 'Ihre Anmeldung, Ihr Tarif und die Kontolöschung.',
  'options.account.plan': 'Tarif',
  'options.account.planByok': 'Ihr eigener Schlüssel',
  'options.account.planMock': 'Mock-Anbieter',
  'options.account.planTrial': 'Testphase',
  'options.account.planCredits': 'Credits',
  'options.account.licence': 'Lizenz',
  'options.account.licenceActive': 'unbefristet, aktiv',
  'options.account.licenceFreeRun': 'erste Ausführung kostenlos',
  'options.account.licenceNone': 'keine, kostenlose Ausführung verbraucht',
  'options.account.signIn': 'Anmeldung',
  'options.account.signedIn': 'angemeldet',
  'options.account.signedOut': 'nicht angemeldet',
  'options.account.byokNote': 'Sie nutzen Ihren eigenen Anbieterschlüssel. Es gibt kein Abo zu kündigen: Die Lizenz ist eine einmalige Zahlung, und das Modell berechnet Ihnen Ihr Anbieter.',
  'options.account.delete': 'Konto löschen',
  'options.account.deleteBody': 'Löscht Ihr Konto und alles, was wir dazu speichern: E-Mail-Adresse, Credits, Lizenz und Anmeldungen. Auf diesem Rechner werden Ihre Automatisierungen, der Ausführungsverlauf, das Seitengedächtnis, gesammelte Daten, Schlüssel und der Zugriff auf Websites gelöscht. Nur Ihre Einstellungen für Sprache und Darstellung bleiben.',
  'options.account.deleteLoss': 'Nicht genutzte Credits und Ihre Lizenz gehen verloren. Das Löschen des Kontos erstattet sie nicht. Paddle wickelt die Zahlungen ab und behält eigene Daten dazu.',
  'options.account.deleting': 'Wird gelöscht…',
  'options.account.deleteConfirm': 'Ihr Konto und alles löschen, was die Erweiterung auf diesem Rechner speichert? Dies kann nicht rückgängig gemacht werden.',
  'options.account.loseCredits': 'Sie verlieren {credits}.',
  'options.account.loseLicence': 'Sie verlieren Ihre unbefristete Lizenz.',
  'options.account.erase': 'Alles auf diesem Rechner löschen',
  'options.account.eraseBody': 'Sie sind nicht angemeldet. Daher wird nur dieser Rechner geleert: Ihre Automatisierungen, der Ausführungsverlauf, das Seitengedächtnis, gesammelte Daten, Schlüssel und der Zugriff auf Websites. Um auch Ihr Konto zu löschen, melden Sie sich zuerst an.',
  'options.account.eraseConfirm': 'Alles löschen, was die Erweiterung auf diesem Rechner speichert? Falls Sie ein Konto haben, bleibt es mit Credits und Lizenz bestehen. Dies kann nicht rückgängig gemacht werden.',
};
