import type { onboarding as en } from '../en/onboarding';

// Onboarding (entrypoints/onboarding): six steps in a full tab. See common.ts
// for conventions.
export const onboarding: { readonly [K in keyof typeof en]: string } = {
  // Progress, top left of every step: "2 of 6".
  'onboarding.stepOf': '{n} sur {total}',

  // Language picker, top right of the first step.
  'onboarding.language': 'Langue',
  'onboarding.languageDetected': 'détectée depuis Chrome',

  'onboarding.deleted.account': 'Votre compte et tout ce que l’extension conservait sur cet ordinateur sont supprimés.',
  'onboarding.deleted.data': 'Tout ce que l’extension conservait sur cet ordinateur est supprimé.',

  // Step 1: welcome.
  'onboarding.welcome.title': 'Votre navigateur, en autonomie',
  'onboarding.welcome.body': 'Décrivez une tâche. L’agent s’en charge dans votre propre navigateur, avec les comptes auxquels vous êtes déjà connecté.',
  'onboarding.welcome.stops': 'Il vous montre chaque étape et s’arrête avant toute action irréversible.',
  'onboarding.welcome.start': 'Commencer',

  // Step 2: hosted credits or your own key.
  'onboarding.provider.title': 'Comment l’agent doit-il obtenir son intelligence ?',
  'onboarding.provider.hosted': 'Nous nous en occupons',
  'onboarding.provider.hostedBody': 'Rien à configurer. Vos automatisations et les données collectées restent sur votre ordinateur. Pour accomplir une tâche, l’agent envoie la page sur laquelle il travaille à nos fournisseurs, en passant par nos serveurs. Nous ne la conservons pas. Nos fournisseurs ne l’utilisent pas pour entraîner leurs modèles et peuvent la conserver jusqu’à 30 jours pour détecter les abus.',
  // <b>…</b> is the clickable part.
  'onboarding.provider.byok': 'Vous avez déjà une clé API ? <b>Utilisez plutôt votre propre clé</b> — la première exécution est gratuite, puis la licence à vie coûte {price}, une seule fois. Vos pages vont directement à votre fournisseur, sans passer par nous.',
  'onboarding.continue': 'Continuer',
  'onboarding.skip': 'Passer pour l’instant',

  // Step 3, hosted: confirm the sign-in code shown here in the other tab.
  'onboarding.hosted.title': 'Confirmez votre connexion',
  'onboarding.hosted.waiting': 'En attente de confirmation…',
  'onboarding.hosted.expired': 'Le code a expiré. Obtenez-en un nouveau pour réessayer.',
  'onboarding.hosted.newCode': 'Obtenir un nouveau code',
  'onboarding.hosted.tabOpened': 'Un onglet vient de s’ouvrir — connectez-vous-y et saisissez ce code.',
  'onboarding.hosted.openAgain': 'Rouvrir l’onglet',

  // Step 3, own key: enter and test an API key.
  'onboarding.key.title': 'Votre clé API',
  'onboarding.key.provider': 'Fournisseur',
  'onboarding.key.keyAria': 'Clé API',
  'onboarding.key.testing': 'Test en cours…',
  'onboarding.key.works': 'Fonctionne',
  'onboarding.key.test': 'Tester',
  'onboarding.key.billingConfirm': 'Il s’agit d’un projet Google Cloud avec facturation activée',
  'onboarding.key.geminiTitle': 'Les clés Gemini gratuites ne sont pas privées',
  'onboarding.key.geminiBody': 'Avec l’offre gratuite de Google, le contenu des pages lu par l’agent peut servir à entraîner les modèles de Google, et des réviseurs peuvent le lire. Utilisez un projet avec facturation activée.',
  'onboarding.key.storedTitle': 'Où elle est stockée',
  'onboarding.key.storedBody': 'Chiffrée sur cet ordinateur et envoyée uniquement au fournisseur choisi, jamais à nous. Supprimer la clé dans les Paramètres, ou désinstaller l’extension, l’efface.',

  // Step 4: the two things Chrome asks about.
  'onboarding.permissions.title': 'Deux choses que Chrome va vous demander',
  'onboarding.permissions.siteAccess': 'Accès aux sites',
  'onboarding.permissions.siteAccessBody': 'L’agent a besoin d’une autorisation pour chaque site où vous l’utilisez. Vous les accordez une par une, et vous pouvez révoquer chacune plus tard. Nous ne demandons jamais l’accès à tous les sites.',
  'onboarding.permissions.banner': 'La barre de débogage',
  // A picture of Chrome's own bar; match the wording Chrome uses in your
  // language. {name} is the extension's name.
  'onboarding.permissions.bannerText': '{name} a commencé à déboguer ce navigateur',
  'onboarding.permissions.bannerCancel': 'Annuler',
  'onboarding.permissions.bannerBody': 'Chrome affiche cette barre chaque fois que l’agent contrôle une page. C’est ainsi que Chrome vous signale qu’un programme a vraiment la main — nous ne pouvons pas la masquer, et vous ne devriez pas le vouloir. Elle disparaît à la fin de l’exécution.',
  'onboarding.permissions.ok': 'Compris',

  // Step 5: grant the first site.
  'onboarding.site.title': 'Quel site en premier ?',
  'onboarding.site.urlAria': 'URL du site',
  'onboarding.site.thisTab': '(cet onglet)',
  'onboarding.site.badUrl': 'Cela ne ressemble pas à une URL de site.',
  'onboarding.site.refused': 'Chrome a refusé. Vous pourrez l’accorder plus tard depuis une automatisation.',
  'onboarding.site.grant': 'Accorder l’accès',

  // Step 6: hand-off to the Tasks tab.
  'onboarding.ready.title': 'C’est prêt',
  'onboarding.ready.body': 'Créez votre première automatisation, puis exécutez-la quand vous le souhaitez.',
  'onboarding.ready.tip': 'Commencez par quelque chose de simple et réversible — lire et résumer plutôt que soumettre.',
  'onboarding.ready.create': 'Créer une automatisation',
};
