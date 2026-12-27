// The side panel: the run viewer for automations and General conversations
// (see common.ts for conventions). Mono status lines are lower case on
// purpose; they sit beside step numbers and costs.
import type { panel as en } from '../en/panel';

export const panel: { readonly [K in keyof typeof en]: string } = {
  // Every screen.
  'panel.settings': 'Ajustes',
  'panel.noRun': 'Aún no hay ninguna ejecución que mostrar.',
  'panel.reading': 'Leyendo la página…',
  'panel.working': 'Trabajando en ello…',
  'panel.stoppedAfter': 'Se ha detenido tras {steps}',
  'panel.stop': 'Detener',
  'panel.resume': 'Reanudar',
  'panel.done': 'Hecho',
  'panel.viewData': 'Ver datos',
  'panel.readOnlyOn': 'solo lectura: sí',
  'panel.readOnlyOff': 'solo lectura: no',
  'panel.stepN': 'paso {n}',

  // An automation's setup run, choosing the columns.
  'panel.setup.title': 'Configurando las columnas',
  'panel.setup.nothingSaved': 'aún no se ha guardado nada',
  'panel.setup.untilConfirm': 'nada cambia hasta que confirmes',
  'panel.setup.cancel': 'Cancelar configuración',
  'panel.newRows': 'nuevas en esta ejecución',

  // Paused because the agent lost the tab.
  'panel.paused': 'En pausa',
  'panel.detached.devtools': 'DevTools se ha hecho con esta pestaña, así que el agente ha perdido el control.',
  'panel.detached.closed': 'Se ha cerrado la pestaña, así que el agente ha perdido el control.',
  'panel.detached.dismissed': 'Se ha cerrado la barra de depuración, así que el agente ha perdido el control.',
  'panel.detached.nothingLost': 'No se ha perdido nada — puede continuar desde el paso {n}.',

  // Paused because the hosted sign-in expired.
  'panel.signIn.title': 'Falta iniciar sesión',
  'panel.signIn.body': 'Para usar créditos hace falta tu cuenta. Inicia sesión y luego reanuda esta ejecución.',
  'panel.signIn.ownKey': 'La primera ejecución con tu propia clave es gratis; las siguientes necesitan una licencia. Inicia sesión para que podamos comprobarlo. Nunca vemos tu clave.',
  'panel.signIn.done': 'Sesión iniciada',
  'panel.key.missing.title': 'Añade tu clave de API',
  'panel.key.missing.body': 'No hay ninguna clave guardada. Añade una en <link>Ajustes › Claves</link> y luego reanuda.',
  'panel.key.refused.title': 'Tu proveedor ha rechazado tu clave',
  'panel.key.refused.body': 'Revísala, o añade una nueva, en <link>Ajustes › Claves</link> y luego reanuda.',
  'panel.key.balance.title': 'Tu cuenta del proveedor no tiene saldo',
  'panel.key.balance.body': 'Añade saldo o sube tu límite de gasto con tu proveedor y luego reanuda.',
  'panel.key.model.title': 'Tu proveedor no ejecuta este modelo',
  'panel.key.model.body': 'Elige otro modelo, o desactiva el esfuerzo de razonamiento, en <link>Ajustes › Modelos</link> y luego reanuda.',

  // General conversation: header lines.
  'panel.general.title': 'General',
  'panel.general.archived': 'Archivada',
  'panel.general.canUse': 'puede usar  {sites}',
  'panel.general.noSites': 'aún no hay sitios aprobados',
  'panel.general.noStepLimit': 'sin límite de pasos',
  'panel.general.collectOn': 'recopilar datos: sí',
  'panel.general.approvalsOn': 'aprobaciones: sí',
  'panel.general.tokensUsed': 'Tokens usados',
  'panel.general.tokens': '{used} de {limit} tokens',

  // Under each Done row in a conversation.
  'panel.done.saveAsAutomation': 'Guardar como automatización',
  'panel.done.downloadCsv': 'Descargar CSV',
  'panel.done.tableGone': 'Esa tabla ya no existe.',

  // A conversation's status line under the step log.
  'panel.status.picking': 'En pausa en el paso {n}. No se guarda nada hasta que confirmes o digas abajo qué cambiar.',
  'panel.status.waiting': 'En pausa en el paso {n}. No se pierde nada: sigue desde ahí cuando respondas y hasta entonces no toca la pestaña.',
  'panel.status.stopped': 'Detenida en el paso {n}. Envía otra instrucción para continuar.',
  'panel.status.stuck': 'No ha podido avanzar. Reformúlalo o di qué probar, abajo.',

  // The instruction box at the bottom of a conversation.
  'panel.composer.limitWarning': 'Esta conversación ha usado {used} de sus {limit} tokens. Al llegar a {limit} se archiva y empiezas una nueva. Cada paso reenvía toda la conversación, así que una nueva también cuesta menos.',
  'panel.composer.answer': 'Responde o da una nueva instrucción',
  'panel.composer.add': 'Añade una instrucción',
  'panel.composer.changeCourse': 'Añade algo a la instrucción o cambia de rumbo',
  'panel.composer.another': 'Da otra instrucción',
  'panel.composer.send': 'Enviar',
  'panel.collect.ariaOn': 'Recopilar datos, sí',
  'panel.collect.ariaOff': 'Recopilar datos, no',
  'panel.collect.on': 'Recopilar datos — sí',
  'panel.collect.off': 'Recopilar datos — no',
  'panel.collect.infoLabel': 'Qué hace Recopilar datos',

  // A conversation archived at its token limit.
  'panel.archived.note': 'Aún puedes leer esta conversación y descargar sus datos, pero no enviarle nada.',
  'panel.archived.newConversation': 'Empieza una conversación nueva',
  'panel.archived.sameSettings': 'Mismos sitios y ajustes, sin este historial.',
  'panel.archived.start': 'Empezar',

  // Confirm gate. The detail and approve button come from the step log
  // (gate.detail.*, gate.approve.*).
  'panel.gate.title': 'Necesita tu aprobación',
  'panel.gate.irreversible': 'Esto no se puede deshacer.',
  'panel.gate.stop': 'Detener aquí',

  // An automation that couldn't make progress.
  'panel.stuck.tried': 'Lo que he probado',
  'panel.stuck.triedDefault': 'Buscar el elemento que necesita la tarea',
  'panel.stuck.retried': 'Esperar y volver a intentarlo',
  'panel.stuck.help': 'Qué ayudaría',
  'panel.stuck.helpText': 'Muéstrame dónde hacer clic o descríbelo de otra forma.',
  'panel.stuck.showMe': 'Mostrar dónde',
  'panel.stuck.rephrase': 'Reformular',

  // Out of hosted credits. {credits} and {price} are filled in.
  'panel.credits.title': 'Te has quedado sin créditos',
  'panel.credits.body': 'Esta ejecución se ha detenido en el paso {n}. No se ha perdido nada — puedes reanudarla desde ahí cuando tengas créditos.',
  'panel.credits.notStarted': 'Esta ejecución aún no ha empezado. Puedes reanudarla cuando hayas pagado.',
  'panel.credits.ownKey': 'O <link>usa tu propia clave de API</link>. La primera ejecución es gratis; después hace falta una licencia de pago único.',
  'panel.credits.readyTitle': 'Lista para reanudar',
  'panel.credits.ready': 'Tienes {credits}.',
  'panel.credits.readyKey': 'Esta ejecución seguirá con tu propia clave.',
  'panel.licence.title': 'Ya has usado tu ejecución gratuita',
  'panel.licence.body': 'Para más ejecuciones con tu propia clave hace falta una licencia. La pagas una sola vez, y tu proveedor te sigue cobrando el modelo.',
  'panel.licence.waiting': 'Esta ejecución se ha detenido en el paso {n}. Puedes reanudarla desde ahí cuando hayas pagado.',
  'panel.licence.readyCredits': 'Esta ejecución seguirá con créditos.',

  // An automation run that finished.
  'panel.complete.notSaved': 'La automatización aún no está guardada. Vuelve a la pestaña Nueva automatización y guárdala.',
  'panel.complete.runAgain': 'Volver a ejecutar',
  'panel.complete.fullLog': 'Ver registro completo',

  // Blocked: the run needs a site the user hasn't approved. <host> wraps
  // the site's address.
  'panel.blocked.title': 'Sin acceso a este sitio',
  'panel.blocked.general': 'El agente quiere abrir <host>{host}</host>, que no está entre tus sitios aprobados. Espera aquí hasta que decidas.',
  'panel.blocked.automation': 'Esta automatización necesita permiso para <host>{host}</host> antes de poder ejecutarse.',
  'panel.blocked.revoke': 'Puedes revocarlo cuando quieras en Ajustes.',
  'panel.blocked.revokeGeneral': 'Puedes revocarlo cuando quieras en Ajustes. O di abajo qué debería hacer en su lugar.',
  'panel.blocked.grant': 'Conceder acceso',
  'panel.blocked.notNow': 'Ahora no',
  'panel.blocked.granted': 'Ya concedido',

  // Footer while an automation runs, and the spend meter otherwise.
  'panel.footer.notStarted': 'sin empezar',
  'panel.footer.progress': 'paso {n} de {max} · {cost}',
  'panel.meter.byok': '{tokens}K tokens · {usd} este mes',
  'panel.meter.yourKey': 'tu clave',
  'panel.meter.mock': 'proveedor mock',
  'panel.meter.nothingSpent': 'no se está gastando nada',
};
