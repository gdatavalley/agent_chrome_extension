import type { options as en } from '../en/options';

// Settings (entrypoints/options). See common.ts for conventions.
// Section headings reuse the nav labels (options.nav.*).
export const options: { readonly [K in keyof typeof en]: string } = {
  'options.back': '← Général et automatisations',
  'options.nav.runs': 'Exécutions',
  'options.nav.guardrails': 'Garde-fous',
  'options.nav.sites': 'Sites',
  'options.nav.keys': 'Clés',
  'options.nav.models': 'Modèles',
  'options.nav.yourData': 'Vos données',
  'options.nav.spending': 'Dépenses',
  'options.nav.account': 'Compte',

  // A switch's state, shown next to it.
  'options.on': 'activé',
  'options.off': 'désactivé',
  // Screen-reader name of a switch: "Read only — on".
  'options.toggleAria': '{label} — {value}',

  // Runs: every run and conversation. The filter buttons are lower case.
  'options.runs.intro': 'Chaque exécution d’automatisation et chaque conversation. Sélectionnez-en une pour lire ses étapes. Pour relancer une automatisation, passez par Général et automatisations.',
  'options.runs.filter.all': 'toutes',
  'options.runs.filter.complete': 'terminées',
  'options.runs.filter.stopped': 'arrêtées',
  'options.runs.filter.paused': 'en pause',
  'options.runs.empty': 'Aucune exécution pour l’instant. Elles apparaîtront ici après la première.',
  'options.runs.noMatch': 'Aucune exécution ne correspond à ce filtre.',
  // Tag in front of a General conversation's title.
  'options.runs.general': 'Général',
  // A run whose automation was deleted; {title} is the automation's name.
  'options.runs.deleted': '{title} (supprimée)',

  // Guardrails: defaults for new automations.
  'options.guardrails.intro': 'Le profil par défaut des nouvelles automatisations, et la limite des conversations Général.',
  'options.guardrails.readOnly': 'Lecture seule',
  'options.guardrails.maxSteps': 'Étapes max',
  'options.guardrails.newTabs': 'Nouveaux onglets',
  'options.guardrails.offOrigin': 'Autres sites',
  'options.guardrails.iframes': 'Entrer dans les iframes',
  'options.guardrails.limit': 'Limite par conversation',
  'options.guardrails.limitNote': 'Une conversation Général est archivée dès qu’elle a utilisé ce nombre de tokens, et vous en commencez une nouvelle. Chaque étape renvoie toute la conversation, donc une longue conversation coûte plus cher par étape.',

  // Sites: the sites the agent may work on.
  'options.sites.intro': 'Les sites sur lesquels l’agent peut travailler. Les automatisations utilisent ceux qu’elles indiquent ; les conversations Général peuvent tous les utiliser. La révocation prend effet immédiatement.',
  'options.sites.empty': 'Rien d’accordé pour l’instant. L’agent demande site par site, la première fois qu’il en a besoin.',
  'options.sites.revoke': 'Révoquer',
  // {list} is the provider hosts, e.g. "api.openai.com".
  'options.sites.providers': 'L’accès à {list} permet à votre clé de joindre votre fournisseur. Il est géré dans Clés, et l’agent n’ouvre jamais ces sites.',

  // Keys: your own provider keys.
  'options.keys.intro': 'Les clés enregistrées ne sont jamais réaffichées. Pour en changer, ajoutez la nouvelle clé et supprimez l’ancienne.',
  'options.keys.creditsIntro': 'Vous utilisez des crédits : l’agent n’utilise donc aucune de vos clés API. Pour utiliser votre propre clé, choisissez « votre propre clé » ci-dessous.',
  'options.keys.unused_one': '{n} clé enregistrée n’est pas utilisée tant que vous êtes sur les crédits.',
  'options.keys.unused_other': '{n} clés enregistrées ne sont pas utilisées tant que vous êtes sur les crédits.',
  'options.keys.verified': 'vérifiée le {date}',
  'options.keys.unverified': 'non vérifiée',
  'options.keys.testing': 'Test en cours…',
  'options.keys.works': 'Fonctionne',
  'options.keys.test': 'Tester',
  'options.keys.delete': 'Supprimer',
  'options.keys.inUse': 'utilisée',
  'options.keys.use': 'Utiliser cette clé',
  'options.keys.provider': 'Fournisseur',
  'options.keys.addTitle': 'Ajouter une clé',
  'options.keys.keyAria': 'Clé API {provider}',
  'options.keys.verifying': 'Vérification…',
  'options.keys.add': 'Ajouter',
  'options.keys.addNote': 'Avant d’être enregistrée, la clé est vérifiée par une petite requête à votre fournisseur. Elle est conservée chiffrée sur cet ordinateur et n’est jamais réaffichée. L’agent utilise la clé que vous ajoutez, jusqu’à ce que vous en choisissiez une autre.',
  // Followed by the mode drop-down.
  'options.keys.mode': 'Mode :',
  'options.keys.modeAria': 'Mode de paiement',
  'options.keys.modeMock': 'mock (dev, sans clé)',
  'options.keys.modeByok': 'votre propre clé',
  'options.keys.modeHosted': 'crédits',

  // Models: model id, reasoning effort and prices.
  'options.models.needsKey': 'Ajoutez d’abord une clé API dans <link>Clés</link>. Vous pourrez ensuite choisir le modèle et voir ses prix ici.',
  'options.models.intro': 'L’agent utilise ce modèle à chaque étape et lui envoie parfois une image de la page. Choisissez-en un que votre compte fournisseur peut utiliser et qui accepte les images. Si votre clé échoue au test, c’est souvent à cause du modèle.',
  'options.models.provider': 'Fournisseur',
  'options.models.model': 'Modèle',
  'options.models.modelAria': 'Identifiant du modèle',
  'options.models.effort': 'Effort de raisonnement',
  'options.models.effortLow': 'faible',
  'options.models.effortMedium': 'moyen',
  'options.models.effortHigh': 'élevé',
  'options.models.effortOff': 'désactivé',
  'options.models.input': 'Entrée / 1M',
  'options.models.cachedInput': 'Entrée en cache / 1M',
  'options.models.output': 'Sortie / 1M',
  'options.models.prices': 'Prix',
  'options.models.unpriced': 'inconnus',
  'options.models.unpricedNote': 'Les prix de ce modèle ne sont pas connus ici : ses exécutions affichent donc les tokens sans coût. Le tableau de bord de votre fournisseur indique les vrais montants.',
  'options.models.reportedNote': '{provider} indique le coût de chaque appel : vos exécutions affichent donc leur coût réel.',
  'options.models.notOffered': '{provider} ne propose aucun modèle avec cet identifiant. Vérifiez l’orthographe, ou choisissez-en un dans la liste.',
  'options.models.noPictures': 'Ce modèle n’accepte pas les images, et l’agent doit parfois en envoyer une. Choisissez un modèle qui les accepte.',
  // <m>…</m> is the option name in monospace: the text of effortOff.
  'options.models.costNote': 'Le raisonnement est facturé comme sortie, qui coûte plusieurs fois plus que l’entrée : un niveau plus élevé rend donc chaque exécution plus chère. Choisissez <m>désactivé</m> si votre modèle n’accepte pas ce réglage.',

  // Your data: what the agent remembers about pages.
  'options.data.intro': 'L’agent mémorise la structure des pages qu’il a utilisées, pour aller plus vite la fois suivante. Ces informations restent sur votre machine.',
  'options.data.pages_one': '{n} page',
  'options.data.pages_other': '{n} pages',
  'options.data.sites_one': '{n} site',
  'options.data.sites_other': '{n} sites',
  'options.data.forget': 'Oublier',
  'options.data.export': 'Tout exporter',
  'options.data.deleteAll': 'Supprimer toutes les pages mémorisées',
  'options.data.deleteAllConfirm': 'Supprimer toutes les pages mémorisées ? L’agent les réapprendra lors des prochaines exécutions.',
  'options.data.neverStored': 'Ce qui n’est jamais enregistré',
  'options.data.neverStoredBody': 'Le texte des pages, les valeurs des formulaires, les mots de passe et tout ce qui ressemble à un numéro de carte ou d’identité. Seulement la structure des pages et les étapes qui ont fonctionné.',
  'options.data.collectException': 'La seule exception est ce que vous choisissez d’enregistrer avec Collecter des données. Ces lignes sont conservées telles que la page les affichait, sur cet appareil uniquement, et vous pouvez les exporter ou les supprimer depuis l’onglet Données de chaque automatisation.',
  'options.data.telemetry': 'Partager des statistiques d’utilisation anonymes — nombre d’exécutions et totaux de crédits, jamais le contenu des pages, les instructions ni les URL.',

  // Spending: what runs cost, per billing mode.
  'options.spending.byokIntro': 'Vous payez directement votre fournisseur pour ce que l’agent utilise. Nous ne fixons aucune limite ici : définissez-en une chez votre fournisseur.',
  'options.spending.tokensThisMonth': 'Tokens ce mois-ci',
  'options.spending.estimatedCost': 'Coût estimé',
  'options.spending.byokNote': 'Estimé à partir du coût indiqué par votre fournisseur pour chaque appel, ou des prix dans Modèles. Le tableau de bord de votre fournisseur fait foi.',
  'options.spending.unpricedNote': '{tokens}K de ces tokens concernent des modèles sans prix connu : l’estimation ne les inclut pas.',
  'options.spending.licenceNote': 'La première exécution avec votre propre clé est gratuite. Ensuite il faut une licence : vous la payez une seule fois, et votre fournisseur continue de vous facturer le modèle.',
  'options.spending.mockIntro': 'L’agent fonctionne avec le fournisseur mock intégré : rien n’est dépensé. Ajoutez une clé dans Clés, ou connectez-vous pour obtenir des crédits.',
  'options.spending.hostedIntro': 'Votre solde de crédits. Une exécution coûte 1 crédit au départ, plus ce que ses étapes utilisent.',
  'options.spending.plan': 'Offre',
  'options.spending.balance': 'Solde',
  'options.spending.estimate': 'Estimation',

  // Account: plan and deletion.
  'options.account.intro': 'Votre connexion, votre offre et la suppression du compte.',
  'options.account.plan': 'Offre',
  'options.account.planByok': 'votre propre clé',
  'options.account.planMock': 'fournisseur mock',
  'options.account.planTrial': 'essai',
  'options.account.planCredits': 'crédits',
  'options.account.licence': 'Licence',
  'options.account.licenceActive': 'à vie, active',
  'options.account.licenceFreeRun': 'première exécution gratuite',
  'options.account.licenceNone': 'aucune, exécution gratuite utilisée',
  'options.account.signIn': 'Connexion',
  'options.account.signedIn': 'connecté',
  'options.account.signedOut': 'non connecté',
  'options.account.byokNote': 'Vous utilisez votre propre clé de fournisseur. Il n’y a pas d’abonnement à résilier : la licence est un paiement unique, et votre fournisseur vous facture le modèle.',
  'options.account.delete': 'Supprimer le compte',
  'options.account.deleteBody': 'Supprime votre compte et tout ce que nous conservons à son sujet : adresse e-mail, crédits, licence et connexions. Sur cet ordinateur, supprime vos automatisations, l’historique des exécutions, la mémoire des pages, les données collectées, les clés et l’accès aux sites. Seuls vos réglages de langue et d’apparence restent.',
  'options.account.deleteLoss': 'Les crédits non utilisés et votre licence sont perdus, et supprimer le compte ne les rembourse pas. Paddle, qui gère les paiements, conserve ses propres données sur ceux que vous avez faits.',
  'options.account.deleting': 'Suppression…',
  'options.account.deleteConfirm': 'Supprimer votre compte et tout ce que l’extension conserve sur cet ordinateur ? Cette action est irréversible.',
  'options.account.loseCredits': 'Vous perdez {credits}.',
  'options.account.loseLicence': 'Vous perdez votre licence à vie.',
  'options.account.erase': 'Tout supprimer sur cet ordinateur',
  'options.account.eraseBody': 'Vous n’êtes pas connecté : seul cet ordinateur est effacé, avec vos automatisations, l’historique des exécutions, la mémoire des pages, les données collectées, les clés et l’accès aux sites. Pour supprimer aussi votre compte, connectez-vous d’abord.',
  'options.account.eraseConfirm': 'Supprimer tout ce que l’extension conserve sur cet ordinateur ? Si vous avez un compte, il reste, avec ses crédits et sa licence. Cette action est irréversible.',
};
