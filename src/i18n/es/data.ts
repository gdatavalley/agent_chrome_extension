// Collected data: the table of rows and its downloads (an automation's Data
// tab, a General conversation's table), and the "i" note beside Collect data.
// Conventions: see common.ts.
import type { data as en } from '../en/data';

export const data: { readonly [K in keyof typeof en]: string } = {
  // The "i" beside Collect data: one note for Compose, one for General and
  // the side panel.
  'data.info.automation': 'Actívalo si la automatización debe guardar lo que encuentra en una tabla, como publicaciones, anuncios o precios. La primera ejecución aprende la página y te pide que confirmes las columnas. Las siguientes reutilizan lo aprendido en vez de consultar al modelo cada vez. Los datos se quedan en este dispositivo y se pueden exportar a CSV o Excel.',
  'data.info.general': 'Mientras está activado, lo que pidas se guarda en una tabla, como publicaciones, anuncios o precios. El agente encuentra los elementos repetidos de la página y te pide que confirmes las columnas. Los datos se quedan en este dispositivo y se pueden exportar a CSV o Excel.',

  // Above the table: "24 rows. 2 new in the last run, today 09:00."
  'data.rows_one': '{n} fila.',
  'data.rows_other': '{n} filas.',
  'data.newLastRun_one': '{n} nueva en la última ejecución, {when}.',
  'data.newLastRun_other': '{n} nuevas en la última ejecución, {when}.',
  // {when} inside that sentence, for today and yesterday; older dates show as "16 Dec 09:12".
  'data.todayAt': 'hoy {time}',
  'data.yesterdayAt': 'ayer {time}',
  'data.show': 'Mostrar',
  'data.allRows': 'Todas las filas',
  'data.newRows': 'Nuevas en la última ejecución',
  'data.csv': 'Descargar CSV',
  'data.excel': 'Descargar Excel',
  'data.zip': 'Imágenes (ZIP)',
  'data.preparing': 'Preparando…',
  // The sheet's name inside the Excel file, and the word added to the ZIP's file name.
  'data.sheet': 'Datos',
  'data.imagesFile': 'imágenes',

  // The table.
  'data.empty': 'Aún no se ha recopilado nada. La próxima ejecución llenará esta tabla.',
  'data.collected': 'Recopilada',
  'data.new': 'nueva',
  'data.none': 'Sin valor',
  'data.video': 'Vídeo',
  'data.image': 'Imagen',
  'data.openVideo': 'Abrir el vídeo',
  'data.openImage': 'Abrir la imagen',
  'data.open': 'Abrir',
  'data.showing': 'Se muestran las {shown} más recientes de {total}. Las descargas incluyen todas las filas.',

  // Under the table.
  'data.note': 'Las imágenes son pequeñas vistas previas con un enlace al original. Los vídeos se guardan como un fotograma y un enlace. Los datos se quedan en este dispositivo.',
  'data.delete': 'Eliminar los datos recopilados',
  'data.confirmDelete_one': '¿Eliminar {n} fila recopilada y su vista previa? La automatización conserva sus columnas y vuelve a recopilar en su próxima ejecución.',
  'data.confirmDelete_other': '¿Eliminar las {n} filas recopiladas y sus vistas previas? La automatización conserva sus columnas y vuelve a recopilar en su próxima ejecución.',
};
