// Collected data: the table of rows and its downloads (an automation's Data
// tab, a General conversation's table), and the "i" note beside Collect data.
// Conventions: see common.ts.
import type { data as en } from '../en/data';

export const data: { readonly [K in keyof typeof en]: string } = {
  // The "i" beside Collect data: one note for Compose, one for General and
  // the side panel.
  'data.info.automation': 'Schalten Sie dies ein, wenn die Automatisierung Gefundenes in einer Tabelle speichern soll, etwa Beiträge, Angebote oder Preise. Die erste Ausführung lernt die Seite und lässt Sie die Spalten bestätigen. Spätere Ausführungen nutzen das Gelernte, statt jedes Mal das Modell zu fragen. Die Daten bleiben auf diesem Gerät und lassen sich als CSV oder Excel exportieren.',
  'data.info.general': 'Solange dies an ist, wird das Gewünschte in einer Tabelle gespeichert, etwa Beiträge, Angebote oder Preise. Der Agent findet die wiederkehrenden Einträge auf der Seite und lässt Sie die Spalten bestätigen. Die Daten bleiben auf diesem Gerät und lassen sich als CSV oder Excel exportieren.',

  // Above the table: "24 rows. 2 new in the last run, today 09:00."
  'data.rows_one': '{n} Zeile.',
  'data.rows_other': '{n} Zeilen.',
  'data.newLastRun_one': '{n} neu in der letzten Ausführung, {when}.',
  'data.newLastRun_other': '{n} neu in der letzten Ausführung, {when}.',
  // {when} inside that sentence, for today and yesterday; older dates show as "16 Dec 09:12".
  'data.todayAt': 'heute {time}',
  'data.yesterdayAt': 'gestern {time}',
  'data.show': 'Anzeigen',
  'data.allRows': 'Alle Zeilen',
  'data.newRows': 'Neu in der letzten Ausführung',
  'data.csv': 'CSV herunterladen',
  'data.excel': 'Excel herunterladen',
  'data.zip': 'Bilder (ZIP)',
  'data.preparing': 'Wird vorbereitet…',
  // The sheet's name inside the Excel file, and the word added to the ZIP's file name.
  'data.sheet': 'Daten',
  'data.imagesFile': 'Bilder',

  // The table.
  'data.empty': 'Noch nichts gesammelt. Die nächste Ausführung füllt diese Tabelle.',
  'data.collected': 'Gesammelt',
  'data.new': 'neu',
  'data.none': 'Keine',
  'data.video': 'Video',
  'data.image': 'Bild',
  'data.openVideo': 'Video öffnen',
  'data.openImage': 'Bild öffnen',
  'data.open': 'Öffnen',
  'data.showing': 'Die neuesten {shown} von {total} werden angezeigt. Die Downloads enthalten alle Zeilen.',

  // Under the table.
  'data.note': 'Bilder sind kleine Vorschauen mit Link zum Original. Videos werden als Standbild mit Link gespeichert. Die Daten bleiben auf diesem Gerät.',
  'data.delete': 'Gesammelte Daten löschen',
  'data.confirmDelete_one': 'Die {n} gesammelte Zeile und ihre Vorschau löschen? Die Automatisierung behält ihre Spalten und sammelt bei der nächsten Ausführung erneut.',
  'data.confirmDelete_other': 'Alle {n} gesammelten Zeilen und ihre Vorschauen löschen? Die Automatisierung behält ihre Spalten und sammelt bei der nächsten Ausführung erneut.',
};
