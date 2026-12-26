import type { data as en } from '../en/data';

// Collected data: the table of rows and its downloads (an automation's Data
// tab, a General conversation's table), and the "i" note beside Collect data.
// Conventions: see common.ts.
export const data: { readonly [K in keyof typeof en]: string } = {
  // The "i" beside Collect data: one note for Compose, one for General and
  // the side panel.
  'data.info.automation': 'Activez cette option si l’automatisation doit enregistrer ce qu’elle trouve dans un tableau : publications, annonces ou prix, par exemple. La première exécution apprend la page et vous demande de confirmer les colonnes. Les exécutions suivantes réutilisent cet apprentissage au lieu d’interroger le modèle à chaque fois. Les données restent sur cet appareil et peuvent être exportées en CSV ou Excel.',
  'data.info.general': 'Tant que cette option est activée, ce que vous demandez est enregistré dans un tableau : publications, annonces ou prix, par exemple. L’agent trouve les éléments répétés sur la page et vous demande de confirmer les colonnes. Les données restent sur cet appareil et peuvent être exportées en CSV ou Excel.',

  // Above the table: "24 rows. 2 new in the last run, today 09:00."
  'data.rows_one': '{n} ligne.',
  'data.rows_other': '{n} lignes.',
  'data.newLastRun_one': '{n} nouvelle lors de la dernière exécution, {when}.',
  'data.newLastRun_other': '{n} nouvelles lors de la dernière exécution, {when}.',
  // {when} inside that sentence, for today and yesterday; older dates show as "16 Dec 09:12".
  'data.todayAt': 'aujourd’hui {time}',
  'data.yesterdayAt': 'hier {time}',
  'data.show': 'Afficher',
  'data.allRows': 'Toutes les lignes',
  'data.newRows': 'Nouvelles de la dernière exécution',
  'data.csv': 'Télécharger en CSV',
  'data.excel': 'Télécharger en Excel',
  'data.zip': 'Images (ZIP)',
  'data.preparing': 'Préparation…',
  // The sheet's name inside the Excel file, and the word added to the ZIP's file name.
  'data.sheet': 'Données',
  'data.imagesFile': 'images',

  // The table.
  'data.empty': 'Rien de collecté pour l’instant. La prochaine exécution remplira ce tableau.',
  'data.collected': 'Collecté le',
  'data.new': 'nouvelle',
  'data.none': 'Aucun',
  'data.video': 'Vidéo',
  'data.image': 'Image',
  'data.openVideo': 'Ouvrir la vidéo',
  'data.openImage': 'Ouvrir l’image',
  'data.open': 'Ouvrir',
  'data.showing': 'Affichage des {shown} plus récentes sur {total}. Les téléchargements contiennent toutes les lignes.',

  // Under the table.
  'data.note': 'Les images sont de petits aperçus avec un lien vers l’original. Les vidéos sont conservées sous forme d’image fixe et de lien. Les données restent sur cet appareil.',
  'data.delete': 'Supprimer les données collectées',
  'data.confirmDelete_one': 'Supprimer {n} ligne collectée et ses aperçus ? L’automatisation garde ses colonnes et collectera de nouveau à sa prochaine exécution.',
  'data.confirmDelete_other': 'Supprimer les {n} lignes collectées et leurs aperçus ? L’automatisation garde ses colonnes et collectera de nouveau à sa prochaine exécution.',
};
