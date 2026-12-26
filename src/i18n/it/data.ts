import type { data as en } from '../en/data';

// Collected data: the table of rows and its downloads (an automation's Data
// tab, a General conversation's table), and the "i" note beside Collect data.
// Conventions: see en/common.ts.
export const data: { readonly [K in keyof typeof en]: string } = {
  // The "i" beside Collect data: one note for Compose, one for General and
  // the side panel.
  'data.info.automation': 'Attivalo se l’automazione deve salvare in una tabella ciò che trova, come post, annunci o prezzi. La prima esecuzione impara la pagina e ti chiede di confermare le colonne. Le esecuzioni successive riusano ciò che ha imparato invece di interrogare il modello ogni volta. I dati restano su questo dispositivo e si possono esportare in CSV o Excel.',
  'data.info.general': 'Quando è attivato, ciò che chiedi viene salvato in una tabella, come post, annunci o prezzi. L’agente trova gli elementi ripetuti nella pagina e ti chiede di confermare le colonne. I dati restano su questo dispositivo e si possono esportare in CSV o Excel.',

  // Above the table: "24 rows. 2 new in the last run, today 09:00."
  'data.rows_one': '{n} riga.',
  'data.rows_other': '{n} righe.',
  'data.newLastRun_one': '{n} nuova nell’ultima esecuzione, {when}.',
  'data.newLastRun_other': '{n} nuove nell’ultima esecuzione, {when}.',
  // {when} inside that sentence, for today and yesterday; older dates show as "16 Dec 09:12".
  'data.todayAt': 'oggi {time}',
  'data.yesterdayAt': 'ieri {time}',
  'data.show': 'Mostra',
  'data.allRows': 'Tutte le righe',
  'data.newRows': 'Nuove nell’ultima esecuzione',
  'data.csv': 'Scarica CSV',
  'data.excel': 'Scarica Excel',
  'data.zip': 'Immagini (ZIP)',
  'data.preparing': 'Preparazione…',
  // The sheet's name inside the Excel file, and the word added to the ZIP's file name.
  'data.sheet': 'Dati',
  'data.imagesFile': 'immagini',

  // The table.
  'data.empty': 'Ancora nessun dato raccolto. La prossima esecuzione riempirà questa tabella.',
  'data.collected': 'Raccolto il',
  'data.new': 'nuova',
  'data.none': 'Nessuno',
  'data.video': 'Video',
  'data.image': 'Immagine',
  'data.openVideo': 'Apri il video',
  'data.openImage': 'Apri l’immagine',
  'data.open': 'Apri',
  'data.showing': 'Sono mostrate le {shown} più recenti su {total}. I download includono tutte le righe.',

  // Under the table.
  'data.note': 'Le immagini sono piccole anteprime con un link all’originale. I video sono conservati come fotogramma e link. I dati restano su questo dispositivo.',
  'data.delete': 'Elimina i dati raccolti',
  'data.confirmDelete_one': 'Eliminare {n} riga raccolta e la sua anteprima? L’automazione mantiene le colonne e raccoglie di nuovo alla prossima esecuzione.',
  'data.confirmDelete_other': 'Eliminare tutte le {n} righe raccolte e le relative anteprime? L’automazione mantiene le colonne e raccoglie di nuovo alla prossima esecuzione.',
};
