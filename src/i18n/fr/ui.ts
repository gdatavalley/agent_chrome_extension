import type { ui as en } from '../en/ui';

// Screen parts shared by the side panel, General and the run history: the
// step ledger and the column picker (see common.ts for conventions).
export const ui: { readonly [K in keyof typeof en]: string } = {
  // Step ledger. "you" marks the user's own instruction where a step number
  // would be; lower case, like the mono step numbers beside it.
  'ui.ledger.you': 'vous',
  'ui.ledger.needsAnswer': 'votre réponse est requise',
  'ui.ledger.needsAnswerLabel': 'Votre réponse est requise',
  'ui.ledger.noSteps': 'Cette exécution n’a enregistré aucune étape.',
  'ui.ledger.steps': 'Étapes',

  // A General conversation folds earlier steps behind a link. Step numbers
  // arrive zero-padded ("01").
  'ui.fold.rows_one': 'Afficher {n} ligne précédente',
  'ui.fold.rows_other': 'Afficher {n} lignes précédentes',
  'ui.fold.step': 'Afficher l’étape {step}',
  'ui.fold.steps': 'Afficher les étapes {from} à {to}',

  // A column-picker row in the step log once the choice is made:
  // "Found 26 items" / "2 columns confirmed".
  'ui.columns.found': 'Trouvé',
  'ui.columns.items_one': '{n} élément',
  'ui.columns.items_other': '{n} éléments',
  'ui.columns.aList': 'une liste',
  'ui.columns.confirmed_one': '{n} colonne confirmée',
  'ui.columns.confirmed_other': '{n} colonnes confirmées',
  'ui.columns.next': 'correspondance suivante essayée',
  'ui.columns.hint': 'cherché “{hint}”',
  'ui.columns.cancelled': 'configuration annulée',
  'ui.columns.replaced': 'remplacé par une nouvelle instruction',
  'ui.columns.waiting': 'attend que vous choisissiez les colonnes',

  // Column picker (Collect data): choose what to save from each item.
  'ui.picker.needsChoice': 'votre choix est requis',
  'ui.picker.found_one': '{n} élément trouvé. Choisissez quoi en enregistrer.',
  'ui.picker.found_other': '{n} éléments trouvés. Choisissez quoi enregistrer pour chacun.',
  'ui.picker.outlined': 'Le premier est entouré sur la page.',
  'ui.picker.save': 'Enregistrer {name}',
  'ui.picker.columnName': 'Nom de la colonne',
  'ui.picker.preview': 'petit aperçu et lien',
  'ui.picker.still': 'image fixe et lien',
  'ui.picker.stillOn': 'image fixe et lien, pour {on} sur {count}',
  'ui.picker.hintLabel': 'La colonne à chercher',
  'ui.picker.hintPlaceholder': 'p. ex. le nombre de commentaires',
  'ui.picker.lookForIt': 'Chercher',
  'ui.picker.cancel': 'Annuler',
  'ui.picker.addColumn': 'Ajouter une colonne',
  'ui.picker.nextMatch': 'Mauvais éléments ? Essayer la correspondance suivante',
  'ui.picker.spotRepeats': 'Repérer les doublons par',
  'ui.picker.allValues': 'Toutes les valeurs',
  'ui.picker.maxNew': 'Nouveaux éléments par exécution, au plus',
  'ui.picker.reminder': 'Rappel : les conditions de {site} interdisent la collecte automatisée de données, et les comptes qui la pratiquent peuvent être restreints.',
  'ui.picker.keepOne': 'Gardez au moins une colonne.',
  'ui.picker.working': 'Travail en cours…',
  'ui.picker.confirm_one': 'Confirmer {n} colonne',
  'ui.picker.confirm_other': 'Confirmer {n} colonnes',

  // The kind of each column, shown small beside its name.
  'ui.kind.text': 'texte',
  'ui.kind.link': 'lien',
  'ui.kind.image': 'image',
  'ui.kind.video': 'vidéo',
  'ui.kind.date': 'date',
  'ui.kind.number': 'nombre',
};
