// Onboarding (entrypoints/onboarding): six steps in a full tab. See common.ts
// for conventions.
import type { onboarding as en } from '../en/onboarding';

export const onboarding: { readonly [K in keyof typeof en]: string } = {
  // Progress, top left of every step: "2 of 6".
  'onboarding.stepOf': '{n} de {total}',

  // Language picker, top right of the first step.
  'onboarding.language': 'Idioma',
  'onboarding.languageDetected': 'detectado a partir de Chrome',

  'onboarding.deleted.account': 'Se han eliminado tu cuenta y todo lo que la extensión guardaba en este ordenador.',
  'onboarding.deleted.data': 'Se ha eliminado todo lo que la extensión guardaba en este ordenador.',

  // Step 1: welcome.
  'onboarding.welcome.title': 'Tu navegador, trabajando por su cuenta',
  'onboarding.welcome.body': 'Describe una tarea. El agente la lleva a cabo en tu propio navegador, con las cuentas en las que ya has iniciado sesión.',
  'onboarding.welcome.stops': 'Te enseña cada paso y se detiene antes de hacer algo que no pueda deshacer.',
  'onboarding.welcome.start': 'Empezar',

  // Step 2: hosted credits or your own key.
  'onboarding.provider.title': '¿De dónde debe sacar el agente su inteligencia?',
  'onboarding.provider.hosted': 'Nos encargamos nosotros',
  'onboarding.provider.hostedBody': 'Nada que configurar. Tus automatizaciones y los datos recopilados se quedan en tu ordenador. Para hacer una tarea, el agente envía la página en la que trabaja a nuestros proveedores, a través de nuestros servidores. No la guardamos. Nuestros proveedores no entrenan con ella y pueden guardarla hasta 30 días para detectar abusos.',
  // <b>…</b> is the clickable part.
  'onboarding.provider.byok': '¿Ya tienes una clave de API? <b>Usa tu propia clave</b> — la primera ejecución es gratis; después, la licencia de por vida cuesta {price}, una sola vez. Tus páginas van directamente a tu proveedor, sin pasar por nosotros.',
  'onboarding.continue': 'Continuar',
  'onboarding.skip': 'Omitir por ahora',

  // Step 3, hosted: confirm the sign-in code shown here in the other tab.
  'onboarding.hosted.title': 'Confirma tu inicio de sesión',
  'onboarding.hosted.waiting': 'Esperando confirmación…',
  'onboarding.hosted.expired': 'El código ha caducado. Pide uno nuevo para volver a intentarlo.',
  'onboarding.hosted.newCode': 'Pedir un código nuevo',
  'onboarding.hosted.tabOpened': 'Se acaba de abrir una pestaña — inicia sesión allí e introduce este código.',
  'onboarding.hosted.openAgain': 'Volver a abrir la pestaña',

  // Step 3, own key: enter and test an API key.
  'onboarding.key.title': 'Tu clave de API',
  'onboarding.key.provider': 'Proveedor',
  'onboarding.key.keyAria': 'Clave de API',
  'onboarding.key.testing': 'Probando…',
  'onboarding.key.works': 'Funciona',
  'onboarding.key.test': 'Probar',
  'onboarding.key.billingConfirm': 'Es un proyecto de Google Cloud con la facturación habilitada',
  'onboarding.key.geminiTitle': 'Las claves gratuitas de Gemini no son privadas',
  'onboarding.key.geminiBody': 'En el nivel gratuito de Google, el contenido de las páginas que lee el agente puede usarse para entrenar los modelos de Google, y pueden leerlo revisores. Usa un proyecto con la facturación habilitada.',
  'onboarding.key.storedTitle': 'Dónde se guarda',
  'onboarding.key.storedBody': 'Cifrada en este ordenador y enviada solo al proveedor que hayas elegido, nunca a nosotros. Se borra si la eliminas en Ajustes o si quitas la extensión.',

  // Step 4: the two things Chrome asks about.
  'onboarding.permissions.title': 'Dos cosas que Chrome te va a preguntar',
  'onboarding.permissions.siteAccess': 'Acceso a sitios',
  'onboarding.permissions.siteAccessBody': 'El agente necesita permiso para cada sitio en el que lo uses. Los concedes de uno en uno y puedes revocar cualquiera más adelante. Nunca pedimos acceso a todos los sitios.',
  'onboarding.permissions.banner': 'La barra de depuración',
  // A picture of Chrome's own bar; match the wording Chrome uses in your
  // language. {name} is the extension's name.
  'onboarding.permissions.bannerText': '{name} ha empezado a depurar este navegador',
  'onboarding.permissions.bannerCancel': 'Cancelar',
  'onboarding.permissions.bannerBody': 'Chrome muestra esta barra siempre que el agente controla una página. Es la forma que tiene Chrome de avisarte de que algo tiene el control real — no podemos ocultarla, y no deberías querer que lo hiciéramos. Desaparece cuando termina la ejecución.',
  'onboarding.permissions.ok': 'Tiene sentido',

  // Step 5: grant the first site.
  'onboarding.site.title': '¿Con qué sitio empiezas?',
  'onboarding.site.urlAria': 'URL del sitio',
  'onboarding.site.thisTab': '(esta pestaña)',
  'onboarding.site.badUrl': 'Eso no parece la URL de un sitio.',
  'onboarding.site.refused': 'Chrome lo ha rechazado. Puedes concederlo más adelante desde una automatización.',
  'onboarding.site.grant': 'Conceder acceso',

  // Step 6: hand-off to the Tasks tab.
  'onboarding.ready.title': 'Todo listo',
  'onboarding.ready.body': 'Crea tu primera automatización y ejecútala cuando quieras.',
  'onboarding.ready.tip': 'Empieza por algo pequeño y reversible — leer y resumir en vez de enviar.',
  'onboarding.ready.create': 'Crear una automatización',
};
