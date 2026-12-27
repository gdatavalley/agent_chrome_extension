// Onboarding (entrypoints/onboarding): six steps in a full tab. See common.ts
// for conventions.
import type { onboarding as en } from '../en/onboarding';

export const onboarding: { readonly [K in keyof typeof en]: string } = {
  // Progress, top left of every step: "2 of 6".
  'onboarding.stepOf': '{n} von {total}',

  // Language picker, top right of the first step.
  'onboarding.language': 'Sprache',
  'onboarding.languageDetected': 'von Chrome erkannt',

  'onboarding.deleted.account': 'Ihr Konto und alles, was die Erweiterung auf diesem Rechner gespeichert hat, sind gelöscht.',
  'onboarding.deleted.data': 'Alles, was die Erweiterung auf diesem Rechner gespeichert hat, ist gelöscht.',

  // Step 1: welcome.
  'onboarding.welcome.title': 'Ihr Browser arbeitet selbstständig',
  'onboarding.welcome.body': 'Beschreiben Sie eine Aufgabe. Der Agent erledigt sie in Ihrem eigenen Browser, mit den Konten, bei denen Sie schon angemeldet sind.',
  'onboarding.welcome.stops': 'Er zeigt Ihnen jeden Schritt und stoppt vor allem, was er nicht rückgängig machen kann.',
  'onboarding.welcome.start': 'Loslegen',

  // Step 2: hosted credits or your own key.
  'onboarding.provider.title': 'Woher soll der Agent seine Intelligenz beziehen?',
  'onboarding.provider.hosted': 'Wir kümmern uns darum',
  'onboarding.provider.hostedBody': 'Nichts einzurichten. Ihre Automatisierungen und gesammelten Daten bleiben auf Ihrem Computer. Für eine Aufgabe sendet der Agent die Seite, an der er arbeitet, über unsere Server an unsere Anbieter. Wir speichern sie nicht. Unsere Anbieter trainieren nicht damit und können sie bis zu 30 Tage aufbewahren, um Missbrauch zu erkennen.',
  // <b>…</b> is the clickable part.
  'onboarding.provider.byok': 'Sie haben schon einen API-Schlüssel? <b>Stattdessen Ihren eigenen Schlüssel nutzen</b> — die erste Ausführung ist kostenlos, danach kostet die unbefristete Lizenz einmalig {price}. Ihre Seiten gehen direkt an Ihren Anbieter, nicht über uns.',
  'onboarding.continue': 'Weiter',
  'onboarding.skip': 'Vorerst überspringen',

  // Step 3, hosted: confirm the sign-in code shown here in the other tab.
  'onboarding.hosted.title': 'Anmeldung bestätigen',
  'onboarding.hosted.waiting': 'Warten auf Bestätigung…',
  'onboarding.hosted.expired': 'Der Code ist abgelaufen. Fordern Sie einen neuen an, um es erneut zu versuchen.',
  'onboarding.hosted.newCode': 'Neuen Code anfordern',
  'onboarding.hosted.tabOpened': 'Gerade wurde ein Tab geöffnet — melden Sie sich dort an und geben Sie diesen Code ein.',
  'onboarding.hosted.openAgain': 'Tab erneut öffnen',

  // Step 3, own key: enter and test an API key.
  'onboarding.key.title': 'Ihr API-Schlüssel',
  'onboarding.key.provider': 'Anbieter',
  'onboarding.key.keyAria': 'API-Schlüssel',
  'onboarding.key.testing': 'Wird getestet…',
  'onboarding.key.works': 'Funktioniert',
  'onboarding.key.test': 'Testen',
  'onboarding.key.billingConfirm': 'Dies ist ein Google Cloud-Projekt mit aktivierter Abrechnung',
  'onboarding.key.geminiTitle': 'Kostenlose Gemini-Schlüssel sind nicht privat',
  'onboarding.key.geminiBody': 'Im kostenlosen Kontingent von Google können Seiteninhalte, die der Agent liest, zum Training der Google-Modelle genutzt und von Prüfern gelesen werden. Nutzen Sie ein Projekt mit aktivierter Abrechnung.',
  'onboarding.key.storedTitle': 'Wo dies gespeichert wird',
  'onboarding.key.storedBody': 'Verschlüsselt auf diesem Computer und nur an den gewählten Anbieter gesendet, nie an uns. Er wird gelöscht, wenn Sie ihn in den Einstellungen löschen oder die Erweiterung entfernen.',

  // Step 4: the two things Chrome asks about.
  'onboarding.permissions.title': 'Zwei Dinge, nach denen Chrome Sie fragen wird',
  'onboarding.permissions.siteAccess': 'Websitezugriff',
  'onboarding.permissions.siteAccessBody': 'Der Agent braucht für jede Website, auf der Sie ihn nutzen, eine Berechtigung. Sie erteilen sie einzeln und können jede später widerrufen. Wir fragen nie nach Zugriff auf alle Websites.',
  'onboarding.permissions.banner': 'Die Debugging-Leiste',
  // A picture of Chrome's own bar; match the wording Chrome uses in your
  // language. {name} is the extension's name.
  'onboarding.permissions.bannerText': '{name} hat mit dem Debuggen dieses Browsers begonnen',
  'onboarding.permissions.bannerCancel': 'Abbrechen',
  'onboarding.permissions.bannerBody': 'Chrome zeigt diese Leiste, solange der Agent eine Seite steuert. So teilt Chrome Ihnen mit, dass etwas echte Kontrolle hat — wir können sie nicht ausblenden, und das sollten Sie auch nicht wollen. Sie verschwindet, wenn die Ausführung endet.',
  'onboarding.permissions.ok': 'Verstanden',

  // Step 5: grant the first site.
  'onboarding.site.title': 'Welche Website zuerst?',
  'onboarding.site.urlAria': 'Website-URL',
  'onboarding.site.thisTab': '(dieser Tab)',
  'onboarding.site.badUrl': 'Das sieht nicht nach einer Website-URL aus.',
  'onboarding.site.refused': 'Chrome hat das abgelehnt. Sie können den Zugriff stattdessen später über eine Automatisierung gewähren.',
  'onboarding.site.grant': 'Zugriff gewähren',

  // Step 6: hand-off to the Tasks tab.
  'onboarding.ready.title': 'Bereit',
  'onboarding.ready.body': 'Erstellen Sie Ihre erste Automatisierung und führen Sie sie aus, wann immer Sie möchten.',
  'onboarding.ready.tip': 'Beginnen Sie mit etwas Kleinem, Umkehrbarem — Lesen und Zusammenfassen statt Absenden.',
  'onboarding.ready.create': 'Automatisierung erstellen',
};
