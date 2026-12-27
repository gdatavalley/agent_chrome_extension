import type { onboarding as en } from '../en/onboarding';

// Onboarding (entrypoints/onboarding): six steps in a full tab. See
// en/common.ts for conventions.
export const onboarding: { readonly [K in keyof typeof en]: string } = {
  // Progress, top left of every step: "2 of 6".
  'onboarding.stepOf': '{n} di {total}',

  // Language picker, top right of the first step.
  'onboarding.language': 'Lingua',
  'onboarding.languageDetected': 'rilevata da Chrome',

  'onboarding.deleted.account': 'Il tuo account e tutto ciò che l’estensione conservava su questo computer sono stati eliminati.',
  'onboarding.deleted.data': 'Tutto ciò che l’estensione conservava su questo computer è stato eliminato.',

  // Step 1: welcome.
  'onboarding.welcome.title': 'Il tuo browser, al lavoro da solo',
  'onboarding.welcome.body': 'Descrivi un’attività. L’agente la porta a termine nel tuo browser, con gli account a cui hai già effettuato l’accesso.',
  'onboarding.welcome.stops': 'Ti mostra ogni passaggio e si ferma prima di qualsiasi azione che non può annullare.',
  'onboarding.welcome.start': 'Inizia',

  // Step 2: hosted credits or your own key.
  'onboarding.provider.title': 'Da dove prende l’intelligenza l’agente?',
  'onboarding.provider.hosted': 'Ci pensiamo noi',
  'onboarding.provider.hostedBody': 'Niente da configurare. Le tue automazioni e i dati raccolti restano sul tuo computer. Per svolgere un’attività, l’agente invia la pagina su cui sta lavorando ai nostri fornitori, passando dai nostri server. Noi non la conserviamo. I nostri fornitori non la usano per l’addestramento e possono conservarla fino a 30 giorni per individuare abusi.',
  // <b>…</b> is the clickable part.
  'onboarding.provider.byok': 'Hai già una chiave API? <b>Usa invece la tua chiave</b> — la prima esecuzione è gratis, poi la licenza a vita costa {price} una volta sola. Le tue pagine vanno direttamente al tuo provider, senza passare da noi.',
  'onboarding.continue': 'Continua',
  'onboarding.skip': 'Salta per ora',

  // Step 3, hosted: confirm the sign-in code shown here in the other tab.
  'onboarding.hosted.title': 'Conferma l’accesso',
  'onboarding.hosted.waiting': 'In attesa di conferma…',
  'onboarding.hosted.expired': 'Il codice è scaduto. Richiedine uno nuovo per riprovare.',
  'onboarding.hosted.newCode': 'Richiedi un nuovo codice',
  'onboarding.hosted.tabOpened': 'Si è appena aperta una scheda — accedi lì e inserisci questo codice.',
  'onboarding.hosted.openAgain': 'Riapri la scheda',

  // Step 3, own key: enter and test an API key.
  'onboarding.key.title': 'La tua chiave API',
  'onboarding.key.provider': 'Provider',
  'onboarding.key.keyAria': 'Chiave API',
  'onboarding.key.testing': 'Prova in corso…',
  'onboarding.key.works': 'Funziona',
  'onboarding.key.test': 'Prova',
  'onboarding.key.billingConfirm': 'Questo è un progetto Google Cloud con fatturazione attiva',
  'onboarding.key.geminiTitle': 'Le chiavi Gemini gratuite non sono private',
  'onboarding.key.geminiBody': 'Con il livello gratuito di Google, i contenuti delle pagine letti dall’agente possono essere usati per addestrare i modelli di Google, e possono leggerli dei revisori. Usa un progetto con fatturazione attiva.',
  'onboarding.key.storedTitle': 'Dove viene salvata',
  'onboarding.key.storedBody': 'Cifrata su questo computer e inviata solo al provider che hai scelto, mai a noi. Viene cancellata se la elimini nelle Impostazioni o se rimuovi l’estensione.',

  // Step 4: the two things Chrome asks about.
  'onboarding.permissions.title': 'Due cose che Chrome ti chiederà',
  'onboarding.permissions.siteAccess': 'Accesso ai siti',
  'onboarding.permissions.siteAccessBody': 'L’agente ha bisogno del permesso per ogni sito su cui lo usi. Li concedi uno alla volta e puoi revocarli quando vuoi. Non chiediamo mai l’accesso a tutti i siti.',
  'onboarding.permissions.banner': 'Il banner di debug',
  // A picture of Chrome's own bar; match the wording Chrome uses in your
  // language. {name} is the extension's name.
  'onboarding.permissions.bannerText': '{name} ha avviato il debug di questo browser',
  'onboarding.permissions.bannerCancel': 'Annulla',
  'onboarding.permissions.bannerBody': 'Chrome mostra questa barra ogni volta che l’agente controlla una pagina. È il modo in cui Chrome ti avvisa che qualcosa ha davvero il controllo — non possiamo nasconderla, e non dovresti volerlo. Scompare quando l’esecuzione termina.',
  'onboarding.permissions.ok': 'Ho capito',

  // Step 5: grant the first site.
  'onboarding.site.title': 'Quale sito per primo?',
  'onboarding.site.urlAria': 'URL del sito',
  'onboarding.site.thisTab': '(questa scheda)',
  'onboarding.site.badUrl': 'Non sembra l’URL di un sito.',
  'onboarding.site.refused': 'Chrome ha rifiutato. Puoi concedere l’accesso più tardi da un’automazione.',
  'onboarding.site.grant': 'Concedi l’accesso',

  // Step 6: hand-off to the Tasks tab.
  'onboarding.ready.title': 'Tutto pronto',
  'onboarding.ready.body': 'Crea la tua prima automazione, poi eseguila quando vuoi.',
  'onboarding.ready.tip': 'Inizia con qualcosa di piccolo e reversibile — leggere e riassumere invece di inviare moduli.',
  'onboarding.ready.create': 'Crea un’automazione',
};
