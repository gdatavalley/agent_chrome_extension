// Collected data: the table of rows and its downloads (an automation's Data
// tab, a General conversation's table), and the "i" note beside Collect data.
// Conventions: see common.ts.
import type { data as en } from '../en/data';

export const data: { readonly [K in keyof typeof en]: string } = {
  // The "i" beside Collect data: one note for Compose, one for General and
  // the side panel.
  'data.info.automation': 'Ative esta opção se a automatização deve guardar numa tabela o que encontra, como publicações, anúncios ou preços. A primeira execução aprende a página e pede-lhe que confirme as colunas. As execuções seguintes reutilizam o que aprendeu em vez de perguntar ao modelo de cada vez. Os dados ficam neste dispositivo e podem ser exportados para CSV ou Excel.',
  'data.info.general': 'Enquanto esta opção estiver ativada, o que pedir é guardado numa tabela, como publicações, anúncios ou preços. O agente encontra os itens repetidos na página e pede-lhe que confirme as colunas. Os dados ficam neste dispositivo e podem ser exportados para CSV ou Excel.',

  // Above the table: "24 rows. 2 new in the last run, today 09:00."
  'data.rows_one': '{n} linha.',
  'data.rows_other': '{n} linhas.',
  'data.newLastRun_one': '{n} nova na última execução, {when}.',
  'data.newLastRun_other': '{n} novas na última execução, {when}.',
  // {when} inside that sentence, for today and yesterday; older dates show as "16 Dec 09:12".
  'data.todayAt': 'hoje {time}',
  'data.yesterdayAt': 'ontem {time}',
  'data.show': 'Mostrar',
  'data.allRows': 'Todas as linhas',
  'data.newRows': 'Novas na última execução',
  'data.csv': 'Transferir CSV',
  'data.excel': 'Transferir Excel',
  'data.zip': 'Imagens (ZIP)',
  'data.preparing': 'A preparar…',
  // The sheet's name inside the Excel file, and the word added to the ZIP's file name.
  'data.sheet': 'Dados',
  'data.imagesFile': 'imagens',

  // The table.
  'data.empty': 'Ainda nada recolhido. A próxima execução preenche esta tabela.',
  'data.collected': 'Recolhido em',
  'data.new': 'nova',
  'data.none': 'Nenhum',
  'data.video': 'Vídeo',
  'data.image': 'Imagem',
  'data.openVideo': 'Abrir o vídeo',
  'data.openImage': 'Abrir a imagem',
  'data.open': 'Abrir',
  'data.showing': 'A mostrar as {shown} mais recentes de {total}. As transferências incluem todas as linhas.',

  // Under the table.
  'data.note': 'As imagens são pequenas pré-visualizações com um link para o original. Os vídeos são guardados como uma imagem fixa e um link. Os dados ficam neste dispositivo.',
  'data.delete': 'Eliminar dados recolhidos',
  'data.confirmDelete_one': 'Eliminar {n} linha recolhida e a respetiva pré-visualização? A automatização mantém as colunas e volta a recolher na próxima execução.',
  'data.confirmDelete_other': 'Eliminar todas as {n} linhas recolhidas e as respetivas pré-visualizações? A automatização mantém as colunas e volta a recolher na próxima execução.',
};
