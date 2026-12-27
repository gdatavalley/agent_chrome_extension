// Settings (entrypoints/options). See common.ts for conventions.
// Section headings reuse the nav labels (options.nav.*).
import type { options as en } from '../en/options';

export const options: { readonly [K in keyof typeof en]: string } = {
  'options.back': '← General y automatizaciones',
  'options.nav.runs': 'Ejecuciones',
  'options.nav.guardrails': 'Límites de seguridad',
  'options.nav.sites': 'Sitios',
  'options.nav.keys': 'Claves',
  'options.nav.models': 'Modelos',
  'options.nav.yourData': 'Tus datos',
  'options.nav.spending': 'Gasto',
  'options.nav.account': 'Cuenta',

  // A switch's state, shown next to it.
  'options.on': 'sí',
  'options.off': 'no',
  // Screen-reader name of a switch: "Read only — on".
  'options.toggleAria': '{label} — {value}',

  // Runs: every run and conversation. The filter buttons are lower case.
  'options.runs.intro': 'Todas las ejecuciones de automatizaciones y conversaciones. Selecciona una para leer sus pasos. Para volver a ejecutar una automatización, ve a General y automatizaciones.',
  'options.runs.filter.all': 'todas',
  'options.runs.filter.complete': 'completadas',
  'options.runs.filter.stopped': 'detenidas',
  'options.runs.filter.paused': 'en pausa',
  'options.runs.empty': 'Aún no hay ejecuciones. Aparecerán aquí después de la primera.',
  'options.runs.noMatch': 'Ninguna ejecución coincide con ese filtro.',
  // Tag in front of a General conversation's title.
  'options.runs.general': 'General',
  // A run whose automation was deleted; {title} is the automation's name.
  'options.runs.deleted': '{title} (eliminada)',

  // Guardrails: defaults for new automations.
  'options.guardrails.intro': 'El perfil predeterminado para las automatizaciones nuevas y el límite de las conversaciones de General.',
  'options.guardrails.readOnly': 'Solo lectura',
  'options.guardrails.maxSteps': 'Máximo de pasos',
  'options.guardrails.newTabs': 'Pestañas nuevas',
  'options.guardrails.offOrigin': 'Navegar fuera del origen',
  'options.guardrails.iframes': 'Entrar en iframes',
  'options.guardrails.limit': 'Límite por conversación',
  'options.guardrails.limitNote': 'Una conversación de General se archiva cuando ha usado esta cantidad de tokens, y empiezas una nueva. Cada paso reenvía toda la conversación, así que una larga cuesta más por paso.',

  // Sites: the sites the agent may work on.
  'options.sites.intro': 'Sitios en los que puede trabajar el agente. Las automatizaciones usan los que incluyen en su lista; las conversaciones de General pueden usarlos todos. Revocar un sitio tiene efecto inmediato.',
  'options.sites.empty': 'Aún no se ha concedido nada. El agente pide acceso sitio por sitio, la primera vez que lo necesita.',
  'options.sites.revoke': 'Revocar',
  // {list} is the provider hosts, e.g. "api.openai.com".
  'options.sites.providers': 'El acceso al proveedor del modelo ({list}) es lo que permite que tu clave llegue a la API. Se gestiona en Claves y el agente nunca navega por él.',

  // Keys: your own provider keys.
  'options.keys.intro': 'Las claves guardadas nunca se vuelven a mostrar. Para rotar una, añade la nueva y elimina la antigua.',
  'options.keys.verified': 'verificada el {date}',
  'options.keys.unverified': 'sin verificar',
  'options.keys.testing': 'Probando…',
  'options.keys.works': 'Funciona',
  'options.keys.test': 'Probar',
  'options.keys.delete': 'Eliminar',
  'options.keys.addTitle': 'Añadir una clave de OpenAI',
  'options.keys.keyAria': 'Clave de API de OpenAI',
  'options.keys.verifying': 'Verificando…',
  'options.keys.add': 'Añadir',
  'options.keys.addNote': 'La clave se verifica con una llamada real de un token antes de guardarla, cifrada en este ordenador con Web Crypto. Al añadir la primera clave, el agente pasa a usar tu propia clave. Las claves de Gemini aún no están disponibles.',
  // Followed by the mode drop-down.
  'options.keys.mode': 'Modo:',
  'options.keys.modeAria': 'Modo del LLM',
  'options.keys.modeMock': 'mock (desarrollo, sin clave)',
  'options.keys.modeByok': 'tu propia clave',
  'options.keys.modeHosted': 'créditos del servicio',

  // Models: model id, reasoning effort and prices.
  'options.models.needsKey': 'Añade primero tu clave de OpenAI en <link>Claves</link>. Después podrás elegir aquí el modelo y ver sus precios.',
  'options.models.intro': 'Un solo modelo cubre todos los niveles de escalado. Indica un id al que tenga acceso tu cuenta del proveedor — si una clave sale rechazada en la prueba, suele ser por un id de modelo que la cuenta no puede usar.',
  'options.models.model': 'Modelo',
  'options.models.modelAria': 'Id del modelo',
  'options.models.effort': 'Esfuerzo de razonamiento',
  'options.models.effortLow': 'bajo',
  'options.models.effortMedium': 'medio',
  'options.models.effortHigh': 'alto',
  'options.models.effortOff': 'desactivado — no se envía',
  'options.models.input': 'Entrada / 1M',
  'options.models.cachedInput': 'Entrada en caché / 1M',
  'options.models.output': 'Salida / 1M',
  // <m>…</m> is the option name in monospace: the first word of effortOff.
  'options.models.costNote': 'La salida cuesta unas 6 veces más que la entrada y los tokens de razonamiento se facturan como salida, así que cualquier nivel por encima de bajo multiplica lo que gasta una ejecución. Elige <m>desactivado</m> para los modelos que rechazan el parámetro.',

  // Your data: what the agent remembers about pages.
  'options.data.intro': 'El agente recuerda la estructura de las páginas que ha usado, así que la próxima vez trabaja más rápido. Esto se queda en tu ordenador.',
  'options.data.pages_one': '{n} página',
  'options.data.pages_other': '{n} páginas',
  'options.data.sites_one': '{n} sitio',
  'options.data.sites_other': '{n} sitios',
  'options.data.forget': 'Olvidar',
  'options.data.export': 'Exportar todo',
  'options.data.deleteAll': 'Eliminar todas las páginas memorizadas',
  'options.data.deleteAllConfirm': '¿Eliminar todas las páginas memorizadas? El agente las volverá a aprender en las próximas ejecuciones.',
  'options.data.neverStored': 'Lo que nunca se guarda',
  'options.data.neverStoredBody': 'El texto de las páginas, los valores de los formularios, las contraseñas y todo lo que parezca un número de tarjeta o de documento de identidad. Solo se guardan la estructura de la página y los pasos que funcionaron.',
  'options.data.collectException': 'La única excepción es lo que decidas guardar con Recopilar datos. Esas filas se guardan tal como las mostraba la página, solo en este dispositivo, y puedes exportarlas o eliminarlas desde la pestaña Datos de cada automatización.',
  'options.data.telemetry': 'Compartir estadísticas de uso anónimas — número de ejecuciones y totales de créditos, nunca contenido de páginas, instrucciones ni URL.',

  // Spending: what runs cost, per billing mode.
  'options.spending.byokIntro': 'Tu clave, tu factura con el proveedor. No ponemos ningún tope, así que no hay barra.',
  'options.spending.tokensThisMonth': 'Tokens este mes',
  'options.spending.estimatedCost': 'Coste estimado',
  'options.spending.byokNote': 'Estimado a partir de los recuentos de tokens que devuelve tu proveedor, con los precios de Modelos. La referencia es el panel de tu propio proveedor.',
  'options.spending.licenceNote': 'La primera ejecución con tu propia clave es gratis. Después hace falta una licencia: la pagas una sola vez, y tu proveedor te sigue cobrando el modelo.',
  'options.spending.mockIntro': 'El agente está usando el proveedor mock integrado, así que no se gasta nada. Añade una clave en Claves o inicia sesión para usar créditos del servicio.',
  'options.spending.hostedIntro': 'Tu saldo de créditos. Una ejecución cuesta 1 crédito al empezar, más lo que usen sus pasos.',
  'options.spending.plan': 'Plan',
  'options.spending.balance': 'Saldo',
  'options.spending.estimate': 'Estimación',

  // Account: plan and deletion.
  'options.account.intro': 'Tu inicio de sesión, tu plan y la eliminación de la cuenta.',
  'options.account.plan': 'Plan',
  'options.account.planByok': 'tu propia clave',
  'options.account.planMock': 'proveedor mock',
  'options.account.planTrial': 'prueba',
  'options.account.planCredits': 'créditos',
  'options.account.licence': 'Licencia',
  'options.account.licenceActive': 'de por vida, activa',
  'options.account.licenceFreeRun': 'primera ejecución gratis',
  'options.account.licenceNone': 'ninguna, ejecución gratuita usada',
  'options.account.signIn': 'Sesión',
  'options.account.signedIn': 'iniciada',
  'options.account.signedOut': 'no iniciada',
  'options.account.byokNote': 'Usas tu propia clave del proveedor. No hay ninguna suscripción que cancelar: la licencia es un pago único, y el modelo te lo cobra tu proveedor.',
  'options.account.delete': 'Eliminar cuenta',
  'options.account.deleteBody': 'Elimina tu cuenta y todo lo que guardamos sobre ella: tu correo electrónico, los créditos, la licencia y los inicios de sesión. En este ordenador elimina tus automatizaciones, el historial de ejecuciones, la memoria de páginas, los datos recopilados, las claves y el acceso a los sitios. Solo se conservan tus ajustes de idioma y apariencia.',
  'options.account.deleteLoss': 'Los créditos sin usar y tu licencia se pierden, y eliminar la cuenta no los reembolsa. Paddle, que gestiona los pagos, conserva sus propios datos sobre los que hayas hecho.',
  'options.account.deleting': 'Eliminando…',
  'options.account.deleteConfirm': '¿Eliminar tu cuenta y todo lo que la extensión guarda en este ordenador? Esto no se puede deshacer.',
  'options.account.loseCredits': 'Pierdes {credits}.',
  'options.account.loseLicence': 'Pierdes tu licencia de por vida.',
  'options.account.erase': 'Eliminar todo de este ordenador',
  'options.account.eraseBody': 'No has iniciado sesión, así que solo se borra este ordenador: tus automatizaciones, el historial de ejecuciones, la memoria de páginas, los datos recopilados, las claves y el acceso a los sitios. Para eliminar también tu cuenta, primero inicia sesión.',
  'options.account.eraseConfirm': '¿Eliminar todo lo que la extensión guarda en este ordenador? Si tienes una cuenta, se conserva, con sus créditos y su licencia. Esto no se puede deshacer.',
};
