// Screen parts shared by the side panel, General and the run history: the
// step ledger and the column picker (see common.ts for conventions).
import type { ui as en } from '../en/ui';

export const ui: { readonly [K in keyof typeof en]: string } = {
  // Step ledger. "you" marks the user's own instruction where a step number
  // would be; lower case, like the mono step numbers beside it.
  'ui.ledger.you': 'pedido',
  'ui.ledger.needsAnswer': 'precisa da sua resposta',
  'ui.ledger.needsAnswerLabel': 'Precisa da sua resposta',
  'ui.ledger.noSteps': 'Esta execução não registou nenhum passo.',
  'ui.ledger.steps': 'Passos',

  // A General conversation folds earlier steps behind a link. Step numbers
  // arrive zero-padded ("01").
  'ui.fold.rows_one': 'Mostrar {n} linha anterior',
  'ui.fold.rows_other': 'Mostrar {n} linhas anteriores',
  'ui.fold.step': 'Mostrar o passo {step}',
  'ui.fold.steps': 'Mostrar os passos {from} a {to}',

  // A column-picker row in the step log once the choice is made:
  // "Found 26 items" / "2 columns confirmed".
  'ui.columns.found': 'Lista encontrada',
  'ui.columns.items_one': 'com {n} item',
  'ui.columns.items_other': 'com {n} itens',
  'ui.columns.aList': 'na página',
  'ui.columns.confirmed_one': '{n} coluna confirmada',
  'ui.columns.confirmed_other': '{n} colunas confirmadas',
  'ui.columns.next': 'tentada a correspondência seguinte',
  'ui.columns.hint': 'procurado “{hint}”',
  'ui.columns.cancelled': 'configuração cancelada',
  'ui.columns.replaced': 'substituída por uma nova instrução',
  'ui.columns.waiting': 'à espera de que escolha as colunas',

  // Column picker (Collect data): choose what to save from each item.
  'ui.picker.needsChoice': 'precisa da sua escolha',
  'ui.picker.found_one': 'Foi encontrado {n} item. Escolha o que guardar dele.',
  'ui.picker.found_other': 'Foram encontrados {n} itens. Escolha o que guardar de cada um.',
  'ui.picker.outlined': 'O primeiro está destacado na página.',
  'ui.picker.save': 'Guardar {name}',
  'ui.picker.columnName': 'Nome da coluna',
  'ui.picker.preview': 'pequena pré-visualização e um link',
  'ui.picker.still': 'uma imagem fixa e um link',
  'ui.picker.stillOn': 'uma imagem fixa e um link, em {on} de {count}',
  'ui.picker.hintLabel': 'A coluna a procurar',
  'ui.picker.hintPlaceholder': 'p. ex., o número de comentários',
  'ui.picker.lookForIt': 'Procurar',
  'ui.picker.cancel': 'Cancelar',
  'ui.picker.addColumn': 'Adicionar uma coluna',
  'ui.picker.nextMatch': 'Itens errados? Tentar a correspondência seguinte',
  'ui.picker.spotRepeats': 'Detetar repetições por',
  'ui.picker.allValues': 'Todos os valores',
  'ui.picker.maxNew': 'Máximo de itens novos por execução',
  'ui.picker.reminder': 'Lembrete: os termos de {site} proíbem a recolha automática de dados e as contas que o fazem podem ser restringidas.',
  'ui.picker.keepOne': 'Mantenha pelo menos uma coluna.',
  'ui.picker.working': 'A tratar disso…',
  'ui.picker.confirm_one': 'Confirmar {n} coluna',
  'ui.picker.confirm_other': 'Confirmar {n} colunas',

  // The kind of each column, shown small beside its name.
  'ui.kind.text': 'texto',
  'ui.kind.link': 'link',
  'ui.kind.image': 'imagem',
  'ui.kind.video': 'vídeo',
  'ui.kind.date': 'data',
  'ui.kind.number': 'número',

  // Signing in and buying (src/ui/Purchase.tsx). {price} is a formatted
  // amount, {credits} a number in the button and "3,002 credits" once paid.
  'ui.signIn.button': 'Iniciar sessão',
  'ui.sent.credits': 'Para fazer uma tarefa, o agente envia a página em que está a trabalhar aos nossos fornecedores, através dos nossos servidores. Não a guardamos. Os nossos fornecedores não treinam com ela e podem guardá-la até 30 dias para detetar abusos.',
  'ui.sent.ownKey': 'Para fazer uma tarefa, o agente envia a página em que está a trabalhar diretamente ao seu fornecedor, segundo os termos deste. Nunca passa por nós.',
  'ui.sent.private': 'Os campos de palavra-passe ficam de fora, e os números de cartão, os IBAN, outros números longos e as chaves de API são retirados antes. Quando o agente não consegue orientar-se, envia também uma imagem da página com essas partes tapadas a preto. Os nomes e o resto do texto não são retirados.',
  'ui.sent.account': 'Ao iniciar sessão, é criada uma conta com o seu endereço de email.',
  'ui.buy.signIn': 'A compra fica ligada à sua conta, por isso inicie sessão primeiro.',
  'ui.buy.credits': 'Comprar {credits} créditos — {price}',
  'ui.buy.licence': 'Comprar a licença vitalícia — {price}',
  'ui.buy.once': 'Um único pagamento, sem subscrição.',
  'ui.buy.opening': 'A abrir a página de pagamento…',
  'ui.buy.waiting': 'A página de pagamento está aberta num separador. Isto atualiza-se sozinho assim que pagar.',
  'ui.buy.openAgain': 'Abrir novamente a página de pagamento',
  'ui.buy.paid': 'Pagamento recebido. Tem {credits}.',
  'ui.buy.licensed': 'A sua licença está ativa.',
  'ui.links.privacy': 'Política de privacidade',
  'ui.links.terms': 'Termos de serviço',
  'ui.links.refunds': 'Reembolsos',
  'ui.links.support': 'Apoio',
};
