import type { options as en } from '../en/options';

// Settings (entrypoints/options). See en/common.ts for conventions.
// Section headings reuse the nav labels (options.nav.*).
export const options: { readonly [K in keyof typeof en]: string } = {
  'options.back': '← Generale e automazioni',
  'options.nav.runs': 'Esecuzioni',
  'options.nav.guardrails': 'Limiti di sicurezza',
  'options.nav.sites': 'Siti',
  'options.nav.keys': 'Chiavi',
  'options.nav.models': 'Modelli',
  'options.nav.yourData': 'I tuoi dati',
  'options.nav.spending': 'Spesa',
  'options.nav.account': 'Account',

  // A switch's state, shown next to it.
  'options.on': 'attivato',
  'options.off': 'disattivato',
  // Screen-reader name of a switch: "Read only — on".
  'options.toggleAria': '{label} — {value}',

  // Runs: every run and conversation. The filter buttons are lower case.
  'options.runs.intro': 'Ogni esecuzione di automazione e ogni conversazione. Selezionane una per leggerne i passaggi. Per rieseguire un’automazione, vai a Generale e automazioni.',
  'options.runs.filter.all': 'tutte',
  'options.runs.filter.complete': 'completate',
  'options.runs.filter.stopped': 'fermate',
  'options.runs.filter.paused': 'in pausa',
  'options.runs.empty': 'Ancora nessuna esecuzione. Compaiono qui dopo la prima.',
  'options.runs.noMatch': 'Nessuna esecuzione corrisponde al filtro.',
  // Tag in front of a General conversation's title.
  'options.runs.general': 'Generale',
  // A run whose automation was deleted; {title} is the automation's name.
  'options.runs.deleted': '{title} (eliminata)',

  // Guardrails: defaults for new automations.
  'options.guardrails.intro': 'Il profilo predefinito per le nuove automazioni e il limite per le conversazioni di Generale.',
  'options.guardrails.readOnly': 'Sola lettura',
  'options.guardrails.maxSteps': 'Max passaggi',
  'options.guardrails.newTabs': 'Nuove schede',
  'options.guardrails.offOrigin': 'Navigazione verso altre origini',
  'options.guardrails.iframes': 'Accesso agli iframe',
  'options.guardrails.limit': 'Limite per conversazione',
  'options.guardrails.limitNote': 'Una conversazione di Generale viene archiviata quando ha usato questo numero di token, e ne inizi una nuova. Ogni passaggio invia di nuovo tutta la conversazione, quindi una conversazione lunga costa di più a ogni passaggio.',

  // Sites: the sites the agent may work on.
  'options.sites.intro': 'I siti su cui l’agente può lavorare. Le automazioni usano quelli che elencano; le conversazioni di Generale possono usarli tutti. La revoca ha effetto subito.',
  'options.sites.empty': 'Ancora nessun sito concesso. L’agente chiede per ogni sito, la prima volta che gli serve.',
  'options.sites.revoke': 'Revoca',
  // {list} is the provider hosts, e.g. "api.openai.com".
  'options.sites.providers': 'L’accesso ai provider dei modelli ({list}) è il modo in cui la tua chiave raggiunge l’API. Si gestisce in Chiavi e l’agente non ci naviga mai.',

  // Keys: your own provider keys.
  'options.keys.intro': 'Le chiavi salvate non vengono mai mostrate di nuovo. Per sostituirne una, aggiungi la nuova chiave ed elimina la vecchia.',
  'options.keys.verified': 'verificata il {date}',
  'options.keys.unverified': 'non verificata',
  'options.keys.testing': 'Prova in corso…',
  'options.keys.works': 'Funziona',
  'options.keys.test': 'Prova',
  'options.keys.delete': 'Elimina',
  'options.keys.addTitle': 'Aggiungi una chiave OpenAI',
  'options.keys.keyAria': 'Chiave API OpenAI',
  'options.keys.verifying': 'Verifica in corso…',
  'options.keys.add': 'Aggiungi',
  'options.keys.addNote': 'Prima di essere salvata, la chiave viene verificata con una vera chiamata da un token, poi viene cifrata su questo computer con Web Crypto. Aggiungendo la prima chiave, l’agente passa alla tua chiave. Le chiavi Gemini non sono ancora supportate.',
  // Followed by the mode drop-down.
  'options.keys.mode': 'Modalità:',
  'options.keys.modeAria': 'Modalità LLM',
  'options.keys.modeMock': 'mock (sviluppo, senza chiave)',
  'options.keys.modeByok': 'la tua chiave',
  'options.keys.modeHosted': 'crediti del servizio',

  // Models: model id, reasoning effort and prices.
  'options.models.needsKey': 'Prima aggiungi la tua chiave OpenAI in <link>Chiavi</link>. Poi qui potrai scegliere il modello e vederne i prezzi.',
  'options.models.intro': 'Un solo modello serve tutti i livelli di escalation. Imposta un id accessibile al tuo account del provider — se una chiave risulta rifiutata, di solito è perché l’account non può usare quell’id di modello.',
  'options.models.model': 'Modello',
  'options.models.modelAria': 'Id del modello',
  'options.models.effort': 'Livello di ragionamento',
  'options.models.effortLow': 'basso',
  'options.models.effortMedium': 'medio',
  'options.models.effortHigh': 'alto',
  'options.models.effortOff': 'disattivato — non inviare',
  'options.models.input': 'Input / 1M',
  'options.models.cachedInput': 'Input in cache / 1M',
  'options.models.output': 'Output / 1M',
  // <m>…</m> is the option name in monospace: the first word of effortOff.
  'options.models.costNote': 'L’output costa circa 6 volte l’input e i token di ragionamento si pagano come output, quindi qualsiasi livello sopra basso moltiplica la spesa di un’esecuzione. Scegli <m>disattivato</m> per i modelli che rifiutano il parametro.',

  // Your data: what the agent remembers about pages.
  'options.data.intro': 'L’agente ricorda la struttura delle pagine che ha usato, così la volta dopo lavora più in fretta. Tutto resta sul tuo computer.',
  'options.data.pages_one': '{n} pagina',
  'options.data.pages_other': '{n} pagine',
  'options.data.sites_one': '{n} sito',
  'options.data.sites_other': '{n} siti',
  'options.data.forget': 'Dimentica',
  'options.data.export': 'Esporta tutto',
  'options.data.deleteAll': 'Elimina tutte le pagine memorizzate',
  'options.data.deleteAllConfirm': 'Eliminare tutte le pagine memorizzate? L’agente le reimpara nelle prossime esecuzioni.',
  'options.data.neverStored': 'Cosa non viene mai salvato',
  'options.data.neverStoredBody': 'Testo delle pagine, valori dei moduli, password e tutto ciò che somiglia a un numero di carta o di documento. Solo la struttura della pagina e i passaggi che hanno funzionato.',
  'options.data.collectException': 'L’unica eccezione è ciò che scegli di salvare con Raccogli dati. Quelle righe sono conservate così come le mostrava la pagina, solo su questo dispositivo, e puoi esportarle o eliminarle dalla scheda Dati di ogni automazione.',
  'options.data.telemetry': 'Condividi statistiche d’uso anonime — numero di esecuzioni e totali di crediti, mai contenuti delle pagine, istruzioni o URL.',

  // Spending: what runs cost, per billing mode.
  'options.spending.byokIntro': 'La tua chiave, la tua fattura con il provider. Nessun tetto da parte nostra, quindi nessuna barra.',
  'options.spending.tokensThisMonth': 'Token questo mese',
  'options.spending.estimatedCost': 'Costo stimato',
  'options.spending.byokNote': 'Stimato dai conteggi di token restituiti dal provider, con le tariffe impostate in Modelli. Fa fede la dashboard del tuo provider.',
  'options.spending.licenceNote': 'La prima esecuzione con la tua chiave è gratis. Poi serve una licenza: la paghi una volta sola, e il modello continua a fatturartelo il tuo provider.',
  'options.spending.mockIntro': 'L’agente sta usando il provider mock integrato, quindi non si spende nulla. Aggiungi una chiave in Chiavi, o accedi per usare i crediti del servizio.',
  'options.spending.hostedIntro': 'Il tuo saldo di crediti. Un’esecuzione costa 1 credito per partire, più quello che usano i suoi passaggi.',
  'options.spending.plan': 'Piano',
  'options.spending.balance': 'Saldo',
  'options.spending.estimate': 'Stima',

  // Account: plan and deletion.
  'options.account.intro': 'Accesso, piano ed eliminazione dell’account.',
  'options.account.plan': 'Piano',
  'options.account.planByok': 'la tua chiave',
  'options.account.planMock': 'provider mock',
  'options.account.planTrial': 'prova',
  'options.account.planCredits': 'crediti',
  'options.account.licence': 'Licenza',
  'options.account.licenceActive': 'a vita, attiva',
  'options.account.licenceFreeRun': 'prima esecuzione gratis',
  'options.account.licenceNone': 'nessuna, esecuzione gratuita usata',
  'options.account.signIn': 'Accesso',
  'options.account.signedIn': 'effettuato',
  'options.account.signedOut': 'non effettuato',
  'options.account.byokNote': 'Stai usando la tua chiave del provider. Non c’è nessun abbonamento da disdire: la licenza è un pagamento unico, e il modello te lo fattura il tuo provider.',
  'options.account.delete': 'Elimina account',
  'options.account.deleteBody': 'Elimina il tuo account e tutto ciò che conserviamo al riguardo: indirizzo email, crediti, licenza e accessi. Su questo computer elimina automazioni, cronologia delle esecuzioni, memoria delle pagine, dati raccolti, chiavi e accesso ai siti. Restano solo le impostazioni di lingua e aspetto.',
  'options.account.deleteLoss': 'I crediti non usati e la licenza vanno persi, ed eliminare l’account non li rimborsa. Paddle, che gestisce i pagamenti, conserva i propri dati su quelli che hai fatto.',
  'options.account.deleting': 'Eliminazione…',
  'options.account.deleteConfirm': 'Eliminare il tuo account e tutto ciò che l’estensione conserva su questo computer? Non si può annullare.',
  'options.account.loseCredits': 'Perdi {credits}.',
  'options.account.loseLicence': 'Perdi la licenza a vita.',
  'options.account.erase': 'Elimina tutto da questo computer',
  'options.account.eraseBody': 'Non hai effettuato l’accesso, quindi viene svuotato solo questo computer: automazioni, cronologia delle esecuzioni, memoria delle pagine, dati raccolti, chiavi e accesso ai siti. Per eliminare anche l’account, prima accedi.',
  'options.account.eraseConfirm': 'Eliminare tutto ciò che l’estensione conserva su questo computer? Se hai un account, resta com’è, con i suoi crediti e la licenza. Non si può annullare.',
};
