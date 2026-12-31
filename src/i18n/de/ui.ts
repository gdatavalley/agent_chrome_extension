// Screen parts shared by the side panel, General and the run history: the
// step ledger and the column picker (see common.ts for conventions).
import type { ui as en } from '../en/ui';

export const ui: { readonly [K in keyof typeof en]: string } = {
  // Step ledger. "you" marks the user's own instruction where a step number
  // would be; lower case, like the mono step numbers beside it.
  'ui.ledger.you': 'Sie',
  'ui.ledger.needsAnswer': 'Ihre Antwort ist erforderlich',
  'ui.ledger.needsAnswerLabel': 'Ihre Antwort ist erforderlich',
  'ui.ledger.noSteps': 'Diese Ausführung hat keine Schritte aufgezeichnet.',
  'ui.ledger.steps': 'Schritte',

  // A General conversation folds earlier steps behind a link. Step numbers
  // arrive zero-padded ("01").
  'ui.fold.rows_one': '{n} frühere Zeile anzeigen',
  'ui.fold.rows_other': '{n} frühere Zeilen anzeigen',
  'ui.fold.step': 'Schritt {step} anzeigen',
  'ui.fold.steps': 'Schritte {from} bis {to} anzeigen',

  // A column-picker row in the step log once the choice is made:
  // "Found 26 items" / "2 columns confirmed".
  'ui.columns.found': 'Gefunden',
  'ui.columns.items_one': '{n} Eintrag',
  'ui.columns.items_other': '{n} Einträge',
  'ui.columns.aList': 'eine Liste',
  'ui.columns.confirmed_one': '{n} Spalte bestätigt',
  'ui.columns.confirmed_other': '{n} Spalten bestätigt',
  'ui.columns.next': 'nächsten Treffer versucht',
  'ui.columns.hint': 'nach “{hint}” gesucht',
  'ui.columns.cancelled': 'Einrichtung abgebrochen',
  'ui.columns.replaced': 'durch neue Anweisung ersetzt',
  'ui.columns.waiting': 'wartet auf Ihre Spaltenwahl',

  // Column picker (Collect data): choose what to save from each item.
  'ui.picker.needsChoice': 'Ihre Auswahl ist erforderlich',
  'ui.picker.found_one': '{n} Eintrag gefunden. Wählen Sie, was davon gespeichert werden soll.',
  'ui.picker.found_other': '{n} Einträge gefunden. Wählen Sie, was von jedem gespeichert werden soll.',
  'ui.picker.outlined': 'Der erste ist auf der Seite umrandet.',
  'ui.picker.save': '{name} speichern',
  'ui.picker.columnName': 'Spaltenname',
  'ui.picker.preview': 'kleine Vorschau und ein Link',
  'ui.picker.still': 'ein Standbild und ein Link',
  'ui.picker.stillOn': 'ein Standbild und ein Link, bei {on} von {count}',
  'ui.picker.hintLabel': 'Gesuchte Spalte',
  'ui.picker.hintPlaceholder': 'z. B. die Anzahl der Kommentare',
  'ui.picker.lookForIt': 'Danach suchen',
  'ui.picker.cancel': 'Abbrechen',
  'ui.picker.addColumn': 'Spalte hinzufügen',
  'ui.picker.nextMatch': 'Falsche Einträge? Nächsten Treffer versuchen',
  'ui.picker.spotRepeats': 'Duplikate erkennen an',
  'ui.picker.allValues': 'Alle Werte',
  'ui.picker.maxNew': 'Neue Einträge pro Ausführung, höchstens',
  'ui.picker.reminder': 'Zur Erinnerung: Die Nutzungsbedingungen von {site} verbieten das automatische Sammeln von Daten, und Konten, die das tun, können eingeschränkt werden.',
  'ui.picker.keepOne': 'Behalten Sie mindestens eine Spalte.',
  'ui.picker.working': 'In Arbeit…',
  'ui.picker.confirm_one': '{n} Spalte bestätigen',
  'ui.picker.confirm_other': '{n} Spalten bestätigen',

  // The kind of each column, shown small beside its name.
  'ui.kind.text': 'Text',
  'ui.kind.link': 'Link',
  'ui.kind.image': 'Bild',
  'ui.kind.video': 'Video',
  'ui.kind.date': 'Datum',
  'ui.kind.number': 'Zahl',

  // Signing in and buying (src/ui/Purchase.tsx). {price} is a formatted
  // amount, {credits} a number in the button and "3,002 credits" once paid.
  'ui.signIn.button': 'Anmelden',
  'ui.sent.credits': 'Für eine Aufgabe sendet der Agent die Seite, an der er arbeitet, über unsere Server an unsere Anbieter. Wir speichern sie nicht. Unsere Anbieter trainieren nicht damit und können sie bis zu 30 Tage aufbewahren, um Missbrauch zu erkennen.',
  'ui.sent.ownKey': 'Für eine Aufgabe sendet der Agent die Seite, an der er arbeitet, direkt an Ihren Anbieter. Es gelten dessen Bedingungen. Sie geht nie über uns.',
  'ui.sent.private': 'Passwortfelder bleiben außen vor, und Kartennummern, IBANs, andere lange Nummern und API-Schlüssel werden vorher entfernt. Findet sich der Agent nicht zurecht, sendet er auch ein Bild der Seite, in dem diese Teile geschwärzt sind. Namen und der übrige Text werden nicht entfernt.',
  'ui.sent.account': 'Bei der Anmeldung entsteht ein Konto mit Ihrer E-Mail-Adresse.',
  'ui.buy.signIn': 'Ein Kauf gehört zu Ihrem Konto. Melden Sie sich daher zuerst an.',
  'ui.buy.credits': '{credits} Credits kaufen — {price}',
  'ui.buy.licence': 'Unbefristete Lizenz kaufen — {price}',
  'ui.buy.once': 'Eine Zahlung, kein Abo.',
  'ui.buy.opening': 'Bezahlseite wird geöffnet…',
  'ui.buy.waiting': 'Die Bezahlseite ist in einem Tab geöffnet. Diese Seite aktualisiert sich von selbst, sobald Sie bezahlt haben.',
  'ui.buy.openAgain': 'Bezahlseite erneut öffnen',
  'ui.buy.paid': 'Zahlung eingegangen. Sie haben {credits}.',
  'ui.buy.licensed': 'Ihre Lizenz ist aktiv.',
  'ui.links.privacy': 'Datenschutzerklärung',
  'ui.links.terms': 'Nutzungsbedingungen',
  'ui.links.refunds': 'Erstattungen',
  'ui.links.support': 'Support',
};
