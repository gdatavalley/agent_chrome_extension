import type { panel as en } from '../en/panel';

// The side panel: the run viewer for automations and General conversations
// (see common.ts for conventions). Mono status lines are lower case on
// purpose; they sit beside step numbers and costs.
export const panel: { readonly [K in keyof typeof en]: string } = {
  // Every screen.
  'panel.settings': 'Paramètres',
  'panel.noRun': 'Aucune exécution à afficher pour l’instant.',
  'panel.reading': 'Lecture de la page…',
  'panel.working': 'Travail en cours…',
  'panel.stoppedAfter': 'Arrêtée après {steps}',
  'panel.stop': 'Arrêter',
  'panel.resume': 'Reprendre',
  'panel.done': 'Terminé',
  'panel.viewData': 'Voir les données',
  'panel.readOnlyOn': 'lecture seule activée',
  'panel.readOnlyOff': 'lecture seule désactivée',
  'panel.stepN': 'étape {n}',

  // An automation's setup run, choosing the columns.
  'panel.setup.title': 'Configuration des colonnes',
  'panel.setup.nothingSaved': 'rien d’enregistré pour l’instant',
  'panel.setup.untilConfirm': 'rien ne change avant votre confirmation',
  'panel.setup.cancel': 'Annuler la configuration',
  'panel.newRows': 'nouvelles lignes de cette exécution',

  // Paused because the agent lost the tab.
  'panel.paused': 'En pause',
  'panel.detached.devtools': 'DevTools a pris cet onglet, l’agent en a donc perdu le contrôle.',
  'panel.detached.closed': 'L’onglet a été fermé, l’agent en a donc perdu le contrôle.',
  'panel.detached.dismissed': 'La barre de débogage a été fermée, l’agent a donc perdu le contrôle.',
  'panel.detached.nothingLost': 'Rien n’est perdu — reprise possible à l’étape {n}.',

  // Paused because the hosted sign-in expired.
  'panel.signIn.title': 'Connexion requise',
  'panel.signIn.body': 'Les crédits sont liés à votre compte. Connectez-vous, puis reprenez cette exécution.',
  'panel.signIn.ownKey': 'La première exécution avec votre propre clé est gratuite, les suivantes demandent une licence. Connectez-vous pour que nous puissions vérifier. Nous ne voyons jamais votre clé.',
  'panel.signIn.done': 'Vous êtes connecté',
  'panel.key.missing.title': 'Ajoutez votre clé API',
  'panel.key.missing.body': 'Aucune clé n’est enregistrée. Ajoutez-en une dans <link>Paramètres › Clés</link>, puis reprenez.',
  'panel.key.refused.title': 'Votre fournisseur a refusé votre clé',
  'panel.key.refused.body': 'Vérifiez-la, ou ajoutez-en une nouvelle, dans <link>Paramètres › Clés</link>, puis reprenez.',
  'panel.key.balance.title': 'Votre compte fournisseur n’a plus de fonds',
  'panel.key.balance.body': 'Ajoutez des fonds ou augmentez votre limite de dépenses chez votre fournisseur, puis reprenez.',
  'panel.key.model.title': 'Votre fournisseur n’exécute pas ce modèle',
  'panel.key.model.body': 'Choisissez un autre modèle, ou désactivez l’effort de raisonnement, dans <link>Paramètres › Modèles</link>, puis reprenez.',

  // General conversation: header lines.
  'panel.general.title': 'Général',
  'panel.general.archived': 'Archivée',
  'panel.general.canUse': 'peut utiliser  {sites}',
  'panel.general.noSites': 'aucun site approuvé pour l’instant',
  'panel.general.noStepLimit': 'aucune limite d’étapes',
  'panel.general.collectOn': 'collecter des données : activé',
  'panel.general.approvalsOn': 'approbations activées',
  'panel.general.tokensUsed': 'Tokens utilisés',
  'panel.general.tokens': '{used} sur {limit} tokens',

  // Under each Done row in a conversation.
  'panel.done.saveAsAutomation': 'Enregistrer comme automatisation',
  'panel.done.downloadCsv': 'Télécharger en CSV',
  'panel.done.tableGone': 'Ce tableau n’existe plus.',

  // A conversation's status line under the step log.
  'panel.status.picking': 'En pause à l’étape {n}. Rien n’est enregistré avant votre confirmation. Ou dites ci-dessous quoi changer.',
  'panel.status.waiting': 'En pause à l’étape {n}. Rien n’est perdu : l’agent reprend là dès votre réponse, sans toucher à l’onglet d’ici là.',
  'panel.status.stopped': 'Arrêtée à l’étape {n}. Envoyez une autre instruction pour continuer.',
  'panel.status.stuck': 'Impossible d’avancer. Reformulez, ou dites ci-dessous quoi essayer.',

  // The instruction box at the bottom of a conversation.
  'panel.composer.limitWarning': 'Cette conversation a utilisé {used} de ses {limit} tokens. À {limit}, elle est archivée et vous en commencez une nouvelle. Chaque étape renvoie toute la conversation, donc une nouvelle coûte aussi moins cher.',
  'panel.composer.answer': 'Répondez, ou donnez une nouvelle instruction',
  'panel.composer.add': 'Ajoutez une instruction',
  'panel.composer.changeCourse': 'Complétez l’instruction, ou changez de cap',
  'panel.composer.another': 'Donnez une autre instruction',
  'panel.composer.send': 'Envoyer',
  'panel.collect.ariaOn': 'Collecter des données, activé',
  'panel.collect.ariaOff': 'Collecter des données, désactivé',
  'panel.collect.on': 'Collecter des données — activé',
  'panel.collect.off': 'Collecter des données — désactivé',
  'panel.collect.infoLabel': 'À quoi sert Collecter des données',

  // A conversation archived at its token limit.
  'panel.archived.note': 'Vous pouvez encore lire cette conversation et télécharger ses données, mais plus lui envoyer d’instructions.',
  'panel.archived.newConversation': 'Démarrer une nouvelle conversation',
  'panel.archived.sameSettings': 'Mêmes sites et paramètres, sans cet historique.',
  'panel.archived.start': 'Démarrer',

  // Confirm gate. The detail and approve button come from the step log
  // (gate.detail.*, gate.approve.*).
  'panel.gate.title': 'Votre approbation est requise',
  'panel.gate.irreversible': 'Cette action est irréversible.',
  'panel.gate.stop': 'Arrêter ici',

  // An automation that couldn't make progress.
  'panel.stuck.tried': 'Ce que j’ai essayé',
  'panel.stuck.triedDefault': 'Cherché l’élément requis par la tâche',
  'panel.stuck.retried': 'Attendu et réessayé',
  'panel.stuck.help': 'Ce qui aiderait',
  'panel.stuck.helpText': 'Montrez-moi où cliquer, ou décrivez-le autrement.',
  'panel.stuck.showMe': 'Montrer',
  'panel.stuck.rephrase': 'Reformuler',

  // Out of hosted credits. {credits} and {price} are filled in.
  'panel.credits.title': 'Vous n’avez plus de crédits',
  'panel.credits.body': 'Cette exécution s’est arrêtée à l’étape {n}. Rien n’est perdu — vous pourrez la reprendre là dès que vous aurez des crédits.',
  'panel.credits.notStarted': 'Cette exécution n’a pas encore commencé. Vous pourrez la reprendre une fois le paiement fait.',
  'panel.credits.ownKey': 'Ou <link>utilisez votre propre clé API</link>. La première exécution est gratuite, puis il faut une licence à payer une seule fois.',
  'panel.credits.readyTitle': 'Prête à reprendre',
  'panel.credits.ready': 'Vous avez {credits}.',
  'panel.credits.readyKey': 'Cette exécution continuera avec votre propre clé.',
  'panel.licence.title': 'Votre exécution gratuite est utilisée',
  'panel.licence.body': 'D’autres exécutions avec votre propre clé demandent une licence. Vous la payez une seule fois, et votre fournisseur continue de vous facturer le modèle.',
  'panel.licence.waiting': 'Cette exécution s’est arrêtée à l’étape {n}. Vous pourrez la reprendre là une fois le paiement fait.',
  'panel.licence.readyCredits': 'Cette exécution continuera avec des crédits.',

  // An automation run that finished.
  'panel.complete.notSaved': 'L’automatisation n’est pas encore enregistrée. Revenez à l’onglet Nouvelle automatisation et cliquez sur Enregistrer.',
  'panel.complete.runAgain': 'Relancer',
  'panel.complete.fullLog': 'Voir le journal complet',

  // Blocked: the run needs a site the user hasn't approved. <host> wraps
  // the site's address.
  'panel.blocked.title': 'Aucun accès à ce site',
  'panel.blocked.general': 'L’agent veut ouvrir <host>{host}</host>, qui ne fait pas partie de vos sites approuvés. Il attend ici votre décision.',
  'panel.blocked.automation': 'Cette automatisation a besoin d’une autorisation pour <host>{host}</host> avant de pouvoir s’exécuter.',
  'panel.blocked.revoke': 'Vous pouvez révoquer cet accès à tout moment dans Paramètres.',
  'panel.blocked.revokeGeneral': 'Vous pouvez révoquer cet accès à tout moment dans Paramètres. Ou dites ci-dessous ce qu’il doit faire à la place.',
  'panel.blocked.grant': 'Accorder l’accès',
  'panel.blocked.notNow': 'Pas maintenant',
  'panel.blocked.granted': 'Déjà accordé',

  // Footer while an automation runs, and the spend meter otherwise.
  'panel.footer.notStarted': 'pas encore démarrée',
  'panel.footer.progress': 'étape {n} sur {max} · {cost}',
  'panel.meter.byok': '{tokens}K tokens · {usd} ce mois-ci',
  'panel.meter.yourKey': 'votre clé',
  'panel.meter.mock': 'fournisseur mock',
  'panel.meter.nothingSpent': 'rien n’est dépensé',
};
