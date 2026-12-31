import type { ui as en } from '../en/ui';

// Screen parts shared by the side panel, General and the run history: the
// step ledger and the column picker (see en/common.ts for conventions).
export const ui: { readonly [K in keyof typeof en]: string } = {
  // Step ledger. "you" marks the user's own instruction where a step number
  // would be; lower case, like the mono step numbers beside it.
  'ui.ledger.you': 'tu',
  'ui.ledger.needsAnswer': 'serve la tua risposta',
  'ui.ledger.needsAnswerLabel': 'Serve la tua risposta',
  'ui.ledger.noSteps': 'Questa esecuzione non ha registrato passaggi.',
  'ui.ledger.steps': 'Passaggi',

  // A General conversation folds earlier steps behind a link. Step numbers
  // arrive zero-padded ("01").
  'ui.fold.rows_one': 'Mostra {n} riga precedente',
  'ui.fold.rows_other': 'Mostra {n} righe precedenti',
  'ui.fold.step': 'Mostra il passaggio {step}',
  'ui.fold.steps': 'Mostra i passaggi da {from} a {to}',

  // A column-picker row in the step log once the choice is made:
  // "Found 26 items" / "2 columns confirmed".
  'ui.columns.found': 'Trovato',
  'ui.columns.items_one': '{n} elemento',
  'ui.columns.items_other': '{n} elementi',
  'ui.columns.aList': 'un elenco',
  'ui.columns.confirmed_one': '{n} colonna confermata',
  'ui.columns.confirmed_other': '{n} colonne confermate',
  'ui.columns.next': 'provata la corrispondenza successiva',
  'ui.columns.hint': 'cercato “{hint}”',
  'ui.columns.cancelled': 'configurazione annullata',
  'ui.columns.replaced': 'sostituito da una nuova istruzione',
  'ui.columns.waiting': 'in attesa che tu scelga le colonne',

  // Column picker (Collect data): choose what to save from each item.
  'ui.picker.needsChoice': 'serve la tua scelta',
  'ui.picker.found_one': 'Trovato {n} elemento. Scegli cosa salvarne.',
  'ui.picker.found_other': 'Trovati {n} elementi. Scegli cosa salvare da ognuno.',
  'ui.picker.outlined': 'Il primo è evidenziato nella pagina.',
  'ui.picker.save': 'Salva {name}',
  'ui.picker.columnName': 'Nome della colonna',
  'ui.picker.preview': 'una piccola anteprima e un link',
  'ui.picker.still': 'un fotogramma e un link',
  'ui.picker.stillOn': 'un fotogramma e un link, su {on} di {count}',
  'ui.picker.hintLabel': 'La colonna da cercare',
  'ui.picker.hintPlaceholder': 'es. il numero di commenti',
  'ui.picker.lookForIt': 'Cercala',
  'ui.picker.cancel': 'Annulla',
  'ui.picker.addColumn': 'Aggiungi una colonna',
  'ui.picker.nextMatch': 'Elementi sbagliati? Prova la corrispondenza successiva',
  'ui.picker.spotRepeats': 'Riconosci i duplicati in base a',
  'ui.picker.allValues': 'Tutti i valori',
  'ui.picker.maxNew': 'Massimo di nuovi elementi per esecuzione',
  'ui.picker.reminder': 'Promemoria: i termini di {site} vietano la raccolta automatica di dati, e gli account che la fanno possono essere limitati.',
  'ui.picker.keepOne': 'Tieni almeno una colonna.',
  'ui.picker.working': 'Lavoro in corso…',
  'ui.picker.confirm_one': 'Conferma {n} colonna',
  'ui.picker.confirm_other': 'Conferma {n} colonne',

  // The kind of each column, shown small beside its name.
  'ui.kind.text': 'testo',
  'ui.kind.link': 'link',
  'ui.kind.image': 'immagine',
  'ui.kind.video': 'video',
  'ui.kind.date': 'data',
  'ui.kind.number': 'numero',

  // Signing in and buying (src/ui/Purchase.tsx). {price} is a formatted
  // amount, {credits} a number in the button and "3,002 credits" once paid.
  'ui.signIn.button': 'Accedi',
  'ui.sent.credits': 'Per svolgere un’attività, l’agente invia la pagina su cui sta lavorando ai nostri fornitori, passando dai nostri server. Noi non la conserviamo. I nostri fornitori non la usano per l’addestramento e possono conservarla fino a 30 giorni per individuare abusi.',
  'ui.sent.ownKey': 'Per svolgere un’attività, l’agente invia la pagina su cui sta lavorando direttamente al tuo provider, secondo i termini del provider. Non passa mai da noi.',
  'ui.sent.private': 'I campi password sono esclusi e i numeri di carta, gli IBAN, gli altri numeri lunghi e le chiavi API vengono tolti prima. Quando l’agente non riesce a orientarsi, invia anche un’immagine della pagina con queste parti coperte in nero. I nomi e il resto del testo non vengono tolti.',
  'ui.sent.account': 'L’accesso crea un account con il tuo indirizzo email.',
  'ui.buy.signIn': 'L’acquisto è legato al tuo account, quindi prima accedi.',
  'ui.buy.credits': 'Compra {credits} crediti — {price}',
  'ui.buy.licence': 'Compra la licenza a vita — {price}',
  'ui.buy.once': 'Un solo pagamento, nessun abbonamento.',
  'ui.buy.opening': 'Apertura del pagamento…',
  'ui.buy.waiting': 'La pagina di pagamento è aperta in una scheda. Qui si aggiorna da solo appena hai pagato.',
  'ui.buy.openAgain': 'Riapri la pagina di pagamento',
  'ui.buy.paid': 'Pagamento ricevuto. Hai {credits}.',
  'ui.buy.licensed': 'La tua licenza è attiva.',
  'ui.links.privacy': 'Informativa sulla privacy',
  'ui.links.terms': 'Termini di servizio',
  'ui.links.refunds': 'Rimborsi',
  'ui.links.support': 'Assistenza',
};
