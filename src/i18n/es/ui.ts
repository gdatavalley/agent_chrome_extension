// Screen parts shared by the side panel, General and the run history: the
// step ledger and the column picker (see common.ts for conventions).
import type { ui as en } from '../en/ui';

export const ui: { readonly [K in keyof typeof en]: string } = {
  // Step ledger. "you" marks the user's own instruction where a step number
  // would be; lower case, like the mono step numbers beside it.
  'ui.ledger.you': 'tú',
  'ui.ledger.needsAnswer': 'necesita tu respuesta',
  'ui.ledger.needsAnswerLabel': 'Necesita tu respuesta',
  'ui.ledger.noSteps': 'Esta ejecución no registró ningún paso.',
  'ui.ledger.steps': 'Pasos',

  // A General conversation folds earlier steps behind a link. Step numbers
  // arrive zero-padded ("01").
  'ui.fold.rows_one': 'Mostrar {n} fila anterior',
  'ui.fold.rows_other': 'Mostrar {n} filas anteriores',
  'ui.fold.step': 'Mostrar el paso {step}',
  'ui.fold.steps': 'Mostrar los pasos {from} a {to}',

  // A column-picker row in the step log once the choice is made:
  // "Found 26 items" / "2 columns confirmed".
  'ui.columns.found': 'Ha encontrado',
  'ui.columns.items_one': '{n} elemento',
  'ui.columns.items_other': '{n} elementos',
  'ui.columns.aList': 'una lista',
  'ui.columns.confirmed_one': '{n} columna confirmada',
  'ui.columns.confirmed_other': '{n} columnas confirmadas',
  'ui.columns.next': 'se ha probado la siguiente coincidencia',
  'ui.columns.hint': 'se ha buscado “{hint}”',
  'ui.columns.cancelled': 'configuración cancelada',
  'ui.columns.replaced': 'sustituido por una nueva instrucción',
  'ui.columns.waiting': 'esperando a que elijas las columnas',

  // Column picker (Collect data): choose what to save from each item.
  'ui.picker.needsChoice': 'necesita tu elección',
  'ui.picker.found_one': 'Se ha encontrado {n} elemento. Elige qué guardar de él.',
  'ui.picker.found_other': 'Se han encontrado {n} elementos. Elige qué guardar de cada uno.',
  'ui.picker.outlined': 'El primero está resaltado en la página.',
  'ui.picker.save': 'Guardar {name}',
  'ui.picker.columnName': 'Nombre de la columna',
  'ui.picker.preview': 'vista previa pequeña y un enlace',
  'ui.picker.still': 'un fotograma y un enlace',
  'ui.picker.stillOn': 'un fotograma y un enlace, en {on} de {count}',
  'ui.picker.hintLabel': 'La columna que buscar',
  'ui.picker.hintPlaceholder': 'p. ej., el número de comentarios',
  'ui.picker.lookForIt': 'Buscar',
  'ui.picker.cancel': 'Cancelar',
  'ui.picker.addColumn': 'Añadir una columna',
  'ui.picker.nextMatch': '¿Elementos equivocados? Probar la siguiente coincidencia',
  'ui.picker.spotRepeats': 'Detectar repetidos por',
  'ui.picker.allValues': 'Todos los valores',
  'ui.picker.maxNew': 'Elementos nuevos por ejecución, como máximo',
  'ui.picker.reminder': 'Recordatorio: las condiciones de {site} prohíben la recopilación automatizada de datos y las cuentas que lo hacen pueden ser restringidas.',
  'ui.picker.keepOne': 'Deja al menos una columna.',
  'ui.picker.working': 'Trabajando en ello…',
  'ui.picker.confirm_one': 'Confirmar {n} columna',
  'ui.picker.confirm_other': 'Confirmar {n} columnas',

  // The kind of each column, shown small beside its name.
  'ui.kind.text': 'texto',
  'ui.kind.link': 'enlace',
  'ui.kind.image': 'imagen',
  'ui.kind.video': 'vídeo',
  'ui.kind.date': 'fecha',
  'ui.kind.number': 'número',

  // Signing in and buying (src/ui/Purchase.tsx). {price} is a formatted
  // amount, {credits} a number in the button and "3,002 credits" once paid.
  'ui.signIn.button': 'Iniciar sesión',
  'ui.sent.credits': 'Para hacer una tarea, el agente envía la página en la que trabaja a nuestros proveedores, a través de nuestros servidores. No la guardamos. Nuestros proveedores no entrenan con ella y pueden guardarla hasta 30 días para detectar abusos.',
  'ui.sent.ownKey': 'Para hacer una tarea, el agente envía la página en la que trabaja directamente a tu proveedor, según las condiciones de este. Nunca pasa por nosotros.',
  'ui.sent.private': 'Los campos de contraseña quedan fuera, y los números de tarjeta, los IBAN, otros números largos y las claves de API se quitan antes. Cuando el agente no logra orientarse, también envía una imagen de la página con esas partes tapadas en negro. Los nombres y el resto del texto no se quitan.',
  'ui.sent.account': 'Al iniciar sesión se crea una cuenta con tu correo electrónico.',
  'ui.buy.signIn': 'La compra va ligada a tu cuenta, así que primero inicia sesión.',
  'ui.buy.credits': 'Comprar {credits} créditos — {price}',
  'ui.buy.licence': 'Comprar la licencia de por vida — {price}',
  'ui.buy.once': 'Un solo pago, sin suscripción.',
  'ui.buy.opening': 'Abriendo la página de pago…',
  'ui.buy.waiting': 'La página de pago está abierta en una pestaña. Esto se actualiza solo en cuanto pagues.',
  'ui.buy.openAgain': 'Volver a abrir la página de pago',
  'ui.buy.paid': 'Pago recibido. Tienes {credits}.',
  'ui.buy.licensed': 'Tu licencia está activa.',
  'ui.links.privacy': 'Política de privacidad',
  'ui.links.terms': 'Condiciones del servicio',
  'ui.links.refunds': 'Reembolsos',
  'ui.links.support': 'Asistencia',
};
